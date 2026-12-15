// Small DSP toolkit used to render the drum sample banks offline.
// Everything works on plain Float32Arrays so it runs fast and has no browser dependency.

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// RBJ biquad.
export class Biquad {
  constructor(type, freq, q, sr) {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.set(type, freq, q, sr);
  }
  set(type, freq, q, sr) {
    const w = 2 * Math.PI * Math.min(freq, sr * 0.45) / sr;
    const cw = Math.cos(w), sw = Math.sin(w);
    const alpha = sw / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; } // band-pass, 0 dB peak
    a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  p(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

export class OnePole {
  constructor(freq, sr) { this.y = 0; this.set(freq, sr); }
  set(freq, sr) { this.a = 1 - Math.exp(-2 * Math.PI * freq / sr); }
  lp(x) { this.y += this.a * (x - this.y); return this.y; }
  hp(x) { this.y += this.a * (x - this.y); return x - this.y; }
}

// Filtered noise burst with exponential decay, mixed into out.
export function addNoise(out, sr, rand, { amp = 1, decay = 0.05, attack = 0.0005, delay = 0, hp = 0, lp = 0, bp = 0, q = 1, hold = 0 }) {
  const fhp = hp ? new Biquad('hp', hp, 0.707, sr) : null;
  const fhp2 = hp ? new Biquad('hp', hp, 0.707, sr) : null;
  const flp = lp ? new Biquad('lp', lp, 0.707, sr) : null;
  const fbp = bp ? new Biquad('bp', bp, q, sr) : null;
  const d0 = Math.floor(delay * sr);
  const n = out.length;
  const kd = Math.exp(-1 / (decay * sr));
  let env = 1;
  for (let i = d0; i < n; i++) {
    const t = (i - d0) / sr;
    let x = rand() * 2 - 1;
    if (fhp) x = fhp2.p(fhp.p(x));
    if (flp) x = flp.p(x);
    if (fbp) x = fbp.p(x);
    const a = t < attack ? t / attack : 1;
    if (t > hold) env *= kd;
    if (env < 1e-5) break;
    out[i] += x * amp * a * env;
  }
}

// A struck mode: decaying sine with an optional downward pitch glide (membranes go flat as tension relaxes).
export function addMode(out, sr, { freq, amp = 1, decay = 0.2, glide = 0, glideTau = 0.03, phase = 0, attack = 0.0004, delay = 0 }) {
  const n = out.length;
  const d0 = Math.floor(delay * sr);
  let ph = phase;
  const kd = Math.exp(-1 / (decay * sr));
  const kg = Math.exp(-1 / (glideTau * sr));
  let env = 1, g = glide;
  const tw = 2 * Math.PI / sr;
  for (let i = d0; i < n; i++) {
    const t = (i - d0) / sr;
    const f = freq * (1 + g);
    g *= kg;
    ph += f * tw;
    const a = t < attack ? t / attack : 1;
    out[i] += Math.sin(ph) * amp * env * a;
    env *= kd;
    if (env < 1e-5) break;
  }
}

// Bank of fixed-frequency partials using the 2-multiply sine recurrence (cheap for 40+ partials).
// partials: [{freq, amp, decay, bloom}]
export function addPartials(out, sr, partials, rand) {
  const n = out.length;
  for (const p of partials) {
    const w = 2 * Math.PI * p.freq / sr;
    if (w >= Math.PI * 0.95) continue;
    const c = 2 * Math.cos(w);
    const ph = rand() * Math.PI * 2;
    let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w);
    const kd = Math.exp(-1 / (p.decay * sr));
    const bloomK = p.bloom ? Math.exp(-1 / (p.bloom * sr)) : 0;
    let env = p.amp, bl = 1;
    for (let i = 0; i < n; i++) {
      const y = c * y1 - y2;
      y2 = y1; y1 = y;
      let e = env;
      if (bloomK) { bl *= bloomK; e *= 1 - bl; }
      out[i] += y * e;
      env *= kd;
      if (env < 1e-6 * p.amp && i > sr * 0.05) break;
    }
  }
}

export function normalize(buf, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > m) m = a; }
  if (m > 0) { const k = peak / m; for (let i = 0; i < buf.length; i++) buf[i] *= k; }
  return buf;
}

// Short fade at the tail so truncated buffers never click.
export function fadeTail(buf, sr, sec = 0.05) {
  const n = Math.min(buf.length, Math.floor(sec * sr));
  for (let i = 0; i < n; i++) buf[buf.length - 1 - i] *= i / n;
  return buf;
}

// Soft saturation, used to make hard hits a bit denser.
export function saturate(buf, drive) {
  if (drive <= 0) return buf;
  const k = 1 + drive * 3, norm = Math.tanh(k);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * k) / norm;
  return buf;
}

export function tiltLP(buf, sr, freq) {
  const f = new Biquad('lp', freq, 0.6, sr);
  for (let i = 0; i < buf.length; i++) buf[i] = f.p(buf[i]);
  return buf;
}
