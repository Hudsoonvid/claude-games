// Procedural impulse responses for the convolution reverb. Each room pairs with a visual
// environment: a foam-treated booth is short and dry, an arena has a long, diffuse tail.
import { rng } from './dsp.js';

export const ROOMS = {
  booth: { label: 'Foam Booth', rt60: 0.22, pre: 0.002, early: 4, spread: 0.012, damp: 3000, wet: 0.06 },
  studio: { label: 'Studio Live Room', rt60: 0.8, pre: 0.006, early: 10, spread: 0.035, damp: 6500, wet: 0.16 },
  club: { label: 'Club Stage', rt60: 1.4, pre: 0.012, early: 14, spread: 0.05, damp: 4200, wet: 0.22 },
  arena: { label: 'Concert Arena', rt60: 3.2, pre: 0.045, early: 18, spread: 0.12, damp: 5200, wet: 0.3 },
};

export function makeIR(ctx, key) {
  const room = ROOMS[key] || ROOMS.studio;
  const sr = ctx.sampleRate;
  const len = Math.ceil((room.pre + room.rt60 * 1.15) * sr);
  const ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    const r = rng(1234 + ch * 77 + key.length);
    // early reflections: sparse taps, alternating polarity, decaying
    for (let k = 0; k < room.early; k++) {
      const t = room.pre + r() * room.spread + k * room.spread * 0.15;
      const i = Math.floor(t * sr);
      if (i < len) d[i] += (r() < 0.5 ? -1 : 1) * 0.6 * Math.pow(0.82, k);
    }
    // late diffuse tail with frequency-dependent damping (high end dies first)
    const decayK = -6.9 / room.rt60;
    let lp = 0;
    const start = room.pre + room.spread * 0.5;
    for (let i = Math.floor(start * sr); i < len; i++) {
      const t = i / sr - start;
      const fc = 400 + room.damp * Math.exp(-t / (room.rt60 * 0.5));
      const a = 1 - Math.exp(-2 * Math.PI * fc / sr);
      lp += a * ((r() * 2 - 1) - lp);
      const fadeIn = Math.min(1, t / 0.02);
      d[i] += lp * 0.5 * Math.exp(decayK * t) * fadeIn;
    }
  }
  return ir;
}
