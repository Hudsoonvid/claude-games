// Offline renderers for every drum, zone, velocity layer and round-robin variation.
// The engine plays these as sample banks: velocity picks a layer (each layer has its own timbre,
// not just its own volume) and a rotating round-robin index picks one of several takes, so fast
// rolls never repeat the exact same waveform.
import { rng, addNoise, addMode, addPartials, normalize, fadeTail, saturate, Biquad, OnePole } from './dsp.js';

export const BANK_SR = 32000;

export const QUALITY = {
  light: { vl: 4, rr: 2, label: 'Light (4 layers x 2 takes)' },
  standard: { vl: 8, rr: 4, label: 'Standard (8 layers x 4 takes)' },
  studio: { vl: 12, rr: 5, label: 'Studio (12 layers x 5 takes)' },
};

// Reference sizes: a piece whose diameter differs is pitched by playbackRate = ref / diameter,
// which lowers pitch and lengthens the ring together, like a bigger drum.
export const REF = {
  kick: { diameter: 0.559 },
  snare: { diameter: 0.356 },
  tom: { diameter: 0.305 },
  crash: { diameter: 0.457 },
  ride: { diameter: 0.559 },
  hihat: { diameter: 0.356 },
};

const hashSeed = (...parts) => {
  let h = 2166136261;
  for (const p of parts.join('|')) { h ^= p.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

const buf = (sec) => new Float32Array(Math.ceil(sec * BANK_SR));
const SR = BANK_SR;

// ---------------------------------------------------------------- membranes

const MEMBRANE = [1, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.5];

function membrane(out, r, f0, { amps, decays, lowW = 1, highW = 1, decayK = 1, glide = 0, glideTau = 0.03 }) {
  for (let i = 0; i < amps.length; i++) {
    const ratio = MEMBRANE[i];
    const w = i === 0 ? lowW : ratio > 2 ? highW : (lowW + highW) / 2;
    addMode(out, SR, {
      freq: f0 * ratio * (1 + (r() - 0.5) * 0.012),
      amp: amps[i] * w * (0.9 + r() * 0.2),
      decay: decays[i] * decayK * (0.9 + r() * 0.2),
      glide, glideTau, phase: r() * 6.283,
    });
  }
}

function renderKick(v, r) {
  const out = buf(0.75);
  const f0 = 50 * (1 + (r() - 0.5) * 0.025);
  addMode(out, SR, { freq: f0, amp: 1, decay: 0.2 + 0.12 * v, glide: 1.1 + 1.9 * v, glideTau: 0.016 + 0.012 * (1 - v) });
  addMode(out, SR, { freq: f0 * 1.52, amp: 0.2, decay: 0.09, glide: 0.8 + v, glideTau: 0.02, phase: r() * 6 });
  addMode(out, SR, { freq: f0 * 2.27, amp: 0.08, decay: 0.05, glide: 0.6, glideTau: 0.02, phase: r() * 6 });
  addNoise(out, SR, r, { amp: 0.2 + 0.9 * v * v, decay: 0.0022 + 0.002 * v, hp: 900, lp: 2200 + 8500 * v });
  addMode(out, SR, { freq: 1700 + r() * 400, amp: 0.05 + 0.15 * v, decay: 0.006 });
  addNoise(out, SR, r, { amp: 0.35, decay: 0.045, bp: 105 + r() * 25, q: 2.5 });
  saturate(out, 0.35 * v);
  return fadeTail(normalize(out), SR);
}

const SNARE = { f0: 185, amps: [1, 0.55, 0.42, 0.3, 0.24, 0.18, 0.13, 0.1], decays: [0.17, 0.11, 0.09, 0.08, 0.07, 0.06, 0.05, 0.045] };

function renderSnare(zone, v, r) {
  const f0 = SNARE.f0 * (1 + (r() - 0.5) * 0.01);
  if (zone === 'rim') {
    const out = buf(0.35);
    addNoise(out, SR, r, { amp: 1.0, decay: 0.028, bp: 1700 + r() * 120, q: 5 });
    addNoise(out, SR, r, { amp: 0.7, decay: 0.045, bp: 880 + r() * 60, q: 7 });
    addMode(out, SR, { freq: 1720 + r() * 80, amp: 0.4, decay: 0.022 });
    addMode(out, SR, { freq: 640 + r() * 30, amp: 0.3, decay: 0.035 });
    addMode(out, SR, { freq: f0, amp: 0.22, decay: 0.06 });
    addNoise(out, SR, r, { amp: 0.14, decay: 0.07, hp: 2000, lp: 6000, attack: 0.002 });
    addNoise(out, SR, r, { amp: 0.1 + 0.4 * v, decay: 0.002, hp: 3000 });
    return fadeTail(normalize(out), SR);
  }
  const rimshot = zone === 'rimshot';
  const edge = zone === 'edge';
  const out = buf(rimshot ? 0.85 : 0.7);
  membrane(out, r, f0, {
    amps: SNARE.amps, decays: SNARE.decays,
    lowW: edge ? 0.35 : 1, highW: edge ? 1.7 : 0.75, decayK: edge ? 1.35 : 1,
    glide: 0.04 + 0.1 * v, glideTau: 0.02,
  });
  // snare wires
  addNoise(out, SR, r, {
    amp: (edge ? 0.6 : 0.85) * (0.75 + 0.35 * v), decay: 0.12 + 0.1 * v, attack: 0.0018, delay: 0.0008,
    hp: 1800, lp: 4500 + 8500 * v,
  });
  addNoise(out, SR, r, { amp: 0.3, decay: 0.03, bp: 3000, q: 0.8 });
  // stick attack
  addNoise(out, SR, r, { amp: (edge ? 0.25 : 0.15) + 0.7 * v, decay: 0.0025, hp: 2500, lp: 7000 + 8000 * v });
  if (rimshot) {
    addNoise(out, SR, r, { amp: 0.9 + 0.6 * v, decay: 0.014, bp: 3800 + r() * 300, q: 0.9 });
    addNoise(out, SR, r, { amp: 0.4, decay: 0.008, hp: 5000 });
    addMode(out, SR, { freq: 960 + r() * 30, amp: 0.13, decay: 0.12 });
    addMode(out, SR, { freq: 2700 + r() * 60, amp: 0.1, decay: 0.09 });
    addMode(out, SR, { freq: 5100 + r() * 100, amp: 0.06, decay: 0.06 });
    saturate(out, 0.4);
  } else saturate(out, 0.25 * v);
  return fadeTail(normalize(out), SR);
}

const TOM = { f0: 118, amps: [1, 0.45, 0.3, 0.22, 0.16, 0.12], decays: [0.42, 0.2, 0.14, 0.12, 0.09, 0.08] };

function renderTom(zone, v, r) {
  const f0 = TOM.f0 * (1 + (r() - 0.5) * 0.01);
  if (zone === 'rim') {
    const out = buf(0.4);
    addNoise(out, SR, r, { amp: 0.9, decay: 0.026, bp: 1500 + r() * 100, q: 5 });
    addNoise(out, SR, r, { amp: 0.5, decay: 0.04, bp: 760, q: 6 });
    addMode(out, SR, { freq: 1450 + r() * 60, amp: 0.3, decay: 0.02 });
    addMode(out, SR, { freq: f0, amp: 0.35, decay: 0.16, glide: 0.03 });
    addNoise(out, SR, r, { amp: 0.1 + 0.4 * v, decay: 0.002, hp: 3000 });
    return fadeTail(normalize(out), SR);
  }
  const rimshot = zone === 'rimshot';
  const edge = zone === 'edge';
  const out = buf(1.2);
  membrane(out, r, f0, {
    amps: TOM.amps, decays: TOM.decays,
    lowW: edge ? 0.45 : 1, highW: edge ? 1.6 : 0.8, decayK: edge ? 1.15 : 1,
    glide: 0.08 + 0.16 * v, glideTau: 0.05,
  });
  addNoise(out, SR, r, { amp: 0.15 + 0.5 * v, decay: 0.003, hp: 1500, lp: 4000 + 6000 * v });
  addNoise(out, SR, r, { amp: 0.15, decay: 0.06, bp: f0 * 2.3, q: 3 });
  if (rimshot) {
    addNoise(out, SR, r, { amp: 0.7 + 0.5 * v, decay: 0.014, bp: 3200, q: 0.9 });
    addMode(out, SR, { freq: 940, amp: 0.1, decay: 0.12 });
    addMode(out, SR, { freq: 2600, amp: 0.08, decay: 0.08 });
    saturate(out, 0.35);
  } else saturate(out, 0.2 * v);
  return fadeTail(normalize(out), SR);
}

// A tom ringing in sympathy: head modes only, no stick, swelling in over a few milliseconds.
function renderTomReso(v, r) {
  const out = buf(1.3);
  const f0 = TOM.f0 * (1 + (r() - 0.5) * 0.008);
  membrane(out, r, f0, { amps: TOM.amps, decays: TOM.decays, lowW: 1, highW: 0.35, decayK: 1.25 + 0.2 * v, glide: 0.01, glideTau: 0.05 });
  const n = Math.round(0.012 * SR);
  for (let i = 0; i < n; i++) out[i] *= i / n;
  return fadeTail(normalize(out), SR);
}

// ---------------------------------------------------------------- cymbals

const CYM = {
  crash: { dur: 3.2, fLo: 300, fHi: 11500, K: 46, bellF: 760, bellDecay: 1.6, washDecay: 1.5,
    w: { bell: [0.25, 1, 0.25], bow: [0.85, 0.35, 0.45], edge: [1.15, 0.15, 0.6] }, hiss: 0.6 },
  ride: { dur: 3.6, fLo: 350, fHi: 10000, K: 40, bellF: 600, bellDecay: 3.0, washDecay: 1.8,
    w: { bell: [0.2, 1, 0.2], bow: [0.5, 0.9, 0.45], edge: [1.0, 0.25, 0.5] }, hiss: 0.3 },
};

// Components (wash, ping, noise) depend only on zone and take; velocity layers are mixed from them.
function cymbalComponents(type, zone, rr) {
  const r = rng(hashSeed(type, zone, rr));
  const c = CYM[type];
  const wash = buf(c.dur), ping = buf(c.dur), noise = buf(c.dur);
  const parts = [];
  for (let k = 0; k < c.K; k++) {
    const f = c.fLo * Math.pow(c.fHi / c.fLo, r());
    const decay = Math.min(4.5, Math.max(0.25, c.washDecay * Math.pow(f / 1000, -0.45) * (0.7 + 0.6 * r())));
    const bloom = zone === 'edge' ? 0.012 + 0.05 * (f / c.fHi) : zone === 'bow' ? 0.006 : 0.004;
    parts.push({ freq: f, amp: (0.4 + 0.6 * r()) * Math.pow(f / c.fLo, -0.35), decay, bloom });
  }
  addPartials(wash, SR, parts, r);
  const pp = [];
  if (zone === 'bell') {
    const ratios = [1, 1.47, 2.09, 2.56, 3.37, 4.18, 5.4];
    const amps = [1, 0.6, 0.7, 0.45, 0.35, 0.25, 0.15];
    ratios.forEach((q, i) => pp.push({ freq: c.bellF * q * (1 + (r() - 0.5) * 0.004), amp: amps[i], decay: c.bellDecay * (1 - 0.08 * i) }));
  } else if (zone === 'bow') {
    for (let k = 0; k < 10; k++) pp.push({ freq: 2000 + 6000 * r(), amp: 0.5 * (0.5 + r()), decay: 0.08 + 0.2 * r() });
    pp.push({ freq: c.bellF * 1.47, amp: 0.2, decay: 0.6 }, { freq: c.bellF * 2.09, amp: 0.15, decay: 0.5 });
  } else {
    for (let k = 0; k < 6; k++) pp.push({ freq: 1000 + 4000 * r(), amp: 0.4, decay: 0.1 });
  }
  addPartials(ping, SR, pp, r);
  addNoise(noise, SR, r, { amp: 1, decay: 0.004, hp: 3000, lp: 12000 });
  addNoise(noise, SR, r, { amp: 0.25, decay: zone === 'edge' ? c.hiss : c.hiss * 0.5, hp: 6000, attack: zone === 'edge' ? 0.01 : 0.002 });
  normalize(wash, 1); normalize(ping, 1); normalize(noise, 1);
  return { wash, ping, noise, w: c.w[zone], dur: c.dur };
}

function cymbalMix(comp, v) {
  const len = Math.ceil(comp.wash.length * (0.45 + 0.55 * v));
  const out = new Float32Array(len);
  const [ww, wp, wn] = comp.w;
  const tauV = 0.7 + 3.5 * Math.pow(v, 1.2);
  const kd = Math.exp(-1 / (tauV * SR));
  const lp = new Biquad('lp', 3000 + 13000 * Math.pow(v, 1.3), 0.6, SR);
  const mixBright = 0.25 + 0.6 * v;
  let env = 1;
  for (let i = 0; i < len; i++) {
    const x = (comp.wash[i] * ww * (0.6 + 0.4 * v) + comp.ping[i] * wp + comp.noise[i] * wn * (0.3 + 0.7 * v)) * env;
    out[i] = lp.p(x) * (1 - mixBright) + x * mixBright;
    env *= kd;
  }
  saturate(out, 0.2 * v);
  return fadeTail(normalize(out), SR, 0.2);
}

// ---------------------------------------------------------------- hi-hat

const HAT_TAU = [0.03, 0.07, 0.18, 0.42, 0.95];
const HAT_SIZZLE = [0, 0.8, 0.6, 0.3, 0];
export const HAT_STATES = HAT_TAU.length;

function hatPartials(r) {
  const p = [];
  for (let k = 0; k < 22; k++) p.push({ freq: 3000 + 9500 * r(), amp: 0.6 + 0.4 * r() });
  for (let k = 0; k < 6; k++) p.push({ freq: 600 + 1800 * r(), amp: 0.25 * r() });
  return p;
}

function hatComponents(state, rr) {
  const r = rng(hashSeed('hat', state, rr));
  const tau = HAT_TAU[state];
  const dur = Math.min(2.0, 0.1 + tau * 5);
  const metal = buf(dur), noise = buf(dur);
  addPartials(metal, SR, hatPartials(r).map((p) => ({ ...p, decay: tau * (0.8 + 0.4 * r()) * Math.pow(p.freq / 5000, -0.2) })), r);
  addNoise(noise, SR, r, { amp: 1, decay: tau * 0.8, hp: 6500 });
  const depth = HAT_SIZZLE[state];
  if (depth > 0) {
    // plates chattering against each other: slow random amplitude modulation
    const lpf = new OnePole(90, SR), lpf2 = new OnePole(90, SR);
    let m = 0; const mod = new Float32Array(metal.length);
    for (let i = 0; i < mod.length; i++) { mod[i] = lpf2.lp(lpf.lp(r() * 2 - 1)); m = Math.max(m, Math.abs(mod[i])); }
    for (let i = 0; i < mod.length; i++) {
      const g = 1 + depth * (mod[i] / (m || 1));
      metal[i] *= g; noise[i] *= g;
    }
  }
  normalize(metal, 1); normalize(noise, 1);
  return { metal, noise, state, r };
}

function hatMix(comp, v) {
  const n = comp.metal.length;
  const out = new Float32Array(n);
  const openish = comp.state / (HAT_STATES - 1);
  const wm = 0.5 + 0.5 * openish, wn = 0.9 - 0.4 * openish;
  const tauScale = 0.7 + 0.3 * v;
  const kd = Math.exp(-1 / (Math.max(0.03, HAT_TAU[comp.state] * 2.5 * tauScale) * SR));
  const lp = new Biquad('lp', 4000 + 12000 * v, 0.6, SR);
  let env = 1;
  for (let i = 0; i < n; i++) {
    out[i] = lp.p((comp.metal[i] * wm + comp.noise[i] * wn) * env);
    env *= kd;
  }
  const r = rng(hashSeed('hatclick', comp.state, v));
  addNoise(out, SR, r, { amp: 0.25 + 0.55 * v, decay: 0.002, hp: 3000 });
  return fadeTail(normalize(out), SR);
}

function renderChick(v, r) {
  const out = buf(0.2);
  addNoise(out, SR, r, { amp: 0.7, decay: 0.02, attack: 0.002, hp: 5000, lp: 6000 + 8000 * v });
  addPartials(out, SR, hatPartials(r).map((p) => ({ ...p, amp: p.amp * 0.3, decay: 0.025 })), r);
  addMode(out, SR, { freq: 220, amp: 0.25, decay: 0.012 });
  addNoise(out, SR, r, { amp: 0.3, decay: 0.01, bp: 1500, q: 1 });
  return fadeTail(normalize(out), SR);
}

function renderSplash(v, r) {
  const out = buf(1.4);
  addPartials(out, SR, hatPartials(r).map((p) => ({ ...p, decay: 0.5 * (0.8 + 0.4 * r()), bloom: 0.006 })), r);
  addNoise(out, SR, r, { amp: 0.5, decay: 0.35, hp: 5000, attack: 0.004 });
  const lp = new Biquad('lp', 5000 + 9000 * v, 0.6, SR);
  for (let i = 0; i < out.length; i++) out[i] = lp.p(out[i]);
  return fadeTail(normalize(out), SR, 0.2);
}

function renderBuzz(v, r) {
  const out = buf(0.35);
  addNoise(out, SR, r, { amp: 1, decay: 0.07 + 0.05 * v, attack: 0.004, hp: 1800, lp: 6000 });
  return fadeTail(normalize(out), SR);
}

// ---------------------------------------------------------------- bank plan

// Returns a list of jobs; each job renders one buffer. The runner executes them in slices so the
// page stays responsive, and the most useful layers (middle velocity, first take) render first so
// the kit is playable almost immediately.
export function planBank(qualityKey = 'standard') {
  const q = QUALITY[qualityKey] || QUALITY.standard;
  const jobs = [];
  const vels = (L) => Array.from({ length: L }, (_, i) => (i + 1) / L);
  const add = (inst, zone, L, R, fn) => {
    const vs = vels(L);
    for (let rr = 0; rr < R; rr++) for (let li = 0; li < L; li++) {
      jobs.push({ inst, zone, layer: li, rr, L, R, prio: (rr === 0 ? 0 : 10) + Math.abs(li - L / 2), run: () => fn(vs[li], rr) });
    }
  };
  const seeded = (render, ...key) => (v, rr) => render(v, rng(hashSeed(...key, v.toFixed(3), rr)));

  add('kick', 'center', q.vl, q.rr, seeded(renderKick, 'kick'));
  for (const z of ['center', 'edge', 'rim', 'rimshot']) add('snare', z, q.vl, q.rr, seeded((v, r) => renderSnare(z, v, r), 'snare', z));
  for (const z of ['center', 'edge', 'rim', 'rimshot']) add('tom', z, q.vl, q.rr, seeded((v, r) => renderTom(z, v, r), 'tom', z));
  add('tom', 'reso', 2, 2, seeded(renderTomReso, 'tomreso'));

  const cymCache = new Map();
  const cym = (type, zone, rr) => {
    const k = `${type}/${zone}/${rr}`;
    if (!cymCache.has(k)) cymCache.set(k, cymbalComponents(type, zone, rr));
    return cymCache.get(k);
  };
  const cymRR = { crash: Math.max(2, q.rr - 1), ride: Math.max(2, q.rr - 2) };
  for (const type of ['crash', 'ride']) for (const z of ['bell', 'bow', 'edge']) {
    add(type, z, q.vl, cymRR[type], (v, rr) => cymbalMix(cym(type, z, rr), v));
  }

  const hatCache = new Map();
  for (let s = 0; s < HAT_STATES; s++) {
    add('hihat', 'o' + s, q.vl, q.rr, (v, rr) => {
      const k = `${s}/${rr}`;
      if (!hatCache.has(k)) hatCache.set(k, hatComponents(s, rr));
      return hatMix(hatCache.get(k), v);
    });
  }
  add('hihat', 'chick', q.vl, Math.max(2, q.rr - 1), seeded(renderChick, 'chick'));
  add('hihat', 'splash', q.vl, 2, seeded(renderSplash, 'splash'));
  add('buzz', 'wires', 3, 2, seeded(renderBuzz, 'buzz'));

  jobs.sort((a, b) => a.prio - b.prio);
  return { jobs, quality: q, cacheClear: () => { cymCache.clear(); hatCache.clear(); } };
}

// Renders a planned bank in time slices. makeBuffer turns a Float32Array into whatever the
// caller stores (an AudioBuffer in the browser). bank[inst][zone] = { L, R, layers: [[take...]] }
export async function renderBank(plan, makeBuffer, onProgress, sliceMs = 24) {
  const bank = {};
  let done = 0;
  const total = plan.jobs.length;
  let t0 = performance.now();
  for (const j of plan.jobs) {
    const data = j.run();
    const inst = (bank[j.inst] ||= {});
    const z = (inst[j.zone] ||= { L: j.L, R: j.R, layers: Array.from({ length: j.L }, () => []) });
    z.layers[j.layer][j.rr] = makeBuffer(data);
    done++;
    if (performance.now() - t0 > sliceMs) {
      onProgress?.(done / total, bank);
      await new Promise((r) => setTimeout(r, 0));
      t0 = performance.now();
    }
  }
  plan.cacheClear();
  onProgress?.(1, bank);
  return bank;
}

// Exposed for tests / tooling.
export const _render = { renderKick, renderSnare, renderTom, renderTomReso, cymbalComponents, cymbalMix, hatComponents, hatMix, renderChick, renderSplash, renderBuzz };
