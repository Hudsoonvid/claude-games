// The audio engine: velocity-layered round-robin banks, per-piece HRTF spatialisation,
// convolution reverb per room, hi-hat pedal state machine, cymbal chokes and swells,
// and sympathetic snare buzz.
import { planBank, renderBank, BANK_SR, REF, HAT_STATES } from './synth.js';
import { ROOMS, makeIR } from './rooms.js';

const INST = { kick: 'kick', snare: 'snare', tom: 'tom', crash: 'crash', ride: 'ride', hihat: 'hihat' };
const PIECE_GAIN = { kick: 1.0, snare: 0.85, tom: 0.85, crash: 0.5, ride: 0.42, hihat: 0.45 };
const ZONE_GAIN = { center: 1, edge: 0.92, rim: 0.75, rimshot: 1.15, bell: 0.75, bow: 0.85 };
const MAX_VOICES = 12;

// Ghost notes sit about 20 dB under a full stroke.
export const dynamics = (v) => 0.03 + 0.97 * Math.pow(Math.max(0, Math.min(1, v)), 1.7);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.bank = null;
    this.ready = false;
    this.rr = new Map();
    this.pieces = [];
    this.snare = null;
    this.hat = { openness: 0, lastT: 0, speed: 0, closedAt: -1, chickVel: 0, piece: null };
    this.spatial = true;
    this.snareWires = true;
    this.buzzAmount = 1;
    this.roomKey = 'studio';
    this.listeners = new Set();
  }

  async init({ quality = 'standard', room = 'studio', onProgress, onContext } = {}) {
    if (this.ctx) return;
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
    const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.masterIn = g(1);
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -4; this.limiter.knee.value = 2; this.limiter.ratio.value = 16;
    this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
    this.master = g(0.9);
    this.masterIn.connect(this.limiter).connect(this.master).connect(ctx.destination);

    this.drumBus = g(0.85);
    this.dry = g(1);
    this.wet = g(0.15);
    this.convolver = ctx.createConvolver();
    this.drumBus.connect(this.dry).connect(this.masterIn);
    this.drumBus.connect(this.convolver).connect(this.wet).connect(this.masterIn);
    this.musicBus = g(0.7);
    this.musicBus.connect(this.masterIn);
    this.musicSend = g(0.15);
    this.musicBus.connect(this.musicSend).connect(this.convolver);
    this.clickBus = g(0.6);
    this.clickBus.connect(this.masterIn);
    this.clickPanner = this.makePanner();
    this.clickPanner.connect(this.clickBus);
    this.setRoom(room);
    onContext?.(ctx);

    const plan = planBank(quality);
    this.quality = plan.quality;
    this.bank = {};
    await renderBank(plan, (data) => {
      const b = ctx.createBuffer(1, data.length, BANK_SR);
      b.copyToChannel(data, 0);
      return b;
    }, (p, bank) => {
      this.bank = bank;
      if (!this.ready && p > 0.25) this.ready = true;
      onProgress?.(p);
    });
    this.ready = true;
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  latencyInfo() {
    if (!this.ctx) return null;
    const base = (this.ctx.baseLatency || 0) * 1000;
    const out = (this.ctx.outputLatency || 0) * 1000;
    return { base, out, total: base + out, sampleRate: this.ctx.sampleRate };
  }

  makePanner() {
    const p = new PannerNode(this.ctx, {
      panningModel: this.spatial ? 'HRTF' : 'equalpower', distanceModel: 'inverse',
      refDistance: 0.6, maxDistance: 30, rolloffFactor: 0.5,
    });
    return p;
  }

  setSpatial(on) {
    this.spatial = on;
    for (const p of this.pieces) if (p.audio) p.audio.panner.panningModel = on ? 'HRTF' : 'equalpower';
    if (this.clickPanner) this.clickPanner.panningModel = on ? 'HRTF' : 'equalpower';
  }

  setRoom(key) {
    this.roomKey = ROOMS[key] ? key : 'studio';
    if (!this.ctx) return;
    this.convolver.buffer = makeIR(this.ctx, this.roomKey);
    this.wet.gain.setTargetAtTime(ROOMS[this.roomKey].wet, this.ctx.currentTime, 0.05);
  }

  // ------------------------------------------------------------ pieces

  attachPiece(piece) {
    if (!this.ctx) return;
    if (piece.audio) return;
    const panner = this.makePanner();
    const out = this.ctx.createGain();
    out.gain.value = 1;
    out.connect(panner).connect(this.drumBus);
    piece.audio = { panner, out, voices: [] };
    this.pieces.push(piece);
    if (piece.kind === 'snare' && !this.snare) this.snare = piece;
    if (piece.kind === 'hihat') this.hat.piece = piece;
  }

  detachPiece(piece) {
    if (!piece.audio) return;
    this.choke(piece, 0.01);
    piece.audio.out.disconnect();
    piece.audio.panner.disconnect();
    piece.audio = null;
    this.pieces = this.pieces.filter((p) => p !== piece);
    if (this.snare === piece) this.snare = this.pieces.find((p) => p.kind === 'snare') || null;
    if (this.hat.piece === piece) this.hat.piece = this.pieces.find((p) => p.kind === 'hihat') || null;
  }

  placePiece(piece, pos) {
    if (!piece.audio) return;
    const p = piece.audio.panner;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, pos.y, pos.z);
  }

  placeClick(pos) {
    const p = this.clickPanner;
    if (!p) return;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, pos.y, pos.z);
  }

  setListener(pos, fwd, up) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z;
      l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  // ------------------------------------------------------------ sample selection

  pick(inst, zone, vel) {
    const z = this.bank?.[inst]?.[zone];
    if (!z) return null;
    let li = Math.min(z.L - 1, Math.floor(vel * z.L));
    // fall back to the nearest layer that has rendered (the bank fills in progressively)
    for (let d = 0; d < z.L; d++) {
      for (const cand of [li - d, li + d]) {
        if (cand < 0 || cand >= z.L) continue;
        const takes = z.layers[cand].filter(Boolean);
        if (!takes.length) continue;
        const key = inst + zone + cand;
        const last = this.rr.get(key) ?? -1;
        let idx = takes.length > 1 ? (last + 1 + Math.floor(Math.random() * (takes.length - 1))) % takes.length : 0;
        this.rr.set(key, idx);
        return { buffer: takes[idx], layer: cand, take: idx };
      }
    }
    return null;
  }

  rate(piece) {
    const ref = REF[INST[piece.kind]]?.diameter || piece.diameter;
    return (ref / piece.diameter) * Math.pow(2, (piece.tune || 0) / 12);
  }

  voice(piece, buffer, gain, when, rate, tag = {}) {
    const ctx = this.ctx;
    const a = piece.audio;
    if (!a) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.006);
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(a.out);
    src.start(when);
    const v = { src, g, level: gain, t0: when, ...tag };
    a.voices.push(v);
    src.onended = () => {
      const i = a.voices.indexOf(v);
      if (i >= 0) a.voices.splice(i, 1);
      g.disconnect();
    };
    if (a.voices.length > MAX_VOICES) this.release(a.voices[0], when, 0.01);
    return v;
  }

  release(v, when, tc) {
    if (v.released) return;
    v.released = true;
    v.g.gain.cancelScheduledValues(when);
    v.g.gain.setValueAtTime(v.level, when);
    v.g.gain.setTargetAtTime(0, when, tc);
    try { v.src.stop(when + tc * 8); } catch { /* already stopped */ }
  }

  // ------------------------------------------------------------ playing

  // Main entry: a strike on a piece. Returns info used for UI telemetry.
  hit(piece, zone, vel, { when, openness, choke } = {}) {
    if (!this.ctx || !this.bank || !piece.audio) return null;
    const t = Math.max(when ?? this.ctx.currentTime, this.ctx.currentTime);
    vel = Math.max(0.001, Math.min(1, vel));
    const inst = INST[piece.kind];
    const base = dynamics(vel) * (PIECE_GAIN[piece.kind] ?? 1) * (piece.gain ?? 1);
    const rate = this.rate(piece);
    let out;
    if (inst === 'hihat') out = this.hitHat(piece, zone, vel, base, rate, t, openness ?? this.hat.openness);
    else {
      if (!this.bank[inst]?.[zone]) zone = inst === 'crash' || inst === 'ride' ? 'bow' : 'center';
      const s = this.pick(inst, zone, vel);
      if (!s) return null;
      if (inst === 'crash' || inst === 'ride') {
        // re-striking a ringing cymbal partly resets its vibration, so the wash builds without clipping
        for (const v of piece.audio.voices) {
          if (v.released) continue;
          v.level *= 0.72;
          v.g.gain.setTargetAtTime(v.level, t, 0.02);
        }
      }
      const vv = this.voice(piece, s.buffer, base * (ZONE_GAIN[zone] ?? 1), t, rate, { zone });
      if ((choke ?? piece.chokeHeld) && vv) this.release(vv, t + 0.05, 0.02);
      out = { zone, layer: s.layer, take: s.take };
      if ((inst === 'kick' || inst === 'tom') && this.snareWires) this.sympathetic(piece, vel, t);
    }
    for (const fn of this.listeners) fn(piece, zone, vel, t);
    return out;
  }

  hitHat(piece, zone, vel, base, rate, t, openness) {
    const o = Math.max(0, Math.min(1, openness));
    const p = o * (HAT_STATES - 1);
    const i = Math.min(HAT_STATES - 2, Math.floor(p));
    const f = p - i;
    const g = base * (zone === 'edge' ? 1.12 : zone === 'bell' ? 0.9 : 1);
    let info = null;
    // equal-power crossfade between the two nearest openness states
    for (const [s, w] of [[i, Math.cos(f * Math.PI / 2)], [i + 1, Math.sin(f * Math.PI / 2)]]) {
      if (w < 0.03) continue;
      const pick = this.pick('hihat', 'o' + s, vel);
      if (!pick) continue;
      this.voice(piece, pick.buffer, g * w, t, rate, { zone, open: o });
      info ||= { zone: 'o' + s, layer: pick.layer, take: pick.take };
    }
    return info;
  }

  // Kick and tom hits rattle the snare wires a little.
  sympathetic(piece, vel, t) {
    const sn = this.snare;
    if (!sn || !sn.audio || vel < 0.35) return;
    const amt = (piece.kind === 'kick' ? 0.06 : 0.09) * ((vel - 0.35) / 0.65) * this.buzzAmount;
    let prox = 1;
    if (piece.center && sn.center) prox = Math.max(0.3, 1 - piece.center.distanceTo(sn.center) / 1.2);
    const s = this.pick('buzz', 'wires', vel);
    if (!s || amt * prox < 0.002) return;
    this.voice(sn, s.buffer, amt * prox * (PIECE_GAIN.snare), t + 0.004, 1, { zone: 'buzz' });
  }

  choke(piece, tc = 0.03, when) {
    if (!piece.audio || !this.ctx) return;
    const t = when ?? this.ctx.currentTime;
    for (const v of piece.audio.voices) this.release(v, t, tc);
  }

  // Continuous hi-hat pedal: 0 = tightly closed, 1 = wide open.
  setHatPedal(openness, t = this.now, { silent = false } = {}) {
    const h = this.hat;
    const o = Math.max(0, Math.min(1, openness));
    const prev = h.openness;
    const dt = Math.max(0.004, t - h.lastT);
    const speed = (prev - o) / dt; // positive when closing
    h.speed = Math.max(speed, h.speed * Math.exp(-dt / 0.05));
    h.lastT = t;
    h.openness = o;
    const piece = h.piece;
    if (!piece?.audio || !this.ctx) return;
    const now = this.ctx.currentTime;
    // damp ringing voices struck more open than the pedal is now
    for (const v of piece.audio.voices) {
      if (v.released || v.open === undefined || v.open <= o + 0.05) continue;
      if (o <= 0.04) { this.release(v, now, 0.012); continue; }
      const factor = Math.pow(o / v.open, 1.5);
      v.g.gain.setTargetAtTime(v.level * factor, now, 0.05);
    }
    if (silent) return;
    // foot chick on a quick close
    if (prev > 0.1 && o <= 0.06) {
      if (h.speed > 2.2) {
        const vel = Math.min(1, h.speed / 10);
        const s = this.pick('hihat', 'chick', vel);
        if (s) this.voice(piece, s.buffer, dynamics(vel) * PIECE_GAIN.hihat * 0.8, now, this.rate(piece), { zone: 'chick' });
        h.closedAt = t; h.chickVel = vel;
        for (const fn of this.listeners) fn(piece, 'chick', vel, now);
      }
    }
    // foot splash: tap closed and release straight away
    if (prev <= 0.2 && o > 0.3 && h.closedAt > 0 && t - h.closedAt < 0.22) {
      const vel = h.chickVel;
      const s = this.pick('hihat', 'splash', vel);
      if (s) this.voice(piece, s.buffer, dynamics(vel) * PIECE_GAIN.hihat, now, this.rate(piece), { zone: 'splash', open: 1 });
      h.closedAt = -1;
      for (const fn of this.listeners) fn(piece, 'splash', vel, now);
    }
  }

  // Metronome tick from the metronome's position on the stand.
  click(when, accent = false, vol = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = accent ? 1760 : 1180;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.5 * vol, when + 0.001);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
    o.connect(g).connect(this.clickPanner);
    o.start(when); o.stop(when + 0.06);
  }
}
