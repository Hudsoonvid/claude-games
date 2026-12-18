// Starting worlds. Each preset is a recipe: a height function plus which biomes, how much water, what grows.
// Everything is placed relative to the world size so any size works.
import { setSeed, W, D, H, RIM, WR, WW, WH, AIR, STONE, SOIL, TURF, SAND, LAVA, WOOD, TUFT, BASALT, SNOW, HEARTH, SPRING, rnd, ri } from './world.js';
import { BIO } from './biomes.js';

function makeNoise() {
  const P = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) P[i] = rnd();
  const g = (x, z) => P[((x & 63) + (z & 63) * 64)];
  const sm = (t) => t * t * (3 - 2 * t);
  const n2 = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = sm(x - xi), fz = sm(z - zi);
    const a = g(xi, zi), b = g(xi + 1, zi), c = g(xi, zi + 1), d = g(xi + 1, zi + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const f = (x, z) => n2(x, z) * 0.55 + n2(x * 2.1 + 9, z * 2.1 + 4) * 0.3 + n2(x * 4.3 + 3, z * 4.3 + 7) * 0.15;
  f.raw = n2;
  return f;
}

const gauss = (x, z, cx, cz, r) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const quant = (h, s) => Math.round(h / s) * s;
const sum = (list, f) => { let s = 0; for (const p of list) s += f(p); return s; };
const ALL = BIO.map((_, i) => i);

// height helpers shared by the recipes
const hillsAndPonds = (amp, pondDepth) => (c, x, z) => sum(c.hills, (p) => gauss(x, z, p[0], p[1], p[2])) * amp - sum(c.ponds, (p) => gauss(x, z, p[0], p[1], p[2])) * pondDepth;
const ALPINE_BANDS = [[15, 0], [20, 1], [25, 17], [99, 5]];
const atollSand = (c, x, z, h, n) => !(h > c.WL + 2 && n > 0.42);
const meander = (c, x, amp = 0.22) => D / 2 + Math.sin(x / W * 6.28 * 1.25 + c.ph) * D * amp + (c.n(x, D / 2) - 0.5) * 6;

const P = (id, label, group, note, biomes, height, o = {}) => ({ id, label, group, note, biomes, height, ...o });

export const PRESETS = [
  // ---------------------------------------------------------------- gentle
  P('valley', 'Valley', 'Gentle', 'Ponds, hills and trees', [0, 0, 1, 3, 2], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(9, 14) }),
  P('meadows', 'Meadows', 'Gentle', 'Soft rolling grassland', [0, 0, 3, 9, 15], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.nn(x, z, 30, 7) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 8), pondN: 1.5, pondR: [4, 7], trees: 0.6, tufts: 1.6 }),
  P('patchwork', 'Patchwork', 'Gentle', 'Every biome side by side', ALL, (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(9, 14), bcount: 2.4, trees: 1.4 }),
  P('orchard', 'Orchard hills', 'Gentle', 'Fruit trees and farms', [21, 21, 0, 3], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 1.4, villages: 1.5 }),
  P('lavender', 'Lavender fields', 'Gentle', 'Purple as far as you can see', [15, 15, 15, 0, 21], (c, x, z) => 12.5 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(2, 8), trees: 0.5, tufts: 2 }),
  P('steppe', 'Steppe', 'Gentle', 'Wide dry grassland', [19, 19, 4, 8], (c, x, z) => 12.5 + c.n(x, z) * 4 + Math.sin(x / 9 + c.nn(x, z, 20, 3) * 4) * 1.2 + c.hp(c, x, z), { hp: hillsAndPonds(2, 7), pondN: 0.6, trees: 0.4 }),
  P('birch', 'Birch hills', 'Gentle', 'Pale woods on green hills', [9, 9, 1, 0], (c, x, z) => 12.5 + c.n(x, z) * 9 + c.hp(c, x, z), { hp: hillsAndPonds(10, 12), trees: 1.3 }),
  P('terraces', 'Terraced hills', 'Gentle', 'Stepped slopes and farms', [0, 21, 18, 7], (c, x, z) => quant(11 + c.n(x, z) * 6 + sum(c.hills, (p) => gauss(x, z, p[0], p[1], p[2] * 1.4)) * 13 - sum(c.ponds, (p) => gauss(x, z, p[0], p[1], p[2])) * 9, 2), { villages: 1.5 }),
  P('green', 'Village green', 'Gentle', 'Flat, friendly and busy', [0, 21, 0], (c, x, z) => 12.5 + c.n(x, z) * 2 + c.hp(c, x, z), { hp: hillsAndPonds(1, 6), pondN: 0.5, villages: 3, trees: 0.6 }),
  // ---------------------------------------------------------------- water
  P('atoll', 'Atoll', 'Water', 'A sand ring around a lagoon', [18, 18, 11], (c, x, z) => {
    const r = Math.hypot((x - W / 2) / (W / 64), (z - D / 2) / (D / 64)) + (c.n(x, z) - 0.5) * 8;
    return 5 + Math.exp(-((r - 17) ** 2) / 22) * 9.5 + c.n(x, z) * 2 + gauss(x, z, W / 2, D / 2, 6 * c.S) * 1.5;
  }, { sand: atollSand, trees: 0.6 }),
  P('archipelago', 'Archipelago', 'Water', 'Scattered islands in a shallow sea', [0, 18, 3, 4, 13], (c, x, z) => Math.min(4.5 + c.n(x, z) * 3.5 + sum(c.isles, (p) => gauss(x, z, p[0], p[1], p[2]) * (8 + p[2] * 0.5)), 19 + c.n(x, z) * 3), { sand: atollSand, trees: 0.8 }),
  P('lakes', 'Lake district', 'Water', 'Dozens of little lakes', [0, 1, 9, 13], (c, x, z) => 13 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(6, 9), pondN: 6, pondR: [3.5, 7] }),
  P('delta', 'River delta', 'Water', 'Channels braiding into the sea', [13, 6, 0, 18], (c, x, z) => {
    let h = 7 + (x / W) * 10 + c.n(x, z) * 3;
    for (let k = 0; k < 4; k++) {
      const zc = D * (0.14 + 0.24 * k) + Math.sin(x / W * 7 + k * 1.7 + c.ph) * D * 0.06;
      h -= (1 - sstep(0.8, 3, Math.abs(z - zc))) * 3.5 * (1 - sstep(0.8, 0.95, x / W));
    }
    return h;
  }, { trees: 1.2 }),
  P('fjords', 'Fjords', 'Water', 'Deep inlets between high ridges', [1, 10, 24, 17], (c, x, z) => {
    let h = 21 + c.n(x, z) * 7 + c.ridge(x, z, 12) * 4;
    for (let k = 0; k < 3; k++) {
      const z0 = D * (0.2 + 0.3 * k) + Math.sin(x / W * 5 + k) * D * 0.05, reach = c.reach[k];
      const f = (1 - sstep(1.5, 4.5, Math.abs(z - z0))) * (1 - sstep(reach - 0.15, reach, x / W));
      h = h * (1 - f) + 4 * f;
    }
    return h;
  }, { byHeight: [[16, 1], [21, 10], [26, 24], [99, 5]], snowline: 27, villages: 0.6 }),
  P('mangrove', 'Mangrove coast', 'Water', 'Tangled roots along a warm shore', [13, 13, 18, 6], (c, x, z) => 6 + (z / D) * 11 + c.n(x, z) * 4, { trees: 2 }),
  P('lagoon', 'Lagoon', 'Water', 'A crescent of beach around warm water', [18, 18, 11, 13], (c, x, z) => {
    const dx = (x - W / 2) / (W / 64), dz = (z - D / 2) / (D / 64), r = Math.hypot(dx, dz) + (c.n(x, z) - 0.5) * 7;
    let gap = Math.abs(((Math.atan2(dz, dx) - c.ph + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return 5 + Math.exp(-((r - 18) ** 2) / 40) * 12 * sstep(0.5, 1.1, gap) + c.n(x, z) * 2;
  }, { sand: atollSand, trees: 0.8 }),
  P('greatlake', 'Great lake', 'Water', 'One big lake with islands', [0, 1, 9, 2], (c, x, z) => 13.5 + c.n(x, z) * 5 + sum(c.hills, (p) => gauss(x, z, p[0], p[1], p[2])) * 5 - gauss(x, z, W / 2, D / 2, Math.min(W, D) * 0.33) * 16 + sum(c.isles, (p) => gauss(x, z, p[0], p[1], p[2] * 0.5)) * 9 * gauss(x, z, W / 2, D / 2, Math.min(W, D) * 0.3), { isleN: 1.5 }),
  P('cascades', 'Cascades', 'Water', 'Falls tumbling down stepped cliffs', [7, 20, 0, 14], (c, x, z) => {
    const t = 1 - (x / W * 0.6 + z / D * 0.4), along = Math.abs((x / W - z / D) * Math.min(W, D) * 0.7 - (c.n(x, z) - 0.5) * 6);
    return quant(6 + t * 24 + c.n(x, z) * 2, 4) - (1 - sstep(1, 3, along)) * 1.5;
  }, { springs: 3, trees: 1.3 }),
  P('oasis', 'Desert oasis', 'Water', 'Rolling sand around a palm-fringed pool', [11], (c, x, z) => 13 + Math.sin((x * 0.7 + z * 0.35) / 4.5 + c.nn(x, z, 20, 0) * 6) * 2.2 + c.n(x, z) * 5 - gauss(x, z, c.oasis[0], c.oasis[1], c.oasis[2]) * 9,
    { biomeAt: (c, x, z) => (gauss(x, z, c.oasis[0], c.oasis[1], c.oasis[2] * 1.6) > 0.25 ? 18 : 11), villages: 0.6 }),
  // ---------------------------------------------------------------- rugged
  P('canyon', 'Canyon', 'Rugged', 'A river winding through high ground', [12, 12, 4, 19], (c, x, z) => { const dist = Math.abs(z - meander(c, x)); return 7.5 + sstep(2.5, 11, dist) * 12.5 + c.n(x, z) * 3.5 + sstep(11, 24, dist) * 2; }),
  P('highlands', 'Highlands', 'Rugged', 'Stone peaks above a mountain lake', [5, 1, 8, 10], (c, x, z) => { const rg = c.ridge(x, z, 11); return 11.5 + c.n(x, z) * 5 + rg * rg * rg * 20 - gauss(x, z, c.ponds[0][0], c.ponds[0][1], 11 * c.S) * 16; }, { stoneAbove: 21 }),
  P('mesas', 'Mesas', 'Rugged', 'Flat-topped buttes over a red desert', [12, 12, 19, 11], (c, x, z) => 10.5 + c.n(x, z) * 2 + sstep(0.5, 0.56, c.nn(x, z, 16, 30)) * (9 + quant(c.nn(x, z, 40, 5) * 6, 3)), { trees: 0.5 }),
  P('alpine', 'Alpine peaks', 'Rugged', 'Snowy summits above meadows and a lake', [0], (c, x, z) => { const rg = c.ridge(x, z, 13); return 12 + c.n(x, z) * 4 + rg * rg * rg * 24 - gauss(x, z, c.ponds[0][0], c.ponds[0][1], 9 * c.S) * 10; }, { byHeight: ALPINE_BANDS, snowline: 27 }),
  P('twinpeaks', 'Twin peaks', 'Rugged', 'Two mountains and a saddle between', [0], (c, x, z) => 11 + c.n(x, z) * 4 + Math.max(0, 26 - Math.hypot(x - W * 0.3, z - D * 0.4) / c.S * 1.1) + Math.max(0, 25 - Math.hypot(x - W * 0.7, z - D * 0.62) / c.S * 1.1) - gauss(x, z, W * 0.5, D * 0.52, 7 * c.S) * 9, { byHeight: ALPINE_BANDS, snowline: 26 }),
  P('crater', 'Crater lake', 'Rugged', 'A high lake in an old crater', [1, 10, 17], (c, x, z) => {
    const r = Math.hypot(x - W / 2, z - D / 2) / c.S;
    return 11 + c.n(x, z) * 3 + Math.exp(-((r - 16) ** 2) / 18) * 16 + 6 * (1 - sstep(13, 16, r));
  }, { level: (c, x, z) => (Math.hypot(x - W / 2, z - D / 2) / c.S < 14 ? 22 : c.WL), snowline: 29 }),
  P('gorge', 'Gorge', 'Rugged', 'A narrow river gorge through a plateau', [24, 1, 9, 10], (c, x, z) => { const dist = Math.abs(z - meander(c, x, 0.18)); return 7 + sstep(1.5, 3.5, dist) * (16 + c.n(x, z) * 3); }),
  P('plateaus', 'Plateaus', 'Rugged', 'Tablelands and sheer cliffs', [4, 19, 0, 12], (c, x, z) => 11 + c.n(x, z) * 2 + quant(sstep(0.45, 0.55, c.nn(x, z, 15, 11)) * 10 + sstep(0.62, 0.68, c.nn(x, z, 15, 11)) * 7, 1), { trees: 0.7 }),
  // ---------------------------------------------------------------- wild
  P('volcano', 'Volcano', 'Wild', 'A lava crater above a plain', [22, 2, 4, 0], (c, x, z) => {
    const r = Math.hypot(x - c.vx, z - c.vz) / c.vs;
    return 12.5 + c.n(x, z) * 3 + Math.max(0, 22 - r * 1.25) - Math.max(0, 5 - r) * 3.2 - gauss(x, z, W * 0.19, D * 0.75, 9 * c.S) * 8;
  }, { cones: 1, villages: 0.6 }),
  P('twinvolcano', 'Twin volcanoes', 'Wild', 'Two smoking cones over ash fields', [22, 22, 4], (c, x, z) => 11.5 + c.n(x, z) * 3 + sum(c.cones, (q) => { const r = Math.hypot(x - q[0], z - q[1]) / c.vs; return Math.max(0, 20 - r * 1.3) - Math.max(0, 4.5 - r) * 3.2; }), { cones: 2, villages: 0.4 }),
  P('ashlands', 'Ashlands', 'Wild', 'Black rock, dead trees and lava pools', [22], (c, x, z) => 11.5 + c.n(x, z) * 5, {
    rock: (c, x, z, h, depth, n) => (depth <= 1 && c.nn(x, z, 7, 21) > 0.52 ? BASALT : 0), pools: (c, x, z, h) => (c.nn(x, z, 9, 40) > 0.68 && h < 15 ? 1 : 0), villages: 0, wl: 9 }),
  P('glacier', 'Glacier', 'Wild', 'Frozen lakes under deep snow', [23, 23, 5, 10], (c, x, z) => 12 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(7, 10), freeze: true, villages: 0.4 }),
  P('tundra', 'Tundra', 'Wild', 'Cold plains and dark taiga', [5, 5, 10], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9) }),
  P('fungal', 'Fungal wilds', 'Wild', 'Giant mushrooms in a violet gloom', [16, 16, 6], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(6, 10), trees: 1.4, villages: 0.5 }),
  P('jungleriver', 'Jungle river', 'Wild', 'A brown river through dense jungle', [7, 20, 18, 14], (c, x, z) => 7.5 + sstep(1.5, 6, Math.abs(z - meander(c, x, 0.25))) * 6 + c.n(x, z) * 4, { trees: 1.3 }),
  P('rainforest', 'Rainforest basin', 'Wild', 'Steamy, low and full of pools', [20, 20, 7, 13], (c, x, z) => 10.5 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(4, 6), pondN: 4, pondR: [4, 7], trees: 1.4 }),
  P('marsh', 'Marsh', 'Wild', 'Low, wet and overgrown', [6, 6, 13, 0], (c, x, z) => 8.6 + c.n(x, z) * 3.4 + c.nn(x, z, 5, 7) * 1.6, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 3 }),
  P('bamboo', 'Bamboo valley', 'Wild', 'Tall green stems around a stream', [14, 14, 0, 7], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(7, 11) }),
  P('redwoods', 'Redwood coast', 'Wild', 'Giant trees down to the sea', [24, 24, 1, 9], (c, x, z) => 13 + c.n(x, z) * 8 + c.hp(c, x, z) - (1 - sstep(0.1, 0.3, x / W)) * 8, { hp: hillsAndPonds(6, 0) }),
  P('moors', 'Moorland', 'Wild', 'Heather and wind on open hills', [25, 25, 8, 0], (c, x, z) => 13 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(5, 8), trees: 0.4 }),
  // ---------------------------------------------------------------- second batch
  P('wildflower', 'Wildflower meadow', 'Gentle', 'Every colour of bloom', [32, 32, 0, 15], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 8), trees: 0.4, tufts: 1.6 }),
  P('olivecoast', 'Olive coast', 'Gentle', 'Silver groves above a warm sea', [30, 30, 18, 19], (c, x, z) => 7 + (z / D) * 12 + c.n(x, z) * 5, { trees: 1.2, villages: 1.3 }),
  P('maple', 'Maple valley', 'Gentle', 'Red woods around a quiet pond', [29, 29, 0, 2], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(9, 13), trees: 1.3 }),
  P('aspen', 'Aspen hills', 'Gentle', 'Golden leaves on rolling hills', [31, 31, 9, 0], (c, x, z) => 12.5 + c.n(x, z) * 9 + c.hp(c, x, z), { hp: hillsAndPonds(10, 11), trees: 1.3 }),
  P('riverbend', 'River bend', 'Water', 'A broad river looping through meadows', [0, 9, 29, 21], (c, x, z) => 7 + sstep(2, 8, Math.abs(z - meander(c, x, 0.3))) * 7 + c.n(x, z) * 3.5),
  P('bayou', 'Bayou', 'Water', 'Cypress and still black water', [28, 28, 6, 13], (c, x, z) => 9 + c.n(x, z) * 3.2 + c.nn(x, z, 6, 9) * 1.8, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 2.5, trees: 1.3 }),
  P('floodplain', 'Floodplain', 'Water', 'A wide shallow river and wet fields', [0, 13, 19, 21], (c, x, z) => 8.5 + sstep(4, 14, Math.abs(z - meander(c, x, 0.12))) * 4.5 + c.n(x, z) * 2, { villages: 1.4 }),
  P('twinlakes', 'Twin lakes', 'Water', 'Two lakes joined by a stream', [0, 1, 9], (c, x, z) => {
    const a = gauss(x, z, W * 0.3, D * 0.45, 10 * c.S), b = gauss(x, z, W * 0.7, D * 0.55, 10 * c.S);
    const t = Math.max(0, Math.min(1, ((x - W * 0.3) * 0.4 + (z - D * 0.45) * 0.1) / (W * 0.16 + 0.01))), sz = D * 0.45 + t * D * 0.1, sx = W * 0.3 + t * W * 0.4;
    const stream = (1 - sstep(1, 2.6, Math.hypot(x - sx, z - sz))) * (x > W * 0.3 && x < W * 0.7 ? 1 : 0);
    return 13 + c.n(x, z) * 5 - (a + b) * 11 - stream * 3;
  }),
  P('frozensea', 'Frozen sea', 'Water', 'Ice floes between snowy islands', [23, 5, 26], (c, x, z) => Math.min(4.5 + c.n(x, z) * 3.5 + sum(c.isles, (p) => gauss(x, z, p[0], p[1], p[2]) * (8 + p[2] * 0.5)), 19 + c.n(x, z) * 3), { freeze: true, villages: 0.4 }),
  P('volcanicisle', 'Volcanic island', 'Rugged', 'A smoking peak in the middle of the sea', [18, 22, 13], (c, x, z) => {
    const r = Math.hypot(x - W / 2, z - D / 2) / c.S;
    return 4 + c.n(x, z) * 3 + Math.exp(-(r * r) / 420) * 10 + Math.max(0, 20 - r * 1.3) - Math.max(0, 4.5 - r) * 3.2;
  }, { cones: 'center', sand: (c, x, z, h) => h <= c.WL + 2, villages: 0.6 }),
  P('badcanyons', 'Badlands canyons', 'Rugged', 'Red rock cut by dry gullies', [12, 12, 27], (c, x, z) => {
    let h = 21 + c.n(x, z) * 4;
    for (let k = 0; k < 3; k++) { const z0 = D * (0.2 + 0.3 * k) + Math.sin(x / W * 6 + k * 2 + c.ph) * D * 0.08; h -= (1 - sstep(1.5, 7, Math.abs(z - z0))) * 12; }
    return h;
  }, { trees: 0.5 }),
  P('pillars', 'Stone pillars', 'Rugged', 'Tall rock spires over scrub', [27, 12, 19], (c, x, z) => 11 + c.n(x, z) * 3 + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.6, p[2], Math.hypot(x - p[0], z - p[1]))) * p[3]), { stoneAbove: 15, trees: 0.5 }),
  P('snowmountains', 'Snowy mountains', 'Rugged', 'Deep snow from the treeline up', [0], (c, x, z) => { const rg = c.ridge(x, z, 12); return 13 + c.n(x, z) * 5 + rg * rg * 22; }, { byHeight: [[14, 26], [20, 10], [99, 5]], snowline: 22, villages: 0.5 }),
  P('moonglade', 'Moonglade', 'Wild', 'Blue willows and glowing pools', [34, 34, 16, 6], (c, x, z) => 12 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(5, 11), pondN: 2, pondR: [4, 8], villages: 0.5 }),
  P('emberwoods', 'Ember woods', 'Wild', 'Crimson conifers and lava seeps', [33, 33, 22], (c, x, z) => 12.5 + c.n(x, z) * 6, { pools: (c, x, z, h) => (c.nn(x, z, 8, 77) > 0.72 && h < 16 ? 1 : 0), villages: 0.3, wl: 9 }),
  P('baobab', 'Baobab plains', 'Wild', 'Great flat-topped trees on golden grass', [35, 35, 4, 19], (c, x, z) => 12.5 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(2, 7), pondN: 0.6, trees: 0.8 }),
  // ---------------------------------------------------------------- more lands
  P('cherry', 'Cherry hills', 'Gentle', 'Pink blossom over rolling hills', [36, 36, 3, 0], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(7, 11), trees: 1.2, villages: 1.2 }),
  P('sunflowers', 'Sunflower fields', 'Gentle', 'Gold blooms on a wide plain', [49, 49, 0, 21], (c, x, z) => 12.5 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(2, 7), pondN: 0.7, trees: 0.4, villages: 1.4 }),
  P('paddies', 'Rice terraces', 'Gentle', 'Flooded steps down a green hillside', [46, 46, 14], (c, x, z) => quant(8 + (1 - x / W) * 14 + c.n(x, z) * 5, 2), { springs: 3, villages: 1.6 }),
  P('wisteria', 'Wisteria gardens', 'Gentle', 'Purple willows over quiet ponds', [45, 45, 3, 32], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 9), pondN: 3, pondR: [4, 7], villages: 1.2 }),
  P('highveld', 'Highveld', 'Gentle', 'High open grassland and lone trees', [40, 40, 4, 35], (c, x, z) => 14 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 9), pondN: 0.7, trees: 0.8 }),
  P('coral', 'Coral coast', 'Water', 'Pale sand and bright islands in a warm sea', [37, 37, 18], (c, x, z) => Math.min(5 + c.n(x, z) * 3 + sum(c.isles, (p) => gauss(x, z, p[0], p[1], p[2]) * (7 + p[2] * 0.6)), 17 + c.n(x, z) * 2), { sand: atollSand, isleN: 1.3 }),
  P('blacksand', 'Black sand coast', 'Water', 'Dark beaches under a smoking hill', [44, 44, 22, 18], (c, x, z) => {
    const r = Math.hypot(x - W * 0.7, z - D * 0.3) / c.S;
    return 6 + (1 - z / D) * 9 + c.n(x, z) * 4 + Math.max(0, 16 - r * 1.3);
  }, { sand: (c, x, z, h) => h < c.WL + 3, rock: (c, x, z, h, depth) => (h < c.WL + 3 && depth < 3 ? BASALT : 0), villages: 0.7 }),
  P('inlandsea', 'Inland sea', 'Water', 'A great sea ringed by hills', [0, 1, 37, 2, 9], (c, x, z) => 18 + c.n(x, z) * 5 - gauss(x, z, W / 2, D / 2, Math.min(W, D) * 0.42) * 15 + sum(c.hills, (p) => gauss(x, z, p[0], p[1], p[2])) * 3, { villages: 1.2 }),
  P('canals', 'Canal country', 'Water', 'Fields cut by straight canals', [0, 21, 46, 13], (c, x, z) => {
    const sx = Math.max(12, Math.round(W / 5)), sz = Math.max(12, Math.round(D / 5)), gx = Math.abs(((x + sx / 2) % sx) - sx / 2), gz = Math.abs(((z + sz / 2) % sz) - sz / 2);
    return 12.5 + c.n(x, z) * 1.2 - (Math.min(gx, gz) < 1.2 ? 3.5 : 0);
  }, { villages: 2, trees: 0.6 }),
  P('islandchain', 'Island chain', 'Water', 'A long string of islands across the sea', [18, 37, 0, 7], (c, x, z) => {
    const lz = D / 2 + Math.sin(x / W * 6.28 + c.ph) * D * 0.18;
    return Math.min(13 + c.n(x, z) * 0.6, 5 + c.n(x, z) * 3 + Math.max(0, c.nn(x, z, 7, 13) - 0.35) * 30 * gauss(0, z, 0, lz, D * 0.16));   // flat-topped islands with room for a village
  }, { sand: atollSand, villages: 0.8 }),
  P('saltflats', 'Salt flats', 'Rugged', 'A white plain ringed by red hills', [38, 38, 51], (c, x, z) => {
    const r = Math.hypot((x - W / 2) / W, (z - D / 2) / D) * 2;
    return 12.5 + c.n(x, z) * 1.2 + sstep(0.55, 0.95, r + (c.n(x, z) - 0.5) * 0.2) * (10 + c.n(x, z) * 6) - sum(c.ponds, (p) => gauss(x, z, p[0], p[1], p[2])) * 3;
  }, { biomeAt: (c, x, z) => (Math.hypot((x - W / 2) / W, (z - D / 2) / D) * 2 + (c.n(x, z) - 0.5) * 0.2 < 0.6 ? 38 : 51), pondN: 2, pondR: [4, 7], villages: 0.4 }),
  P('copper', 'Copper canyon', 'Rugged', 'Orange cliffs over a green river', [51, 51, 4, 40], (c, x, z) => { const dist = Math.abs(z - meander(c, x, 0.2)); return 7.5 + quant(sstep(2, 9, dist) * 16, 3) + c.n(x, z) * 2; }, { stoneAbove: 19 }),
  P('dunes', 'Dune sea', 'Rugged', 'Endless waves of sand and one green oasis', [47], (c, x, z) => 12.5 + Math.abs(Math.sin((x * 0.8 + z * 0.3) / 6 + c.nn(x, z, 24, 2) * 5)) * 7 + c.n(x, z) * 3 - gauss(x, z, c.oasis[0], c.oasis[1], c.oasis[2]) * 10,
    { biomeAt: (c, x, z) => (gauss(x, z, c.oasis[0], c.oasis[1], c.oasis[2] * 1.5) > 0.3 ? 18 : 47), villages: 0.3 }),
  P('ridges', 'Long ridges', 'Rugged', 'Parallel ridges with lakes between', [10, 40, 1, 48], (c, x, z) => 8 + Math.abs(Math.sin(z / D * 6.28 * 2.5 + c.n(x, z) * 2)) * 13 + c.n(x, z) * 3, { stoneAbove: 21 }),
  P('petrified', 'Petrified forest', 'Rugged', 'Stone trunks on grey badlands', [42, 42, 12, 27], (c, x, z) => 11.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 6), pondN: 0.5, villages: 0.3 }),
  P('pinebarrens', 'Pine barrens', 'Wild', 'Sandy flats under tall pines', [39, 39, 6], (c, x, z) => 11.8 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(2, 6), pondN: 2, pondR: [3, 6] }),
  P('cloudforest', 'Cloud forest', 'Wild', 'Steep green hills wrapped in mist', [41, 41, 20, 7], (c, x, z) => { const rg = c.ridge(x, z, 10); return 11 + c.n(x, z) * 5 + rg * rg * 16; }, { springs: 2, trees: 1.2 }),
  P('crystal', 'Crystal glade', 'Wild', 'Pastel caps and glowing pools', [43, 43, 34], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), pondN: 2, pondR: [4, 7], villages: 0.4 }),
  P('lichen', 'Lichen tundra', 'Wild', 'Rust-coloured moss on cold rock', [48, 48, 5, 23], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), pondN: 2, villages: 0.4 }),
  P('mistwood', 'Mistwood', 'Wild', 'Pale blue pines and still water', [50, 50, 10, 6], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(6, 10), pondN: 1.5 }),
  P('cenotes', 'Cenotes', 'Wild', 'Deep round pools in the jungle floor', [7, 20, 41], (c, x, z) => 14 + c.n(x, z) * 4 - sum(c.ponds, (p) => (1 - sstep(p[2] * 0.3, p[2] * 0.42, Math.hypot(x - p[0], z - p[1])))) * 9, { pondN: 3, pondR: [6, 10], trees: 1.2 }),
  P('savanna', 'Savanna', 'Gentle', 'Golden grass, lone trees and waterholes', [4, 4, 35, 19], (c, x, z) => 12.5 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(2, 9), pondN: 1.4, pondR: [4, 7], trees: 0.9 }),
  P('autumnvalley', 'Autumn valley', 'Gentle', 'Red, gold and orange woods round a lake', [2, 29, 31, 0], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(9, 13), trees: 1.4 }),
  P('heathmoor', 'Heath and moor', 'Gentle', 'Purple heather, bog pools and wind', [8, 25, 26, 15], (c, x, z) => 13 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), pondN: 3, pondR: [4, 6], trees: 0.4 }),
  P('threerivers', 'Three rivers', 'Water', 'Three streams running side by side', [0, 9, 1, 21], (c, x, z) => {
    let h = 14 + c.n(x, z) * 3;
    for (let k = 0; k < 3; k++) { const zc = D * (0.2 + 0.3 * k) + Math.sin(x / W * 6.28 * 1.1 + k * 2 + c.ph) * D * 0.06; h -= (1 - sstep(1.2, 3.5, Math.abs(z - zc))) * 7.5; }
    return h;
  }, { springs: 2, villages: 1.2 }),
  P('peninsula', 'Peninsula', 'Water', 'A long tongue of land into the sea', [0, 3, 21, 18], (c, x, z) => {
    const across = Math.abs(z - D / 2 - Math.sin(x / W * 4 + c.ph) * D * 0.08) / (D * 0.2), along = x / W;
    return 5 + c.n(x, z) * 3 + (1 - sstep(0.6, 1.1, across + along * 0.6)) * (12 + c.n(x, z) * 5);
  }, { sand: atollSand, villages: 1 }),
  P('bay', 'Sheltered bay', 'Water', 'A round bay behind a narrow mouth', [0, 18, 3, 13], (c, x, z) => {
    const r = Math.hypot(x - W / 2, z - D * 0.55) / (Math.min(W, D) * 0.32), mouth = (1 - sstep(0.05, 0.12, Math.abs(x / W - 0.5))) * sstep(0.85, 1, z / D);
    return 16 + c.n(x, z) * 5 - (1 - sstep(0.8, 1.05, r)) * 12 - mouth * 12;
  }, { villages: 1.2 }),
  P('mangrovemaze', 'Mangrove maze', 'Water', 'Countless little islands of roots', [13, 13, 28, 18], (c, x, z) => 8.5 + c.n(x, z) * 3 + sstep(0.48, 0.58, c.nn(x, z, 5, 17)) * 4, { trees: 1.6, villages: 0.5 }),
  P('jungleisle', 'Jungle island', 'Water', 'A smoking peak wrapped in jungle', [7, 20, 18], (c, x, z) => {
    const r = Math.hypot(x - W / 2, z - D / 2) / c.S;
    return 5 + c.n(x, z) * 3 + Math.max(0, 15 - r * 0.6) + Math.max(0, 14 - r * 1.1) - Math.max(0, 3.5 - r) * 3;
  }, { cones: 'center', sand: (c, x, z, h) => h < c.WL + 2, trees: 1.3, villages: 0.6 }),
  P('mushroomisle', 'Mushroom isle', 'Water', 'A violet island of giant caps', [16, 16, 34], (c, x, z) => 5 + c.n(x, z) * 3 + gauss(x, z, W / 2, D / 2, Math.min(W, D) * 0.3) * 14, { sand: (c, x, z, h) => h < c.WL + 2, trees: 1.3, villages: 0.4 }),
  P('mountainlakes', 'Mountain lakes', 'Rugged', 'Tarns strung between rocky ridges', [10, 17, 5, 1], (c, x, z) => { const rg = c.ridge(x, z, 12); return quant(12 + c.n(x, z) * 4 + rg * rg * 16 + c.hp(c, x, z), 2); }, { hp: hillsAndPonds(0, 12), pondN: 4, pondR: [3, 6], stoneAbove: 23, snowline: 28 }),
  P('basin', 'Great basin', 'Rugged', 'A salt lake in a wide dry bowl', [38, 12, 19, 51], (c, x, z) => {
    const r = Math.hypot((x - W / 2) / W, (z - D / 2) / D) * 2;
    return 8 + c.n(x, z) * 2 + sstep(0.15, 1, r) * 15 + c.nn(x, z, 10, 4) * 3 * r;
  }, { biomeAt: (c, x, z) => { const r = Math.hypot((x - W / 2) / W, (z - D / 2) / D) * 2 + (c.n(x, z) - 0.5) * 0.2; return r < 0.35 ? 38 : r < 0.7 ? 19 : 51; }, villages: 0.5 }),
  P('taigalakes', 'Taiga lakes', 'Wild', 'Dark spruce around cold blue lakes', [10, 10, 5, 50], (c, x, z) => 13 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(5, 9), pondN: 4, pondR: [4, 8], trees: 1.2 }),
  P('hotsprings', 'Hot springs', 'Wild', 'Steaming pools in the snow', [26, 5, 23], (c, x, z) => 13 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(5, 9), pondN: 3, pondR: [4, 6], springs: 4, pools: (c, x, z, h) => (c.nn(x, z, 6, 91) > 0.8 && h < 14 ? 1 : 0), villages: 0.5 }),
  P('craters', 'Crater field', 'Wild', 'Plains pocked by old impacts', [0, 22, 19, 4], (c, x, z) => 13 + c.n(x, z) * 3 + sum(c.pillars, (p) => { const d = Math.hypot(x - p[0], z - p[1]) / (p[2] * 2.2); return d < 1.3 ? (d < 1 ? -(1 - d * d) * p[3] * 0.4 : (1.3 - d) * 6) : 0; }), { trees: 0.6 }),
  P('cactusflats', 'Cactus flats', 'Rugged', 'Cacti and wildflowers on hot sand', [52, 52, 52, 52, 11], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 8), pondN: 0.5, villages: 0.4 }),
  P('saguaro', 'Saguaro hills', 'Rugged', 'Tall cacti on rust-red slopes', [53, 53, 51, 12], (c, x, z) => 12 + c.n(x, z) * 9 + c.hp(c, x, z), { hp: hillsAndPonds(8, 9), pondN: 0.6, villages: 0.5 }),
  P('ferngully', 'Fern gully', 'Wild', 'A green ravine full of ferns and falls', [54, 54, 41], (c, x, z) => { const dist = Math.abs(z - meander(c, x, 0.2)); return 8 + sstep(1.5, 9, dist) * 12 + c.n(x, z) * 3; }, { springs: 2, trees: 1.2 }),
  P('rosegarden', 'Rose garden', 'Gentle', 'Red roses, hedges and ponds', [55, 55, 0, 3], (c, x, z) => 12.5 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(2, 8), pondN: 2, pondR: [3, 6], villages: 1.2 }),
  P('stripes', 'Biome stripes', 'Special', 'Bands of every biome side by side', [0], (c, x, z) => 12.5 + c.n(x, z) * 5, { biomeAt: (c, x, z) => (((x + (c.n(x, z) - 0.5) * 6) / Math.max(4, W / 12)) | 0) * 5 % BIO.length }),
  P('rings', 'Biome rings', 'Special', 'Biomes in rings around a central pond', [0], (c, x, z) => 13 + c.n(x, z) * 3 - gauss(x, z, W / 2, D / 2, 6 * c.S) * 6, { biomeAt: (c, x, z) => (((Math.hypot(x - W / 2, z - D / 2) / Math.max(4, Math.min(W, D) / 14)) | 0) * 7 + 3) % BIO.length }),
  P('checker', 'Biome checkerboard', 'Special', 'Every biome in its own square', [0], (c, x, z) => 12.5 + c.n(x, z) * 5, { biomeAt: (c, x, z) => (((x >> 3) * 7 + (z >> 3) * 13) % BIO.length) }),
  P('spiral', 'Spiral island', 'Special', 'A ridge winding round a central lake', [0, 3, 9, 21], (c, x, z) => {
    const dx = x - W / 2, dz = z - D / 2, r = Math.hypot(dx, dz) / c.S, a = (Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2);
    const d = Math.abs((((r / 7 - a) % 1) + 1) % 1 - 0.5);
    return 6 + (1 - sstep(0.12, 0.3, d)) * 12 * sstep(3, 8, r) + c.n(x, z) * 2;
  }, { sand: atollSand }),
  // ---------------------------------------------------------------- fourth batch: worlds made for the boats, the falling leaves and the blossom
  P('fishcoves', 'Fishing coves', 'Water', 'Hamlets round sheltered coves full of fish', [0, 37, 18, 9], (c, x, z) => 2 + (z / D) * 15 + c.n(x, z) * 6 + c.nn(x, z, 9, 31) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(6, 12), pondN: 3, pondR: [4, 7], villages: 1.7, trees: 0.9 }),
  P('autumnhollow', 'Autumn hollows', 'Gentle', 'Maple and aspen round still pools, leaves on the wind', [29, 31, 2, 29], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(8, 12), pondN: 3, trees: 1.5, villages: 1.1 }),
  P('blossomlakes', 'Blossom lakes', 'Water', 'Cherry and wisteria around lily lakes', [36, 45, 3, 36], (c, x, z) => 11.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(5, 12), pondN: 4, pondR: [5, 9], trees: 1.3, villages: 1.2 }),
  P('bluebells', 'Bluebell woods', 'Gentle', 'A carpet of blue under the spring trees', [56, 56, 9, 0], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 1.3, villages: 1 }),
  P('tulips', 'Tulip polders', 'Water', 'Stripes of tulips between canals', [57, 57, 0, 46], (c, x, z) => 11.2 + Math.max(0, Math.sin(x * 0.55) * 1.4) + c.n(x, z) * 0.8 - (Math.abs(Math.sin(x * 0.275)) < 0.12 ? 2.2 : 0), { trees: 0.3, villages: 1.4, wl: 10.6 }),
  P('jacaranda', 'Jacaranda hills', 'Gentle', 'Purple-blossomed trees over warm hills', [58, 58, 30, 0], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(6, 11), trees: 1.1, villages: 1.1 }),
  P('ginkgo', 'Ginkgo temple hills', 'Gentle', 'Golden fan-leaved groves on terraced slopes', [59, 59, 36, 29], (c, x, z) => Math.round((12 + c.n(x, z) * 9 + c.hp(c, x, z)) / 1.6) * 1.6, { hp: hillsAndPonds(6, 12), trees: 1.2, villages: 1.2 }),
  P('larch', 'Larch valley', 'Wild', 'Golden-needled larches above a cold lake', [60, 60, 1, 10], (c, x, z) => 12 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(7, 12), pondN: 2, pondR: [5, 8], trees: 1.3, villages: 0.8 }),
  P('poppies', 'Poppy downs', 'Gentle', 'Red poppies rolling over chalky hills', [61, 61, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 0.4, tufts: 1.4, villages: 1.2 }),
  P('snowplum', 'Plum blossom in snow', 'Wild', 'White and pink blossom over a snowy hillside', [62, 62, 26, 23], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 1.2, villages: 0.8 }),
  P('lotus', 'Lotus ponds', 'Water', 'Pink lotus among many still ponds', [63, 63, 0, 6], (c, x, z) => 12 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), pondN: 5, pondR: [3, 6], trees: 0.6, villages: 1 }),
  P('snowbirch', 'Snowy birchwood', 'Wild', 'Pale birches standing in deep snow', [64, 64, 26, 23], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 1.3, villages: 1.1 }),
  P('lilacs', 'Lilac hills', 'Gentle', 'Lilac bushes in bloom over soft hills', [65, 65, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(6, 10), trees: 1.1, villages: 1.1 }),
  P('daffodils', 'Daffodil dales', 'Gentle', 'Yellow daffodils along a winding stream', [66, 66, 3, 0], (c, x, z) => 9 + sstep(1.5, 6, Math.abs(z - meander(c, x, 0.2))) * 4 + c.n(x, z) * 4, { trees: 0.6, villages: 1.2 }),
  P('mosshollow', 'Moss hollow', 'Wild', 'Deep green woods thick with mushrooms', [67, 67, 1, 54], (c, x, z) => 12 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(5, 8), trees: 1.4, villages: 0.5 }),
  P('hydrangeas', 'Hydrangea terraces', 'Gentle', 'Blue and pink hydrangeas on stepped hillsides', [68, 68, 0, 65], (c, x, z) => Math.round((12 + c.n(x, z) * 8 + c.hp(c, x, z)) / 1.5) * 1.5, { hp: hillsAndPonds(5, 10), trees: 2.2, villages: 1.2 }),
  P('willowriver', 'Willow river', 'Water', 'Weeping willows along a slow, wide river', [69, 69, 0, 6], (c, x, z) => 8.5 + sstep(2.5, 8, Math.abs(z - meander(c, x, 0.18))) * 4.5 + c.n(x, z) * 3, { trees: 1.1, villages: 1.2 }),
  P('silverfir', 'Silver fir peaks', 'Rugged', 'Blue-grey firs climbing steep mountainsides', [70, 70, 10, 5], (c, x, z) => { const rg = c.ridge(x, z, 12); return 11.5 + c.n(x, z) * 4 + rg * rg * 20 - gauss(x, z, c.ponds[0][0], c.ponds[0][1], 8 * c.S) * 8; }, { byHeight: [[18, 70], [99, 10]], snowline: 28, trees: 1.4, villages: 0.6 }),
  P('datepalms', 'Date palm springs', 'Water', 'A ring of date palms round a spring-fed pool in the dunes', [71, 71, 11, 47], (c, x, z) => 13 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), pondN: 1, pondR: [6, 9], trees: 0.8, villages: 0.8 }),
  P('vineyard', 'Vineyard slopes', 'Gentle', 'Rows of vines on sunny terraced slopes', [72, 72, 30, 0], (c, x, z) => Math.round((12 + c.n(x, z) * 9 + c.hp(c, x, z)) / 1.6) * 1.6, { hp: hillsAndPonds(5, 10), trees: 1.6, villages: 1.3 }),
  P('pinkbay', 'Pink sand bay', 'Water', 'A round bay of rosy sand and leaning palms', [73, 73, 18, 0], (c, x, z) => {
    const r = Math.hypot(x - W / 2, z - D * 0.55) / (Math.min(W, D) * 0.34), mouth = (1 - sstep(0.06, 0.14, Math.abs(x / W - 0.5))) * sstep(0.85, 1, z / D);
    return 15 + c.n(x, z) * 4 - (1 - sstep(0.8, 1.05, r)) * 11 - mouth * 11;
  }, { sand: (c, x, z, h) => h < c.WL + 3, villages: 1 }),
  P('prairie', 'Golden prairie', 'Gentle', 'Waving golden grass under a big sky', [74, 74, 19, 32], (c, x, z) => 12 + c.n(x, z) * 3.5 + c.hp(c, x, z), { hp: hillsAndPonds(2, 5), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1 }),
  P('redbud', 'Redbud woods', 'Wild', 'Magenta blossom over a winding brook', [75, 75, 1, 0], (c, x, z) => 7.5 + sstep(1.5, 6, Math.abs(z - meander(c, x, 0.2))) * 5.5 + c.n(x, z) * 5, { trees: 1.2, villages: 0.9 }),
  P('bonsai', 'Bonsai crags', 'Rugged', 'Little gnarled pines atop mossy rock towers', [76, 76, 76, 1], (c, x, z) => 13 + c.n(x, z) * 3 + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.7, p[2] * 1.2, Math.hypot(x - p[0], z - p[1]))) * p[3]), { trees: 1.1, villages: 0.7 }),
  P('frostmeadow', 'Frost meadow', 'Wild', 'Blue frost-flowers on a pale, quiet meadow', [77, 77, 5, 26], (c, x, z) => 12 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), pondN: 2, pondR: [3, 5], trees: 0.6, villages: 0.9 }),
  P('orangegrove', 'Orange groves', 'Gentle', 'Rows of fruiting orange trees on warm slopes', [78, 78, 21, 30], (c, x, z) => 12 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 1.4, villages: 1.3 }),
  P('heather', 'Heather highlands', 'Wild', 'Purple heather over high, rolling moorland', [79, 79, 25, 8], (c, x, z) => { const rg = c.ridge(x, z, 14); return 12 + c.n(x, z) * 5 + rg * rg * 10; }, { trees: 0.3, villages: 0.7 }),
  P('teagardens', 'Tea terraces', 'Gentle', 'Neat rows of tea bushes stepping down a misty hill', [80, 80, 46, 0], (c, x, z) => quant(11 + (1 - z / D) * 11 + c.n(x, z) * 5, 1.5), { trees: 1.8, villages: 1.3 }),
  P('peatbog', 'Peat bog', 'Wild', 'Dark pools, cotton-grass and old dead trees', [81, 81, 6, 25], (c, x, z) => 8.8 + c.n(x, z) * 3.2 + c.nn(x, z, 5, 9) * 1.8, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 3, trees: 0.6, villages: 0.4 }),
  P('eucalyptus', 'Eucalyptus woods', 'Wild', 'Tall pale gums over dry, golden ground', [82, 82, 4, 27], (c, x, z) => 12 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), pondN: 1, pondR: [3, 5], trees: 1.2, villages: 0.8 }),
  P('clover', 'Clover hills', 'Gentle', 'Round green hills thick with clover', [83, 83, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 9 + c.hp(c, x, z), { hp: hillsAndPonds(5, 9), trees: 0.4, villages: 1.2 }),
  P('cranberry', 'Cranberry bogs', 'Water', 'Crimson flooded fields between low dikes', [84, 84, 6, 0], (c, x, z) => (x < W * 0.28 ? 12 + c.n(x, z) * 0.8 : 9.6 + c.n(x, z) * 1.6 + (Math.abs(((x + 2) % 9) - 4.5) < 0.8 || Math.abs(((z + 2) % 9) - 4.5) < 0.8 ? 1.6 : 0)), { sand: (c, x, z, h) => h < c.WL - 1, villages: 1 }),   // the growers live on a dry bank along one side
  P('juniper', 'Juniper hills', 'Rugged', 'Dark junipers dotting dry, rocky hills', [85, 85, 27, 4], (c, x, z) => { const rg = c.ridge(x, z, 12); return 12 + c.n(x, z) * 6 + rg * rg * 12; }, { stoneAbove: 24, trees: 1, villages: 0.8 }),
  P('chalkcliffs', 'Clifftop downs', 'Water', 'Grassy downs ending in steep sea cliffs', [86, 86, 0, 32], (c, x, z) => z / D > 0.72 ? 5 + c.n(x, z) * 2 : 17 + c.n(x, z) * 5 - (z / D) * 4, { stoneAbove: 30, villages: 1.1 }),
  P('monsoon', 'Monsoon forest', 'Wild', 'Dripping green canopy over swollen streams', [87, 87, 7, 20], (c, x, z) => 7.5 + sstep(1.5, 5, Math.abs(z - meander(c, x, 0.25))) * 5.5 + c.n(x, z) * 6, { trees: 1.4, villages: 0.6 }),
  P('rhodo', 'Rhododendron slopes', 'Wild', 'Magenta blooms smothering steep, misty slopes', [88, 88, 88, 1], (c, x, z) => { const rg = c.ridge(x, z, 13); return 12 + c.n(x, z) * 5 + rg * rg * 16; }, { trees: 2.2, villages: 0.6 }),
  P('wheat', 'Wheatlands', 'Gentle', 'Golden wheat, poppies and cornflowers under a wide sky', [89, 89, 0, 19], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1.4 }),
  P('plums', 'Plum orchards', 'Gentle', 'Purple-leaved plum trees in pale blossom', [90, 90, 21, 0], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 1.3, villages: 1.2 }),
  P('thriftisle', 'Thrift isle', 'Water', 'A green island fringed with pink sea-thrift', [91, 91, 91, 0], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D / 2) / c.S; return 5 + c.n(x, z) * 1.5 + Math.min(9, Math.max(0, 16 - r * 0.42)); }, { sand: (c, x, z, h) => h < c.WL + 1.5, villages: 1 }),   // a flat green top for a village
  P('oaksavanna', 'Oak savanna', 'Gentle', 'Broad lone oaks over sweeping golden grass', [92, 92, 4, 0], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(3, 7), pondN: 1, pondR: [3, 5], trees: 0.5, villages: 1 }),
  P('lupins', 'Lupin valley', 'Gentle', 'Spires of lupins down to a glacier-blue river', [93, 93, 0, 10], (c, x, z) => 8 + sstep(2, 9, Math.abs(z - meander(c, x, 0.16))) * 7 + c.n(x, z) * 4, { trees: 0.6, villages: 1.1 }),
  P('marram', 'Marram dunes', 'Water', 'Grassy sand dunes rolling down to the sea', [94, 94, 94, 0], (c, x, z) => 6 + (z / D) * 10 + c.nn(x, z, 6, 11) * 4 + c.n(x, z) * 2, { sand: (c, x, z, h) => h < c.WL + 2, villages: 0.8 }),
  P('arcticbloom', 'Arctic bloom', 'Wild', 'Bright tundra flowers in the short northern summer', [95, 95, 5, 48], (c, x, z) => 12 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), pondN: 3, pondR: [2, 4], trees: 0.3, villages: 0.6 }),
  P('lilylakes', 'Lily lakes', 'Water', 'A meadow of little lakes, lily pads and willows', [96, 96, 69, 0], (c, x, z) => 12 + c.n(x, z) * 3 + c.hp(c, x, z), { hp: hillsAndPonds(3, 5), pondN: 8, pondR: [3, 6], trees: 0.8, villages: 1 }),
  P('bramble', 'Bramble thicket', 'Wild', 'Dense blackberry tangles and hidden clearings', [97, 97, 1, 0], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), trees: 1.6, villages: 0.6 }),
  P('lochs', 'Highland lochs', 'Rugged', 'Long dark lochs between heathered ridges', [79, 25, 79, 10], (c, x, z) => { const rg = c.ridge(x, z, 10); return 7 + c.n(x, z) * 4 + rg * rg * 22; }, { trees: 0.4, villages: 0.7 }),
  P('blossomterraces', 'Blossom terraces', 'Gentle', 'Cherry trees in bloom on stepped green hills', [36, 36, 0, 3], (c, x, z) => Math.round((12 + c.n(x, z) * 9 + c.hp(c, x, z)) / 1.5) * 1.5, { hp: hillsAndPonds(5, 10), trees: 1.4, villages: 1.2 }),
  P('ringlake', 'Ring lake', 'Water', 'A round lake circling a wooded island', [9, 0, 32, 9], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D / 2) / (Math.min(W, D) * 0.5); return 13 + c.n(x, z) * 3 - (1 - sstep(0.07, 0.15, Math.abs(r - 0.48))) * 7; }, { villages: 1.1 }),
  P('stepfalls', 'Stepped falls', 'Rugged', 'Mossy ledges with springs spilling down them', [67, 1, 0], (c, x, z) => quant(7 + (1 - x / W) * 18 + c.n(x, z) * 3, 3), { springs: 4, trees: 1.2, villages: 0.8 }),
  P('villageisle', 'Village isle', 'Water', 'A snug island of villagers out on the open sea', [0, 32, 18], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D / 2) / c.S; return 6 + c.n(x, z) * 3 + Math.max(0, 12 - r * 0.38); }, { sand: (c, x, z, h) => h < c.WL + 1.5, villages: 2 }),
  P('canyonlake', 'Canyon lake', 'Rugged', 'Red cliffs around a deep blue lake', [51, 51, 27], (c, x, z) => 21 + c.n(x, z) * 4 - gauss(x, z, W / 2, D / 2, Math.min(W, D) * 0.28) * 16, { stoneAbove: 18, trees: 0.4, villages: 0.6 }),
  P('flamingoflats', 'Flamingo flats', 'Water', 'A wide, shallow salt lagoon where flamingos wade', [98, 98, 38, 0], (c, x, z) => 9.2 + c.n(x, z) * 2.2 + Math.max(0, (Math.abs(x - W / 2) / W - 0.3)) * 30, { sand: (c, x, z, h) => h < c.WL + 1, villages: 0.8 }),
  P('copperbeech', 'Copper beech woods', 'Wild', 'Deep red-leaved beeches over a mossy floor', [99, 99, 1, 0], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 1.4, villages: 0.8 }),
  P('mintdowns', 'Mint downs', 'Gentle', 'Soft pale-green downs under a wide sky', [100, 100, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 0.4, villages: 1.2 }),
  P('seastacks', 'Sea stacks', 'Rugged', 'Tall rock stacks rising from a green-edged sea', [91, 91, 25], (c, x, z) => (z / D < 0.4 ? 13 + c.n(x, z) * 3 : 6 + c.n(x, z) * 2 + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.6, p[2], Math.hypot(x - p[0], z - p[1]))) * p[3] * 1.2)), { stoneAbove: 14, villages: 0.8 }),
  P('persimmon', 'Persimmon orchard', 'Gentle', 'Orange fruit glowing on terraced orchard slopes', [101, 101, 21, 0], (c, x, z) => Math.round((12 + c.n(x, z) * 8 + c.hp(c, x, z)) / 1.5) * 1.5, { hp: hillsAndPonds(5, 10), trees: 1.4, villages: 1.2 }),
  P('strawberries', 'Strawberry meadow', 'Gentle', 'Wild strawberries red among the grass', [102, 102, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(3, 7), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1.2 }),
  P('gentian', 'Gentian alps', 'Rugged', 'Blue gentians on high meadows below the peaks', [103, 103, 17, 10], (c, x, z) => { const rg = c.ridge(x, z, 13); return quant(13 + c.n(x, z) * 4 + rg * rg * 18, 1.5); }, { snowline: 29, trees: 0.6, villages: 0.8 }),
  P('pineisles', 'Pine isles', 'Water', 'Dark pines crowding little rocky islands', [10, 10, 1], (c, x, z) => Math.min(4.5 + c.n(x, z) * 3.5 + sum(c.isles, (p) => gauss(x, z, p[0], p[1], p[2]) * (8 + p[2] * 0.5)), 17 + c.n(x, z) * 2), { sand: (c, x, z, h) => h < c.WL + 1, trees: 1.5, villages: 0.8 }),
  P('saffron', 'Saffron fields', 'Gentle', 'Rolling fields purple with autumn crocus', [104, 104, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1.2 }),
  P('palmcove', 'Palm cove', 'Water', 'A crescent of palm-lined sand round a turquoise bay', [105, 105, 18, 37], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D * 0.95) / Math.min(W, D); return 6.5 + c.n(x, z) * 2.5 + sstep(0.32, 0.62, r) * 9 + c.n(x * 2, z * 2) * 1.5; }, { sand: (c, x, z, h) => h < c.WL + 2, trees: 1.2, villages: 1 }),
  P('foxgloves', 'Foxglove glade', 'Wild', 'Tall pink foxgloves in the clearings of an old wood', [106, 106, 1, 0], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 1.3, villages: 0.8 }),
  P('rowan', 'Rowan highlands', 'Rugged', 'Red-berried rowans on windswept moorland hills', [107, 107, 25, 17], (c, x, z) => { const rg = c.ridge(x, z, 12); return 13 + c.n(x, z) * 5 + rg * rg * 12; }, { snowline: 30, trees: 1, villages: 0.8 }),
  P('cotton', 'Cotton fields', 'Gentle', 'Soft white bolls across warm, wide fields', [108, 108, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1.3 }),
  P('autumnisles', 'Autumn isles', 'Water', 'Islands ablaze with orange and red leaves', [109, 109, 29, 2], (c, x, z) => Math.min(4.5 + c.n(x, z) * 3.5 + sum(c.isles, (p) => gauss(x, z, p[0], p[1], p[2]) * (8 + p[2] * 0.5)), 17 + c.n(x, z) * 2), { sand: (c, x, z, h) => h < c.WL + 1, trees: 1.4, villages: 0.8 }),
  P('thistle', 'Thistle downs', 'Gentle', 'Purple thistles nodding on rolling downs', [110, 110, 25, 79], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 0.4, villages: 1 }),
  P('tors', 'Granite tors', 'Rugged', 'Grey rock tors crowning open moorland', [111, 111, 25, 8], (c, x, z) => 12 + c.n(x, z) * 5 + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.4, p[2] * 0.9, Math.hypot(x - p[0], z - p[1]))) * p[3] * 0.55), { stoneAbove: 17, trees: 0.5, villages: 0.8 }),
  P('irises', 'Iris banks', 'Water', 'Blue irises crowding the banks of a winding stream', [112, 112, 0, 63], (c, x, z) => 8 + sstep(1.5, 6, Math.abs(z - meander(c, x, 0.2))) * 5 + c.n(x, z) * 3, { trees: 0.8, villages: 1.2 }),
  P('magnolia', 'Magnolia hills', 'Gentle', 'Pale magnolia blossom over soft green hills', [113, 113, 3, 0], (c, x, z) => 12.5 + c.n(x, z) * 8 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 1.1, villages: 1.1 }),
  P('chestnut', 'Chestnut woods', 'Wild', 'Old sweet chestnuts, bronze-leaved, over a mossy floor', [114, 114, 29, 1], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 9), trees: 1.4, villages: 0.8 }),
  P('snowdrops', 'Snowdrop vale', 'Gentle', 'A quiet valley white with snowdrops under dark firs', [115, 115, 64, 77], (c, x, z) => 11 + c.n(x, z) * 4 + Math.abs(x - W / 2) / W * 22 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), trees: 0.8, villages: 1 }),
  P('ramsons', 'Ramsons wood', 'Wild', 'A beechwood floor carpeted white with wild garlic', [116, 116, 56, 1], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), trees: 1.4, villages: 0.8 }),
  P('poplars', 'Poplar lanes', 'Gentle', 'Rows of tall poplars between flat, sunny fields', [117, 117, 0, 32], (c, x, z) => 12 + c.n(x, z) * 2.5 + c.hp(c, x, z), { hp: hillsAndPonds(2, 4), pondN: 1, pondR: [3, 4], trees: 1, villages: 1.4 }),
  P('oxbow', 'Oxbow lakes', 'Water', 'Crescent lakes left behind by a wandering river', [118, 118, 0, 63], (c, x, z) => { const r = Math.abs(z - meander(c, x, 0.2)), o1 = Math.abs(Math.hypot(x - W * 0.3, z - D * 0.22) - Math.min(W, D) * 0.13), o2 = Math.abs(Math.hypot(x - W * 0.7, z - D * 0.8) - Math.min(W, D) * 0.12); return 8 + sstep(1.5, 5.5, Math.min(r, o1 * 1.3 + (z > D * 0.22 ? 4 : 0), o2 * 1.3 + (z < D * 0.8 ? 4 : 0))) * 5 + c.n(x, z) * 2.5; }, { trees: 0.9, villages: 1.1 }),
  P('buttercups', 'Buttercup meadow', 'Gentle', 'Meadows glowing yellow with buttercups', [119, 119, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(3, 7), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1.2 }),
  P('cloudberry', 'Cloudberry bog', 'Wild', 'Amber cloudberries over a cold northern bog', [120, 120, 48, 81], (c, x, z) => 8.8 + c.n(x, z) * 4 + c.nn(x, z, 5, 9) * 2, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 3, trees: 0.5, villages: 0.8 }),
  P('sagebrush', 'Sagebrush steppe', 'Wild', 'Silver-grey sage rolling away to dry buttes', [121, 121, 19, 11], (c, x, z) => 12 + c.n(x, z) * 4 + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.7, p[2] * 1.1, Math.hypot(x - p[0], z - p[1]))) * p[3] * 0.6), { stoneAbove: 17, trees: 0.5, villages: 0.7 }),
  P('cypress', 'Cypress hills', 'Gentle', 'Dark cypress spires on golden rolling hills', [122, 122, 30, 0], (c, x, z) => 12.5 + c.n(x, z) * 9 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 0.8, villages: 1.2 }),
  P('fernisle', 'Fern isle', 'Water', 'A lush green island thick with ferns in a calm sea', [123, 123, 54, 0], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D / 2) / c.S; return 6 + c.n(x, z) * 3 + Math.max(0, 13 - r * 0.36); }, { sand: (c, x, z, h) => h < c.WL + 1.5, trees: 1.2, villages: 1.2 }),
  P('pampas', 'Pampas', 'Wild', 'Feathery pampas plumes over endless rolling grass', [124, 124, 74, 4], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(3, 6), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1 }),
  P('wattle', 'Golden wattle', 'Gentle', 'Bright yellow wattle blooming among gum trees', [125, 125, 82, 0], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), trees: 1.1, villages: 1 }),
  P('aldercarr', 'Alder carr', 'Water', 'A wet wood of alders standing in still, shallow pools', [126, 126, 6, 0], (c, x, z) => 9 + c.n(x, z) * 3.2 + c.nn(x, z, 6, 11) * 1.8, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 2.5, trees: 1.4, villages: 0.8 }),
  P('drowned', 'Drowned forest', 'Water', 'Silver dead trunks standing in a flooded valley', [127, 127, 28, 0], (c, x, z) => { const v = Math.abs(z - meander(c, x, 0.15)) / D; return 7.5 + c.n(x, z) * 2.5 + sstep(0.12, 0.42, v) * 10 + c.n(x * 1.7, z * 1.7) * 1.5; }, { trees: 1.6, wetTrees: true, villages: 1.6 }),
  P('stones', 'Standing stones', 'Wild', 'A ring of ancient standing stones on an open moor', [128, 128, 25, 79], (c, x, z) => { const cx0 = W * 0.3, cz0 = D * 0.32, dx = x - cx0, dz = z - cz0, r = Math.hypot(dx, dz), R = Math.min(W, D) * 0.13, a = Math.atan2(dz, dx), k = Math.round(a / (6.283 / 11)) * (6.283 / 11), px = cx0 + Math.cos(k) * R, pz = cz0 + Math.sin(k) * R, stone = Math.hypot(x - px, z - pz) < 0.9 ? 6 : 0, mid = r < 1.2 ? 2.5 : 0; return 13 + c.n(x, z) * 2.5 * sstep(R * 0.6, R * 1.6, r) + stone + mid + c.hp(c, x, z) * sstep(R, R * 2, r); }, { hp: hillsAndPonds(3, 6), stoneAbove: 15.7, trees: 0.3, villages: 0.8 }),
  P('frozenfalls', 'Frozen falls', 'Rugged', 'Icy ledges and frozen pools under snowy firs', [129, 129, 26, 23], (c, x, z) => quant(10.5 + (1 - x / W) * 16 + c.n(x, z) * 3, 3), { freeze: true, springs: 3, trees: 0.9, villages: 0.6 }),
  P('lavenderisle', 'Lavender isle', 'Water', 'A low island purple with lavender in a blue sea', [130, 130, 15, 0], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D / 2) / c.S; return 6 + c.n(x, z) * 3 + Math.max(0, 11 - r * 0.34); }, { sand: (c, x, z, h) => h < c.WL + 1.5, trees: 0.5, villages: 1.2 }),
  P('chalkstream', 'Chalk stream', 'Water', 'A gin-clear stream winding between pale chalk banks', [131, 131, 86, 0], (c, x, z) => 8 + sstep(1.2, 5, Math.abs(z - meander(c, x, 0.16))) * 5 + c.n(x, z) * 2.5, { trees: 0.8, villages: 1.2 }),
  P('dunelagoons', 'Dune lagoons', 'Water', 'White sand dunes with clear blue lagoons pooled between them', [132, 132, 94, 0], (c, x, z) => 7.6 + Math.abs(Math.sin((x * 0.7 + z * 0.45) / 5 + c.nn(x, z, 20, 3) * 4)) * 7 + c.n(x, z) * 2.5, { sand: (c, x, z, h) => true, villages: 0.8 }),
  P('twinisles', 'Twin isles', 'Water', 'Two palm-fringed islands joined by a sandbar', [133, 133, 18, 0], (c, x, z) => { const a = Math.hypot(x - W * 0.3, z - D * 0.45) / c.S, b = Math.hypot(x - W * 0.7, z - D * 0.55) / c.S, bar = Math.abs((z - D * 0.45) - (x - W * 0.3) * (D * 0.1) / (W * 0.4)) < 2 && x > W * 0.3 && x < W * 0.7 ? 4.8 : 0; return 5.5 + c.n(x, z) * 2.5 + Math.max(0, 11.5 - a * 0.45, 10.5 - b * 0.45, bar); }, { sand: (c, x, z, h) => h < c.WL + 1.5, trees: 0.9, villages: 2 }),
  P('cherryriver', 'Cherry river', 'Water', 'Pink cherry trees leaning over a slow green river', [134, 134, 36, 0], (c, x, z) => 8.5 + sstep(2, 7, Math.abs(z - meander(c, x, 0.17))) * 4.5 + c.n(x, z) * 3, { trees: 1.1, villages: 1.2 }),
  P('boulders', 'Mossy boulders', 'Wild', 'An old green wood strewn with great mossy rocks', [135, 135, 67, 1], (c, x, z) => 12.5 + c.n(x, z) * 4 + c.hp(c, x, z) + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.3, p[2] * 0.5, Math.hypot(x - p[0], z - p[1]))) * 4.5), { hp: hillsAndPonds(3, 7), stoneAbove: 17.5, trees: 1.3, villages: 0.8 }),
  P('bambooriver', 'Bamboo river', 'Water', 'Tall green bamboo crowding a slow, winding river', [136, 136, 14, 0], (c, x, z) => 8.5 + sstep(2, 7, Math.abs(z - meander(c, x, 0.2))) * 5 + c.n(x, z) * 3, { trees: 1.2, villages: 1.1 }),
  P('maplecanyon', 'Maple canyon', 'Rugged', 'Scarlet maples clinging to the walls of a river canyon', [137, 137, 51, 29], (c, x, z) => { const dist = Math.abs(z - meander(c, x)); return quant(7.5 + sstep(2.5, 10, dist) * 11 + c.n(x, z) * 3, 2) + sstep(10, 22, dist) * 2; }, { stoneAbove: 19, trees: 1, villages: 0.8 }),
  P('shellbeach', 'Shell beach', 'Water', 'A long pale beach scattered with pink shells', [138, 138, 37, 0], (c, x, z) => 5 + (1 - z / D) * 13 + c.n(x, z) * 2.5 + c.hp(c, x, z) * sstep(D * 0.4, D * 0.1, z), { hp: hillsAndPonds(3, 6), sand: (c, x, z, h) => h < c.WL + 2.5, trees: 0.6, villages: 1.2 }),
  P('larchlakes', 'Larch lakes', 'Water', 'Golden larches ringing a chain of cold blue lakes', [139, 139, 60, 9], (c, x, z) => 13.5 + c.n(x, z) * 5 + c.hp(c, x, z) - sum(c.hills, (p) => gauss(x, z, p[0], p[1], p[2] * 0.6)) * 7, { hp: hillsAndPonds(5, 9), pondN: 4, pondR: [4, 7], trees: 1.1, villages: 0.9 }),
  P('orchids', 'Orchid jungle', 'Wild', 'A steaming jungle hung with pink orchids', [140, 140, 20, 7], (c, x, z) => 12.5 + c.n(x, z) * 7 + c.hp(c, x, z), { hp: hillsAndPonds(5, 9), pondN: 2, pondR: [3, 5], trees: 1.6, villages: 0.7 }),
  P('pinecliffs', 'Pine cliffs', 'Rugged', 'Tall pines on sheer headlands above a green sea', [141, 141, 39, 0], (c, x, z) => (z / D < 0.38 ? 5 + c.n(x, z) * 2 : quant(15 + c.n(x, z) * 5 + c.hp(c, x, z), 2)), { hp: hillsAndPonds(3, 7), stoneAbove: 30, trees: 1.1, villages: 0.9 }),
  P('rapeseed', 'Rapeseed fields', 'Gentle', 'Rolling fields of brilliant yellow rapeseed', [142, 142, 0, 89], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), pondN: 1, pondR: [3, 4], trees: 0.3, villages: 1.3 }),
  P('birchtarn', 'Birch tarn', 'Water', 'Pale birches round a dark, still upland lake', [143, 143, 9, 25], (c, x, z) => 14 + c.n(x, z) * 5 + c.hp(c, x, z) - gauss(x, z, W / 2, D / 2, Math.min(W, D) * 0.2) * 10, { hp: hillsAndPonds(4, 8), trees: 1.1, villages: 0.9 }),
  P('fireweed', 'Fireweed burn', 'Wild', 'Pink fireweed rising among charred trunks after a fire', [144, 144, 33, 0], (c, x, z) => 12.5 + c.n(x, z) * 6 + c.hp(c, x, z), { hp: hillsAndPonds(4, 8), trees: 1.2, villages: 0.8 }),
  P('saltcreeks', 'Salt creeks', 'Water', 'Winding tidal creeks threading through sea lavender', [145, 145, 6, 0], (c, x, z) => { const ch = Math.min(Math.abs(z - meander(c, x, 0.25)), Math.abs(x - W * 0.5 - Math.sin(z / D * 9 + c.ph) * W * 0.12) * 1.2); return 8.2 + sstep(0.8, 3.5, ch) * 2.4 + c.n(x, z) * 1.6; }, { sand: (c, x, z, h) => h < c.WL - 0.5, tufts: 3, villages: 1 }),
  P('tundrapools', 'Tundra pools', 'Wild', 'Countless little pools across a wide, flat tundra', [146, 146, 48, 25], (c, x, z) => 8.6 + c.n(x, z) * 3 + c.nn(x, z, 3.5, 13) * 1.8, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 2, trees: 0.2, villages: 0.7 }),
  P('gorse', 'Gorse hills', 'Gentle', 'Rounded hills blazing yellow with gorse', [147, 147, 8, 0], (c, x, z) => 12.5 + c.n(x, z) * 9 + c.hp(c, x, z), { hp: hillsAndPonds(5, 10), trees: 1.2, villages: 1 }),
  P('beaverponds', 'Beaver ponds', 'Water', 'A wooded valley stepped with beaver dams and still ponds', [148, 148, 1, 0], (c, x, z) => quant(6 + (x / W) * 10, 2.5) + sstep(2, 6, Math.abs(z - meander(c, x, 0.12))) * 5 + c.n(x, z) * 1.5, { trees: 1.3, villages: 0.8 }),
  P('hoodoos', 'Hoodoos', 'Rugged', 'A forest of orange rock spires in a dry amphitheatre', [149, 149, 12, 51], (c, x, z) => 12 + c.n(x, z) * 3 + sum(c.pillars, (p) => (1 - sstep(p[2] * 0.35, p[2] * 0.55, Math.hypot(x - p[0], z - p[1]))) * p[3] * 0.8), { pillarN: 3, trees: 0.3, villages: 0.7 }),
  P('birdcliffs', 'Bird cliffs', 'Rugged', 'Sheer sea cliffs loud with seabirds, seals on the rocks below', [150, 150, 91, 0], (c, x, z) => (z / D < 0.36 ? 4.5 + c.n(x, z) * 2 + (c.n(x * 2, z * 2) > 0.75 ? 4 : 0) : 20 + c.n(x, z) * 4 + c.hp(c, x, z) * 0.5), { hp: hillsAndPonds(3, 6), trees: 0.2, villages: 0.8 }),
  P('mistyglen', 'Misty glen', 'Wild', 'A narrow, mossy glen with a stream tumbling down it', [151, 151, 54, 41], (c, x, z) => { const d = Math.abs(z - meander(c, x, 0.1)); return quant(9 + (1 - x / W) * 9, 1.5) + sstep(1.5, 12, d) * 12 + c.n(x, z) * 2.5; }, { springs: 2, trees: 1.2, villages: 0.7 }),
  P('heronmarsh', 'Heron marsh', 'Water', 'Reedy shallows where herons stand and wait', [152, 152, 63, 0], (c, x, z) => 8.8 + c.n(x, z) * 3 + c.nn(x, z, 6, 17) * 1.6, { sand: (c, x, z, h) => h < c.WL - 1, tufts: 3, trees: 0.5, villages: 0.8 }),
  P('icebergs', 'Iceberg bay', 'Water', 'White icebergs drifting in a cold blue bay below snowy hills', [153, 153, 23, 5], (c, x, z) => (z / D < 0.55 ? 4 + c.n(x, z) * 2 + (c.nn(x, z, 4, 23) > 0.68 ? 8 : 0) : 12 + c.n(x, z) * 4 + c.hp(c, x, z) * 0.6), { hp: hillsAndPonds(3, 6), trees: 0.4, villages: 1.3 }),
  P('apricot', 'Apricot terraces', 'Gentle', 'Orange-fruited apricot trees on stepped hillsides', [154, 154, 21, 0], (c, x, z) => Math.round((12 + c.n(x, z) * 9 + c.hp(c, x, z)) / 1.5) * 1.5, { hp: hillsAndPonds(5, 10), trees: 1.3, villages: 1.1 }),
  P('dandelions', 'Dandelion fields', 'Gentle', 'Meadows bright with dandelions and drifting clocks', [155, 155, 0, 32], (c, x, z) => 12.5 + c.n(x, z) * 5 + c.hp(c, x, z), { hp: hillsAndPonds(3, 7), pondN: 1, pondR: [3, 5], trees: 0.3, villages: 1.2 }),
  P('ruins', 'Old ruins', 'Wild', 'Tumbledown stone walls of a long-gone town, grown over with grass', [156, 156, 0, 1], (c, x, z) => { const cx = x - W * 0.55, cz = z - D * 0.45, inTown = Math.abs(cx) < W * 0.22 && Math.abs(cz) < D * 0.2, gx = ((x % 7) + 7) % 7, gz = ((z % 9) + 9) % 9, wall = inTown && (gx < 1 || gz < 1) && c.n(x * 3, z * 3) > 0.38 ? 2.2 + c.n(x * 5, z * 5) * 2 : 0; return 12.5 + c.n(x, z) * 3 * (inTown ? 0.3 : 1) + c.hp(c, x, z) * (inTown ? 0 : 1) + wall; }, { hp: hillsAndPonds(3, 6), stoneAbove: 14.3, trees: 0.8, villages: 0.8 }),
  P('flowerislets', 'Flower islets', 'Water', 'Dozens of tiny islands, each a tuft of bright flowers', [157, 157, 61, 57], (c, x, z) => 4.5 + c.n(x, z) * 3 + (c.nn(x, z, 5, 29) > 0.6 ? 5 + c.nn(x, z, 5, 29) * 3 : 0), { sand: (c, x, z, h) => h < c.WL + 0.8, trees: 0.4, villages: 1.2 }),
  P('redisle', 'Lagoon isle', 'Water', 'A green island ringed with pale sand in a turquoise lagoon', [158, 158, 18, 0], (c, x, z) => { const r = Math.hypot(x - W / 2, z - D / 2) / c.S; return 6 + c.n(x, z) * 3 + Math.max(0, 12.5 - r * 0.36); }, { sand: (c, x, z, h) => h < c.WL + 1.8, trees: 1, villages: 1.2 }),
  P('riverfan', 'River fan', 'Water', 'A river spilling from the hills and splitting into many streams', [159, 159, 0, 63], (c, x, z) => { const t = z / D, spread = 0.5 + t * 3; let ch = 99; for (let k = -2; k <= 2; k++) ch = Math.min(ch, Math.abs(x - W / 2 - k * spread * W * 0.06 - Math.sin(z / D * 7 + k * 1.7 + c.ph) * W * 0.03 * t)); return 7 + (1 - t) * 9 + sstep(0.8, 2.6, ch) * 2.6 + c.n(x, z) * 1.4; }, { springs: 2, trees: 0.7, villages: 1 }),
  // ---------------------------------------------------------------- special
  P('random', 'Surprise me', 'Special', 'Any of the above, with mixed-up biomes', [0], null),
  P('flat', 'Flat sandbox', 'Special', 'Level ground, nothing else', [0], () => 12, { wl: 0, trees: 0, tufts: 0.2, villages: 0 }),
  P('bare', 'Bare tray', 'Special', 'Nothing but a little sand', [0], null),
];
export const WORLD_TYPES = PRESETS.map((p) => [p.id, p.label, p.note, p.group]);

function tree(world, x, y, z, b) {
  const tk = BIO[b].trunk, h = tk[0] + ri(tk[1]);
  for (let k = 0; k < h; k++) world.set(x, y + k, z, WOOD);
  world.crown(x, y + h, z, 2.2 + rnd() * 0.8);
}

export function generate(world, presetId, seedText) {
  world.clear();
  if (seedText) setSeed(seedText + '|' + presetId + '|' + W + 'x' + D);
  let pre = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
  if (pre.id === 'bare') {
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { world.set(x, 0, z, STONE); world.set(x, 1, z, STONE); world.set(x, 2, z, SAND); }
    world.updateBeds(); world.aggregate();
    return [];
  }
  let biomes = pre.biomes;
  if (pre.id === 'random') { // any landscape, any three or four biomes
    const pool = PRESETS.filter((p) => p.height && p.group !== 'Special');
    pre = pool[ri(pool.length)];
    biomes = Array.from({ length: 3 + ri(2) }, () => ri(BIO.length));
  }

  const noise = makeNoise(), ox = rnd() * 40, oz = rnd() * 40;
  const S = Math.min(W, D) / 64, area = (W * D) / 4096, WL = pre.wl ?? 11;
  const spots = (n, r0, r1) => Array.from({ length: Math.max(1, Math.round(n)) }, () => [W * (0.14 + rnd() * 0.72), D * (0.14 + rnd() * 0.72), r0 + rnd() * (r1 - r0)]);
  const c = {
    S, area, WL, ph: rnd() * 6.28, hp: pre.hp || (() => 0),
    n: (x, z) => noise(x / 14 + ox, z / 14 + oz),
    nn: (x, z, s, off) => noise(x / s + off + ox, z / s + off * 1.3 + oz),
    ridge: (x, z, s) => 1 - Math.abs(noise.raw(x / s + ox, z / s + oz) * 2 - 1),
    vx: W * 0.56, vz: D * 0.47, vs: Math.max(1, S),
    reach: [0.55 + rnd() * 0.3, 0.55 + rnd() * 0.3, 0.55 + rnd() * 0.3],
    oasis: [W * (0.35 + rnd() * 0.3), D * (0.35 + rnd() * 0.3), 8 * Math.max(1, S * 0.8)],
  };
  const nFeat = Math.max(1, Math.round(area));
  c.ponds = nFeat === 1 && !pre.pondN ? [[W * (0.3 + rnd() * 0.4), D * (0.3 + rnd() * 0.4), 9 + rnd() * 5]] : spots(nFeat * (pre.pondN || 1), ...(pre.pondR || [9, 14]));
  c.hills = spots(nFeat, 9, 14);
  c.isles = spots(7 * area * (pre.isleN || 1), 5, 10);
  c.cones = pre.cones === 2 ? [[W * 0.32, D * 0.36], [W * 0.68, D * 0.64]] : pre.cones === 'center' ? [[W / 2, D / 2]] : [[c.vx, c.vz]];
  c.pillars = Array.from({ length: Math.max(3, Math.round(12 * area * (pre.pillarN || 1))) }, () => [W * (0.1 + rnd() * 0.8), D * (0.1 + rnd() * 0.8), 1.3 + rnd() * 1.6, 8 + rnd() * 12]);

  // ---------------------------------------------------------------- heights
  const hm = new Int32Array(W * D);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    let h = pre.height(c, x, z);
    const edge = Math.min(x, z, W - 1 - x, D - 1 - z), cap = RIM - 1 + edge * 0.6;   // the border stays at or under the rim
    if (h > cap) h = cap;
    hm[x + z * W] = Math.max(2, Math.min(H - 8, Math.round(h)));
  }

  // ---------------------------------------------------------------- biomes: by height, by rule, or a warped patchwork
  const seeds = Array.from({ length: Math.max(3, Math.round(5 * area * (pre.bcount || 1))) }, (_, k) => [rnd() * W, rnd() * D, biomes[k % biomes.length]]);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const h = hm[x + z * W];
    let b;
    if (pre.biomeAt) b = pre.biomeAt(c, x, z);
    else if (pre.byHeight) { const hh = h + (noise(x / 6 + 60, z / 6) - 0.5) * 3; b = pre.byHeight.find((q) => hh < q[0])[1]; }
    else {
      const wx = x + (noise(x / 9 + 50, z / 9) - 0.5) * 14, wz = z + (noise(x / 9, z / 9 + 80) - 0.5) * 14;
      let best = 1e9; b = 0;
      for (const s of seeds) { const d = (wx - s[0]) ** 2 + (wz - s[1]) ** 2; if (d < best) { best = d; b = s[2]; } }
    }
    world.biome[x + z * W] = b;
  }

  // ---------------------------------------------------------------- ground
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const h = hm[x + z * W], b = world.biome[x + z * W], n = noise(x / 6 + 20, z / 6 + 31);
    const sandy = pre.sand ? pre.sand(c, x, z, h, n) : h <= WL + 1 || BIO[b].sandy;
    const vr = Math.min(...c.cones.map((q) => Math.hypot(x - q[0], z - q[1]))) / c.vs;
    const snowcap = pre.snowline && h > pre.snowline + (n - 0.5) * 3;
    for (let y = 0; y < h; y++) {
      const depth = h - y;
      let m = pre.rock ? pre.rock(c, x, z, h, depth, n) : 0;
      if (!m) {
        if (pre.cones && vr < 14 + n * 4 && h > 14) m = depth < 2 && vr > 5 ? BASALT : (y < 3 || n > 0.35 ? BASALT : STONE);
        else if ((pre.stoneAbove && h > pre.stoneAbove + n * 3) || snowcap) m = STONE;
        else if (depth > 3 + n * 3) m = STONE;
        else m = sandy ? SAND : SOIL;
      }
      world.set(x, y, z, m);
    }
    if (snowcap) world.set(x, h, z, SNOW, 1 + ri(3));
    if (pre.cones && vr < 3.6) for (let y = h; y < h + 3; y++) world.set(x, y, z, LAVA, 8);
    if (pre.pools && pre.pools(c, x, z, h)) world.set(x, h - 1, z, LAVA, 8);
  }

  // ---------------------------------------------------------------- greenery
  const tuftP = 0.1 * (pre.tufts ?? 1);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const h = hm[x + z * W], bio = BIO[world.biome[x + z * W]];
    if (h <= WL) continue;
    if (world.get(x, h - 1, z) === SOIL && world.get(x, h, z) === AIR) {
      world.set(x, h - 1, z, TURF);
      if (bio.snowy && rnd() < 0.75) world.set(x, h, z, SNOW, 1 + ri(3));
      else if (rnd() < tuftP * bio.tufts) world.set(x, h, z, TUFT, ri(256));
    }
  }
  let trees = Math.round(9 * area * (pre.trees ?? 1)), tries = 3000 * area;
  while (trees > 0 && tries-- > 0) {
    const x = 4 + ri(W - 8), z = 4 + ri(D - 8), h = hm[x + z * W], b = world.biome[x + z * W], bio = BIO[b], top = world.get(x, h - 1, z);
    const drowned = pre.wetTrees && bio.tree === 'dead' && (top === SAND || top === SOIL || top === TURF) && h <= WL && h >= WL - 2;   /* dead trunks standing in the shallows */
    if (!(top === TURF || drowned || ((bio.tree === 'palm' || bio.tree === 'cactus') && top === SAND && h > WL + 1)) || h > H - 12 || rnd() * 3 > bio.trees) continue;   // palms and cacti root in sand
    let near = false;
    const gap = bio.tree === 'bamboo' ? 2 : bio.tree === 'bush' ? 2 : 4;
    for (let dz = -gap; dz <= gap && !near; dz++) for (let dx = -gap; dx <= gap; dx++) if (world.get(x + dx, h + 1, z + dz) === WOOD) { near = true; break; }
    if (near) continue;
    if (world.get(x, h, z) !== AIR && world.get(x, h, z) !== TUFT && world.get(x, h, z) !== SNOW) continue;
    world.set(x, h, z, AIR);
    tree(world, x, h, z, b);
    trees--;
  }

  // ---------------------------------------------------------------- water
  world.updateBeds();
  if (WL > 0 || pre.level) {
    for (let j = 0; j < WW * WH; j++) {
      const fx = (j % WW) / WR, fz = ((j / WW) | 0) / WR;
      const level = pre.level ? pre.level(c, fx, fz) : WL;
      world.wd[j] = Math.max(0, level - world.wb[j]);
    }
  }
  world.aggregate();
  for (let k = 0; k < (pre.springs || 0); k++) { // springs on the highest ground feed the falls
    let bx = 0, bz = 0, bh = -1;
    for (let t = 0; t < 400; t++) { const x = 3 + ri(W - 6), z = 3 + ri(D - 6), h = hm[x + z * W]; if (h > bh && world.get(x, h - 1, z) !== WOOD) { bh = h; bx = x; bz = z; } }
    if (bh > 0) world.set(bx, bh - 1, bz, SPRING);
  }
  if (pre.freeze) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) world.freeze(x, z);
  world.randomTicks(W * D * 160);          // let reeds, mushrooms and waterweed settle in before anyone looks

  // ---------------------------------------------------------------- villages: a few huts around a hearth on flat, dry ground
  const villages = [];
  let want = Math.round(Math.max(1, area) * (pre.villages ?? 1)), vt = 300 * Math.max(1, want);
  while (want > 0 && vt-- > 0) {
    const cx = 8 + ri(W - 16), cz = 8 + ri(D - 16), gy = hm[cx + cz * W];
    const ground = world.get(cx, gy - 1, cz);
    if (gy <= WL || gy > 26 || ![TURF, SOIL, SAND, SNOW].includes(ground) || (ground === SAND && gy <= WL + 1)) continue;   // grass, earth, snowfields or dry sand, not the beach
    if (villages.some((v) => Math.hypot(v.x - cx, v.z - cz) < 22)) continue;
    // find the sites first; build only if there is room for a real village, so no lone huts are left behind
    const sites = [], target = 3 + ri(3);
    for (let k = 0; k < 24 && sites.length < target; k++) {
      const a = rnd() * 6.283, r = 4 + rnd() * 5, hx = Math.round(cx + Math.cos(a) * r), hz = Math.round(cz + Math.sin(a) * r);
      if (hx < 3 || hz < 3 || hx > W - 4 || hz > D - 4 || sites.some((s) => Math.abs(s[0] - hx) < 4 && Math.abs(s[2] - hz) < 4)) continue;
      const hy = hm[hx + hz * W];
      let flat = hy > WL && world.clearFor(hx, hy, hz, 5);
      for (let dz = -1; dz <= 1 && flat; dz++) for (let dx = -1; dx <= 1; dx++) if (hm[hx + dx + (hz + dz) * W] !== hy) { flat = false; break; }
      if (flat) sites.push([hx, hy, hz]);
    }
    let huts = 0;
    if (sites.length >= 2) for (const s of sites) if (world.hut(s[0], s[1], s[2])) huts++;
    if (huts >= 2) {
      world.set(cx, gy - 1, cz, STONE); world.set(cx, gy, cz, HEARTH); // the village fire
      villages.push({ x: cx, y: gy, z: cz, huts }); want--;
    }
  }
  return villages;
}
