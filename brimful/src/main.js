// Brimful — renderer, camera, tools and powers, graphics settings, saved worlds, UI and the main loop.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as WM from './world.js';
import { HOT, World, RIM, CH, AIR, STONE, SOIL, TURF, SAND, ICE, LAVA, STEAM, TUFT, WEED, SEED, FIRE, WOOD, BASALT, SPRING, DRAIN, SNOW, LEAF, OPAQUE, rnd, ri } from './world.js';
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
import { generate, WORLD_TYPES } from './gen.js';
import { BIO } from './biomes.js';
import themeMp3 from './music/theme.mp3?inline';
import { buildChunk, MATERIAL_COLORS, WATER_COLOR, BIOMES, setGrassDensity, setEdgeSolid } from './mesher.js';
import { setAnimalStyle, hasDetailed, Critters, KINDS, KIND_IDS, setNightGlow, loadModels, setCritterShadows, describe, townName } from './critters.js';
import { Fx } from './fx.js';
import { Sound } from './audio.js';
import { U, patchSolid, patchGlow, patchFlora, makeWater, makeSky, makeMotes, makeMist, makePost } from './gfx.js';

const $ = (id) => document.getElementById(id);
const AUTO_KEY = 'brimful-save-v2', INDEX_KEY = 'brimful-worlds-v2', GFX_KEY = 'brimful-gfx-v1';
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* unavailable */ } },
};

// ---------------------------------------------------------------- renderer
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 1, 5000);
const cam = { yaw: 0.7, pitch: 0.52, dist: 128, tx: 0, ty: 10, tz: 0, look: 0 };
const camGoal = { ...cam };

const hemi = new THREE.HemisphereLight(0xdcefff, 0x8a7a66, 1);
const sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
const ember = new THREE.PointLight(0xff7a2a, 0, 46, 1.1);
scene.add(hemi, sun, sun.target, ember);
scene.fog = new THREE.FogExp2(0xcfe6f0, 0.0008);

const grid = new THREE.Group();            // grid space, shifted so the planter is centred
const stage = new THREE.Group();           // the planter and table
scene.add(grid, stage);

const solidMat = patchSolid(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
const floraMat = patchFlora(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
const glowMat = patchGlow(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
const mistMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.9 });
const sky = makeSky(); scene.add(sky);
const motes = makeMotes(); scene.add(motes);
const water = makeWater(renderer); grid.add(water.mesh, water.skirt);
let post = null;

const world = new World();
const fx = new Fx(grid), skyFx = new Fx(grid, { size: 1.1, glow: true });   // skyFx: big glowing sparks for fireworks
const critters = new Critters(world, grid, fx); describe.ctx = critters;   // describe() reads villages and bonfires from here
const sound = new Sound();
let W = WM.W, D = WM.D, H = WM.H, SF = 1;

// ---------------------------------------------------------------- stage + chunks (rebuilt per world size)
let chunks = [];
function setGeo(mesh, d, cx, cz) {
  mesh.geometry.dispose();
  if (!d.count) { mesh.visible = false; mesh.geometry = new THREE.BufferGeometry(); return; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(d.col, 4));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx * CH + 8, H / 2, cz * CH + 8), 32);
  mesh.geometry = g; mesh.visible = true;
}
let meshCursor = 0;
function remesh(budget) {
  for (let n = 0; n < chunks.length && budget > 0; n++) {
    const k = (meshCursor + n) % chunks.length;
    if (!world.dirty[k]) continue;
    world.dirty[k] = 0;
    const c = chunks[k], d = buildChunk(world, c.cx, c.cz);
    setGeo(c.solid, d.solid, c.cx, c.cz); setGeo(c.mist, d.mist, c.cx, c.cz); setGeo(c.glow, d.glow, c.cx, c.cz); setGeo(c.flora, d.flora, c.cx, c.cz);
    budget--; meshCursor = k + 1;
  }
}

// a pennant on a pole beside each village's hearth, in that village's colour
const banners = {
  group: new THREE.Group(), count: -1,
  sync(force) {
    if (!force && this.count === critters.villages.length) return;
    this.count = critters.villages.length;
    for (const m of [...this.group.children]) { this.group.remove(m); m.traverse((o) => o.geometry && o.geometry.dispose()); }
    const pole = new THREE.MeshLambertMaterial({ color: 0x6a4a2e });
    for (const v of critters.villages) {
      const g = new THREE.Group(), x = v.x + 1.5, z = v.z + 0.5, y = world.groundY(x, z);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.1), pole); p.position.y = 1.6; p.castShadow = true; g.add(p);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55, 6, 1), new THREE.MeshLambertMaterial({ color: v.ruin ? 0x6a6660 : v.colour, side: THREE.DoubleSide }));   // a ruin's flag hangs faded
      flag.geometry.translate(0.45, 0, 0); flag.position.y = 2.85; flag.castShadow = true; g.add(flag); g.userData.flag = flag;
      g.position.set(x, y, z); this.group.add(g);
    }
  },
  wave(t) {
    for (const g of this.group.children) {
      const pa = g.userData.flag.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) { const x = pa.getX(i); pa.setZ(i, Math.sin(t * 4 + x * 5 + g.position.x) * 0.08 * x); }
      pa.needsUpdate = true;
    }
  },
};
grid.add(banners.group);

// ---------------------------------------------------------------- clouds: puffs of boxes drifting over the world
const clouds = {
  group: new THREE.Group(), list: [], mat: new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 }),
  make() {
    const parts = [], n = 7 + ri(7), lx = 5 + rnd() * 5, lz = 3 + rnd() * 3;
    for (let k = 0; k < n; k++) {
      const s = 1.6 + rnd() * 2.6, g = new THREE.BoxGeometry(s * (1 + rnd()), s * 0.7, s);
      g.translate((rnd() - 0.5) * lx * 2, rnd() * 1.2, (rnd() - 0.5) * lz * 2); parts.push(g);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), this.mat); m.castShadow = true;
    for (const g of parts) g.dispose();
    return m;
  },
  reset() {
    for (const c of this.list) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); }
    this.list = [];
    const n = Math.max(3, Math.round(7 * (W * D) / 4096));
    for (let k = 0; k < n; k++) { const mesh = this.make(); this.group.add(mesh); this.list.push({ mesh, x: rnd() * W * 1.4 - W * 0.2, z: rnd() * D, y: H + 3 + rnd() * 5, sp: 0.6 + rnd() * 0.6, phase: rnd() }); }
  },
  update(dt) {
    const want = gfx.clouds ? Math.min(this.list.length, Math.round(this.list.length * (0.3 + overcast * 0.7) + 0.4)) : 0;
    this.mat.color.setRGB(1, 1, 1).lerp(cTmp.set(0x7a808a), overcast * 0.8);
    this.list.forEach((c, k) => {
      c.x += c.sp * dt * (1 + overcast * 1.5) * (state.paused ? 0 : 1);
      if (c.x > W * 1.25) { c.x = -W * 0.25; c.z = rnd() * D; }
      const on = k < want, fade = Math.min(1, Math.min(c.x + W * 0.25, W * 1.25 - c.x) / 8);
      c.mesh.visible = on && fade > 0.05;
      c.mesh.position.set(c.x, c.y + Math.sin(U.uTime.value * 0.2 + c.phase * 6) * 0.3, c.z);
      c.mesh.scale.setScalar(Math.max(0.05, fade) * (1 + overcast * 0.35));
      if (on && world.raining && !state.paused && Math.random() < 0.6) fx.emit(c.x + (Math.random() - 0.5) * 12, c.y - 0.5, c.z + (Math.random() - 0.5) * 7, 0, -20, 0, 0xbfe6f7, 1.4, 0.5);
      if (on && world.snowing && !state.paused && Math.random() < 0.3) fx.emit(c.x + (Math.random() - 0.5) * 12, c.y - 0.5, c.z + (Math.random() - 0.5) * 7, (Math.random() - 0.5), -3.5, (Math.random() - 0.5), 0xffffff, 9, 0.004);
    });
  },
};
grid.add(clouds.group);

// ---------------------------------------------------------------- lantern light: the lamps and hearths nearest the camera light their surroundings after dark
const lamps = {
  lights: [], found: [], t: 0,
  init() {
    for (let k = 0; k < 6; k++) { const l = new THREE.PointLight(0xffb060, 0, 10, 1.6); l.visible = false; grid.add(l); this.lights.push(l); }
  },
  update(dt) {
    const want = gfx.level > 0 && night > 0.25;
    this.t -= dt;
    if (want && this.t <= 0) { // look for lights now and then; the list is short
      this.t = 2;
      const mat = world.mat, n = mat.length, step = n > 1e6 ? 2 : 1, WDn = W * D, f = [];
      for (let i = 0; i < n; i += step) { const m = mat[i]; if (m === 19 || m === 24) f.push([i % W + 0.5, ((i / WDn) | 0) + (m === 19 ? 0.4 : 0.8), ((i / W) | 0) % D + 0.5]); }
      const cx = cam.tx + W / 2, cz = cam.tz + D / 2;
      f.sort((a, b) => Math.hypot(a[0] - cx, a[2] - cz) - Math.hypot(b[0] - cx, b[2] - cz));
      this.found = f.slice(0, this.lights.length);
    }
    this.lights.forEach((l, k) => {
      const p = this.found[k], on = want && !!p;
      l.visible = on;
      if (on) { l.position.set(p[0], p[1], p[2]); l.intensity = (night - 0.25) * 16 * (0.92 + 0.08 * Math.sin(U.uTime.value * 9 + k * 2.1)); }
    });
  },
};
lamps.init();
let booted = false;

// the container the world sits in: clay planter, glass tank, wooden crate, or nothing at all
function buildContainer() {
  for (const m of [...stage.children]) { stage.remove(m); m.geometry.dispose(); }
  const kind = gfx.container || 'planter', glassy = kind === 'glass' || kind === 'none';
  setEdgeSolid(!glassy); water.skirt.visible = glassy; world.dirty.fill(1);
  const T = 1.8, y0 = -1.4, h = RIM - y0, L = 0.7;
  const add = (sx, sy, sz, x, y, z, mat, cast = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; stage.add(m); return m; };
  const lamb = (c) => new THREE.MeshLambertMaterial({ color: c });
  if (kind === 'planter') {
    const clay = lamb(0xc9704a), clayDark = lamb(0xa9583a);
    add(W + T * 2, h, T, 0, y0 + h / 2, -D / 2 - T / 2, clay); add(W + T * 2, h, T, 0, y0 + h / 2, D / 2 + T / 2, clay);
    add(T, h, D, -W / 2 - T / 2, y0 + h / 2, 0, clay); add(T, h, D, W / 2 + T / 2, y0 + h / 2, 0, clay);
    add(W + T * 2 + L * 2, 1.1, L, 0, RIM - 0.55, -D / 2 - T - L / 2, clayDark); add(W + T * 2 + L * 2, 1.1, L, 0, RIM - 0.55, D / 2 + T + L / 2, clayDark);
    add(L, 1.1, D + T * 2, -W / 2 - T - L / 2, RIM - 0.55, 0, clayDark); add(L, 1.1, D + T * 2, W / 2 + T + L / 2, RIM - 0.55, 0, clayDark);
    add(W + T * 2, 1.4, D + T * 2, 0, y0 - 0.7, 0, clayDark, false);
  } else if (kind === 'crate') {
    const wood = lamb(0xa77a4a), dark = lamb(0x7a5432), t = 1.0;
    for (let k = 0; k < 4; k++) { // boards with a gap line between each
      const y = y0 + (h / 4) * (k + 0.5), hh = h / 4 - 0.12;
      add(W + t * 2, hh, t, 0, y, -D / 2 - t / 2, wood); add(W + t * 2, hh, t, 0, y, D / 2 + t / 2, wood);
      add(t, hh, D, -W / 2 - t / 2, y, 0, wood); add(t, hh, D, W / 2 + t / 2, y, 0, wood);
    }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(1.4, h + 0.4, 1.4, x * (W / 2 + 0.5), y0 + h / 2, z * (D / 2 + 0.5), dark);
    add(W + t * 2, 1.2, D + t * 2, 0, y0 - 0.6, 0, dark, false);
  } else if (kind === 'glass') {
    const glass = new THREE.MeshPhongMaterial({ color: 0xdff0ff, transparent: true, opacity: 0.13, shininess: 220, specular: 0xffffff, depthWrite: false, side: THREE.DoubleSide });
    const frame = lamb(0x3a3430), t = 0.12, g = h + 0.4;
    for (const m of [add(W, g, t, 0, y0 + g / 2, -D / 2 - t / 2, glass, false), add(W, g, t, 0, y0 + g / 2, D / 2 + t / 2, glass, false),
      add(t, g, D, -W / 2 - t / 2, y0 + g / 2, 0, glass, false), add(t, g, D, W / 2 + t / 2, y0 + g / 2, 0, glass, false)]) { m.renderOrder = 6; m.receiveShadow = false; }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(0.5, g, 0.5, x * (W / 2 + 0.1), y0 + g / 2, z * (D / 2 + 0.1), frame);
    for (const s of [-1, 1]) { add(W + 1, 0.4, 0.5, 0, y0 + g, s * (D / 2 + 0.1), frame); add(0.5, 0.4, D + 1, s * (W / 2 + 0.1), y0 + g, 0, frame); }
    add(W + 2, 1.6, D + 2, 0, y0 - 0.8, 0, frame, false);
  } else add(W, 1.2, D, 0, -0.6, 0, lamb(0x4a3a2c), false);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(Math.hypot(W, D) / 2 + 16, Math.hypot(W, D) / 2 + 16, 2.4, 64), lamb(0xead9bd));
  table.position.y = y0 - 2.6; table.receiveShadow = true; stage.add(table);
}

function buildStage() {
  W = WM.W; D = WM.D; H = WM.H; SF = Math.max(W, D) / 64;
  for (const c of chunks) for (const m of [c.solid, c.flora, c.glow, c.mist]) { grid.remove(m); m.geometry.dispose(); }
  chunks = [];
  for (let cz = 0; cz < WM.CZ; cz++) for (let cx = 0; cx < WM.CX; cx++) {
    const mk = (mat, order) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.renderOrder = order; m.visible = false; grid.add(m); return m; };
    const c = { cx, cz, solid: mk(solidMat, 0), flora: mk(floraMat, 0), glow: mk(glowMat, 1), mist: mk(mistMat, 4) };
    c.solid.castShadow = c.solid.receiveShadow = true; c.flora.receiveShadow = true;
    chunks.push(c);
  }
  grid.position.set(-W / 2, 0, -D / 2);
  water.rebuild();
  buildContainer();
  // light + camera framing
  const half = Math.hypot(W, D) / 2 + 8;
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 320 * SF });
  sun.shadow.camera.updateProjectionMatrix();
  scene.fog.density = 0.0008 / SF;
  motes.material.uniforms.uSpan.value.set(W * 1.5, D * 1.5);
  camGoal.dist = 128 * SF * (innerWidth / innerHeight < 0.9 ? 1.25 : 1); camGoal.tx = camGoal.tz = 0;
  clouds.reset();
  world.dirty.fill(1);
}

// brush cursor
const cursor = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55, depthTest: false }));
cursor.renderOrder = 6; cursor.visible = false; grid.add(cursor);

// ---------------------------------------------------------------- state
const state = {
  tool: 'sand', tab: 'earth', size: 2, paused: false, speed: 1, tod: 0.36, timeMode: 'auto', preset: 'valley', name: '',
  painting: false, pointerIn: false, mx: 0, my: 0, biome: 0, fp: false, shake: 0, flash: 0, seasons: true, year: 0.1, weatherT: 90, day: 1, yearN: 1, chron: [], hist: [],
};
const input = { x: 0, z: 0, up: 0 };
const keys = new Set();
const stick = { x: 0, y: 0 }; let touchUp = 0;

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const TOOLS = [
  { id: 'look', tab: '*', label: 'Look', type: 'look', color: '#fff', glyph: '◉' },
  // earth
  { id: 'sand', tab: 'earth', label: 'Sand', type: 'pour', mat: SAND, p: 0.4, hz: 1500 },
  { id: 'soil', tab: 'earth', label: 'Soil', type: 'pour', mat: SOIL, p: 0.4, hz: 700 },
  { id: 'stone', tab: 'earth', label: 'Stone', type: 'build', mat: STONE },
  { id: 'water', tab: 'earth', label: 'Water', type: 'water', color: hex(WATER_COLOR) },
  { id: 'lava', tab: 'earth', label: 'Lava', type: 'pour', mat: LAVA, a: 8, p: 0.3, hz: 420 },
  { id: 'ice', tab: 'earth', label: 'Ice', type: 'build', mat: ICE },
  { id: 'spring', tab: 'earth', label: 'Spring', type: 'build', mat: SPRING, glyph: '≀', gc: '#fff' },
  { id: 'drain', tab: 'earth', label: 'Drain', type: 'build', mat: DRAIN, glyph: '▦', gc: '#ddd' },
  { id: 'seed', tab: 'earth', label: 'Seeds', type: 'pour', mat: SEED, p: 0.03, hz: 3000 },
  { id: 'raise', tab: 'earth', label: 'Raise', type: 'raise', color: '#d8c9a6', glyph: '▲' },
  { id: 'lower', tab: 'earth', label: 'Lower', type: 'lower', color: '#d8c9a6', glyph: '▼' },
  { id: 'smooth', tab: 'earth', label: 'Smooth', type: 'smooth', color: '#d8c9a6', glyph: '≈' },
  { id: 'biome', tab: 'earth', label: 'Biome', type: 'biome', color: '#6aa846', glyph: '❀' },
  { id: 'dig', tab: 'earth', label: 'Scoop', type: 'dig', color: '#efe7d8', glyph: '⌣' },
  // life
  ...KIND_IDS.map((k) => ({ id: k, tab: 'life', label: k[0].toUpperCase() + k.slice(1), type: 'critter',
    color: { minnow: '#bfe9f2', duck: '#fff3b8', frog: '#bfe6a8', mossback: '#e3efc6', rabbit: '#e8dccb', deer: '#e2c9a6', fox: '#f6c39a', crab: '#f7b5a4', villager: '#f3c9b0', bee: '#ffe98a', butterfly: '#ffd9ec', songbird: '#ffc9bd', glimmer: '#2b3158', koi: '#ffd2bd', turtle: '#cfe6b8', heron: '#dfe8f2', sheep: '#f4f0e6', owl: '#d9c4a6', wolf: '#c9c6c0', bear: '#b89a80', beaver: '#c8a684', camel: '#e2c49a', goat: '#ece6da', penguin: '#d8dde6', flamingo: '#f8c0c8', squirrel: '#e8a878', hedgehog: '#c8b49a', seal: '#c8ccd4', boar: '#a89078', moose: '#a88a70', panda: '#f2f0ea', crocodile: '#a8b880', parrot: '#ff9a7a' }[k] || '#eee',
    glyph: { minnow: '➤', duck: '◖', frog: '⩌', mossback: '◓', rabbit: '⌃', deer: 'ᛉ', fox: '◣', crab: '⌓', villager: '☺', bee: '⁂', butterfly: '⋈', songbird: '♪', glimmer: '✦', koi: '➤', turtle: '◒', heron: '⌇', sheep: '☁', owl: '◉', wolf: '◭', bear: '●', beaver: '⌒', camel: '⌓', goat: '♈', penguin: '◍', flamingo: '⥿', squirrel: '❦', hedgehog: '✹', seal: '◖', boar: '◆', moose: 'Ψ', panda: '◕', crocodile: '≻', parrot: '❧' }[k] || k[0].toUpperCase(), gc: k === 'glimmer' ? '#f4ffb0' : '#3a2a22' })),
  { id: 'possess', tab: 'life', label: 'Ride along', type: 'possess', color: '#f6d9c9', glyph: '⌖' },
  // powers
  { id: 'fire', tab: 'powers', label: 'Spark', type: 'fire', color: '#ffb028', glyph: '♨' },
  { id: 'bolt', tab: 'powers', label: 'Lightning', type: 'bolt', color: '#ffe98a', glyph: 'ϟ' },
  { id: 'meteor', tab: 'powers', label: 'Meteor', type: 'meteor', color: '#5a4a5a', glyph: '☄', gc: '#ffb060' },
  { id: 'quake', tab: 'powers', label: 'Quake', type: 'quake', color: '#b9a68a', glyph: '≋' },
  { id: 'tornado', tab: 'powers', label: 'Tornado', type: 'tornado', color: '#b8b8c2', glyph: '֍' },
  { id: 'surge', tab: 'powers', label: 'Surge', type: 'surge', color: '#7fc6e6', glyph: '∿', gc: '#fff' },
  { id: 'cloud', tab: 'powers', label: 'Downpour', type: 'cloud', color: '#c9d6e6', glyph: '☂' },
  { id: 'dry', tab: 'powers', label: 'Dry up', type: 'dry', color: '#ffd978', glyph: '☀' },
  { id: 'freeze', tab: 'powers', label: 'Freeze', type: 'freeze', color: '#cfeefa', glyph: '❄' },
  { id: 'thaw', tab: 'powers', label: 'Thaw', type: 'thaw', color: '#ffc9a8', glyph: '♒' },
  { id: 'bloom', tab: 'powers', label: 'Bloom', type: 'bloom', color: '#ffd0e6', glyph: '✿' },
  { id: 'hut', tab: 'build', label: 'Hut', type: 'hut', color: '#d9b65a', glyph: '⌂' },
  { id: 'well', tab: 'build', label: 'Well', type: 'well', color: '#b8b8c0', glyph: '◎' },
  { id: 'tower', tab: 'build', label: 'Tower', type: 'tower', color: '#c79a62', glyph: '♜' },
  { id: 'path', tab: 'build', label: 'Path', type: 'surface', to: 26, color: '#a98a5e', glyph: '⋯' },
  { id: 'field', tab: 'build', label: 'Field', type: 'field', color: '#d9a53a', glyph: '⁙' },
  { id: 'planks', tab: 'build', label: 'Planks', type: 'build', mat: 15 },
  { id: 'thatch', tab: 'build', label: 'Thatch', type: 'build', mat: 16 },
  { id: 'fence', tab: 'build', label: 'Fence', type: 'post', mat: 15, color: '#8a6a44', glyph: '‖' },
  { id: 'lantern', tab: 'build', label: 'Lantern', type: 'post', mat: 19, color: '#ffd27a', glyph: '✧' },
  { id: 'settlers', tab: 'powers', label: 'Settlers', type: 'settlers', color: '#f3c9b0', glyph: '⚑' },
  { id: 'gift', tab: 'powers', label: 'Harvest gift', type: 'gift', color: '#f2d27a', glyph: '❦' },
  { id: 'shower', tab: 'powers', label: 'Meteor shower', type: 'shower', color: '#3a2e46', glyph: '✶', gc: '#ffb060' },
  { id: 'mountain', tab: 'powers', label: 'Mountain', type: 'landform', form: 'mountain', color: '#a8a4ac', glyph: '▲' },
  { id: 'volcano', tab: 'powers', label: 'Volcano', type: 'landform', form: 'volcano', color: '#4a3a3e', glyph: '⛰', gc: '#ff8a3a' },
  { id: 'sinkhole', tab: 'powers', label: 'Sinkhole', type: 'landform', form: 'sinkhole', color: '#6a5a4a', glyph: '◡', gc: '#fff' },
  { id: 'season', tab: 'powers', label: 'Next season', type: 'season', color: '#c8a060', glyph: '◔', gc: '#fff' },
  { id: 'rainbow', tab: 'powers', label: 'Rainbow', type: 'rainbow', color: '#f6c0d8', glyph: '⌒' },
  { id: 'petals', tab: 'powers', label: 'Petal shower', type: 'petals', color: '#f8d0e0', glyph: '❀', gc: '#d05080' },
  { id: 'floaters', tab: 'powers', label: 'Water lanterns', type: 'floaters', color: '#f4c870', glyph: '◈', gc: '#8a4a10' },
  { id: 'fireworks', tab: 'powers', label: 'Fireworks', type: 'fireworks', color: '#2a2440', glyph: '✺', gc: '#ffb0d0' },
  { id: 'comet', tab: 'powers', label: 'Comet', type: 'comet', color: '#1e2448', glyph: '☄', gc: '#bfe4ff' },
  { id: 'starfall', tab: 'powers', label: 'Starfall', type: 'starfall', color: '#2a3058', glyph: '☆', gc: '#ffe9a0' },
  { id: 'aurora', tab: 'powers', label: 'Aurora', type: 'aurora', color: '#6fd8a8', glyph: '≈', gc: '#fff' },
  { id: 'forest', tab: 'powers', label: 'Forest', type: 'forest', color: '#4f9f4c', glyph: '♣', gc: '#fff' },
  { id: 'wither', tab: 'powers', label: 'Wither', type: 'wither', color: '#8a7a5a', glyph: '✗', gc: '#fff' },
  { id: 'windmill', tab: 'build', label: 'Windmill', type: 'windmill', color: '#efe6d2', glyph: '✣' },
  { id: 'lighthouse', tab: 'build', label: 'Lighthouse', type: 'lighthouse', color: '#e8e4dc', glyph: '⛯' },
  { id: 'scarecrow', tab: 'build', label: 'Scarecrow', type: 'decor', decor: 'crow', color: '#c99a4a', glyph: '✝', gc: '#fff' },
  { id: 'beehive', tab: 'build', label: 'Beehive', type: 'decor', decor: 'hive', color: '#e0b850', glyph: '⌓' },
  { id: 'streetlamp', tab: 'build', label: 'Streetlamp', type: 'decor', decor: 'lamp', color: '#3a3840', glyph: '⍿', gc: '#ffd27a' },
  { id: 'bench', tab: 'build', label: 'Bench', type: 'decor', decor: 'bench', color: '#a0784a', glyph: '⎍', gc: '#fff' },
  { id: 'fountain', tab: 'build', label: 'Fountain', type: 'decor', decor: 'fountain', color: '#8ac4e4', glyph: '⛲', gc: '#fff' },
  { id: 'swing', tab: 'build', label: 'Swing', type: 'decor', decor: 'swing', color: '#8a6a44', glyph: 'π', gc: '#fff' },
  { id: 'hammock', tab: 'build', label: 'Hammock', type: 'decor', decor: 'hammock', color: '#e8604a', glyph: '◡', gc: '#fff' },
  { id: 'bunting', tab: 'build', label: 'Bunting', type: 'decor', decor: 'bunting', color: '#f6c0c8', glyph: '▾', gc: '#d04a5a' },
  { id: 'garden', tab: 'build', label: 'Veg patch', type: 'decor', decor: 'garden', color: '#6a4a30', glyph: '❦', gc: '#8ad06a' },
  { id: 'birdhouse', tab: 'build', label: 'Birdhouse', type: 'decor', decor: 'birdhouse', color: '#c89a62', glyph: '⌂', gc: '#fff' },
  { id: 'picnic', tab: 'build', label: 'Picnic', type: 'decor', decor: 'picnic', color: '#e05a50', glyph: '▦', gc: '#fff' },
  { id: 'tub', tab: 'build', label: 'Flower tub', type: 'decor', decor: 'tub', color: '#f0a0c0', glyph: '✿' },
  { id: 'stall', tab: 'build', label: 'Market stall', type: 'decor', decor: 'stall', color: '#e86a5a', glyph: '⛺', gc: '#fff' },
  { id: 'pier', tab: 'build', label: 'Pier', type: 'pier', color: '#b08a5a', glyph: '⊏', gc: '#fff' },
  { id: 'boat', tab: 'build', label: 'Boat', type: 'boat', color: '#8a5a34', glyph: '⛵', gc: '#fff' },
  { id: 'hall', tab: 'build', label: 'Town hall', type: 'hall', color: '#9d9ca6', glyph: '⌂', gc: '#fff' },
];
const toolById = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
const TABS = [['earth', 'Earth'], ['life', 'Life'], ['build', 'Build'], ['powers', 'Powers']];

const TIPS = {
  fountain: 'Set down a stone fountain with a splashing jet', swing: 'Put up a swing for the village children', floaters: 'Set glowing paper lanterns afloat on a pond or lake (lovely after dark)', hammock: 'String up a hammock for a lazy afternoon doze', picnic: 'Spread a picnic blanket that villagers like to sit on', bench: 'Set down a wooden bench', tub: 'Set down a tub of flowers',
  scarecrow: 'Put up a scarecrow', beehive: 'Set down a straw beehive with its bees', streetlamp: 'Put up a streetlamp that lights at dusk', stall: 'Set up a striped market stall',
  season: 'Skip ahead to the start of the next season',
  rainbow: 'Paint a rainbow across the daytime sky (clears any rain)',
  comet: 'Call a comet that hangs in the night sky for a couple of days',
  starfall: 'Half a minute of shooting stars across a clear night sky',
  aurora: 'Call the northern lights into the night sky for a couple of minutes',
  pier: 'Click dry shore beside water: planks reach out over it', boat: 'Click open water: the nearest village gets a rowboat to fish from',
  look: 'Drag to look around', sand: 'Pour sand: it slides into dunes', soil: 'Pour soil: holds steeper slopes and grows turf near water',
  stone: 'Build solid stone', water: 'Pour water: it flows, pools and spills', lava: 'Pour lava: sets things alight and turns to basalt in water',
  ice: 'Build ice: melts next to heat', spring: 'A block that wells up water forever', drain: 'A block that swallows water',
  seed: 'Scatter seeds: they sprout on damp soil', raise: 'Raise the land', lower: 'Lower the land', smooth: 'Even out the land',
  biome: 'Paint a biome: changes grass, leaves and tree shapes', dig: 'Scoop away anything, water included',
  possess: 'Click a creature to steer it yourself', fire: 'Set things alight', bolt: 'Call down lightning', meteor: 'Drop a meteor',
  quake: 'Shake and crack the ground', tornado: 'A twister that tears up the ground and flings things about', surge: 'Raise a wall of water that crashes outward', cloud: 'A local downpour', dry: 'Boil water off into steam', freeze: 'Turn standing water to ice',
  thaw: 'Melt ice back to water', bloom: 'Make everything nearby grow', hut: 'Raise a hut and a villager to live in it', well: 'Dig a stone well', tower: 'Raise a lookout tower with a lantern', path: 'Lay a footpath that stays', field: 'Sow a crop field', planks: 'Build with wooden planks', thatch: 'Build with thatch', fence: 'Set fence posts, one block at a time', lantern: 'Hang a lantern that glows at night', settlers: 'Send a band of settlers to found a new village here', gift: 'Feed the villagers nearby and ripen their crops', shower: 'A scatter of small meteors over a wide area',
};

// ---------------------------------------------------------------- toolbar UI
const toolsEl = $('tools');
for (const t of TOOLS) {
  const b = document.createElement('button'); b.className = 'tool'; b.dataset.tool = t.id; b.dataset.tab = t.tab;
  const col = t.color || hex(MATERIAL_COLORS[t.mat]);
  b.innerHTML = `<span class="sw" style="background:${col};color:${t.gc || '#3a2a22'}">${t.glyph || ''}</span>${t.label}`;
  b.title = TIPS[t.id] || (t.type === 'critter' ? `Place a ${t.id}` : t.label);
  b.onclick = () => setTool(t.id);
  toolsEl.append(b);
}
for (const [id, label] of TABS) { const b = document.createElement('button'); b.textContent = label; b.dataset.tab = id; b.onclick = () => setTab(id); $('tabs').append(b); }
{ // a search box first, so any of the many biomes is a few letters away
  const f = document.createElement('input'); f.type = 'text'; f.id = 'bioFind'; f.placeholder = `Find a biome (${BIOMES.length})`; f.autocomplete = 'off';
  f.oninput = () => { const q = f.value.trim().toLowerCase(); for (const b of $('sub').querySelectorAll('button')) b.style.display = !q || b.textContent.toLowerCase().includes(q) ? '' : 'none'; $('sub').scrollLeft = 0; };
  f.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { const b = [...$('sub').querySelectorAll('button')].find((o) => o.style.display !== 'none'); if (b) b.click(); f.blur(); } };
  $('sub').append(f);
}
BIOMES.forEach((bm, i) => { const b = document.createElement('button'); b.dataset.i = i; b.innerHTML = `<i style="background:${hex(bm.hex)}"></i>${bm.name}`; b.onclick = () => { state.biome = i; syncSub(); }; $('sub').append(b); });
$('tools').addEventListener('wheel', (e) => { const el = $('tools'); if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });   // long tool rows scroll with a mouse wheel too
$('sub').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { $('sub').scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });   // a mouse wheel scrolls the row sideways
function syncSub() { $('sub').classList.toggle('open', state.tool === 'biome'); for (const b of $('sub').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.i === state.biome); }
function setTab(id) {
  state.tab = id;
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === id);
  for (const b of toolsEl.children) b.classList.toggle('show', b.dataset.tab === id || b.dataset.tab === '*');
  if (toolById[state.tool].tab !== id && state.tool !== 'look') setTool(TOOLS.find((t) => t.tab === id).id);
}
function setTool(id) {
  state.tool = id;
  for (const b of toolsEl.children) b.classList.toggle('on', b.dataset.tool === id);
  canvas.style.cursor = id === 'look' ? 'grab' : id === 'possess' ? 'pointer' : 'crosshair';
  syncSub();
}
function setSize(s) { state.size = Math.max(1, Math.min(8, s)); $('dot').style.setProperty('--s', 4 + state.size * 2 + 'px'); }
$('szUp').onclick = () => setSize(state.size + 1);
$('szDn').onclick = () => setSize(state.size - 1);

let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }

function setPaused(p) { state.paused = p; $('bPause').textContent = p ? 'Play' : 'Pause'; $('bPause').classList.toggle('on', p); }
$('bPause').onclick = () => setPaused(!state.paused);
$('bSpeed').onclick = () => { state.speed = state.speed >= 8 ? 1 : state.speed * 2; $('bSpeed').textContent = state.speed + '×'; $('bSpeed').classList.toggle('on', state.speed > 1); };
// weather steps through: clear, rain, storm, snow
function setRain(r, storm = false, snow = false) {
  const was = world.snowing ? 'snow' : state.storm ? 'storm' : world.raining ? 'rain' : '', now = snow ? 'snow' : r && storm ? 'storm' : r ? 'rain' : '';
  if (typeof booted !== 'undefined' && booted && was !== now && now) chronicle({ rain: 'Rain set in', storm: 'A storm broke', snow: 'Snow began to fall' }[now]);
  if (typeof booted !== 'undefined' && booted && (was === 'rain' || was === 'storm') && !now && typeof night !== 'undefined' && night < 0.3) { state.rainbow = 1; wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 6000 }; chronicle('A rainbow came out after the rain'); [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => sound.blip(f, 0.6, 'sine', 0.035), i * 160)); }   // sun after rain
  world.raining = !!r && !snow; world.snowing = !!snow; state.storm = !!r && storm && !snow;
  if (r || snow) state.dust = false;
  $('bRain').classList.toggle('on', !!r || !!snow); $('bRain').textContent = snow ? 'Snow' : state.storm ? 'Storm' : 'Rain';
}
$('bRain').onclick = () => { state.weatherT = 240;   // a hand-picked sky holds for a while before the seasons take over again
  if (world.snowing) setRain(false); else if (!world.raining) setRain(true); else if (!state.storm) setRain(true, true); else setRain(false, false, true); };
const TIME_MODES = { auto: 'Day cycle', noon: 'Noon', dusk: 'Dusk', night: 'Night' };
function setTimeMode(m) { state.timeMode = m; $('bTime').textContent = TIME_MODES[m]; }
$('bTime').onclick = () => { const k = Object.keys(TIME_MODES); setTimeMode(k[(k.indexOf(state.timeMode) + 1) % k.length]); };
const sheets = ['worlds', 'settings', 'census'];
function openSheet(id) { for (const s of sheets) $(s).classList.toggle('open', s === id && !$(s).classList.contains('open')); if (id === 'worlds') renderSlots(); $('brand').classList.toggle('on', $('census').classList.contains('open')); if (id === 'census') renderCensus(); }
$('brand').onclick = (e) => { e.stopPropagation(); openSheet('census'); };
// ---- population history: sampled every few seconds of game time, drawn as a small line graph in the census
const FLIERS = { bee: 1, butterfly: 1, songbird: 1, owl: 1, glimmer: 1 }, GRAPH = [['People', '#d9774a', 0], ['Animals', '#5a9a4a', 1], ['Fliers', '#5a86c8', 2]];
let histT = 0;
function sampleHistory(dt) {
  histT += dt; if (histT < 6) return; histT = 0;
  const c = critters.counts; let people = c.villager, animals = 0, fly = 0;
  for (const k of KIND_IDS) if (k !== 'villager') { if (FLIERS[k]) fly += c[k]; else animals += c[k]; }
  state.hist.push([people, animals, fly]); if (state.hist.length > 140) state.hist.splice(0, state.hist.length - 140);
}
function drawGraph() {
  const cv = $('censusGraph'), g = cv.getContext('2d'), h = state.hist, Wc = cv.width, Hc = cv.height;
  g.clearRect(0, 0, Wc, Hc);
  $('censusKey').innerHTML = GRAPH.map(([n, col, i]) => `<span><i style="background:${col}"></i>${n} <b>${h.length ? Math.round(h[h.length - 1][i]) : ''}</b></span>`).join('');
  if (h.length < 2) { g.fillStyle = 'rgba(0,0,0,.35)'; g.font = '22px system-ui'; g.fillText('Gathering numbers…', 20, Hc / 2 + 8); return; }
  const top = Math.max(4, ...h.flat()) * 1.1;
  for (const [, col, i] of GRAPH) {
    g.beginPath(); h.forEach((r, k) => { const x = (k / (h.length - 1)) * (Wc - 8) + 4, y = Hc - 6 - (r[i] / top) * (Hc - 14); k ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.strokeStyle = col; g.lineWidth = 4; g.lineJoin = 'round'; g.stroke();
  }
}
// ---- milestones: little goals, ticked off as the world grows
const MILESTONES = [
  ['firstvillage', 'A village stands', () => critters.villages.length > 0],
  ['village', 'A hamlet grows to a village', () => critters.villages.some((v) => v.tier >= 1)],
  ['town', 'A village becomes a town', () => critters.villages.some((v) => v.tier >= 2)],
  ['city', 'A town becomes a city', () => critters.villages.some((v) => v.tier >= 3)],
  ['hay', 'Haystacks in the autumn fields', () => (state.hay || []).length > 0],
  ['market', 'A city opens a market', () => critters.villages.some((v) => v.market)],
  ['clock', 'A clock tower tells the time', () => critters.villages.some((v) => v.clock)],
  ['hall', 'A town hall is raised', () => critters.villages.some((v) => v.hall)],
  ['three', 'Three villages at once', () => critters.villages.length >= 3],
  ['ruin', 'A village is abandoned', () => critters.villages.some((v) => v.ruin)],
  ['pier', 'A pier reaches over the water', () => critters.villages.some((v) => v.pier === true)],
  ['road', 'A road joins two villages', () => critters.villages.some((v) => v.roadTo != null)],
  ['bridge', 'A bridge crosses water', () => bridges.length > 0],
  ['mill', 'A windmill turns', () => mills.length > 0],
  ['light', 'A lighthouse is lit', () => lights.length > 0],
  ['people', '30 people live here', () => critters.counts.villager >= 30],
  ['crowd', '300 creatures at once', () => critters.list.length >= 300],
  ['zoo', '15 kinds of creature', () => KIND_IDS.filter((k) => critters.counts[k] > 0).length >= 15],
  ['penguin', 'Penguins on the ice', () => critters.counts.penguin > 0],
  ['camel', 'Camels in the sand', () => critters.counts.camel > 0],
  ['festival', 'A festival is held', () => typeof state.festival === 'number'],
  ['rainbow', 'See a rainbow', () => (state.rainbow || 0) > 0],
  ['erupt', 'Watch a volcano erupt', () => eruptT > 0],
  ['comet', 'See a comet', () => !!state.comet],
  ['dust', 'Weather a dust storm', () => !!state.dust],
  ['snowman', 'Someone builds a snowman', () => snowmen.length > 0],
  ['pumpkin', 'Pumpkins in the fields', () => pumpkins.length > 0],
  ['balloon', 'A balloon drifts over', () => !!balloon],
  ['boat', 'A fisher rows out', () => boats.some((b) => b.mode !== 'moored')],
  ['catch', 'Fishers land 100 fish', () => critters.villages.reduce((n, v) => n + (v.fish || 0), 0) >= 100],
  ['leaves', 'Leaves fall in autumn', () => fallen.some((f) => !f.k && f.rest < 0)],
  ['petals', 'Blossom on the wind', () => fallen.some((f) => f.k)],
  ['kite', 'A kite on the breeze', () => kites.length > 0],
  ['angler', 'A fish caught from the bank', () => critters.list.some((c) => c.angle?.got > 0)],
  ['skate', 'Skating on the ice', () => critters.list.some((c) => c.kind === 'villager' && c.onIce && !c.dead)],
  ['whale', 'See a whale breach', () => state.chron.some((e) => e.t === 'A whale breached')],
  ['star', 'Wish on a shooting star', () => starWished],
  ['year', 'A full year passes', () => state.yearN >= 2],
  ['chat', 'Neighbours stop to chat', () => critters.list.some((c) => c.chat && !c.dead)],
  ['hens', 'Hens about the huts', () => hens.length > 0],
  ['calf', 'A calf in the meadow', () => cows.some((c) => c.calf)],
  ['horses', 'Wild horses on the run', () => !!herd?.gallop],
  ['otters', 'An otter floating on its back', () => otters.some((o) => o.mode === 'back')],
  ['dog', 'A village dog', () => dogs.length > 0],
  ['chicks', 'Chicks hatch in spring', () => chicks.length > 0],
  ['cat', 'A cat about the village', () => cats.length > 0],
  ['litter', 'Puppies or kittens in spring', () => litter.length > 0],
  ['swans', 'A pair of swans', () => swans.length > 0],
  ['photo', 'Take a photograph', () => (state.photos || 0) > 0],
  ['story', 'A story by the fire', () => critters.list.some((c) => c.storyteller)],
  ['wish', 'Grant a village its wish', () => (state.granted || 0) > 0],
  ['shrine', 'A grateful village raises a shrine', () => critters.villages.some((v) => v.shrine)],
  ['wish10', 'Grant ten wishes', () => (state.granted || 0) >= 10],
  ['wedding', 'A village wedding', () => (state.weddings || 0) > 0],
  ['statue', 'A city raises a statue', () => critters.villages.some((v) => v.statue)],
  ['castle', 'Sandcastles on the beach', () => (state.castles || []).some((h) => !h[3])],
  ['puddle', 'Splashing in the puddles', () => critters.list.some((c) => c.playing === 'puddle')],
  ['angel', 'A snow angel', () => critters.list.some((c) => c.angel)],
  ['leafpile', 'Jumping in the leaf piles', () => critters.list.some((c) => c.playing === 'leaves')],
  ['nest', 'A nest in the treetops', () => (state.nests?.length || 0) > 0],
  ['snowfort', 'A snow fort in winter', () => (state.castles || []).some((h) => h[3] === 'snow')],
  ['cygnets', 'Cygnets on the water', () => cygnets.length > 0],
  ['chase', 'The dog chases the hens', () => hens.some((h) => h.flap > 0)],
  ['shrooms', 'A fairy ring of toadstools', () => (state.shrooms?.length || 0) > 0],
  ['decade', 'Ten years pass', () => state.yearN >= 11],
];
let msT = 0;
function checkMilestones(dt) {
  msT += dt; if (msT < 1) return; msT = 0;
  state.ms ||= []; const quiet = (state.msQuiet || 0) > 0; if (quiet) state.msQuiet--;   // what a new world starts with is ticked silently
  for (const [id, label, test] of MILESTONES) if (!state.ms.includes(id) && test()) { state.ms.push(id); if (booted && !quiet) { toast('Milestone: ' + label); sound.blip(880, 0.25, 'triangle', 0.06); } }
}
function renderMilestones() {
  const done = state.ms || [];
  $('msCount').textContent = `${done.length} of ${MILESTONES.length}`;
  $('censusMs').innerHTML = MILESTONES.map(([id, label]) => `<span class="${done.includes(id) ? 'done' : ''}">${label}</span>`).join('');
}
let chronAll = false;   // the census chronicle shows the last 8 entries, or the whole history kept (80)
function renderCensus() {
  if (!$('census').classList.contains('open')) return;
  const c = critters.counts, row = (k, v, z) => `<div class="row${z ? ' zero' : ''}"><label>${k}</label><span>${v}</span></div>`;
  const kindRow = (kind, label, n) => `<div class="row kind${n ? '' : ' zero'}" data-k="${kind}"${n ? ' style="cursor:pointer" title="Show me one"' : ''}><label>${label}</label><span>${n}</span></div>`;
  const listHtml = KIND_IDS.map((k) => kindRow(k, { butterfly: 'Butterflies', deer: 'Deer', fox: 'Foxes', koi: 'Koi', sheep: 'Sheep', wolf: 'Wolves', goat: 'Goats', hedgehog: 'Hedgehogs', boar: 'Boar' }[k] || k[0].toUpperCase() + k.slice(1) + 's', c[k])).join('');
  if ($('censusList').innerHTML !== listHtml) $('censusList').innerHTML = listHtml;
  const pets = critters.list.filter((c) => c.name && c.kind !== 'villager' && !c.dead);   // animals you have named, each a click away
  const vpets = [...dogs.map((d, i) => ['dog', i, d]), ...cats.map((c, i) => ['cat', i, c])];   // village dogs and cats, by name
  $('censusPetsWrap').style.display = pets.length || vpets.length ? '' : 'none';
  const petHtml = pets.map((c) => `<div class="row pet" data-i="${critters.list.indexOf(c)}" style="cursor:pointer" title="Follow"><label>♥ ${c.name} <small style="opacity:.55">${c.young ? 'young ' : ''}${c.kind}</small></label><span style="opacity:.6">${describe(c, world, night)}</span></div>`).join('') + vpets.map(([k, i, a]) => `<div class="row pet" data-vp="${k}:${i}" style="cursor:pointer" title="Go and see"><label>${k === 'dog' ? '🐾' : '🐈'} ${a.name} <small style="opacity:.55">${k} · ${a.v.name}</small></label></div>`).join('');
  if ($('censusPets').innerHTML !== petHtml) $('censusPets').innerHTML = petHtml;   // only rebuild when it changed, so a click lands
  const vilHtml = critters.villages.length ? critters.villages.map((v, i) => `<div class="row vil" data-i="${i}" style="cursor:pointer" title="Go there"><label><i class="swatch" style="background:${hex(v.colour)}"></i>${v.name} <small style="opacity:.55">${TIERS[v.tier ?? 0]}</small></label><span>${critters.population(i)}</span></div>`).join('') : '<div class="row zero"><label>No villages yet</label></div>';
  if ($('censusVillages').innerHTML !== vilHtml) $('censusVillages').innerHTML = vilHtml;
  $('censusDate').textContent = dateLabel(); drawGraph(); renderMilestones();
  $('chronAll').textContent = chronAll ? 'Show fewer' : `Show all (${state.chron.length})`; $('chronAll').hidden = state.chron.length <= 8;
  $('censusChron').innerHTML = state.chron.length ? state.chron.slice(chronAll ? 0 : -8).reverse().map((e) => `<li><small>${e.d}</small>${e.t}${e.n > 1 ? ` <b>×${e.n}</b>` : ''}</li>`).join('') : '<li class="zero">Nothing has happened yet.</li>';
  $('censusWorld').innerHTML = (state.seasons ? row('Season', SEASONS[Math.floor(state.year * 4)]) : '') + row('Type', (WORLD_TYPES.find((t) => t[0] === state.preset) || [0, state.preset])[1]) + row('Weather', forecast()) + (state.granted ? row('Wishes granted', state.granted) : '') + (state.wish ? row('A wish', `${state.wish.v} ${WISHES.find((q) => q.id === state.wish.id)?.text || ''}`) : '') + row('Seed', state.seed || '—') + row('Size', `${W} × ${D}`) + row('Water', Math.round(world.totalWater())) + row('Trees', Math.round(world.count(WOOD) / 5)) + row('Huts', Math.round(world.count(19))) + (hens.length || dogs.length || cats.length ? row('Farmyard', [hens.length && `${hens.length} hen${hens.length > 1 ? 's' : ''}`, dogs.length && `${dogs.length} dog${dogs.length > 1 ? 's' : ''}`, cats.length && `${cats.length} cat${cats.length > 1 ? 's' : ''}`, chicks.length && `${chicks.length} chick${chicks.length > 1 ? 's' : ''}`, (() => { const n = litter.filter((y) => y.pup === 'puppy').length; return n && `${n} pupp${n > 1 ? 'ies' : 'y'}`; })(), (() => { const n = litter.filter((y) => y.pup === 'kitten').length; return n && `${n} kitten${n > 1 ? 's' : ''}`; })()].filter(Boolean).join(' · ')) : '') + (state.shrooms?.length ? row('Fairy rings', state.shrooms.length) : '');
}
$('chronAll').onclick = (e) => { e.stopPropagation(); chronAll = !chronAll; renderCensus(); };
$('bWorld').onclick = (e) => { e.stopPropagation(); labelDaily(); openSheet('worlds'); };
$('bSet').onclick = (e) => { e.stopPropagation(); openSheet('settings'); };
document.addEventListener('pointerdown', (e) => { if (!sheets.some((s) => $(s).contains(e.target)) && !$('ctl').contains(e.target) && !$('brand').contains(e.target)) { for (const s of sheets) $(s).classList.remove('open'); $('brand').classList.remove('on'); } });
const showHelp = (v) => { $('help').classList.toggle('open', v); if (v) { const pn = $('help').querySelector('.panel'); if (pn) pn.scrollTop = 0; } };   // always open at the top
$('bHelp').onclick = () => showHelp(true);
// ---- music: a calm theme made with ElevenLabs, looped quietly under the soundscape; starts on the first click
// played through Web Audio so the loop is seamless; a plain <audio> element is the fallback
if (themeMp3.length < 20) $('gMusic').closest('.row').style.display = 'none';   // lite build: no music
const music = new Audio(themeMp3); music.loop = true; music.preload = 'auto';
let musicOn = true, musicVol = 0.35, musicBuf = null, musicSrc = null, musicGain = null, musicLoading = false;
try { const m = JSON.parse(localStorage.getItem('brimful-music') || 'null'); if (m) { musicOn = !!m.on; musicVol = +m.vol || 0; } } catch { /* unavailable */ }
$('gMusic').checked = musicOn; $('gMusicVol').value = Math.round(musicVol * 100);
const musicPlaying = () => !!musicSrc || !music.paused;
function stopMusic() {
  if (musicSrc) { const s0 = musicSrc, g = musicGain, ctx = sound.ctx; g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); setTimeout(() => { try { s0.stop(); } catch { /* already stopped */ } }, 1200); musicSrc = null; }
  music.pause();
}
function startMusic() {
  const ctx = sound.ctx;
  if (!ctx) { music.volume = musicVol * 0.6; music.play().catch(() => { /* waits for a click */ }); return; }
  if (!musicBuf) {
    if (musicLoading) return; musicLoading = true;
    fetch(themeMp3).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => { musicBuf = buf; musicLoading = false; if (musicOn && $('gSound').checked && !document.hidden) startMusic(); })
      .catch(() => { musicLoading = false; music.volume = musicVol * 0.6; music.play().catch(() => {}); });   // fall back to the <audio> element
    return;
  }
  if (musicSrc) return;
  musicGain ||= ctx.createGain(); musicGain.connect(ctx.destination);
  musicGain.gain.setValueAtTime(0, ctx.currentTime); musicGain.gain.linearRampToValueAtTime(musicVol * 0.6, ctx.currentTime + 4);   // fade in gently
  musicSrc = ctx.createBufferSource(); musicSrc.buffer = musicBuf; musicSrc.loop = true; musicSrc.connect(musicGain); musicSrc.start();
}
function syncMusic() {
  try { localStorage.setItem('brimful-music', JSON.stringify({ on: musicOn, vol: musicVol })); } catch { /* unavailable */ }
  if (musicOn && $('gSound').checked && !document.hidden) startMusic(); else stopMusic();
}
$('gMusic').onchange = (e) => { musicOn = e.target.checked; syncMusic(); };
$('gMusicVol').oninput = (e) => { musicVol = e.target.value / 100; music.volume = musicVol * 0.6; if (musicGain) musicGain.gain.setTargetAtTime(musicVol * 0.6, sound.ctx.currentTime, 0.1); try { localStorage.setItem('brimful-music', JSON.stringify({ on: musicOn, vol: musicVol })); } catch { /* unavailable */ } };
document.addEventListener('visibilitychange', () => { if (document.hidden) stopMusic(); else if (musicOn && $('gSound').checked && sound.ctx) syncMusic(); });   // resume after the first Start only
$('bStart').onclick = () => { showHelp(false); sound.init(); syncMusic(); };
$('help').onclick = (e) => { if (e.target === $('help')) showHelp(false); };
$('bRelease').onclick = () => release();
$('bView').onclick = () => setFP(!state.fp);

// ---------------------------------------------------------------- graphics settings
const DPR = window.devicePixelRatio || 1;
const LEVELS = [
  { res: 1 / DPR, shadows: 0, grass: 4, bloom: false, rays: false, tilt: false, detail: false, aa: false, motes: false, clouds: false },
  { res: Math.min(DPR, 1.25) / DPR, shadows: 1024, grass: 8, bloom: true, rays: false, tilt: false, detail: true, aa: false, motes: true, clouds: true },
  { res: Math.min(DPR, 1.5) / DPR, shadows: 2048, grass: 12, bloom: true, rays: true, tilt: true, detail: true, aa: false, motes: true, clouds: true },
  { res: Math.min(DPR, 2) / DPR, shadows: 4096, grass: 18, bloom: true, rays: true, tilt: true, detail: true, aa: true, motes: true, clouds: true },
];
const LEVEL_NAMES = ['Low', 'Medium', 'High', 'Ultra'];
const touchy = matchMedia('(pointer: coarse)').matches;
// tablets and phones (an iPad reports itself as a Mac, but one with a touch screen) start light and stay light;
// MacBooks and PCs keep full quality
const TABLET = /iPad|iPhone|iPod|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1) || (touchy && innerWidth < 1400);
if (TABLET) KINDS.villager.cap = 40;   // tablets keep a smaller crowd so they stay smooth
const CEIL = TABLET ? 2 : 4;   // auto quality never climbs above Medium on a tablet
const gfx = { mode: 'auto', level: TABLET ? 0 : 2, ceil: CEIL, container: 'planter', ...LEVELS[TABLET ? 0 : 2] };
{ const s = ls.get(GFX_KEY); if (s && typeof s === 'object') Object.assign(gfx, s); if (gfx.mode === 'auto') { gfx.ceil = CEIL; gfx.level = Math.min(gfx.level, CEIL - 1); Object.assign(gfx, LEVELS[gfx.level]); } }
let appliedShadow = -1, appliedAA = null, appliedGrass = -1, usePost = true;
function applyGfx(save = true) {
  renderer.setPixelRatio(Math.max(0.4, DPR * gfx.res));
  if (gfx.shadows !== appliedShadow) {
    appliedShadow = gfx.shadows; sun.castShadow = gfx.shadows > 0;
    if (gfx.shadows) { sun.shadow.mapSize.set(gfx.shadows, gfx.shadows); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    solidMat.needsUpdate = floraMat.needsUpdate = true;
  }
  if (gfx.grass !== appliedGrass) { appliedGrass = gfx.grass; setGrassDensity(gfx.grass); world.dirty.fill(1); }
  usePost = gfx.bloom || gfx.rays || gfx.tilt;
  if (appliedAA !== gfx.aa || !post) { appliedAA = gfx.aa; if (post) post.dispose(); post = makePost(renderer, scene, camera, gfx.aa ? 4 : 0); }
  post.bloom.enabled = gfx.bloom;
  U.uDetail.value = gfx.detail ? 1 : 0;
  setCritterShadows(gfx.shadows >= 2048);
  for (const c of critters.list) c.mesh.traverse((o) => { if (o.isMesh && o.material.name !== 'wing' && o.material.name !== 'glow') o.castShadow = gfx.shadows >= 2048 && !['glimmer', 'butterfly', 'songbird', 'bee', 'owl'].includes(c.kind); });
  motes.visible = gfx.motes;
  resize();
  // reflect in the panel
  $('gContainer').value = gfx.container || 'planter'; $('gAnimals').value = gfx.animals || 'low';
  $('gQ').value = gfx.mode === 'auto' ? 'auto' : gfx.mode === 'custom' ? 'custom' : String(gfx.level);
  $('gRes').value = Math.round(gfx.res * 100 * DPR / Math.max(1, Math.min(DPR, 2)) ); $('gRes').value = Math.round(gfx.res * 100);
  $('gResO').textContent = Math.round(gfx.res * 100) + '%'; $('gShadow').value = String(gfx.shadows);
  $('gGrass').value = gfx.grass; $('gGrassO').textContent = gfx.grass ? gfx.grass : 'off';
  for (const [id, k] of [['gBloom', 'bloom'], ['gRays', 'rays'], ['gTilt', 'tilt'], ['gDetail', 'detail'], ['gAA', 'aa'], ['gMotes', 'motes'], ['gClouds', 'clouds']]) $(id).checked = gfx[k] !== false;
  if (save) ls.set(GFX_KEY, gfx);
}
function setLevel(l, mode) { gfx.level = Math.max(0, Math.min(3, l)); gfx.mode = mode; Object.assign(gfx, LEVELS[gfx.level]); applyGfx(); }
$('gRes').min = 30; $('gRes').max = 100;
$('gQ').onchange = (e) => { const v = e.target.value; if (v === 'auto') { gfx.ceil = CEIL; setLevel(Math.min(gfx.level, CEIL - 1), 'auto'); perf.reset(); } else if (v === 'custom') { gfx.mode = 'custom'; applyGfx(); } else setLevel(+v, 'fixed'); };
const custom = (fn) => (e) => { fn(e.target); gfx.mode = 'custom'; applyGfx(); };
$('gRes').oninput = custom((t) => { gfx.res = t.value / 100; });
$('gShadow').onchange = custom((t) => { gfx.shadows = +t.value; });
$('gGrass').oninput = custom((t) => { gfx.grass = +t.value; });
for (const [id, k] of [['gBloom', 'bloom'], ['gRays', 'rays'], ['gTilt', 'tilt'], ['gDetail', 'detail'], ['gAA', 'aa'], ['gMotes', 'motes'], ['gClouds', 'clouds']]) $(id).onchange = custom((t) => { gfx[k] = t.checked; });
$('gSound').onchange = (e) => { sound.init(); sound.setMuted(!e.target.checked); syncMusic(); };
function setSeasons(v) { state.seasons = !!v; $('gSeasons').checked = state.seasons; }
$('gSeasons').onchange = (e) => setSeasons(e.target.checked);
// natural disasters can be switched off for a calm world (a per-browser preference; powers still work by hand)
let calm = false; try { calm = localStorage.getItem('brimful-calm') === '1'; } catch { /* unavailable */ }
$('gDisasters').checked = !calm;
$('gDisasters').onchange = (e) => { calm = !e.target.checked; try { localStorage.setItem('brimful-calm', calm ? '1' : '0'); } catch { /* unavailable */ } if (calm) { state.dust = false; eruptT = 0; } };

// ---------------------------------------------------------------- cinematic: a slow drift around the world, controls hidden, until any input
const cine = {
  on: false, idle: 0, auto: true, t: 0, saved: null,
  start(auto) {
    if (this.on || critters.possessed) return;
    this.on = true; this.t = 0; this.saved = { ...camGoal }; document.body.classList.add('hideui', 'cine');
    if (!auto) toast('Cinematic: any key or click to stop');
  },
  stop() {
    if (!this.on) return;
    this.on = false; this.endShot(); document.body.classList.remove('hideui', 'cine');
    if (this.saved) Object.assign(camGoal, this.saved);
  },
  poke() { this.idle = 0; if (this.on) { this.stop(); return true; } return false; },
  update(dt) {
    if (!this.on) { this.idle += dt; if (this.auto && this.idle > 120 && !critters.possessed && !$('help').classList.contains('open')) this.start(true); return; }
    this.t += dt; this.shotT = (this.shotT || 0) + dt;
    if (!this.shot) camGoal.yaw += dt * 0.05;
    if (this.shot) {   // a close look at something going on
      const at = this.shot.at();
      if (!at || this.shotT > 14) { this.endShot(); return; }
      camGoal.tx = at[0] - W / 2; camGoal.tz = at[2] - D / 2; camGoal.ty = at[1]; camGoal.dist = 22 + 4 * Math.sin(this.shotT * 0.2);
      if (this.shotYaw === undefined) { const want = Math.atan2(-camGoal.tx, -camGoal.tz); this.shotYaw = camGoal.yaw + ((want - camGoal.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; }   // look from the middle of the world outwards, never from behind the wall
      camGoal.yaw = this.shotYaw + Math.sin(this.shotT * 0.12) * 0.5;
      for (let pitch = 0.36; pitch < 1.25; pitch += 0.08) {   // tilt up until the camera and its sight line clear the hills
        const cp = Math.cos(pitch), sp = Math.sin(pitch); let clear = true;
        for (const f of [0.35, 0.6, 0.85, 1]) { const x = at[0] + camGoal.dist * f * cp * Math.sin(camGoal.yaw), z = at[2] + camGoal.dist * f * cp * Math.cos(camGoal.yaw); if (world.groundY(x | 0, z | 0) + 1.2 > at[1] + camGoal.dist * f * sp) { clear = false; break; } }
        camGoal.pitch = pitch; if (clear) break;
      }
      return;
    }
    camGoal.pitch = 0.32 + 0.14 * Math.sin(this.t * 0.05);
    camGoal.dist = 105 * SF * (0.85 + 0.25 * Math.sin(this.t * 0.031));
    camGoal.tx = Math.sin(this.t * 0.023) * W * 0.12; camGoal.tz = Math.cos(this.t * 0.019) * D * 0.12; camGoal.ty = this.saved ? this.saved.ty : 10;
    if (this.shotT > 22) { this.shotT = 0; this.shot = cineSubject(); if (this.shot) { $('cineCap').textContent = this.shot.label; $('cineCap').classList.add('show'); } }
  },
  endShot() { this.shot = null; this.shotT = 0; this.shotYaw = undefined; $('cineCap').classList.remove('show'); },
};
// what the cinematic camera drops in on: a fisher at work, the balloon, a village, a named villager, an animal
function cineSubject() {
  const pick = [];
  for (const b of boats) if (b.mode !== 'moored') pick.push(() => ({ label: b.mode === 'fish' ? `A fisher of ${b.v.name}, waiting for a bite` : `A fisher of ${b.v.name}, rowing`, at: () => (b.g.parent && boats.includes(b) ? [b.g.position.x, b.g.position.y, b.g.position.z] : null) }));
  for (const k of kites) pick.push(() => ({ label: `${k.c.name || 'A villager'} flying a kite`, at: () => (kites.includes(k) ? [k.c.x, k.c.y + 3, k.c.z] : null) }));
  if (balloon) pick.push(() => ({ label: 'A balloon drifting over', at: () => (balloon ? [balloon.g.position.x, balloon.g.position.y, balloon.g.position.z] : null) }));
  critters.villages.forEach((v) => { if (!v.ruin) pick.push(() => ({ label: `${v.name}, a ${TIERS[v.tier ?? 0]} of ${critters.population(critters.villages.indexOf(v))} people`, at: () => (critters.villages.includes(v) ? [v.x + 0.5, world.groundY(v.x, v.z) + 1, v.z + 0.5] : null) })); });
  for (const d of dogs) pick.push(() => ({ label: `${d.name}, ${d.owner?.name ? d.owner.name + '\u2019s' : 'a village'} dog`, at: () => (dogs.includes(d) ? [d.x, d.y + 0.5, d.z] : null) }));
  for (const c of cats) if (!world.raining) pick.push(() => ({ label: `${c.name}, the cat of ${c.v.name}`, at: () => (cats.includes(c) ? [c.x, c.y + 0.4, c.z] : null) }));
  if (swans.length) pick.push(() => ({ label: cygnets.length ? 'Swans with their cygnets' : 'A pair of swans', at: () => (swans[0] ? [swans[0].x, swans[0].g.position.y + 0.5, swans[0].z] : null) }));
  for (const h of (state.castles || []).slice(0, 2)) pick.push(() => ({ label: h[3] === 'leaves' ? 'A pile of autumn leaves' : h[3] === 'snow' ? 'A snow fort' : 'A sandcastle on the beach', at: () => [h[0] + 0.5, h[1] + 0.5, h[2] + 0.5] }));
  const alive = critters.list.filter((c) => !c.dead);
  for (let k = 0; k < 4 && alive.length; k++) {
    const c = alive[(Math.random() * alive.length) | 0];
    pick.push(() => ({ label: c.kind === 'villager' && c.name ? `${c.name} of ${critters.villages[c.vid]?.name || 'the wilds'}` : c.name ? `${c.name} the ${c.kind}, ${describe(c, world, night).toLowerCase()}` : `${/^[aeiou]/.test(c.kind) ? 'An' : 'A'} ${c.kind}, ${describe(c, world, night).toLowerCase()}`, at: () => (c.dead ? null : [c.x, c.y + 0.5, c.z]) }));
  }
  for (let k = 0; k < 6 && pick.length; k++) {   // keep away from the walls so the camera has room
    const i = (Math.random() * pick.length) | 0, sub = pick[i](), at = sub.at();
    if (at && at[0] > 7 && at[2] > 7 && at[0] < W - 7 && at[2] < D - 7) return sub;
    pick.splice(i, 1);
  }
  return null;
}
let callsOn = true; try { callsOn = localStorage.getItem('brimful-calls') !== '0'; } catch { /* unavailable */ }
$('gCalls').checked = callsOn;
$('gCalls').onchange = (e) => { callsOn = e.target.checked; try { localStorage.setItem('brimful-calls', callsOn ? '1' : '0'); } catch { /* unavailable */ } };
let photoStyle = 'natural'; try { photoStyle = localStorage.getItem('brimful-photo') || 'natural'; } catch { /* unavailable */ }
$('gPhoto').value = photoStyle;
$('gPhoto').onchange = (e) => { photoStyle = e.target.value; try { localStorage.setItem('brimful-photo', photoStyle); } catch { /* unavailable */ } toast('Photos will be ' + e.target.selectedOptions[0].textContent.toLowerCase()); };
function photoFilter(g, w, h) {   // tint the picture by hand, so it works in every browser
  if (photoStyle === 'natural') return;
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], gg = d[i + 1], b = d[i + 2];
    if (photoStyle === 'mono') { const l = r * 0.3 + gg * 0.59 + b * 0.11; r = gg = b = Math.min(255, (l - 128) * 1.1 + 128); }
    else if (photoStyle === 'warm') { r = r * 1.08 + 10; gg = gg * 1.02 + 4; b = b * 0.9; }
    else { const l = r * 0.3 + gg * 0.59 + b * 0.11; r = l * 0.55 + r * 0.45 + 22; gg = l * 0.55 + gg * 0.45 + 10; b = l * 0.55 + b * 0.45 - 12; }   // vintage: faded, sepia-ish
    d[i] = Math.max(0, Math.min(255, r)); d[i + 1] = Math.max(0, Math.min(255, gg)); d[i + 2] = Math.max(0, Math.min(255, b));
  }
  if (photoStyle === 'vintage') {   // a soft dark edge
    const cx = w / 2, cy = h / 2, m = Math.hypot(cx, cy);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 1 - Math.max(0, Math.hypot(x - cx, y - cy) / m - 0.6) * 0.9, i = (y * w + x) * 4; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
  }
  g.putImageData(img, 0, 0);
}
let seasonLen = 1; try { const v = +localStorage.getItem('brimful-season'); if (v > 0) seasonLen = v; } catch { /* unavailable */ }
$('gSeason').value = String(seasonLen); if ($('gSeason').value !== String(seasonLen)) { seasonLen = 1; $('gSeason').value = '1'; }
$('gSeason').onchange = (e) => { seasonLen = +e.target.value || 1; try { localStorage.setItem('brimful-season', String(seasonLen)); } catch { /* unavailable */ } toast(`Seasons now last about ${Math.round(7.5 * seasonLen * 10) / 10} minutes`); };
try { cine.auto = localStorage.getItem('brimful-cine') !== '0'; } catch { /* unavailable */ }
$('gCine').checked = cine.auto;
$('gCine').onchange = (e) => { cine.auto = e.target.checked; try { localStorage.setItem('brimful-cine', cine.auto ? '1' : '0'); } catch { /* unavailable */ } };
for (const ev of ['pointerdown', 'wheel', 'touchstart']) addEventListener(ev, () => cine.poke(), { capture: true, passive: true });
$('gAnimals').onchange = (e) => { gfx.animals = e.target.value; ls.set(GFX_KEY, gfx); setAnimalStyle(gfx.animals); critters.restyle(); };
$('gContainer').onchange = (e) => { gfx.container = e.target.value; ls.set(GFX_KEY, gfx); buildContainer(); };

// Auto quality: watch real frame times, step down when it struggles, creep back up when there is clear headroom.
const perf = {
  n: 0, sum: 0, skip: 90, good: 0, fps: 60, best: 1000,
  reset() { this.n = 0; this.sum = 0; this.skip = 90; this.good = 0; },
  frame(ms) {
    if (ms > 2000) return;                      // tab was hidden
    if (this.skip > 0) { this.skip -= ms > 50 ? 6 : 1; return; }
    this.n++; this.sum += ms;
    if (this.n < 75 && this.sum < 2500) return;
    const avg = this.sum / this.n; this.n = 0; this.sum = 0; this.fps = 1000 / avg; this.best = Math.min(this.best, avg);
    if (gfx.mode !== 'auto') return;
    if (avg > 23 && gfx.level > 0) { gfx.ceil = gfx.level; setLevel(gfx.level - 1, 'auto'); this.reset(); toast(`Graphics set to ${LEVEL_NAMES[gfx.level]} to keep things smooth`); }
    else if (avg < this.best * 1.12 && avg < 18) { if (++this.good >= 6 && gfx.level + 1 < gfx.ceil && gfx.level < 3) { setLevel(gfx.level + 1, 'auto'); this.reset(); } }
    else this.good = 0;
  },
};

// ---------------------------------------------------------------- world setup, saving
function populate(villages) {
  if (state.preset === 'bare') return;
  const area = (W * D) / 4096 * (TABLET ? 0.6 : 1), n = (k) => Math.max(1, Math.round(k * area));   // tablets get fewer creatures to animate
  const left = { minnow: n(8), koi: n(2), duck: n(2), turtle: n(1), heron: n(state.preset === 'heronmarsh' ? 5 : 1), frog: n(3), crab: n(3), mossback: n(4), rabbit: n(4), deer: n(2), fox: n(1), beaver: n(state.preset === 'beaverponds' ? 5 : 1), bear: area >= 1.5 ? n(0.5) : 0, wolf: area >= 1.5 ? n(1.5) : 0, bee: n(4), butterfly: n(5), songbird: n(3), owl: n(1), glimmer: n(6) };
  let tries = 6000 * area;
  while (tries-- > 0 && Object.values(left).some((v) => v > 0)) {
    const x = 3 + rnd() * (W - 6), z = 3 + rnd() * (D - 6), gy = world.groundY(x, z), top = world.get(x | 0, gy - 1, z | 0);
    const s = world.surfAt(x, z), dep = world.depthAt(x, z);
    if (s > 0 && dep > 1.5 && left.minnow > 0) { critters.spawn('minnow', x, s - dep * 0.5, z, true); left.minnow--; }
    else if (s > 0 && dep > 1.8 && left.koi > 0) { critters.spawn('koi', x, s - dep * 0.5, z, true); left.koi--; }
    else if (s > 0 && dep > 0.3 && left.turtle > 0) { critters.spawn('turtle', x, s, z, true); left.turtle--; }
    else if (s > 0 && dep < 1 && left.heron > 0) { critters.spawn('heron', x, s, z, true); left.heron--; }
    else if (s > 0 && dep > 0.7 && left.duck > 0) { critters.spawn('duck', x, s, z, true); left.duck--; }
    else if (s > 0 && dep > 0.2 && dep < 1.5 && left.frog > 0) { critters.spawn('frog', x, s, z, true); left.frog--; }
    else if (s > 0 && dep < 1.2 && left.crab > 0) { critters.spawn('crab', x, s, z, true); left.crab--; }
    else if (s > 0 && dep > 0.4 && dep < 1.5 && left.beaver > 0) { critters.spawn('beaver', x, s, z, true); left.beaver--; }
    else if (top === TURF && s < 0) {
      const k = ['mossback', 'rabbit', 'deer', 'fox', 'bear', 'wolf', 'bee', 'butterfly', 'glimmer', 'songbird', 'owl'].find((q) => left[q] > 0 && rnd() < 0.3);
      if (k === 'wolf') { for (let j = 0; j < 3 && left.wolf > 0; j++) { critters.spawn('wolf', x + rnd() * 2, gy + 0.1, z + rnd() * 2, true); left.wolf--; } }   // wolves come in packs
      else if (k) { critters.spawn(k, x, gy + (['mossback', 'rabbit', 'deer', 'fox', 'bear'].includes(k) ? 0.1 : 2 + rnd() * 3), z, true); left[k]--; }
    }
  }
  // the newer animals live where their land is: camels on desert sand, goats on high rock, penguins on cold shores, flamingos in warm shallows
  const want = { camel: n(1.5), goat: n(1.5), penguin: n(3), flamingo: n(state.preset === 'flamingoflats' ? 7 : 1.5), squirrel: n(2), hedgehog: n(1), seal: n(state.preset === 'birdcliffs' ? 4 : 1.5), boar: n(1), moose: n(0.8), panda: n(1.5), crocodile: n(1), parrot: n(2.5) };
  for (let t = 0; t < 3000 * area && Object.values(want).some((v) => v > 0); t++) {
    const x = 3 + rnd() * (W - 6), z = 3 + rnd() * (D - 6), gy = world.groundY(x, z), top = world.get(x | 0, gy - 1, z | 0), bio = BIO[world.biome[(x | 0) + (z | 0) * W]];
    const s = world.surfAt(x, z), dep = world.depthAt(x, z), warm = !bio.snowy && [4, 11, 13, 18, 37, 38, 44, 35].includes(world.biome[(x | 0) + (z | 0) * W]);
    let k = null;
    if (s < 0 && top === SAND && bio.sandy && !bio.snowy && want.camel > 0) k = 'camel';
    else if (s < 0 && (top === STONE || (gy > 20 && !bio.sandy)) && want.goat > 0) k = 'goat';
    else if (bio.snowy && want.penguin > 0 && (s < 0 ? top !== AIR : dep > 0.5)) k = 'penguin';
    else if (warm && s > 0 && dep < 1.8 && want.flamingo > 0) k = 'flamingo';
    else if (s > 0 && dep > 1 && (bio.snowy || [10, 23, 24, 48, 50].includes(world.biome[(x | 0) + (z | 0) * W])) && want.seal > 0) k = 'seal';
    else if (s < 0 && top === TURF && [10, 26, 1, 50, 5, 24].includes(world.biome[(x | 0) + (z | 0) * W]) && want.moose > 0) k = 'moose';
    else if (s < 0 && top === TURF && world.biome[(x | 0) + (z | 0) * W] === 14 && want.panda > 0) k = 'panda';
    else if (s > 0 && dep < 2.5 && [6, 13, 7, 28, 20].includes(world.biome[(x | 0) + (z | 0) * W]) && want.crocodile > 0) k = 'crocodile';
    else if (s < 0 && [18, 7, 20, 41, 37].includes(world.biome[(x | 0) + (z | 0) * W]) && want.parrot > 0) k = 'parrot';
    else if (s < 0 && top === TURF && !bio.evergreen && BIO.indexOf(bio) !== 4 && bio.trees >= 1.2 && want.squirrel > 0) k = 'squirrel';
    else if (s < 0 && top === TURF && (bio.trees >= 1.5 || bio.tree === 'conifer' || bio.tree === 'spire') && want.boar > 0) k = 'boar';
    else if (s < 0 && top === TURF && !bio.snowy && !bio.sandy && want.hedgehog > 0 && rnd() < 0.3) k = 'hedgehog';
    if (!k) continue;
    const herd = k === 'penguin' || k === 'flamingo' || k === 'parrot' ? 3 : k === 'hedgehog' || k === 'moose' || k === 'crocodile' ? 1 : 2;
    for (let j = 0; j < herd && want[k] > 0; j++) { const px = x + rnd() * 2, pz = z + rnd() * 2; critters.spawn(k, px, s > 0 ? s : world.groundY(px, pz) + (k === 'parrot' ? 3 + rnd() * 3 : 0.1), pz, true); want[k]--; }
  }
  for (const v of villages || []) for (let k = 0, vid = critters.found(v.x, v.z); k < 2 + v.huts; k++) {
    const x = v.x + 0.5 + (rnd() - 0.5) * 5, z = v.z + 0.5 + (rnd() - 0.5) * 5;
    const c = critters.spawn('villager', x, world.groundY(x, z) + 0.1, z, true); if (c) { c.hx = v.x; c.hz = v.z; c.vid = vid; }
    if (k < 2) { const sx = v.x + (rnd() - 0.5) * 9, sz = v.z + (rnd() - 0.5) * 9, sh = critters.spawn('sheep', sx, world.groundY(sx, sz) + 0.1, sz, true); if (sh) { sh.hx = v.x; sh.hz = v.z; } }   // each village keeps a few sheep
  }
}
const SEED_A = ['amber', 'birch', 'clover', 'dusk', 'ember', 'fern', 'glade', 'heron', 'iris', 'juniper', 'kestrel', 'lichen', 'moss', 'nettle', 'otter', 'pebble', 'quill', 'reed', 'sorrel', 'thistle', 'umber', 'violet', 'willow', 'yarrow'];
const SEED_B = ['brook', 'cove', 'dell', 'fen', 'glen', 'hill', 'isle', 'knoll', 'lake', 'marsh', 'moor', 'pond', 'ridge', 'shore', 'vale', 'wood'];
const randomSeed = () => `${SEED_A[(Math.random() * SEED_A.length) | 0]}-${SEED_B[(Math.random() * SEED_B.length) | 0]}-${10 + ((Math.random() * 90) | 0)}`;
let worldGen = 0;
function newWorld(preset, w = W, d = D, seedText = randomSeed()) {
  worldGen++;
  try { unfollow(); } catch { /* not set up yet */ }
  state.seed = seedText;
  release(); resetScene();
  state.preset = preset; state.name = ''; state.day = 1; state.yearN = 1; state.chron = []; state.hist = []; state.festival = null; state.away = {}; state.rainbow = 0; try { prints.length = 0; state.decor = []; syncDecor(); } catch { /* not set up yet */ } state.weddings = 0; weddingT = 60; state.wish = null; state.granted = 0; wishT = 90; try { puddleMesh.count = 0; puddleT = 0; } catch { /* not set up yet */ } state.petalT = 0; state.petNames = {}; state.photos = 0; state.hay = []; try { syncHay(); } catch { /* not set up yet */ } state.shrooms = []; try { syncShrooms(); } catch { /* not set up yet */ } state.castles = []; try { syncCastles(); } catch { /* not set up yet */ } state.nests = []; try { syncNests(); } catch { /* not set up yet */ } state.picnics = []; try { syncPicnics(); } catch { /* not set up yet */ } try { for (const a of [...swans, ...cygnets, ...hens, ...chicks, ...dogs, ...cats, ...litter]) grid.remove(a.g); litter.length = 0; cygnets.length = 0; swans.length = hens.length = chicks.length = dogs.length = cats.length = 0; swanCd = 2; henCd = dogCd = catCd = 0; selectedDog = null; } catch { /* not set up yet */ } state.auroraT = 0; state.starfallT = 0; state.comet = null; state.ms = []; state.msQuiet = 2; state.dust = false; state.dustV = 0; state.dry = undefined; vents = []; ventT = 0; eruptT = 0; eruptCd = 90 + rnd() * 90; syncMills([]); syncLights([]); if (balloon) { grid.remove(balloon.g); balloon = null; } syncBridges([]); syncSnowmen([]); syncPumpkins([]);
  critters.clear();
  if (w !== WM.W || d !== WM.D) world.resize(w, d);
  const villages = generate(world, preset, seedText);
  buildStage();
  const was = booted; booted = false; populate(villages); booted = was;
  WM.setSeed(Math.random() * 1e9);   // from here on the world lives its own life   // no announcements for the villages a world starts with
  banners.sync(true);
  setRain(false); syncName();
  remesh(9999); water.update(world);   // fully drawn before the first frame
  autosave();
}
const snapshot = () => ({ v: 2, w: world.serialize(), c: critters.serialize(), tod: state.tod, tm: state.timeMode, preset: state.preset, rain: world.raining, storm: state.storm, snow: world.snowing, name: state.name, year: state.year, seasons: state.seasons, seed: state.seed, villages: critters.villages, day: state.day, yearN: state.yearN, chron: state.chron, hist: state.hist, comet: state.comet, mills: mills.map((m) => m.at), lights: lights.map((l) => l.at), bridges: bridges.map((b) => b.at), snowmen: snowmen.map((m) => m.at), pumpkins: pumpkins.map((p) => p.at), hay: state.hay || [], shrooms: state.shrooms || [], castles: state.castles || [], wish: state.wish || null, granted: state.granted || 0, nests: state.nests || [], picnics: state.picnics || [], petNames: state.petNames || {}, decor: state.decor || [], boats: boats.map((b) => [critters.villages.indexOf(b.v), +b.home[0].toFixed(1), +b.home[1].toFixed(1)]), away: state.away, ms: state.ms });
function restore(s) {
  worldGen++;
  if (!s || s.v !== 2 || !s.w) return false;
  try {
    release(); resetScene(); critters.clear();
    world.deserialize(s.w); buildStage(); critters.deserialize(s.c); critters.villages = Array.isArray(s.villages) ? s.villages : []; const was = booted; booted = false; critters.update(0, input, 0); booted = was; remesh(9999); water.update(world); banners.sync(true);
    state.tod = s.tod ?? 0.36; setTimeMode(s.tm in TIME_MODES ? s.tm : 'auto'); state.preset = s.preset || 'valley'; state.name = s.name || ''; state.year = s.year ?? 0.1; state.seed = s.seed || ''; state.day = s.day || 1; state.yearN = s.yearN || 1; state.chron = Array.isArray(s.chron) ? s.chron : []; state.hist = Array.isArray(s.hist) ? s.hist : []; syncMills(s.mills); syncLights(s.lights); syncBridges(s.bridges); syncSnowmen(s.snowmen); syncPumpkins(s.pumpkins); syncBoats(s.boats); state.hay = Array.isArray(s.hay) ? s.hay : []; syncHay(); state.shrooms = Array.isArray(s.shrooms) ? s.shrooms : []; syncShrooms(); state.castles = Array.isArray(s.castles) ? s.castles : []; syncCastles(); state.wish = s.wish && s.wish.v ? s.wish : null; state.granted = s.granted || 0; state.nests = Array.isArray(s.nests) ? s.nests : []; syncNests(); state.picnics = Array.isArray(s.picnics) ? s.picnics : []; syncPicnics(); state.petNames = s.petNames && typeof s.petNames === 'object' ? s.petNames : {}; for (const a of [...swans, ...cygnets, ...hens, ...chicks, ...dogs, ...cats, ...litter]) grid.remove(a.g); litter.length = 0; cygnets.length = 0; swans.length = hens.length = chicks.length = dogs.length = cats.length = 0; henCd = dogCd = catCd = 0; state.decor = Array.isArray(s.decor) ? s.decor : []; syncDecor(); state.away = s.away || {}; state.comet = s.comet || null; state.ms = Array.isArray(s.ms) ? s.ms : []; state.msQuiet = 2; setSeasons(s.seasons ?? true); setRain(!!s.rain || !!s.snow, !!s.storm, !!s.snow);
    syncName();
    return true;
  } catch (e) { console.warn('could not load world', e); return false; }
}
let warnedFull = false;
function autosave() {
  if (!ls.set(AUTO_KEY, snapshot()) && !warnedFull) { warnedFull = true; toast('Browser storage is full, so this world is not being autosaved. Delete a saved world to make room.'); }
}
function syncName() { $('wname').textContent = state.name || 'Brimful'; $('saveName').value = state.name; }

function renderSlots() {
  const idx = ls.get(INDEX_KEY) || [], el = $('slots');
  el.innerHTML = idx.length ? '' : '<small style="opacity:.6;padding:2px">No saved worlds yet. Worlds are kept in this browser.</small>';
  for (const s of idx) {
    const row = document.createElement('div'); row.className = 'slot';
    const info = document.createElement('div'); const b = document.createElement('b'); b.textContent = s.name;
    const sm = document.createElement('small'); sm.textContent = `${s.type} · ${s.w}×${s.d} · ${new Date(s.ts).toLocaleDateString()}`;
    info.append(b, sm);
    if (s.thumb) { const im = document.createElement('img'); im.src = s.thumb; im.alt = ''; im.className = 'thumb'; row.append(im); }
    const load = document.createElement('button'); load.className = 'ghost'; load.textContent = 'Load';
    load.onclick = () => { if (restore(ls.get('brimful-w-' + s.id))) { toast('Loaded ' + s.name); autosave(); } else toast('That save could not be read'); };
    const del = document.createElement('button'); del.className = 'ghost'; del.textContent = 'Delete';
    del.onclick = () => { if (del.dataset.sure) { ls.del('brimful-w-' + s.id); ls.set(INDEX_KEY, (ls.get(INDEX_KEY) || []).filter((q) => q.id !== s.id)); renderSlots(); } else { del.dataset.sure = 1; del.textContent = 'Sure?'; } };
    row.append(info, load, del); el.append(row);
  }
}
$('bSave').onclick = () => {
  const name = $('saveName').value.trim() || `${WORLD_TYPES.find((t) => t[0] === state.preset)?.[1] || 'World'} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  state.name = name;
  let idx = ls.get(INDEX_KEY) || [];
  let slot = idx.find((s) => s.name === name);
  if (!slot) { slot = { id: Date.now().toString(36) + ri(1e4).toString(36), name }; idx.unshift(slot); }
  Object.assign(slot, { type: WORLD_TYPES.find((t) => t[0] === state.preset)?.[1] || state.preset, w: W, d: D, ts: Date.now() });
  if (ls.set('brimful-w-' + slot.id, snapshot()) && ls.set(INDEX_KEY, idx)) { toast('Saved ' + name); syncName(); autosave(); thumbDue = (img) => { if (!img) return; const list = ls.get(INDEX_KEY) || [], it = list.find((q) => q.id === slot.id); if (it) { it.thumb = img; ls.set(INDEX_KEY, list); renderSlots(); } }; }
  else toast('Out of browser storage. Delete an old world first.');
  renderSlots();
};
// new-world form
let pickType = 'valley', refreshRecent = () => {};
{ // the world-type picker: grouped, searchable
  const groups = {};
  for (const [id, label, note, group] of WORLD_TYPES) (groups[group] ||= []).push([id, label, note]);
  const NEWEST = new Set(WORLD_TYPES.filter((t) => t[3] !== 'Special').slice(-12).map((t) => t[0]));
  const recent = (ls.get('brimful-recent') || []).filter((id) => WORLD_TYPES.some((t) => t[0] === id)).slice(0, 6);
  if (recent.length) groups.__recent = recent.map((id) => WORLD_TYPES.find((t) => t[0] === id).slice(0, 3));
  const order = Object.entries(groups).sort((a, b) => (b[0] === '__recent') - (a[0] === '__recent'));
  for (const [gk, list] of order) {
    const group = gk === '__recent' ? 'Recent' : gk;
    const h = document.createElement('h5'); h.textContent = group; $('types').append(h);
    const g = document.createElement('div'); g.className = gk === '__recent' ? 'grid recent' : 'grid'; $('types').append(g);
    for (const [id, label, note] of list) {
      const b = document.createElement('button'); b.className = 'pick'; b.dataset.t = id; b.dataset.q = (label + ' ' + note + ' ' + group).toLowerCase();
      b.innerHTML = `${label}${NEWEST.has(id) && gk !== '__recent' ? '<i class="newtag">new</i>' : ''}<small>${note}</small>`;
      b.onclick = () => { pickType = id; for (const q of $('types').querySelectorAll('.pick')) q.classList.toggle('on', q.dataset.t === id && !q.classList.contains('dup')); };
      b.ondblclick = () => $('bCreate').click();
      if (gk === '__recent') b.classList.add('dup');
      g.append(b);
    }
  }
  $('types').querySelector('.pick:not(.dup)').classList.add('on');
  refreshRecent = () => {   /* rebuild just the Recent row after a world is made */
    const box = $('types'), old = box.querySelector('.grid.recent');
    if (old) { old.previousElementSibling.remove(); old.remove(); }
    const ids = (ls.get('brimful-recent') || []).filter((id) => WORLD_TYPES.some((t) => t[0] === id)).slice(0, 6); if (!ids.length) return;
    const h = document.createElement('h5'); h.textContent = 'Recent'; const g = document.createElement('div'); g.className = 'grid recent';
    for (const id of ids) { const src = box.querySelector(`.pick:not(.dup)[data-t="${id}"]`); if (!src) continue; const b = src.cloneNode(true); b.classList.add('dup'); b.classList.remove('on'); b.querySelector('.newtag')?.remove(); b.onclick = src.onclick; b.ondblclick = src.ondblclick; g.append(b); }
    box.prepend(h, g);
  };
  $('typeFilter').placeholder = `Search ${WORLD_TYPES.length} world types`;   // keeps itself up to date as worlds are added
  $('typeFilter').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    for (const b of $('types').querySelectorAll('.pick')) b.hidden = !!q && !b.dataset.q.includes(q);
    for (const g of $('types').querySelectorAll('.grid')) { const any = [...g.children].some((b) => !b.hidden); g.hidden = !any; g.previousElementSibling.hidden = !any; }
  };
}
// world size: type any width and depth; sizes snap to whole 16-block chunks
const SIZE_MIN = 16, SIZE_MAX = 256;
const snapSize = (v) => Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round((+v || 64) / 16) * 16));
for (const [label, w, d] of [['Tiny', 32, 32], ['Small', 48, 48], ['Medium', 64, 64], ['Large', 96, 96], ['Huge', 160, 160], ['Giant', 256, 256], ['Long', 160, 48], ['Tall', 48, 160]]) {
  const b = document.createElement('button'); b.textContent = `${label} ${w}×${d}`; b.dataset.w = w; b.dataset.d = d;
  b.onclick = () => { $('wW').value = w; $('wD').value = d; sizeNote(); };
  $('sizeChips').append(b);
}
for (const el of [$('wW'), $('wD')]) {
  el.oninput = sizeNote;
  el.onchange = () => { el.value = snapSize(el.value); sizeNote(); };
  el.onkeydown = (e) => { if (e.key === 'Enter') $('bCreate').click(); };
}
$('wSeed').onkeydown = (e) => { if (e.key === 'Enter') $('bCreate').click(); };
function sizeNote() {
  const w = snapSize($('wW').value), d = snapSize($('wD').value), a = w * d;
  for (const b of $('sizeChips').children) b.classList.toggle('on', +b.dataset.w === w && +b.dataset.d === d);
  const snapped = w !== +$('wW').value || d !== +$('wD').value ? ` Will be ${w} × ${d}: sizes go in steps of 16, from 16 to 256.` : '';
  $('sizeNote').textContent = (a <= 4096 ? 'Runs well everywhere.' : a <= 9216 ? 'Roomy.' : a <= 25600 ? 'Large: wants a decent computer.' : a <= 40000 ? 'Huge: may run slowly.' : 'Giant: expect it to be slow, and saving may not fit.') + snapped;
  if (TABLET && a > 4096) $('sizeNote').textContent = 'Big for a tablet: may run slowly. Medium 64×64 or smaller is smoothest here.';
}
sizeNote();
function dailyWorld() {   // today's world: the date picks the type and the seed, so everyone gets the same one
  const t = new Date(), day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, pool = WORLD_TYPES.filter((t) => !['flat', 'bare', 'random'].includes(t[0]));
  let h = 7; for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) % 1000003;
  return { type: pool[h % pool.length], seed: 'day-' + day };
}
function labelDaily() { const d = dailyWorld(); $('bDaily').textContent = `Today: ${d.type[1]}`; $('bDaily').title = `World of the day: ${d.type[1]}, the same for everyone today`; }
labelDaily();
$('bDaily').onclick = () => {
  const d = dailyWorld(); pickType = d.type[0]; $('wSeed').value = d.seed;
  for (const q of $('types').querySelectorAll('.pick')) q.classList.toggle('on', q.dataset.t === pickType);
  $('bCreate').click();
};
$('bCreate').onclick = () => {
  if (pickType !== 'random') { ls.set('brimful-recent', [pickType, ...(ls.get('brimful-recent') || []).filter((id) => id !== pickType)].slice(0, 6)); refreshRecent(); }
  const w = snapSize($('wW').value), d = snapSize($('wD').value);
  $('wW').value = w; $('wD').value = d; sizeNote();
  $('worlds').classList.remove('open');
  const label = WORLD_TYPES.find((t) => t[0] === pickType)[1];
  toast(`Making a ${w} × ${d} ${label.toLowerCase()}…`);
  const sd = $('wSeed').value.trim() || randomSeed();
  setTimeout(() => { newWorld(pickType, w, d, sd); $('wSeed').value = ''; toast(`A fresh ${label.toLowerCase()}, ${w} × ${d}, seed ${sd}`); }, 30);   // let the toast paint before the work
};

// ---------------------------------------------------------------- picking
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function gridRay() {
  ndc.set((state.mx / innerWidth) * 2 - 1, -(state.my / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  return { o: { x: o.x + W / 2, y: o.y, z: o.z + D / 2 }, d: { x: d.x, y: d.y, z: d.z } };
}
// Walk the ray through the grid. Returns the first filled cell (c), the empty cell before it (p), and what was hit (m; -1 = water).
function pick() {
  const { o, d } = gridRay();
  const lo = [0, 0, 0], hi = [W, H, D], O = [o.x, o.y, o.z], Dr = [d.x, d.y, d.z];
  let t0 = 0, t1 = 1e9;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(Dr[a]) < 1e-9) { if (O[a] < lo[a] || O[a] > hi[a]) return null; continue; }
    let ta = (lo[a] - O[a]) / Dr[a], tb = (hi[a] - O[a]) / Dr[a]; if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
  }
  if (t0 > t1) return null;
  t0 += 1e-3;
  const c = [0, 0, 0], step = [0, 0, 0], tMax = [0, 0, 0], tDel = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const p = O[a] + Dr[a] * t0;
    c[a] = Math.min(hi[a] - 1, Math.max(0, Math.floor(p)));
    step[a] = Dr[a] > 0 ? 1 : -1;
    tDel[a] = Math.abs(1 / (Dr[a] || 1e-9));
    tMax[a] = t0 + ((Dr[a] > 0 ? c[a] + 1 - p : p - c[a]) * tDel[a]);
  }
  let prev = null;
  for (let n = 0; n < 700; n++) {
    const m = world.mat[c[0] + W * (c[2] + D * c[1])];
    const hit = m !== AIR && m !== STEAM && m !== FIRE ? m : world.wet(c[0], c[1], c[2]) ? -1 : 0;
    if (hit) return { c: { x: c[0], y: c[1], z: c[2] }, p: prev || { x: c[0], y: Math.min(H - 1, c[1] + 1), z: c[2] }, m: hit };
    prev = { x: c[0], y: c[1], z: c[2] };
    const a = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
    c[a] += step[a]; tMax[a] += tDel[a];
    if (c[a] < 0 || c[a] >= hi[a]) {
      if (a === 1 ? step[1] < 0 : prev.y < RIM) return { c: null, p: prev, m: 0 };
      return null;
    }
  }
  return null;
}

// ---------------------------------------------------------------- tools and powers
let pourLevel = 0, critterCd = 0, toolTick = 0;
const transients = [];   // short-lived things: meteors, lightning bolts, tornadoes
const live = new Set();  // their scene objects, so a world change can sweep them away

// Nothing from the old world may follow into a new or loaded one.
// ---------------------------------------------------------------- undo: whole-world snapshots taken before each stroke
const history = {
  past: [], future: [],
  snap() {
    return { mat: world.mat.slice(), aux: world.aux.slice(), biome: world.biome.slice(), wd: world.wd.slice(), c: critters.serialize(), v: JSON.parse(JSON.stringify(critters.villages)), w: W, d: D };
  },
  limit() { return Math.max(4, Math.min(30, Math.floor(60e6 / (world.mat.length * 2 + world.wd.length * 4 + 1)))); },   // about 60 MB of history at most
  push() {
    this.past.push(this.snap()); this.future.length = 0;
    while (this.past.length > this.limit()) this.past.shift();
    syncUndo();
  },
  apply(s) {
    if (s.w !== W || s.d !== D) return false;
    release(); inspect(null);
    for (const o of live) { grid.remove(o); o.geometry?.dispose(); }
    live.clear(); transients.length = 0; critters.skims = []; critters.paperBoats = [];
    world.mat.set(s.mat); world.aux.set(s.aux); world.biome.set(s.biome); world.wd.set(s.wd);
    for (const f of [world.fl, world.fr, world.ft, world.fb]) f.fill(0);
    world.colDirty.fill(1); world.dirty.fill(1); world.awake.fill(40); world.updateBeds(); world.wakeAllWater(); world.aggregate();
    critters.deserialize(s.c); critters.villages = s.v; banners.sync(true);
    return true;
  },
  undo() { const s = this.past.pop(); if (!s) { toast('Nothing to undo'); return; } this.future.push(this.snap()); if (this.apply(s)) toast('Undone'); syncUndo(); },
  redo() { const s = this.future.pop(); if (!s) { toast('Nothing to redo'); return; } this.past.push(this.snap()); if (this.apply(s)) toast('Redone'); syncUndo(); },
  clear() { this.past.length = 0; this.future.length = 0; syncUndo(); },
};
function syncUndo() { $('bUndo').disabled = !history.past.length; $('bRedo').disabled = !history.future.length; }
$('bUndo').onclick = () => history.undo();
$('bRedo').onclick = () => history.redo();

// ---- windmills: the sails are a scene object that turns with the wind; the mill itself is voxels
const mills = [];   // { at: [x, y, z], g }
const sailMat = new THREE.MeshLambertMaterial({ color: 0xefe6d2 }), frameMat = new THREE.MeshLambertMaterial({ color: 0x7a5232 });
function makeSails() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8).rotateX(Math.PI / 2), frameMat));
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.12), frameMat); spar.position.y = 1.8;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.7, 0.04), sailMat); cloth.position.set(0.42, 2.15, 0.02);
    spar.castShadow = cloth.castShadow = true; arm.add(spar, cloth); g.add(arm);
  }
  return g;
}
function addMill(at) {
  const g = makeSails(); g.position.set(at[0] + 0.5, at[1] + 0.5, at[2] + 1.05); g.rotation.z = rnd() * 6.28;
  grid.add(g); mills.push({ at, g });
}
function syncMills(list) { for (const m of mills) grid.remove(m.g); mills.length = 0; for (const at of list || []) addMill(at); }
function turnMills(dt) {
  for (let i = mills.length - 1; i >= 0; i--) {
    const m = mills[i];
    if (world.get(m.at[0], m.at[1], m.at[2]) !== 15) { grid.remove(m.g); mills.splice(i, 1); continue; }   // the mill was knocked down
    m.g.rotation.z -= dt * (0.6 + (world.raining ? 0.8 : 0) + (state.storm ? 1.2 : 0));
  }
}
// ---- bridges: a plank deck on posts where a road crosses water (drawn, not voxels, so rivers still run beneath)
const bridges = [];   // { at: [x0, y0, z0, x1, y1, z1], g }
const deckMat = new THREE.MeshLambertMaterial({ color: 0xa8784a }), postMat = new THREE.MeshLambertMaterial({ color: 0x6e4e30 });
function addBridge(at) {
  const [x0, y0, z0, x1, y1, z1] = at, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1, mid = (y0 + y1) / 2 + 0.12;
  const g = new THREE.Group(); g.position.set((x0 + x1) / 2 + 0.5, mid, (z0 + z1) / 2 + 0.5); g.rotation.order = 'YXZ'; g.rotation.y = Math.atan2(dx, dz); g.rotation.x = -Math.atan2(y1 - y0, len);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, len + 1), deckMat); plank.castShadow = plank.receiveShadow = true; g.add(plank);
  for (const sx of [-0.52, 0.52]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len + 0.8), postMat); rail.position.set(sx, 0.55, 0); g.add(rail);
    for (let t = -len / 2; t <= len / 2 + 0.01; t += Math.max(1.5, len / Math.ceil(len / 2))) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 0.1), postMat); post.position.set(sx, 0.3, t); g.add(post);
      const px = (x0 + x1) / 2 + Math.sin(g.rotation.y) * t, pz = (z0 + z1) / 2 + Math.cos(g.rotation.y) * t, bed = world.bedAt(px + 0.5, pz + 0.5), deck = mid + (y1 - y0) * (t / len);
      if (deck - bed > 0.3) { const pile = new THREE.Mesh(new THREE.BoxGeometry(0.14, deck - bed, 0.14), postMat); pile.position.set(sx, -(deck - bed) / 2, t); g.add(pile); }
    }
  }
  grid.add(g); bridges.push({ at, g }); world.decks = bridges.map((b) => b.at);
}
function syncBridges(list) { for (const b of bridges) grid.remove(b.g); bridges.length = 0; world.decks = []; for (const at of list || []) addBridge(at); }
// ---- snowmen: villagers build them on snowy ground in winter; they melt when spring comes
const snowmen = [];   // { at: [x, y, z], g }
const snowMat = new THREE.MeshLambertMaterial({ color: 0xf4f8ff }), coalMat = new THREE.MeshLambertMaterial({ color: 0x222226 }), carrotMat = new THREE.MeshLambertMaterial({ color: 0xff8a2a });
function addSnowman(at) {
  const g = new THREE.Group(); g.position.set(at[0] + 0.5, at[1], at[2] + 0.5); g.rotation.y = rnd() * 6.28;
  [[0.42, 0.38], [0.3, 0.98], [0.22, 1.42]].forEach(([r, y]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), snowMat); b.position.y = y; b.castShadow = true; g.add(b); });
  for (const sx of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), coalMat); e.position.set(sx, 1.49, 0.19); g.add(e); }
  for (const y of [0.9, 1.05]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), coalMat); b.position.set(0, y, 0.29); g.add(b); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 6).rotateX(Math.PI / 2), carrotMat); nose.position.set(0, 1.42, 0.3); g.add(nose);
  for (const s of [1, -1]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 4), postMat); arm.position.set(s * 0.45, 1.08, 0); arm.rotation.z = s * -1.0; g.add(arm); }
  grid.add(g); snowmen.push({ at, g });
}
function syncSnowmen(list) { for (const m of snowmen) grid.remove(m.g); snowmen.length = 0; for (const at of list || []) addSnowman(at); }
function snowmanTick() {
  const winter = state.seasons && Math.floor(state.year * 4) === 3;
  if (!winter) {
    if (snowmen.length) { for (const m of snowmen) fx.burst(m.at[0] + 0.5, m.at[1] + 0.8, m.at[2] + 0.5, 14, 0xf4f8ff, 2); syncSnowmen([]); chronicle('The snowmen melted'); }
    return;
  }
  for (const v of critters.villages) {
    if (rnd() > 0.04 || snowmen.filter((m) => Math.hypot(m.at[0] - v.x, m.at[2] - v.z) < 14).length >= 2) continue;
    const a = rnd() * 6.283, r = 3 + rnd() * 7, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), gy = world.groundY(x, z);
    if (world.get(x, gy - 1, z) !== SNOW || world.wet(x, gy, z) || snowmen.some((m) => Math.abs(m.at[0] - x) < 2 && Math.abs(m.at[2] - z) < 2)) continue;
    addSnowman([x, gy - 0.7, z]); sound.blip(330, 0.15, 'triangle', 0.03); fx.burst(x + 0.5, gy, z + 0.5, 10, 0xffffff, 1.6);   // standing in the snow layer
    chronicle(`Children in ${v.name} built a snowman`);
  }
}
// ---- lanterns: after dark every villager walks about with a small warm light
const lanternGeo = new THREE.SphereGeometry(0.07, 8, 6), lanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.8) }), lanternHandle = new THREE.MeshLambertMaterial({ color: 0x3a2a1a });
// ---- hats: a villager's trade shows on their head (straw hat, woolly cap, sou'wester, felt cap, feathered hat)
const HAT = {
  farmer: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 12), hatMat(0xe2c46a)), new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10).translate(0, 0.07, 0), hatMat(0xd8b858))); return g; },
  woodcutter: () => new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.2, 1), hatMat(0xc0392b)),
  fisher: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hatMat(0xe8c020)), new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 12).translate(0, 0.0, -0.03), hatMat(0xe8c020))); return g; },
  builder: () => new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.1, 10).translate(0, 0.04, 0), hatMat(0x6a4a2e)),
  trader: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.13, 10).translate(0, 0.06, 0), hatMat(0x2e7a4a))); const f = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.26, 4).translate(0, 0.13, 0), hatMat(0xf0e0b0)); f.position.set(0.1, 0.06, 0); f.rotation.z = -0.6; g.add(f); return g; },
};
const hatMats = {}; function hatMat(c) { return (hatMats[c] ||= new THREE.MeshLambertMaterial({ color: c, flatShading: true })); }
let headY = 0, hatTick = 0, clockText = '';
function tickClock() {   // the little line under the world's name: time of day, day count, season and weather
  const sky = world.snowing ? '❄' : world.raining ? '☂' : night > 0.5 ? '☾' : '☀';
  const t = `${sky} Day ${state.day}${state.seasons ? ' · ' + SEASONS[Math.floor(state.year * 4) % 4] : ''}`;
  if (t !== clockText) { clockText = t; $('clock').textContent = t; }
}
// a little heart floats over animals you have named, so you can spot them up close
const heartShape = new THREE.Shape(); heartShape.moveTo(0, -0.12); heartShape.bezierCurveTo(-0.2, 0.02, -0.12, 0.16, 0, 0.07); heartShape.bezierCurveTo(0.12, 0.16, 0.2, 0.02, 0, -0.12);
const heartGeo = new THREE.ShapeGeometry(heartShape, 8), heartMat = new THREE.MeshBasicMaterial({ color: 0xff6f91, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
function markNamed() {
  for (const c of critters.list) {
    if (c.kind === 'villager' || c.dead) continue;
    if (c.name && !c.heart) { c.heart = new THREE.Mesh(heartGeo, heartMat); const box = new THREE.Box3().setFromObject(c.mesh); c.heart.position.y = (box.max.y - c.mesh.position.y) / (c.mesh.scale.y || 1) + 0.35; c.mesh.add(c.heart); }
    if (c.heart) c.heart.visible = cam.dist < 70;
  }
}
function heartsFaceCamera(t) { for (const c of critters.list) if (c.heart && c.heart.visible) { c.heart.quaternion.copy(c.mesh.quaternion).invert().multiply(camera.quaternion); c.heart.position.y += Math.sin(t * 2.5 + c.x) * 0.002; } }
const brollyCols = [0xe0504a, 0x3a86d0, 0xf0c03a, 0x52b870, 0xb866d0, 0xf08a3a].map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.25 }));
function umbrellas() {   // in the rain each villager out of the water carries an umbrella of their own colour
  const wet = world.raining && !world.snowing;
  for (const c of critters.list) {
    if (c.kind !== 'villager' || c.dead) continue;
    const want = wet && !c.swim && !c.onIce;
    if (want && !c.brolly) {
      const g = new THREE.Group(), i = [...(c.name || 'x')].reduce((n, ch) => n + ch.charCodeAt(0), 0) % brollyCols.length;
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.28, 8, 1, true), brollyCols[i]); canopy.position.y = 0.42; canopy.castShadow = true;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 4), crowMats.pole); shaft.position.y = 0.12;
      g.add(canopy, shaft); g.position.set(0.18, (headY || 1.2) - 0.15, 0); c.mesh.add(g); c.brolly = g;
    } else if (!want && c.brolly) { c.mesh.remove(c.brolly); c.brolly = null; }
  }
}
function scarves() {   // in winter everyone wraps up in a knitted scarf of their own colour
  const cold = state.seasons && Math.floor(state.year * 4) === 3;
  for (const c of critters.list) {
    if (c.kind !== 'villager' || c.dead) continue;
    if (cold && !c.scarf) {
      const i = [...(c.name || 'x')].reduce((n, ch) => n + ch.charCodeAt(0) * 3, 1) % brollyCols.length, g = new THREE.Group();
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.045, 6, 10), brollyCols[i]); wrap.rotation.x = Math.PI / 2; g.add(wrap);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.03), brollyCols[i]); tail.position.set(0.06, -0.12, 0.12); tail.rotation.z = 0.2; g.add(tail);
      g.position.y = (headY || 1.2) - 0.25; c.mesh.add(g); c.scarf = g;
    } else if (!cold && c.scarf) { c.mesh.remove(c.scarf); c.scarf = null; }
  }
}
let zTex = null, wowAt = null; const storytellers = new Set();   // wowAt: where and until when a fireworks show is on
const CHAT = ['…', '♥', '☺', '♪', '?', '!', '☀', '✿', '★', '☕', '☾'], chatTex = [];
function chatBubbles() {   // a little speech bubble over anyone chatting, the topic changing as they talk
  if (!chatTex.length) for (const g of CHAT) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
    x.fillStyle = '#fffaf0'; x.strokeStyle = '#7a5a48'; x.lineWidth = 3;
    x.beginPath(); x.ellipse(32, 26, 26, 20, 0, 0, 6.283); x.moveTo(24, 42); x.lineTo(20, 58); x.lineTo(36, 44); x.fill(); x.stroke();
    x.fillStyle = '#fffaf0'; x.fillRect(22, 38, 14, 6);
    x.fillStyle = g === '♥' ? '#e05a6a' : '#5a4038'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(g, 32, 27);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; chatTex.push(t);
  }
  if (!zTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
    x.fillStyle = '#eef0ff'; x.strokeStyle = '#3a3f6a'; x.lineWidth = 4; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.strokeText('z', 22, 42); x.fillText('z', 22, 42); x.font = 'bold 22px sans-serif'; x.strokeText('z', 44, 20); x.fillText('z', 44, 20);
    zTex = new THREE.CanvasTexture(cv); zTex.colorSpace = THREE.SRGBColorSpace;
  }
  const night = critters.night || 0;
  storytellers.clear(); { const seen = new Set(); for (const c of critters.list) if (c.kind === 'villager' && c.circle && !c.dead && !c.young && !seen.has(c.vid)) { seen.add(c.vid); storytellers.add(c); } } for (const c of critters.list) c.storyteller = storytellers.has(c);
  for (const c of critters.list) {
    const sleepy = !c.dead && !c.swim && !FLIERS[c.kind] && c.kind !== 'minnow' && c.kind !== 'koi' && (c.kind === 'villager' ? night > 0.75 && !c.walk && !c.chat && !c.circle && !c.stargazing : c.rest > 0 && night > 0.6 && c.kind !== 'owl');
    if (sleepy && !c.snooze) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, depthWrite: false, transparent: true })); sp.scale.set(0.6, 0.6, 1); c.mesh.add(sp); c.snooze = sp; }
    else if (!sleepy && c.snooze) { c.mesh.remove(c.snooze); c.snooze.material.dispose(); c.snooze = null; }
    if (c.snooze) { const ph = (performance.now() / 2200 + (c.name?.length || c.x)) % 1; c.snooze.position.set(0.15 + ph * 0.2, (c.kind === 'villager' ? headY || 1.2 : 0.9) + 0.3 + ph * 0.5, 0); c.snooze.material.opacity = Math.sin(ph * Math.PI); }
    if (c.kind !== 'villager') continue;
    const wow = wowAt && performance.now() < wowAt.until && !c.dead && Math.hypot(c.x - wowAt.x, c.z - wowAt.z) < (wowAt.r || 28) && Math.floor(performance.now() / 700 + (c.name?.length || 0)) % 3 !== 0;   // oohs and aahs at the fireworks
    const carol = !wow && !c.chat && c.circle && !c.dead && world.winter && Math.floor(performance.now() / 900 + (c.name?.length || 0)) % 3 !== 2;   // winter evenings: carols round the fire
    const story = !carol && !wow && !c.chat && c.circle && !c.dead && !world.winter && storytellers.has(c) && Math.floor(performance.now() / 1300) % 4 !== 3;   // by the evening fire one of them spins a tale
    const talking = wow || story || carol || (c.chat && !c.dead && Math.floor((c.chat.until - c.age) / 1.6) % 2 === (c.chat.first ? 1 : 0));   // they take turns
    if (talking && !c.bubble) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: chatTex[0], depthWrite: false })); sp.scale.set(0.85, 0.85, 1); sp.position.y = (headY || 1.2) + 0.6; c.mesh.add(sp); c.bubble = sp; }
    if (carol) c.bubble.material.map = chatTex[3];
    else if (story) c.bubble.material.map = chatTex[[0, 10, 8][Math.floor(performance.now() / 2600) % 3]];
    else if (talking && c.chat?.love && !wow) c.bubble.material.map = chatTex[1];
    else if (talking) c.bubble.material.map = wow ? chatTex[(Math.floor(performance.now() / 900) + (c.name?.length || 0)) % 2 ? 8 : 5] : chatTex[(Math.floor((c.chat.until - c.age) / 3.2) * 7 + (c.name?.length || 0)) % chatTex.length];
    else if (c.bubble) { c.mesh.remove(c.bubble); c.bubble.material.dispose(); c.bubble = null; }
  }
}
const lanternGlass = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.5) }), lanternFrame = new THREE.MeshLambertMaterial({ color: 0x3a2a20 }), lgGlass = new THREE.BoxGeometry(0.1, 0.13, 0.1), lgCap = new THREE.BoxGeometry(0.13, 0.03, 0.13), lgLoop = new THREE.BoxGeometry(0.02, 0.12, 0.02);
const basketMat = new THREE.MeshLambertMaterial({ color: 0xa8743a }), basketGeo = new THREE.CylinderGeometry(0.13, 0.1, 0.13, 8, 1, true), basketHandle = new THREE.TorusGeometry(0.1, 0.012, 4, 10, Math.PI), produceGeo = new THREE.SphereGeometry(0.05, 5, 4), produceMats = [0xe8502a, 0xf0a030, 0x8ac44a, 0xd82a3a].map((c) => new THREE.MeshLambertMaterial({ color: c }));
const toolWood = new THREE.MeshLambertMaterial({ color: 0x8a6440 }), toolIron = new THREE.MeshLambertMaterial({ color: 0x8a8c94 }), sackMat = new THREE.MeshLambertMaterial({ color: 0xc8a878 });
const TOOLS_OF = {   // what each trade carries about by day
  woodcutter: () => { const g = new THREE.Group(), h = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 4), toolWood), b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.03), toolIron); b.position.set(0.04, 0.22, 0); g.add(h, b); g.rotation.z = 0.25; return g; },
  fisher: () => { const g = new THREE.Group(), r = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.9, 4), toolWood); r.position.y = 0.35; g.add(r); g.rotation.x = -0.6; return g; },
  builder: () => { const g = new THREE.Group(), h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 4), toolWood), b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.05), toolIron); b.position.y = 0.14; g.add(h, b); return g; },
  trader: () => { const g = new THREE.Group(), s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), sackMat); s.scale.set(1, 1.2, 0.9); g.add(s); return g; },
  farmer: () => { const g = new THREE.Group(), h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.6, 4), toolWood), b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.06), toolIron); b.position.y = 0.3; g.add(h, b); g.rotation.z = 0.15; return g; },
};
const toolProto = {};
function tradeTools() {
  for (const c of critters.list) {
    if (c.kind !== 'villager') continue;
    const craft = critters.craftOf(c), want = !c.dead && !c.young && c.walk && night < 0.6 && !c.brolly && !c.lamp && !c.basket && !c.swim && TOOLS_OF[craft] ? craft : null;
    if (c.tool && c.toolOf !== want) { c.mesh.remove(c.tool); c.tool = null; }
    if (want && !c.tool) { const t = (toolProto[want] ||= TOOLS_OF[want]()).clone();   // clones share the shapes, so nothing piles up
      t.position.set(0.24, (headY || 1.2) * 0.42, 0.04); c.mesh.add(t); c.tool = t; c.toolOf = want; }
  }
}
function harvestBaskets() {   // autumn: farmers walk about with baskets of produce
  const autumn = state.seasons && Math.floor(state.year * 4) === 2;
  for (const c of critters.list) {
    if (c.kind !== 'villager') continue;
    const want = autumn && !c.dead && !c.young && c.walk && night < 0.6 && !c.brolly && !c.lamp && critters.craftOf(c) === 'farmer';
    if (want && !c.basket) {
      const g = new THREE.Group(), b = new THREE.Mesh(basketGeo, basketMat), h = new THREE.Mesh(basketHandle, basketMat); basketMat.side = THREE.DoubleSide; h.position.y = 0.06; g.add(b, h);
      for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(produceGeo, produceMats[k]); f.position.set(Math.cos(k * 1.6) * 0.06, 0.06, Math.sin(k * 1.6) * 0.06); g.add(f); }
      g.position.set(0.24, (headY || 1.2) * 0.4, 0.06); c.mesh.add(g); c.basket = g;
    } else if (!want && c.basket) { c.mesh.remove(c.basket); c.basket = null; }
  }
}
const sledMat = new THREE.MeshLambertMaterial({ color: 0xc8322a, flatShading: true }), runnerMat = new THREE.MeshLambertMaterial({ color: 0x5a3a24 }), sledDeck = new THREE.BoxGeometry(0.42, 0.06, 0.8), sledRunner = new THREE.BoxGeometry(0.04, 0.05, 0.9), sledCurl = new THREE.BoxGeometry(0.42, 0.18, 0.05);
let sledProto = null;
function sleds() {   /* winter: a little red sled under each child riding downhill, or towed behind on the way up */
  if (!sledProto) {
    sledProto = new THREE.Group(); const deck = new THREE.Mesh(sledDeck, sledMat); deck.position.y = 0.1; sledProto.add(deck);
    for (const sx of [-0.17, 0.17]) { const r = new THREE.Mesh(sledRunner, runnerMat); r.position.set(sx, 0.03, 0); sledProto.add(r); }
    const curl = new THREE.Mesh(sledCurl, sledMat); curl.position.set(0, 0.17, 0.4); curl.rotation.x = -0.5; sledProto.add(curl);
  }
  for (const c of critters.list) {
    if (c.kind !== 'villager') continue;
    const want = !c.dead && c.playing === 'sled' && c.sled;
    if (want && !c.sledMesh) { c.sledMesh = sledProto.clone(); c.mesh.add(c.sledMesh); }
    else if (!want && c.sledMesh) { c.mesh.remove(c.sledMesh); c.sledMesh = null; }
    if (c.sledMesh) { const s = 1 / (c.mesh.scale.x || 1); c.sledMesh.scale.setScalar(s); c.sledMesh.position.set(0, 0, c.sledding ? 0 : -0.9 * s); }
  }
}
function handLanterns() {   // after dark, anyone out walking carries a little lantern
  for (const c of critters.list) {
    if (c.kind !== 'villager') continue;
    const want = !c.dead && night > 0.6 && c.walk && !c.swim && !c.young && !c.brolly;
    if (want && !c.lamp) {
      const g = new THREE.Group(), glass = new THREE.Mesh(lgGlass, lanternGlass), cap = new THREE.Mesh(lgCap, lanternFrame), loop = new THREE.Mesh(lgLoop, lanternFrame);
      cap.position.y = 0.08; loop.position.y = 0.15; g.add(glass, cap, loop); g.position.set(-0.22, (headY || 1.2) * 0.42, 0.08); c.mesh.add(g); c.lamp = g;
    } else if (!want && c.lamp) { c.mesh.remove(c.lamp); c.lamp = null; }
  }
}
const daisyMats = [0xffffff, 0xfff07a, 0xffb0cc].map((c) => new THREE.MeshLambertMaterial({ color: c })), daisyGeo = new THREE.SphereGeometry(0.045, 5, 4), crownStem = new THREE.MeshLambertMaterial({ color: 0x5a9a4a });
function flowerCrowns() {   // spring: the children go about in daisy chains
  const spring = state.seasons && Math.floor(state.year * 4) === 0;
  for (const c of critters.list) {
    if (c.kind !== 'villager') continue;
    if (!headY && !c.dead && !c.young) { const box = new THREE.Box3().setFromObject(c.mesh); headY = (box.max.y - c.mesh.position.y) / (c.mesh.scale.y || 1); }   // measured once, from a grown-up
    const want = spring && c.young && !c.dead && headY;
    if (want && !c.crown) {
      const g = new THREE.Group(), ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 4, 12), crownStem); ring.rotation.x = Math.PI / 2; g.add(ring);
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, f = new THREE.Mesh(daisyGeo, daisyMats[k % 3]); f.position.set(Math.cos(a) * 0.16, 0.02, Math.sin(a) * 0.16); g.add(f); }
      g.position.y = headY - 0.08; c.mesh.add(g); c.crown = g;
    } else if (!want && c.crown) { c.mesh.remove(c.crown); c.crown.children[0].geometry.dispose(); c.crown = null; }
  }
}
function wearHats() {
  markNamed(); umbrellas(); scarves(); handLanterns(); flowerCrowns(); harvestBaskets(); tradeTools(); sleds();
  for (const c of critters.list) {
    if (c.kind !== 'villager' || c.dead) continue;
    const craft = critters.craftOf(c) || '';
    if (c.hatOf === craft && c.hatMesh?.parent === c.mesh) continue;
    if (c.hatMesh) c.mesh.remove(c.hatMesh);
    c.hatOf = craft; c.hatMesh = null;
    if (!craft || !HAT[craft]) continue;
    if (!headY) { const box = new THREE.Box3().setFromObject(c.mesh); headY = (box.max.y - c.mesh.position.y) / (c.mesh.scale.y || 1); }   // the top of a villager's head, measured once
    const h = HAT[craft](); h.position.y = headY - 0.06; h.traverse((o) => { o.castShadow = true; }); c.mesh.add(h); c.hatMesh = h;
  }
}
function lanterns() {
  const on = night > 0.55;
  for (const c of critters.list) {
    if (c.kind !== 'villager' || c.dead) continue;
    if (!c.lantern) {
      if (!on) continue;
      const g = new THREE.Group(), glow = new THREE.Mesh(lanternGeo, lanternMat), cap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.1), lanternHandle);
      cap.position.y = 0.08; g.add(glow, cap); g.position.set(0.34, 0.5, 0.06); c.mesh.add(g); c.lantern = g;
    }
    c.lantern.visible = on && !c.swim;
    if (on) c.lantern.position.y = 0.5 + Math.sin(c.t * 8) * 0.02;   // a little swing as they walk
  }
}
// ---- shooting stars: on clear nights a bright streak now and then crosses the sky
let starCd = 6, starWished = false;
function shootingStars(dt) {
  if (state.starfallT > 0) { state.starfallT -= dt; if (starCd > 0.7) starCd = 0.2 + Math.random() * 0.5; }   // a summoned starfall: one after another
  starCd -= dt;
  if (starCd > 0 || night < 0.75 || overcast > 0.3 || world.raining || world.snowing) return;
  starCd = 5 + Math.random() * 14; starWished = true; sound.blip(2400, 0.5, 'sine', 0.012);
  // a glowing trail high over the world, where the usual view looks
  const span = Math.max(W, D), x0 = W / 2 + (Math.random() - 0.5) * span * 1.4, z0 = D / 2 + (Math.random() - 0.5) * span * 1.4, y0 = H + 18 + Math.random() * 20;
  const ang = Math.random() * 6.283, sp = span * (1.2 + Math.random() * 0.6), vx = Math.cos(ang) * sp, vz = Math.sin(ang) * sp, vy = -sp * 0.25;
  let t = 0; const life = 0.7 + Math.random() * 0.5;
  transients.push((dt2) => {
    t += dt2;
    const k = Math.min(1, t / life), fade = Math.sin(k * Math.PI);
    for (let j = 0; j < 6; j++) { const u = t - j * 0.006; fx.emit(x0 + vx * u, y0 + vy * u, z0 + vz * u, 0, 0, 0, fade > 0.5 ? 0xfffbe8 : 0xcfe0ff, 0.25 + 0.2 * fade, 0); }
    return t >= life;
  });
}
// ---- pumpkins: in autumn village fields fill with pumpkins; they are gone by winter
const pumpkins = [];   // { at, g }
const pumpGeo = new THREE.SphereGeometry(0.3, 10, 7).scale(1, 0.72, 1), pumpMat = new THREE.MeshLambertMaterial({ color: 0xe8822a }), stemGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.14, 5);
function addPumpkin(at) {
  const g = new THREE.Group(), body = new THREE.Mesh(pumpGeo, pumpMat), stem = new THREE.Mesh(stemGeo, postMat);
  const sc = 0.7 + rnd() * 0.6; g.scale.setScalar(sc); body.position.y = 0.21; stem.position.y = 0.46; body.castShadow = true; g.add(body, stem);
  if ((at[0] * 7 + at[2] * 3) % 3 === 0) {   // every third one is carved: a face that glows after dark
    const face = new THREE.Group(), dark = new THREE.MeshBasicMaterial({ color: 0x2a1408 });
    for (const sx of [-0.09, 0.09]) { const eye = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 3), dark); eye.position.set(sx, 0.27, 0.27); eye.rotation.x = Math.PI / 2; face.add(eye); }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.03), dark); mouth.position.set(0, 0.15, 0.28); face.add(mouth);
    g.add(face); g.userData.face = face;
  }
  g.position.set(at[0] + 0.5, at[1], at[2] + 0.5); g.rotation.y = rnd() * 6.28; grid.add(g); pumpkins.push({ at, g });
}
const jackDark = new THREE.MeshBasicMaterial({ color: 0x2a1408 }), jackLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.6, 0.3) });
function lightPumpkins() { const lit = night > 0.4; for (const p of pumpkins) p.g.userData.face?.children.forEach((m) => { m.material = lit ? jackLit : jackDark; }); }
function syncPumpkins(list) { for (const p of pumpkins) grid.remove(p.g); pumpkins.length = 0; for (const at of list || []) addPumpkin(at); }
function pumpkinTick() {
  const autumn = state.seasons && Math.floor(state.year * 4) === 2;
  if (!autumn) { if (pumpkins.length) syncPumpkins([]); return; }
  if (pumpkins.length > critters.villages.length * 10) return;
  for (const v of critters.villages) for (let k = 0; k < 6; k++) {
    const x = Math.round(v.x + (rnd() - 0.5) * 18), z = Math.round(v.z + (rnd() - 0.5) * 18), gy = world.groundY(x, z);
    if (world.get(x, gy - 1, z) !== 20 && world.get(x, gy, z) !== 20) continue;   // only in a field
    if (pumpkins.some((p) => p.at[0] === x && p.at[2] === z) || rnd() > 0.25) continue;
    addPumpkin([x, world.get(x, gy - 1, z) === 20 ? gy - 1 : gy, z]);
    if (pumpkins.length === 1) chronicle('Pumpkins ripened in the fields');
  }
}
// ---- murmuration: at dusk a flock of starlings wheels over the land in one shifting cloud
const FLOCK = 70, flockGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.22, 0, 0), new THREE.Vector3(0.22, 0, 0), new THREE.Vector3(0, 0, 0.16)]);
flockGeo.computeVertexNormals();
const flock = new THREE.InstancedMesh(flockGeo, new THREE.MeshBasicMaterial({ color: 0x1c1a22, side: THREE.DoubleSide, transparent: true, opacity: 0 }), FLOCK);
flock.frustumCulled = false; flock.visible = false; grid.add(flock);
const flockSeed = Array.from({ length: FLOCK }, () => [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28, 0.6 + Math.random() * 0.8]);
const fm = new THREE.Matrix4(), fq = new THREE.Quaternion(), fe = new THREE.Euler(), fs = new THREE.Vector3(2.6, 2.6, 2.6), fp = new THREE.Vector3();
let flockA = 0, flockT = 0, flockLast = 0;
function murmuration(duskK) {
  const now = performance.now(), dt = flockLast ? Math.min(0.1, (now - flockLast) / 1000) * (state.paused ? 0 : 1) : 0; flockLast = now;
  const want = duskK > 0.35 && !world.raining && !world.snowing && !state.dust && gfx.level > 0 ? 1 : 0;
  flockA += (want - flockA) * Math.min(1, dt * 0.8);
  flock.visible = flockA > 0.02; if (!flock.visible) return;
  flock.material.opacity = flockA; flockT += dt;
  const t = flockT, cx = W / 2 + Math.sin(t * 0.07) * W * 0.3, cz = D / 2 + Math.cos(t * 0.05) * D * 0.3, cy = RIM + 12 + Math.sin(t * 0.11) * 3;
  const sx = 9 + Math.sin(t * 0.3) * 4, sz = 6 + Math.cos(t * 0.23) * 4;   // the cloud stretches and pinches as it turns
  for (let i = 0; i < FLOCK; i++) {
    const [a, b, c, sp] = flockSeed[i], u = t * sp * 0.9 + a;
    fp.set(cx + Math.sin(u) * sx * Math.cos(b + t * 0.2), cy + Math.sin(u * 1.3 + c) * 2.2, cz + Math.cos(u * 0.8 + b) * sz);
    fe.set(Math.sin(u * 6) * 0.6, -u + Math.PI / 2, 0); fq.setFromEuler(fe);
    fm.compose(fp, fq, fs); flock.setMatrixAt(i, fm);
  }
  flock.instanceMatrix.needsUpdate = true;
}
// ---- a hot-air balloon drifts across on fine days now and then
let balloon = null, balloonCd = 90 + Math.random() * 120;
function makeBalloon() {
  const g = new THREE.Group(), cols = [0xe85a4a, 0xf2d27a, 0x5a9ad8, 0xf4f0e6];
  for (let k = 0; k < 8; k++) {   // striped envelope: eight gores
    const gore = new THREE.Mesh(new THREE.SphereGeometry(2.2, 4, 12, k * Math.PI / 4, Math.PI / 4, 0, Math.PI * 0.78).scale(1, 1.18, 1), new THREE.MeshLambertMaterial({ color: cols[k % 4] }));
    gore.castShadow = true; g.add(gore);
  }
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.9), postMat); basket.position.y = -3.4; basket.castShadow = true; g.add(basket);
  for (const [x, z] of [[0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 3), postMat); r.position.set(x, -2.5, z); g.add(r); }
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.4) })); flame.position.y = -2.7; g.add(flame); g.userData.flame = flame;
  return g;
}
function balloonTick(dt) {
  if (!balloon) {
    balloonCd -= dt;
    if (balloonCd > 0 || night > 0.3 || world.raining || world.snowing || state.dust || overcast > 0.3) return;
    balloonCd = 240 + Math.random() * 300;
    const g = makeBalloon(), a = Math.random() * 6.283, r = Math.max(W, D) * 0.9;
    balloon = { g, x: W / 2 - Math.cos(a) * r, z: D / 2 - Math.sin(a) * r, vx: Math.cos(a), vz: Math.sin(a), sp: (1.1 + Math.random() * 0.6) * Math.max(1, Math.max(W, D) / 64), t: 0, y: RIM + 16 + Math.random() * 6 };
    grid.add(g); chronicle('A hot-air balloon drifted over');
    return;
  }
  const b = balloon; b.t += dt; b.x += b.vx * b.sp * dt; b.z += b.vz * b.sp * dt;
  b.g.position.set(b.x, b.y + Math.sin(b.t * 0.4) * 0.8, b.z); b.g.rotation.y += dt * 0.05;
  const burn = Math.sin(b.t * 0.9) > 0.3; if (burn && !b.burning) sound.boom(0.035, 0.9, 700); b.burning = burn;
  b.g.userData.flame.visible = burn && Math.random() > 0.2;   // short bursts of the burner
  if (Math.hypot(b.x - W / 2, b.z - D / 2) > Math.max(W, D) * 1.0 && b.t > 5) { grid.remove(b.g); balloon = null; }
}
// ---- whales: in a deep sea a whale sometimes breaches, arcs out of the water and crashes back in
let whaleCd = 60 + Math.random() * 120;
const whaleMat = new THREE.MeshLambertMaterial({ color: 0x3a4a5a, flatShading: true }), bellyMat = new THREE.MeshLambertMaterial({ color: 0xc8d0d4, flatShading: true });
function makeWhale() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7).scale(1.1, 1, 3.4), whaleMat); body.castShadow = true;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45).scale(1.05, 1, 3.2), bellyMat);
  const fluke = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.9), whaleMat); fluke.position.z = -3.9;
  const finL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.5), whaleMat); finL.position.set(1.3, -0.4, 1.0); finL.rotation.z = -0.5;
  const finR = finL.clone(); finR.position.x = -1.3; finR.rotation.z = 0.5;
  g.add(body, belly, fluke, finL, finR); g.scale.setScalar(1.25); return g;
}
function whaleTick(dt) {
  whaleCd -= dt; if (whaleCd > 0) return;
  whaleCd = 150 + Math.random() * 240;
  let spot = null;
  for (let k = 0; k < 200 && !spot; k++) { const x = 10 + Math.random() * (W - 20), z = 10 + Math.random() * (D - 20); if (world.depthAt(x, z) > 3.5 && world.depthAt(x + 5, z) > 2.5 && world.depthAt(x - 5, z) > 2.5) spot = [x, z]; }
  if (!spot) return;
  const g = makeWhale(), surf = world.surfAt(spot[0], spot[1]), dir = Math.random() * 6.283; grid.add(g); live.add(g);
  let t = 0, splashed = false;
  sound.boom(0.12, 1.2, 140); sound.blip(90, 1.4, 'sine', 0.06); chronicle('A whale breached'); state.whaleAt = spot;
  transients.push((dt2) => {
    t += dt2 / 4; const k = Math.min(1, t), arc = Math.sin(k * Math.PI);
    g.position.set(spot[0] + Math.sin(dir) * (k - 0.5) * 9, surf - 3 + arc * 7.5, spot[1] + Math.cos(dir) * (k - 0.5) * 9);
    g.rotation.set(-Math.cos(k * Math.PI) * 0.9, dir, Math.sin(k * Math.PI * 2) * 0.3, 'YXZ');
    if (k > 0.08 && k < 0.2 && Math.random() < 0.6) fx.burst(g.position.x, surf, g.position.z, 6, 0xd8f0f8, 3);
    if (k > 0.85 && !splashed) { splashed = true; fx.burst(g.position.x, surf + 0.3, g.position.z, 60, 0xe8f6ff, 6); world.ripple(g.position.x, g.position.z, 0.6); sound.boom(0.25, 1.4, 260); }
    if (k < 1) return false;
    grid.remove(g); live.delete(g); return true;
  });
}
// ---- skipping stones: children at the water's edge send flat stones hopping across the pond
const stoneGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.05, 7), stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a8a84, flatShading: true });
function skimTick() {
  const q = critters.skims; if (!q || !q.length) return;
  while (q.length) {
    const s = q.shift(); if (live.size > 400) continue;
    const g = new THREE.Mesh(stoneGeo, stoneMat); grid.add(g); live.add(g);
    const dx = Math.sin(s.a), dz = Math.cos(s.a), hops = 3 + Math.floor(Math.random() * 5);
    let x = s.x, z = s.z, y = s.y, hop = 0, len = 1.6 + Math.random() * 0.8, t = 0, y0 = s.y, gone = false;
    sound.blip(600, 0.05, 'triangle', 0.012);
    transients.push((dt) => {
      t += dt * 2.6 / Math.sqrt(len);
      const k = Math.min(1, t), surf = world.surfAt(x + dx * len, z + dz * len);
      const land = surf > 0 ? surf + 0.04 : y0 - 1;
      g.position.set(x + dx * len * k, y0 + (land - y0) * k + Math.sin(k * Math.PI) * len * 0.22, z + dz * len * k);
      g.rotation.y += dt * 25;
      if (k < 1) return false;
      x += dx * len; z += dz * len;
      if (surf < 0 || gone) { grid.remove(g); live.delete(g); return true; }
      fx.burst(x, surf + 0.05, z, 5, 0xe0f2ff, 1.4); world.ripple(x, z, 0.12); sound.blip(1100 + hop * 140, 0.04, 'sine', 0.01);
      if (++hop >= hops) { fx.burst(x, surf + 0.05, z, 8, 0xe0f2ff, 1.8); grid.remove(g); live.delete(g); return true; }
      y0 = surf + 0.04; len *= 0.72; t = 0; return false;
    });
  }
}
// ---- hopscotch: a chalked grid on flat ground near each hearth, where the children hop up and back
const hopTex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 192; const x = cv.getContext('2d'); x.strokeStyle = 'rgba(255,255,250,0.92)'; x.lineWidth = 3; x.fillStyle = 'rgba(255,255,250,0.92)'; x.font = 'bold 15px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const rows = [[1], [2], [3, 4], [5], [6, 7], [8]]; rows.forEach((r, i) => { const y0 = 192 - (i + 1) * 30 - 6; r.forEach((n, k) => { const w = 44 / r.length, x0 = 10 + k * w; x.strokeRect(x0, y0, w, 30); x.fillText(n, x0 + w / 2, y0 + 16); }); });
  x.beginPath(); x.arc(32, 14, 11, Math.PI, 0); x.stroke(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const hopMat = new THREE.MeshBasicMaterial({ map: hopTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), hopGeo = new THREE.PlaneGeometry(1, 3);
const hopGroup = new THREE.Group(); grid.add(hopGroup); let hopKey = '', hopCd = 0;
function syncHopscotch(dt) {
  if ((hopCd -= dt) > 0) return; hopCd = 5;
  const key = world.winter ? 'w' : critters.villages.filter((v) => !v.ruin).map((v) => (v.x | 0) + ',' + (v.z | 0)).join('|');
  if (key === hopKey) return; hopKey = key;
  while (hopGroup.children.length) hopGroup.remove(hopGroup.children[0]);
  critters.hopscotch = [];
  if (world.winter) return;
  for (const v of critters.villages) {
    if (v.ruin) continue; let found = null;
    for (let k = 0; k < 120 && !found; k++) {
      const a = (k * 2.4) % 6.283, r = 3 + (k % 5), x = Math.floor(v.x + Math.cos(a) * r), z = Math.floor(v.z + Math.sin(a) * r), [dx, dz] = k % 2 ? [1, 0] : [0, 1];
      let ok = x > 1 && z > 1 && x + dx * 2 < W - 1 && z + dz * 2 < D - 1; const y = ok ? world.groundY(x, z) : 0;
      for (let i = 0; i < 3 && ok; i++) { const cx = x + dx * i, cz = z + dz * i, m = world.get(cx, y, cz), g = world.get(cx, y - 1, cz); ok = world.groundY(cx, cz) === y && (m === 0 || m === 10) && (g === 3 || g === 26 || g === 2 || g === 4) && world.depthAt(cx + 0.5, cz + 0.5) < 0.02; }
      if (ok) found = { x0: x + 0.5, z0: z + 0.5, dx, dz, y };
    }
    if (!found) continue;
    critters.hopscotch.push(found);
    const m = new THREE.Mesh(hopGeo, hopMat); m.rotation.x = -Math.PI / 2; m.rotation.z = found.dx ? Math.PI / 2 : 0; m.position.set(found.x0 + found.dx, found.y + 0.02, found.z0 + found.dz); hopGroup.add(m);
  }
}
// ---- water lanterns: little glowing paper lanterns that drift on the water for a minute or so, then gutter out
const floatBase = new THREE.BoxGeometry(0.26, 0.05, 0.26), floatPaper = new THREE.BoxGeometry(0.2, 0.2, 0.2), floatGlow = [new THREE.Color(2.4, 1.3, 0.45), new THREE.Color(2.4, 0.9, 0.5), new THREE.Color(2.2, 1.6, 0.7)].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true }));
const floatWood = new THREE.MeshLambertMaterial({ color: 0x6a4a2a });
let lastFloat = null;
function floatLantern(x, z) {
  if (live.size > 420 || world.surfAt(x, z) < 0) return;
  const g = new THREE.Group(), mat = floatGlow[Math.floor(Math.random() * 3)].clone(), base = mat.color.clone(), p = new THREE.Mesh(floatPaper, mat), b = new THREE.Mesh(floatBase, floatWood); p.position.y = 0.14; g.add(b, p); grid.add(g); live.add(g);
  let a = Math.random() * 6.283, t = 0; const life = 50 + Math.random() * 40, spd = 0.12 + Math.random() * 0.1, ph = Math.random() * 9;
  transients.push((d) => {
    t += d; a += Math.sin(t * 0.3 + ph) * 0.2 * d; const nx = x + Math.sin(a) * spd * d, nz = z + Math.cos(a) * spd * d;
    if (world.surfAt(nx, nz) > 0 && world.depthAt(nx, nz) > 0.15) { x = nx; z = nz; } else a += 2;
    const surf = world.surfAt(x, z), fade = Math.min(1, Math.max(0, (life - t) / 6));
    if (surf < 0 || t > life) { grid.remove(g); live.delete(g); mat.dispose(); return true; }
    g.position.set(x, surf + Math.sin(t * 1.7 + ph) * 0.02, z); g.rotation.set(Math.sin(t * 1.3 + ph) * 0.05, a * 0.3, Math.sin(t * 1.1 + ph) * 0.05);
    const flick = 0.85 + Math.sin(t * 9 + ph) * 0.08 + Math.sin(t * 23 + ph) * 0.05; mat.opacity = fade; p.scale.setScalar(0.6 + 0.4 * fade); mat.color.copy(base).multiplyScalar(flick * (0.3 + 0.7 * fade));
    return false;
  });
}
// ---- paper boats: after rain, children set folded paper boats afloat; they drift and bob, then sink
const paperGeo = (() => { const g = new THREE.BufferGeometry(), v = [-0.16, 0, -0.07, 0.16, 0, -0.07, 0, 0.13, 0, -0.16, 0, 0.07, 0.16, 0, 0.07, 0, 0.13, 0, -0.1, 0, -0.07, 0.1, 0, -0.07, 0.1, 0, 0.07, -0.1, 0, -0.07, 0.1, 0, 0.07, -0.1, 0, 0.07, -0.16, 0, -0.07, -0.1, 0, -0.07, -0.1, 0, 0.07]; g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; })();
const paperMats = [0xfaf6ec, 0xf4d8a0, 0xd8e8f8].map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
function paperBoatTick(dt) {
  const q = critters.paperBoats; if (!q || !q.length) return;
  while (q.length) {
    const b = q.shift(); if (live.size > 400 || world.surfAt(b.x, b.z) < 0) continue;
    const g = new THREE.Mesh(paperGeo, paperMats[Math.floor(Math.random() * 3)]); g.scale.setScalar(1.6); grid.add(g); live.add(g);
    let x = b.x, z = b.z, a = b.a + (Math.random() - 0.5) * 0.8, t = 0, life = 16 + Math.random() * 10; const spin = (Math.random() - 0.5) * 0.4;
    sound.blip(900, 0.05, 'sine', 0.008);
    transients.push((d) => {
      t += d; a += spin * d; const nx = x + Math.sin(a) * 0.35 * d, nz = z + Math.cos(a) * 0.35 * d, s2 = world.surfAt(nx, nz);
      if (s2 > 0) { x = nx; z = nz; } else a += Math.PI * (0.5 + Math.random());
      const surf = world.surfAt(x, z), sink = Math.max(0, t - life) * 0.12;
      if (surf < 0 || sink > 0.4) { grid.remove(g); live.delete(g); return true; }
      g.position.set(x, surf - 0.01 - sink + Math.sin(t * 2.4) * 0.015, z); g.rotation.set(Math.sin(t * 1.9) * 0.08 + sink, a, Math.sin(t * 2.3) * 0.1);
      return false;
    });
  }
}
// ---- storks: in spring and summer a pair of storks nests on a chimney or two, now and then clattering their bills
const storkGroup = new THREE.Group(); grid.add(storkGroup); let storkKey = '', storkCd = 0;
const storkWhite = new THREE.MeshLambertMaterial({ color: 0xf4f2ec, flatShading: true }), storkBlack = new THREE.MeshLambertMaterial({ color: 0x1e1c1a, flatShading: true }), storkRed = new THREE.MeshLambertMaterial({ color: 0xd8442a }), storkNestMat = new THREE.MeshLambertMaterial({ color: 0x6a4a2a, flatShading: true });
function makeStork() {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.38), storkWhite); body.position.y = 0.52; g.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.26), storkBlack); wing.position.set(0, 0.56, -0.1); g.add(wing);
  const head = new THREE.Group(); head.position.set(0, 0.62, 0.16); g.add(head);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.07), storkWhite); neck.position.y = 0.12; const hd = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.11), storkWhite); hd.position.set(0, 0.26, 0.02);
  const bill = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.24), storkRed); bill.position.set(0, 0.25, 0.18); head.add(neck, hd, bill);
  for (const x of [-0.05, 0.05]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.025), storkRed); l.position.set(x, 0.21, 0); g.add(l); }
  g.userData.head = head; return g;
}
function syncStorks(dt) {
  if ((storkCd -= dt) > 0) return; storkCd = 7;
  const season = state.seasons ? Math.floor(state.year * 4) : 0, on = season <= 1, key = on ? critters.villages.filter((v) => !v.ruin).map((v) => (v.x | 0) + ',' + (v.z | 0)).join('|') + worldGen : 'off';
  if (key === storkKey) return; storkKey = key;
  while (storkGroup.children.length) storkGroup.remove(storkGroup.children[0]);
  if (!on) return;
  let n = 0;
  for (const v of critters.villages) {
    if (v.ruin || n >= 3 || (v.x * 7 + v.z * 3) % 3 > 1.6) continue;
    let got = false;
    for (let x = Math.max(1, Math.floor(v.x - 9)); x < Math.min(W - 1, v.x + 9) && !got; x++) for (let z = Math.max(1, Math.floor(v.z - 9)); z < Math.min(D - 1, v.z + 9); z++) {
      const y = world.groundY(x, z) - 1; if (world.get(x, y, z) !== 19 || world.get(x, y - 1, z) !== 16) continue;
      const nest = new THREE.Group(), ring = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.18, 8), storkNestMat); ring.position.y = 0.09; nest.add(ring);
      const st = makeStork(); st.position.y = 0.12; st.rotation.y = (x * 13 + z) % 6.28; nest.add(st); nest.userData.stork = st; nest.userData.ph = x + z;
      nest.position.set(x + 0.5, y + 1, z + 0.5); storkGroup.add(nest); n++; got = true; break;
    }
  }
}
function storkTick(t) {
  for (const nest of storkGroup.children) {
    const st = nest.userData.stork, ph = nest.userData.ph, cyc = (t * 0.25 + ph) % 9;
    const clatter = cyc < 1.2; st.userData.head.rotation.x = clatter ? -1.2 + Math.sin(t * 40) * 0.15 : Math.sin(t * 0.8 + ph) * 0.1;
    if (clatter && cyc < 0.03 && booted && callsOn && night < 0.5 && Math.hypot(nest.position.x - (cam.tx + W / 2), nest.position.z - (cam.tz + D / 2)) < 26) for (let k = 0; k < 8; k++) setTimeout(() => sound.blip(1400 + Math.random() * 200, 0.025, 'square', 0.006), k * 55);
  }
}
// ---- hammocks: a striped hammock slung between two posts; on fair days a grown-up dozes in it, gently swaying
const hammockMats = [0xe8604a, 0xf4e8d0, 0x4a8ac8].map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
function makeHammock(i) {
  const g = new THREE.Group(), L = 3, sag = 0.75, span = L * 0.74, N = 8, col = hammockMats[(i || 0) % 2 ? 2 : 0];
  for (const x of [-L / 2, L / 2]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 0.12), crowMats.pole); post.position.set(x, 0.95, 0); post.castShadow = true; g.add(post); }
  const ham = new THREE.Group(); ham.position.y = 1.7; g.add(ham);
  for (let k = 0; k < N; k++) {
    const x0 = -span / 2 + (k + 0.5) * span / N, y0 = -sag * (1 - (2 * x0 / L) ** 2), slope = sag * 8 * x0 / (L * L);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(span / N * 1.06, 0.035, 0.7), k % 2 ? hammockMats[1] : col); seg.position.set(x0, y0, 0); seg.rotation.z = Math.atan(slope); ham.add(seg);
  }
  for (const sg of [-1, 1]) { const ex = sg * span / 2, ey = -sag * (1 - (2 * ex / L) ** 2), rx = sg * L / 2 - sg * 0.06; for (const sz of [-0.3, 0.3]) { const len = Math.hypot(ex - rx, ey, sz), r = new THREE.Mesh(new THREE.BoxGeometry(0.015, len, 0.015), crowMats.sack); r.position.set((ex + rx) / 2, ey / 2, sz / 2); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ex - rx, ey, sz).normalize()); ham.add(r); } }
  g.userData.ham = ham; return g;
}
let hammockKey = '';
function syncHammocks() {
  const list = (state.decor || []).filter((d) => d[0] === 'hammock'), key = list.map((d) => d.join(',')).join('|');
  if (key === hammockKey && critters.hammocks) return; hammockKey = key;
  critters.hammocks = list.map((d) => ({ x: d[1] + 0.5, z: d[3] + 0.5, y: d[2] + 0.98, a: Math.atan2(Math.cos(d[4]), -Math.sin(d[4])) }));
}
function swayHammocks(t) { for (const [, g] of decorMeshes) if (g.userData.ham) { const busy = critters.list.some((c) => c.lounge && c.hmk && Math.abs(c.hmk.h.x - g.position.x) < 0.1 && Math.abs(c.hmk.h.z - g.position.z) < 0.1); g.userData.ham.rotation.x = Math.sin(t * 1.3 + g.position.x) * (busy ? 0.1 : 0.04); } }
// ---- bank anglers: a villager sits at the water's edge with a rod; the float bobs, dips, and now and then a fish comes flipping out
const anglers = new Map(), floatMat = new THREE.MeshLambertMaterial({ color: 0xe8402a }), floatGeo = new THREE.SphereGeometry(0.07, 6, 5), rodGeo = new THREE.CylinderGeometry(0.012, 0.022, 1.6, 4), catchGeo = new THREE.ConeGeometry(0.07, 0.3, 5), catchMat = new THREE.MeshLambertMaterial({ color: 0xa8b8c0, flatShading: true });
const iceHoleGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.02, 12), iceHoleMat = new THREE.MeshBasicMaterial({ color: 0x0e2a3a });
const _rodTip = new THREE.Vector3(), atBank = (c) => c.angle?.on && !c.walk && Math.hypot(c.x - c.angle.x, c.z - c.angle.z) < 0.8;
let anglerScan = 0;
function anglerTick(dt) {
  for (const [c, o] of anglers) if (c.dead || !atBank(c) || !critters.list.includes(c)) { grid.remove(o.rod, o.bob, o.line); if (o.hole) grid.remove(o.hole); o.line.geometry.dispose(); anglers.delete(c); }
  if ((anglerScan -= dt) <= 0) { anglerScan = 0.5; for (const c of critters.list) {
    if (c.kind !== 'villager' || !atBank(c) || anglers.has(c)) continue;
    const rod = new THREE.Mesh(rodGeo, toolWood), bob = new THREE.Mesh(floatGeo, floatMat), line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), kiteLine);
    grid.add(rod, bob, line); anglers.set(c, { rod, bob, line, bite: 4 + Math.random() * 10, dip: 0, t: Math.random() * 9 });
  } }
  for (const [c, o] of anglers) {
    const a = c.angle.a, sx = Math.sin(a), sz = Math.cos(a), ice = c.angle.ice, reach = ice ? 0.9 : 3, bx = c.x + sx * reach, bz = c.z + sz * reach, surf = ice ? world.groundY(Math.floor(bx), Math.floor(bz)) : world.surfAt(bx, bz);
    if (!ice && surf < 0) { c.angle.t = 0; continue; }
    if (ice && !o.hole) { o.hole = new THREE.Mesh(iceHoleGeo, iceHoleMat); grid.add(o.hole); o.bob.scale.setScalar(0.6); }
    if (o.hole) o.hole.position.set(bx, surf + 0.012, bz);
    o.t += dt; o.bite -= dt;
    if (o.bite <= 0 && !o.dip) { o.dip = 1.2; sound.blip(520, 0.06, 'sine', 0.01); }
    let bobY = surf + 0.03 + Math.sin(o.t * 2.2) * 0.025;
    if (o.dip) {
      o.dip -= dt; bobY -= 0.1 * (Math.sin(o.t * 22) * 0.5 + 0.5);
      if (o.dip <= 0) {
        o.dip = 0; o.bite = 15 + Math.random() * 30;
        if (Math.random() < 0.6) {   // landed one
          c.angle.got = (c.angle.got || 0) + 1; c.meal = (c.meal || 0) + 1; fx.burst(bx, surf + 0.1, bz, 10, 0xe0f2ff, 2); if (!ice) world.ripple(bx, bz, 0.15); sound.blip(780, 0.08, 'triangle', 0.015);
          const f = new THREE.Mesh(catchGeo, catchMat); grid.add(f); live.add(f); let k = 0;
          transients.push((d2) => { k += d2 * 1.4; const u = Math.min(1, k); f.position.set(bx + (c.x - bx) * u, surf + Math.sin(u * Math.PI) * 1.8 + (c.y + 0.6 - surf) * u, bz + (c.z - bz) * u); f.rotation.set(k * 14, a, Math.PI / 2); if (u < 1) return false; grid.remove(f); live.delete(f); return true; });
        } else if (!ice) world.ripple(bx, bz, 0.08);
      }
    }
    o.bob.position.set(bx, bobY, bz);
    o.rod.position.set(c.x + sx * (ice ? 0.45 : 0.75), c.y + (ice ? 0.75 : 0.95), c.z + sz * (ice ? 0.45 : 0.75)); o.rod.scale.y = ice ? 0.5 : 1; o.rod.rotation.set(0, 0, 0); o.rod.rotateY(a); o.rod.rotateX((ice ? 1.2 : 0.95) + (o.dip ? Math.sin(o.t * 22) * 0.06 : 0));
    _rodTip.set(0, 0.8 * o.rod.scale.y, 0).applyQuaternion(o.rod.quaternion).add(o.rod.position);
    const pa = o.line.geometry.attributes.position; pa.setXYZ(0, _rodTip.x, _rodTip.y, _rodTip.z); pa.setXYZ(1, bx, bobY + 0.05, bz); pa.needsUpdate = true; o.line.geometry.computeBoundingSphere();
  }
}
// ---- fishing boats: a lakeside village keeps a rowboat; by day a fisher rows out, casts a line, and rows home at dusk
const boats = [];
const hullMat = new THREE.MeshLambertMaterial({ color: 0x8a5a34, flatShading: true }), trimMat = new THREE.MeshLambertMaterial({ color: 0xd8c8a0, flatShading: true }),
  coatMat = new THREE.MeshLambertMaterial({ color: 0x3a6a8a, flatShading: true }), skinMat = new THREE.MeshLambertMaterial({ color: 0xe0b090, flatShading: true }),
  lineMat = new THREE.LineBasicMaterial({ color: 0xf0f0e0, transparent: true, opacity: 0.7 });
function makeBoat() {
  const g = new THREE.Group(), hull = new THREE.BoxGeometry(0.62, 0.22, 1.3), pos = hull.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), z = pos.getZ(i); if (y < 0) pos.setX(i, pos.getX(i) * 0.55); if (z > 0.5) pos.setX(i, pos.getX(i) * (y < 0 ? 0.1 : 0.25)); }   // a narrow keel and a pointed bow
  hull.computeVertexNormals();
  const h = new THREE.Mesh(hull, hullMat); h.castShadow = true; g.add(h);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.08), trimMat); rim.position.set(0, 0.06, -0.1); g.add(rim);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.3, 7), coatMat); body.position.set(0, 0.26, -0.15); body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), skinMat); head.position.set(0, 0.48, -0.15);
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), hatMat(0xe8c020)); hat.position.set(0, 0.52, -0.16);
  g.add(body, head, hat);
  const oars = [];
  for (const sd of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.8).translate(0, 0, 0.0), trimMat); o.position.set(sd * 0.3, 0.12, -0.1); o.rotation.y = sd * 1.2; g.add(o); oars.push(o); }
  const rodGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.05, 0.3, -0.1), new THREE.Vector3(0.5, 0.75, 0.6)]);
  const rod = new THREE.Line(rodGeo, lineMat); rod.visible = false; g.add(rod);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.5, 0.75, 0.6), new THREE.Vector3(0.55, -0.4, 0.75)]);
  const fline = new THREE.Line(lineGeo, lineMat); fline.visible = false; g.add(fline);
  const bob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), hatMat(0xe03020)); bob.position.set(0.55, 0.0, 0.75); bob.visible = false; g.add(bob);
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), lanternHandle); pole.position.set(0, 0.3, 0.52); g.add(pole);
  const lamp = new THREE.Mesh(lanternGeo, lanternMat); lamp.position.set(0, 0.57, 0.52); lamp.scale.setScalar(1.3); lamp.visible = false; g.add(lamp);   // lit after dark
  g.scale.setScalar(1.35); g.userData = { oars, rod, fline, bob, lamp }; return g;
}
function deepCell(x0, z0, rMin, rMax, need = 0.7) {   // a random spot of open water in a ring around (x0, z0)
  for (let k = 0; k < 60; k++) {
    const a = Math.random() * 6.283, r = rMin + Math.random() * (rMax - rMin), x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
    if (x < 2 || z < 2 || x > W - 2 || z > D - 2) continue;
    if (world.depthAt(x, z) > need && world.depthAt(x + 0.6, z) > need * 0.6 && world.depthAt(x - 0.6, z) > need * 0.6 && world.depthAt(x, z + 0.6) > need * 0.6 && world.depthAt(x, z - 0.6) > need * 0.6) return [x, z];
  }
  return null;
}
let boatScan = 0;
function syncBoats(list) {   // a loaded world brings its boats back to their moorings
  for (const b of boats) { grid.remove(b.g); live.delete(b.g); } boats.length = 0;
  for (const [vi, x, z] of Array.isArray(list) ? list : []) { const v = critters.villages[vi]; if (v && world.depthAt(x, z) > 0.3) addBoat(v, [x, z], 5 + Math.random() * 20); }
  boatScan = 8;
}
function addBoat(v, home, wait) { const g = makeBoat(); grid.add(g); live.add(g); const b = { v, g, home, x: home[0], z: home[1], yaw: Math.random() * 6.283, mode: 'moored', t: wait, target: null, row: 0, roll: 0, pitch: 0 }; boats.push(b); return b; }
function boatTick(dt) {
  for (let i = boats.length - 1; i >= 0; i--) { const b = boats[i]; if (!critters.villages.includes(b.v) || !b.g.parent) { if (b.g.parent) grid.remove(b.g); live.delete(b.g); boats.splice(i, 1); } }
  if ((boatScan -= dt) <= 0) {   // now and then a village by deep water gets a boat
    boatScan = 6;
    for (const v of critters.villages) {
      if (v.ruin || boats.some((b) => b.v === v) || boats.length >= 8 || (v.tier || 0) < 1 && Math.random() < 0.5) continue;
      const home = deepCell(v.x + 0.5, v.z + 0.5, 3, 16, 0.8); if (!home) continue;
      addBoat(v, home, 5 + Math.random() * 20);
    }
  }
  for (const b of boats) {
    const { oars, rod, fline, bob, lamp } = b.g.userData, s = world.surfAt(b.x, b.z);
    lamp.visible = night > 0.45;
    b.t -= dt;
    if (b.mode === 'moored') {
      if (b.t <= 0 && night < 0.35 && !state.storm) { b.target = deepCell(b.home[0], b.home[1], 5, 22, 1.0); b.t = 6; if (b.target) { b.mode = 'out'; if (Math.random() < 0.15) chronicle(`A fisher from ${b.v.name} rowed out`); } }
    } else if (b.mode === 'fish') {
      if (Math.random() < dt * 0.06) {   // a bite
        fx.burst(b.x + Math.sin(b.yaw) * 0.6, Math.max(s, 0) + 0.1, b.z + Math.cos(b.yaw) * 0.6, 8, 0xc8d8e0, 1.6); sound.blip(880, 0.12, 'triangle', 0.02);
        b.v.fish = (b.v.fish || 0) + 1; if (b.v.fish % 25 === 0) chronicle(`The fishers of ${b.v.name} have landed ${b.v.fish} fish`);
      }
      if (b.t <= 0 || night > 0.55 || state.storm) { b.mode = 'home'; b.target = b.home; }
    }
    if ((b.mode === 'out' || b.mode === 'home') && b.target) {
      const dx = b.target[0] - b.x, dz = b.target[1] - b.z, dist = Math.hypot(dx, dz);
      if (dist < 0.4) { if (b.mode === 'out') { b.mode = 'fish'; b.t = 25 + Math.random() * 40; } else { b.mode = 'moored'; b.t = 30 + Math.random() * 60; } }
      else {
        let want = Math.atan2(dx, dz), turn = ((want - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; b.yaw += Math.max(-dt * 1.6, Math.min(dt * 1.6, turn));
        const sp = 1.5 * dt * (Math.abs(turn) < 1 ? 1 : 0.3), nx = b.x + Math.sin(b.yaw) * sp, nz = b.z + Math.cos(b.yaw) * sp;
        if (world.depthAt(nx, nz) > 0.35) { b.x = nx; b.z = nz; } else { b.yaw += 0.8; if (b.t <= 0) { b.target = b.mode === 'out' ? deepCell(b.home[0], b.home[1], 4, 18, 1.0) : b.home; b.t = 6; if (!b.target) { b.mode = 'moored'; b.t = 20; } } }
        const was = Math.sin(b.row); b.row += dt * 5; if (Math.random() < dt * 1.5) world.ripple(b.x - Math.sin(b.yaw) * 0.7, b.z - Math.cos(b.yaw) * 0.7, 0.05);
        if (was < 0 && Math.sin(b.row) >= 0) { const d = Math.hypot(b.x - W / 2 - cam.tx, b.z - D / 2 - cam.tz); sound.swish(0.05 * Math.max(0, 1 - d / 22), 700 + Math.random() * 300, 0.3); }   // the oars dip
      }
    }
    const rowing = b.mode === 'out' || b.mode === 'home', fishing = b.mode === 'fish';
    oars.forEach((o, k) => { const sd = k ? 1 : -1; o.rotation.y = sd * (rowing ? 1.2 + Math.sin(b.row) * 0.45 : 1.5); o.rotation.z = sd * (rowing ? 0.25 + Math.cos(b.row) * 0.2 : 0.1); });
    rod.visible = fline.visible = bob.visible = fishing; if (fishing) bob.position.y = -0.05 + Math.sin(performance.now() / 400) * 0.03;
    if (s < 0) { b.g.position.set(b.x, world.groundY(Math.floor(b.x), Math.floor(b.z)) + 0.05, b.z); b.g.rotation.set(0.1, b.yaw, 0.15); continue; }   // the water drained away: it sits beached
    const fwd2 = world.surfAt(b.x + Math.sin(b.yaw) * 0.6, b.z + Math.cos(b.yaw) * 0.6), side = world.surfAt(b.x + Math.cos(b.yaw) * 0.4, b.z - Math.sin(b.yaw) * 0.4);
    b.pitch += ((fwd2 > 0 ? Math.atan2(s - fwd2, 0.6) : 0) - b.pitch) * Math.min(1, dt * 4);
    b.roll += ((side > 0 ? Math.atan2(side - s, 0.4) : 0) + Math.sin(performance.now() / 900 + b.home[0]) * 0.04 - b.roll) * Math.min(1, dt * 4);
    b.g.position.set(b.x, s + 0.02, b.z); b.g.rotation.set(b.pitch, b.yaw, b.roll, 'YXZ');
  }
}
// ---- falling leaves: in autumn orange and gold leaves flutter down from the trees near where you are looking
const LEAVES = 180, leafGeo = new THREE.PlaneGeometry(0.26, 0.18);
const leafMesh = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), LEAVES);
leafMesh.frustumCulled = false; for (let i = 0; i < LEAVES; i++) leafMesh.setColorAt(i, new THREE.Color(0xd9622b)); leafMesh.count = 0; grid.add(leafMesh);   // the colour buffer exists before the shader compiles
const showerCols = [0xffc0d8, 0xffffff, 0xf8a0c0, 0xffe0ec].map((c) => new THREE.Color(c));
const leafCols = [0xd9622b, 0xe8a032, 0xc0392b, 0xf0c040, 0xa8562a, 0xd88a2a].map((c) => new THREE.Color(c));
const fallen = []; let leafAcc = 0, leafKey = '';
const petalCols = new Map(); function petalCol(bio) { const c = Math.random() < 0.5 || !bio.flowers ? bio.petals : bio.flowers[(Math.random() * bio.flowers.length) | 0]; if (!petalCols.has(c)) petalCols.set(c, new THREE.Color(c)); return petalCols.get(c); }
const lfM = new THREE.Matrix4(), lfQ = new THREE.Quaternion(), lfE = new THREE.Euler(), lfS = new THREE.Vector3(), lfP = new THREE.Vector3();
function floorUnder(x, y, z) { for (let k = Math.floor(y); k > 0; k--) { const m = world.get(x, k - 1, z); if (OPAQUE[m] || m === SNOW) return k; } return 0; }
function leavesTick(dt) {
  const season = state.seasons ? Math.floor(state.year * 4) : -1, autumn = season === 2;
  const spring = season === 0 || season === 1 || !state.seasons;
  const rate = (autumn ? 40 : state.storm && season !== 3 ? 6 : spring ? 14 : 0) * (1 + U.uWind.value) * (saver ? 0.5 : 1);
  const key = `${state.seed}|${state.preset}|${W}x${D}`; if (key !== leafKey) { leafKey = key; fallen.length = 0; }   // a new world starts with none in the air
  leafAcc += rate * dt;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.min(26, Math.max(10, cam.dist * 0.3));
  for (let tries = 0; leafAcc >= 1 && tries < 40; tries++) {
    const x = Math.floor(cx + (Math.random() * 2 - 1) * r), z = Math.floor(cz + (Math.random() * 2 - 1) * r);
    if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue;
    const bio = BIO[world.biome[x + z * W]] || BIO[0];
    if (bio.evergreen || (!autumn && !state.storm && !bio.petals)) continue;   // pines keep their needles; outside autumn only blossom sheds
    let y = world.groundY(x, z) - 1;
    if (world.get(x, y, z) !== LEAF) continue;
    const petal = !autumn && bio.petals;
    while (y > 1 && world.get(x, y - 1, z) === LEAF) y--;   // drop from the underside of the canopy
    leafAcc -= 1;
    if (fallen.length >= LEAVES) fallen.shift();
    fallen.push({ x: x + Math.random(), y: y - 0.05, z: z + Math.random(), vx: 0, vz: 0, ph: Math.random() * 6.28, sp: 1.5 + Math.random() * 2, rest: -1, c: petal ? petalCol(bio) : leafCols[(Math.random() * leafCols.length) | 0], k: petal ? 0.6 : 1 });
  }
  if (leafAcc > 3) leafAcc = 3;
  if (state.petalT > 0) {   // the Petal shower power
    state.petalT -= dt;
    for (let k = 0; k < 4; k++) if (Math.random() < dt * 12) {
      const x = cx + (Math.random() * 2 - 1) * r, z = cz + (Math.random() * 2 - 1) * r; if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue;
      if (fallen.length >= LEAVES) fallen.shift();
      fallen.push({ x, y: world.groundY(x | 0, z | 0) + 6 + Math.random() * 6, z, vx: 0, vz: 0, ph: Math.random() * 6.28, sp: 1.5 + Math.random() * 2, rest: -1, c: showerCols[(Math.random() * showerCols.length) | 0], k: 1.1 });
    }
  }
  const wind = U.uWind.value, t = performance.now() / 1000;
  for (let i = fallen.length - 1; i >= 0; i--) {
    const f = fallen[i];
    if (f.rest >= 0) {
      f.rest += dt;
      if (f.wet === undefined) f.wet = world.depthAt(f.x, f.z) > 0.15;
      if (f.wet) {   // afloat: drift slowly with the breeze and turn as it goes
        f.ph += dt * 0.4; const nx = f.x + (wind * 0.25 + Math.sin(f.ph) * 0.08) * dt, nz = f.z + (wind * 0.12 + Math.cos(f.ph * 0.8) * 0.08) * dt;
        if (world.depthAt(nx, nz) > 0.1) { f.x = nx; f.z = nz; }
      }
      if (f.rest > (f.wet ? 16 : 6)) fallen.splice(i, 1);
      continue;
    }
    f.ph += dt * f.sp;
    f.vx += (Math.sin(f.ph) * 0.9 + wind * 0.8 - f.vx) * Math.min(1, dt * 2); f.vz += (Math.cos(f.ph * 0.7) * 0.6 + wind * 0.4 - f.vz) * Math.min(1, dt * 2);
    f.x += f.vx * dt; f.z += f.vz * dt; f.y -= (0.32 + Math.abs(Math.sin(f.ph)) * 0.28) * dt;
    if (f.x < 0.5 || f.z < 0.5 || f.x > W - 0.5 || f.z > D - 0.5) { fallen.splice(i, 1); continue; }
    const s = world.surfAt(f.x, f.z), g = floorUnder(f.x | 0, f.y, f.z | 0), floor = Math.max(s, g);
    if (f.y <= floor + 0.02) { f.y = floor + 0.02; f.rest = 0; }
  }
  leafMesh.count = fallen.length;
  fallen.forEach((f, i) => {
    const resting = f.rest >= 0, k = resting ? Math.max(0, 1 - Math.max(0, f.rest - (f.wet ? 14 : 4)) / 2) : 1;
    if (resting && world.surfAt(f.x, f.z) > 0) f.y = world.surfAt(f.x, f.z) + 0.02;   // floats on water
    lfE.set(resting ? -Math.PI / 2 : Math.sin(f.ph) * 1.1, resting && f.wet ? f.ph : f.ph * 0.6, resting ? 0 : Math.cos(f.ph * 1.3) * 0.8); lfQ.setFromEuler(lfE);
    lfP.set(f.x, f.y, f.z); lfS.setScalar(k * (f.k || 1)); lfM.compose(lfP, lfQ, lfS); leafMesh.setMatrixAt(i, lfM); leafMesh.setColorAt(i, f.c);
  });
  leafMesh.instanceMatrix.needsUpdate = true; if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
}
// ---- raindrop rings: in rain, little rings spread and fade on the water near where you are looking
const RINGS = 140, ringMesh = new THREE.InstancedMesh(new THREE.RingGeometry(0.78, 1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), RINGS);
ringMesh.frustumCulled = false; ringMesh.renderOrder = 3; for (let i = 0; i < RINGS; i++) ringMesh.setColorAt(i, new THREE.Color(0)); ringMesh.count = 0; grid.add(ringMesh);
const drops = []; let dropAcc = 0; const rgM = new THREE.Matrix4(), rgC = new THREE.Color(), rgQ = new THREE.Quaternion(), rgS = new THREE.Vector3(), rgP = new THREE.Vector3();
// puddles: after rain, little pools shine on paths and open ground, then dry up
const PUDDLES = 90, puddleMat = new THREE.MeshLambertMaterial({ color: 0x8ab4d8, transparent: true, opacity: 0.55, emissive: 0x2a4a6a, emissiveIntensity: 0.25, depthWrite: false });
const puddleMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 10).rotateX(-Math.PI / 2), puddleMat, PUDDLES);
puddleMesh.count = 0; puddleMesh.frustumCulled = false; puddleMesh.renderOrder = 1; grid.add(puddleMesh);
let puddleWet = false, puddleT = 0; const puddleSpots = [];
function puddles(dt) {
  const wet = world.raining && !world.snowing;
  if (puddleWet && !wet) {   // the rain has stopped: lay down puddles where it fell, near the camera
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.min(30, Math.max(12, cam.dist * 0.35)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let n = 0; puddleSpots.length = 0;
    for (let k = 0; k < 500 && n < PUDDLES; k++) {
      const x = Math.floor(cx + (Math.random() * 2 - 1) * r), z = Math.floor(cz + (Math.random() * 2 - 1) * r); if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue;
      const y = world.groundY(x, z), below = world.get(x, y - 1, z), here = world.get(x, y, z);
      if (![3, 26, 2].includes(below) || (here !== 0 && here !== TUFT) || world.wet(x, y, z) || (below === 3 && Math.random() < 0.6)) continue;   // mostly on paths and bare soil
      const s = 0.6 + Math.random() * 0.9; sc.set(s * (0.8 + Math.random() * 0.5), 1, s); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 3);
      const px = x + 0.2 + Math.random() * 0.6, pz = z + 0.2 + Math.random() * 0.6; m.compose(new THREE.Vector3(px, y + 0.03, pz), q, sc); puddleMesh.setMatrixAt(n++, m); puddleSpots.push([px, y, pz]);
    }
    puddleMesh.count = n; puddleMesh.instanceMatrix.needsUpdate = true; puddleT = 1;
  }
  puddleWet = wet;
  if (wet) { puddleMesh.count = 0; puddleT = 0; puddleSpots.length = 0; return; }
  if (puddleT > 0) { puddleT = Math.max(0, puddleT - dt / 80); puddleMat.opacity = 0.55 * Math.min(1, puddleT * 3); if (puddleT === 0) { puddleMesh.count = 0; puddleSpots.length = 0; } }
}
function rainRings(dt) {
  if (world.raining && !state.paused) {
    dropAcc += dt * (state.storm ? 110 : 60) * (saver ? 0.5 : 1);
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.min(30, Math.max(10, cam.dist * 0.35));
    for (let tries = 0; dropAcc >= 1 && tries < 60; tries++) {
      const x = cx + (Math.random() * 2 - 1) * r, z = cz + (Math.random() * 2 - 1) * r, sy = world.surfAt(x, z);
      if (sy < 0 || world.depthAt(x, z) < 0.15) continue;
      dropAcc -= 1; if (drops.length >= RINGS) drops.shift();
      drops.push({ x, y: sy + 0.04, z, t: 0, life: 0.6 + Math.random() * 0.5, r: 0.22 + Math.random() * 0.2 });
    }
    if (dropAcc > 4) dropAcc = 4;
  }
  for (let i = drops.length - 1; i >= 0; i--) { drops[i].t += dt; if (drops[i].t > drops[i].life) drops.splice(i, 1); }
  ringMesh.count = drops.length;
  drops.forEach((d, i) => {
    const k = d.t / d.life;
    rgP.set(d.x, d.y, d.z); rgS.setScalar(0.03 + d.r * k); rgM.compose(rgP, rgQ, rgS); ringMesh.setMatrixAt(i, rgM);
    rgC.setScalar((1 - k) * (1 - k)); ringMesh.setColorAt(i, rgC);
  });
  ringMesh.instanceMatrix.needsUpdate = true; ringMesh.instanceColor.needsUpdate = true;
}
// ---- leaping fish: now and then a minnow or koi near the camera jumps clear of the water and drops back with a splash
const leapGeo = new THREE.SphereGeometry(0.16, 8, 6).scale(0.55, 0.7, 1.6), leapTail = new THREE.ConeGeometry(0.12, 0.22, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.32);
const leapMats = { minnow: new THREE.MeshLambertMaterial({ color: 0xb8c8d0, flatShading: true }), koi: new THREE.MeshLambertMaterial({ color: 0xf08a3a, flatShading: true }) };
let leapCd = 6;
function leapTick(dt) {
  if ((leapCd -= dt) > 0) return;
  leapCd = 3 + Math.random() * 7;
  if (state.storm || world.snowing || night > 0.85) return;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.max(14, cam.dist * 0.4);
  const fish = critters.list.filter((c) => (c.kind === 'minnow' || c.kind === 'koi') && !c.dead && c !== critters.possessed && Math.abs(c.x - cx) < r && Math.abs(c.z - cz) < r && world.depthAt(c.x, c.z) > 0.6);
  if (!fish.length) return;
  const c = fish[(Math.random() * fish.length) | 0], surf = world.surfAt(c.x, c.z); if (surf < 0) return;
  const g = new THREE.Group(), m = leapMats[c.kind]; g.add(new THREE.Mesh(leapGeo, m), new THREE.Mesh(leapTail, m)); g.scale.setScalar(c.kind === 'koi' ? 1.4 : 1);
  grid.add(g); live.add(g);
  const dir = Math.random() * 6.283, len = 0.9 + Math.random() * 0.8, hi = 0.5 + Math.random() * 0.5, x0 = c.x, z0 = c.z; let t = 0, splashed = false;
  fx.burst(x0, surf + 0.05, z0, 6, 0xe6f4fa, 1.4); world.ripple(x0, z0, 0.05);
  transients.push((dt2) => {
    t += dt2 / 0.75; const k = Math.min(1, t);
    g.position.set(x0 + Math.sin(dir) * len * k, surf + Math.sin(k * Math.PI) * hi - 0.05, z0 + Math.cos(dir) * len * k);
    g.rotation.set(-Math.cos(k * Math.PI) * 1.1, dir, Math.sin(k * 9) * 0.25, 'YXZ');   // nose up, then over and down
    if (k >= 1 && !splashed) {
      splashed = true; fx.burst(g.position.x, surf + 0.05, g.position.z, 10, 0xe6f4fa, 1.8); world.ripple(g.position.x, g.position.z, 0.08);
      const d = Math.hypot(g.position.x - cx, g.position.z - cz); if (d < 25) sound.blip(600 + Math.random() * 300, 0.07, 'sine', 0.03 * (1 - d / 25));
    }
    if (k < 1) return false;
    grid.remove(g); live.delete(g); return true;
  });
}
// ---- kites: on breezy spring and summer days a villager now and then flies a kite, its string running up from their hand
const kites = []; let kiteCd = 20;
const kiteCols = [0xe04a3a, 0xf0b030, 0x3a8ad0, 0x4ab06a, 0xd060a0], kiteLine = new THREE.LineBasicMaterial({ color: 0xf4f0e6, transparent: true, opacity: 0.8 });
function makeKite(col) {
  const g = new THREE.Group(), geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.45, 0), new THREE.Vector3(0.3, 0, 0), new THREE.Vector3(0, -0.55, 0), new THREE.Vector3(-0.3, 0, 0)]);
  geo.setIndex([0, 1, 2, 0, 2, 3]); geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide })));
  const tail = new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3, 4, 5].map((k) => new THREE.Vector3(Math.sin(k) * 0.08, -0.55 - k * 0.18, 0)));
  g.add(new THREE.Line(tail, kiteLine));
  const string = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), kiteLine);
  g.scale.setScalar(1.6); return { g, string };
}
function kiteTick(dt) {
  const season = state.seasons ? Math.floor(state.year * 4) : 1;
  for (let i = kites.length - 1; i >= 0; i--) {
    const k = kites[i], c = k.c; k.t += dt;
    if (k.t > k.life || c.dead || c.swim || world.raining || night > 0.5 || !critters.list.includes(c)) { grid.remove(k.g); grid.remove(k.string); live.delete(k.g); live.delete(k.string); kites.splice(i, 1); continue; }
    const wind = 0.6 + U.uWind.value, rise = Math.min(1, k.t / 4), sway = Math.sin(k.t * 1.3 + k.ph) * 0.8;
    const kx = c.x + Math.cos(k.dir) * (3 + wind * 2) * rise + Math.sin(k.dir) * sway, kz = c.z + Math.sin(k.dir) * (3 + wind * 2) * rise - Math.cos(k.dir) * sway, ky = c.y + 1.4 + (4 + wind * 2) * rise + Math.sin(k.t * 2.1 + k.ph) * 0.3;
    k.g.position.set(kx, ky, kz); k.g.rotation.set(Math.sin(k.t * 1.7) * 0.25, -k.dir + Math.PI / 2, sway * 0.3);
    const pos = k.string.geometry.attributes.position; pos.setXYZ(0, c.x, c.y + 1.0, c.z); pos.setXYZ(1, kx, ky - 0.1, kz); pos.needsUpdate = true; k.string.geometry.computeBoundingSphere();
    c.walk = false;   // the flyer stands still and holds the string
  }
  if ((kiteCd -= dt) > 0) return;
  kiteCd = 12 + Math.random() * 25;
  if (kites.length >= 3 || world.raining || night > 0.3 || (season !== 0 && season !== 1) || U.uWind.value < 0.2) return;
  const cands = critters.list.filter((c) => c.kind === 'villager' && !c.dead && !c.swim && !c.circle && c !== critters.possessed && !kites.some((k) => k.c === c));
  if (!cands.length) return;
  const c = cands[(Math.random() * cands.length) | 0], { g, string } = makeKite(kiteCols[(Math.random() * kiteCols.length) | 0]);
  g.traverse((o) => { o.castShadow = true; }); grid.add(g, string); live.add(g); live.add(string);
  kites.push({ c, g, string, t: 0, life: 30 + Math.random() * 30, dir: Math.random() * 6.283, ph: Math.random() * 6 });
  if (booted && Math.random() < 0.25) chronicle(`${c.name || 'A villager'} of ${critters.villages[c.vid]?.name || 'the wilds'} flew a kite`);
}
// ---- snowball fights: on snowy winter days villagers near each other lob snowballs back and forth
const snowballGeo = new THREE.SphereGeometry(0.09, 8, 6), snowballMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
let snowCd = 8;
function snowballTick(dt) {
  if ((snowCd -= dt) > 0) return;
  snowCd = 2 + Math.random() * 5;
  const winter = state.seasons && Math.floor(state.year * 4) === 3;
  if (!winter || night > 0.4) return;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.max(16, cam.dist * 0.5);
  const vs = critters.list.filter((c) => c.kind === 'villager' && !c.dead && !c.swim && !c.onIce && c !== critters.possessed && Math.abs(c.x - cx) < r && Math.abs(c.z - cz) < r && (world.get(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z)) === SNOW || world.get(Math.floor(c.x), Math.floor(c.y - 0.5), Math.floor(c.z)) === SNOW));   // standing in the snow layer
  if (vs.length < 2) return;
  const a = vs[(Math.random() * vs.length) | 0], b = vs.filter((o) => o !== a && Math.hypot(o.x - a.x, o.z - a.z) < 6 && Math.hypot(o.x - a.x, o.z - a.z) > 1.2)[0];
  if (!b) return;
  const m = new THREE.Mesh(snowballGeo, snowballMat); m.castShadow = true; grid.add(m); live.add(m);
  const x0 = a.x, y0 = a.y + 1.1, z0 = a.z, d = Math.hypot(b.x - a.x, b.z - a.z); let t = 0;
  a.walk = false; a.heading = Math.atan2(b.x - a.x, b.z - a.z);
  transients.push((dt2) => {
    t += dt2 / (0.35 + d * 0.08); const k = Math.min(1, t);
    m.position.set(x0 + (b.x - x0) * k, y0 + (b.y + 0.9 - y0) * k + Math.sin(k * Math.PI) * (0.6 + d * 0.15), z0 + (b.z - z0) * k);
    if (k < 1) return false;
    fx.burst(m.position.x, m.position.y, m.position.z, 10, 0xffffff, 1.4); grid.remove(m); live.delete(m);
    if (Math.hypot(m.position.x - cx, m.position.z - cz) < 20) sound.blip(240 + Math.random() * 60, 0.06, 'triangle', 0.025);
    if (!b.dead && Math.random() < 0.6) snowCd = Math.min(snowCd, 0.6);   // the target throws one back
    return true;
  });
}
// ---- waterfall spray: where water tumbles off a ledge into the pool below, a fine mist drifts up
function fallSpray() {
  if (!gfx.motes || world.snowing) return;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.min(28, Math.max(10, cam.dist * 0.35));
  for (let k = 0; k < 24; k++) {
    const x = Math.floor(cx + (Math.random() * 2 - 1) * r), z = Math.floor(cz + (Math.random() * 2 - 1) * r);
    if (x < 2 || z < 2 || x > W - 3 || z > D - 3) continue;
    const s = world.surfAt(x + 0.5, z + 0.5); if (s < 0 || world.depthAt(x + 0.5, z + 0.5) < 0.02) continue;   // even a thin sheet running off the edge
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const s2 = world.surfAt(x + dx + 0.5, z + dz + 0.5);
      if (s2 > 0 && s - s2 > 1.4) {   // a drop of over a block into water: spray at the foot of it
        const px = x + 0.5 + dx * 0.9, pz = z + 0.5 + dz * 0.9;
        for (let j = 0; j < 2; j++) fx.emit(px + (Math.random() - 0.5) * 0.8, s2 + 0.1, pz + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6 + dx * 0.4, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6 + dz * 0.4, 0xeef6fa, 1.2 + Math.random() * 0.8, -0.04);
        break;
      }
    }
  }
}
// ---- footprints: anything walking over snow near the camera leaves prints that slowly fade
const PRINTS = 320, printMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.1, 7).scale(1, 1.5, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7a8698, transparent: true, opacity: 0.6, depthWrite: false }), PRINTS);
printMesh.frustumCulled = false; printMesh.count = 0; printMesh.renderOrder = 2; grid.add(printMesh);
const prints = []; let printT = 0; const prM = new THREE.Matrix4(), prQ = new THREE.Quaternion(), prS = new THREE.Vector3(), prP = new THREE.Vector3(), prE = new THREE.Euler();
function footprints(dt) {
  if ((printT -= dt) <= 0 && !state.paused) {
    printT = 0.35;
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.max(14, cam.dist * 0.4);
    for (const c of critters.list) {   // a snow angel leaves its shape behind: body, head and two fanned wings
      if (!c.angel || c.angelMarked === c.angel || c.dead) continue;
      c.angelMarked = c.angel;
      const bx = Math.floor(c.x), bz = Math.floor(c.z), by = Math.floor(c.y), sy = world.get(bx, by, bz) === SNOW ? by : world.get(bx, by - 1, bz) === SNOW ? by - 1 : -1; if (sy < 0) continue;
      const top = sy + 0.12 + world.getAux(bx, sy, bz) * 0.14 + 0.02, yaw = c.mesh.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
      const mark = (f, sd, s) => { if (prints.length >= PRINTS) prints.shift(); prints.push({ x: c.x + fx * f + sx * sd, y: top, z: c.z + fz * f + sz * sd, yaw, t: 0, s, life: 60 }); };
      for (const f of [-0.35, -0.15, 0.05, 0.25]) mark(f, 0, 1.6);   // body
      mark(-0.55, 0, 1.3);   // head
      for (let k = 0; k < 5; k++) { const a = -0.6 + k * 0.35; for (const sd of [-1, 1]) mark(-0.1 + Math.sin(a) * 0.25, sd * (0.3 + Math.cos(a) * 0.25), 1.3); }   // wings
    }
    for (const c of critters.list) {
      if (c.dead || !c.walk || c.swim || Math.abs(c.x - cx) > r || Math.abs(c.z - cz) > r || !c.ground) continue;
      const bx = Math.floor(c.x), bz = Math.floor(c.z), by = Math.floor(c.y);
      const sy = world.get(bx, by, bz) === SNOW ? by : world.get(bx, by - 1, bz) === SNOW ? by - 1 : -1; if (sy < 0) continue;
      const top = sy + 0.12 + world.getAux(bx, sy, bz) * 0.14;   // the drawn top of the snow layer
      c.stride = !c.stride; const side = c.stride ? 0.09 : -0.09, yaw = c.mesh.rotation.y;
      if (prints.length >= PRINTS) prints.shift();
      prints.push({ x: c.x + Math.cos(yaw) * side, y: top + 0.02, z: c.z - Math.sin(yaw) * side, yaw, t: 0, s: c.kind === 'villager' ? 1 : c.kind === 'bear' || c.kind === 'moose' ? 1.4 : 0.8 });
    }
  }
  for (let i = prints.length - 1; i >= 0; i--) if ((prints[i].t += dt) > (prints[i].life || 30)) prints.splice(i, 1);
  printMesh.count = prints.length;
  prints.forEach((f, i) => { const k = Math.max(0, 1 - f.t / (f.life || 30)); prE.set(0, f.yaw, 0); prQ.setFromEuler(prE); prP.set(f.x, f.y, f.z); prS.set(f.s * k, 1, f.s * k); prM.compose(prP, prQ, prS); printMesh.setMatrixAt(i, prM); });
  printMesh.instanceMatrix.needsUpdate = true;
}
let skateT = 0;
function skateSounds(dt) {   // now and then a skater near the camera swishes across the ice
  if ((skateT -= dt) > 0) return; skateT = 0.4 + Math.random() * 0.8;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2;
  for (const c of critters.list) if (c.onIce && c.kind === 'villager' && Math.hypot(c.vx || 0, c.vz || 0) > 0.8) { const d = Math.hypot(c.x - cx, c.z - cz); if (d < 18) { sound.swish(0.03 * (1 - d / 18), 2400 + Math.random() * 800, 0.35); return; } }
}
// ---- sky lanterns: on clear winter nights a village now and then lets a handful of glowing paper lanterns rise into the dark
const skyLanternGeo = new THREE.CylinderGeometry(0.16, 0.11, 0.3, 8), skyLanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.4, 0.5) });
let skyCd = 40;
function skyLanternTick(dt) {
  if ((skyCd -= dt) > 0) return;
  skyCd = 50 + Math.random() * 70;
  const winter = state.seasons && Math.floor(state.year * 4) === 3;
  if (!winter || night < 0.7 || world.raining || world.snowing || !critters.villages.length) return;
  const towns = critters.villages.filter((o) => !o.ruin), v = towns[(Math.random() * towns.length) | 0]; if (!v) return;
  const n = 5 + ((Math.random() * 6) | 0), gy = world.groundY(v.x, v.z);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(skyLanternGeo, skyLanternMat); grid.add(m); live.add(m);
    const x0 = v.x + 0.5 + (Math.random() - 0.5) * 5, z0 = v.z + 0.5 + (Math.random() - 0.5) * 5, delay = i * 0.7 + Math.random(), sp = 0.7 + Math.random() * 0.4, ph = Math.random() * 6;
    let t = -delay; m.visible = false;
    transients.push((dt2) => {
      t += dt2; if (t < 0) return false; m.visible = true;
      const wind = 0.3 + U.uWind.value;
      m.position.set(x0 + t * wind * 0.5 + Math.sin(t * 0.8 + ph) * 0.4, gy + 1 + t * sp, z0 + t * wind * 0.25 + Math.cos(t * 0.6 + ph) * 0.4);
      const fade = Math.max(0, 1 - Math.max(0, t - 24) / 6); m.scale.setScalar(2 * fade * (0.9 + Math.sin(t * 7 + ph) * 0.06));   // a gentle flicker, then they dwindle away
      if (fade > 0) return false;
      grid.remove(m); live.delete(m); return true;
    });
  }
  if (booted) chronicle(`${v.name} sent lanterns up into the winter night`);
}
// ---- geese: in autumn a V of geese crosses the sky now and then, flapping, heading south
const GEESE = 11, gooseGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.55, 0, 0.1), new THREE.Vector3(0, 0, 0.35), new THREE.Vector3(0.55, 0, 0.1), new THREE.Vector3(0, 0, -0.35), new THREE.Vector3(0, 0, 0.35), new THREE.Vector3(0.55, 0, 0.1)]);
gooseGeo.setIndex([0, 1, 3, 1, 2, 3]); gooseGeo.computeVertexNormals();
const geese = new THREE.InstancedMesh(gooseGeo, new THREE.MeshBasicMaterial({ color: 0x2a2624, side: THREE.DoubleSide }), GEESE);
geese.frustumCulled = false; geese.visible = false; grid.add(geese);
let gooseCd = 30 + Math.random() * 60, flight = null;
const gm = new THREE.Matrix4(), gq = new THREE.Quaternion(), ge = new THREE.Euler(), gs = new THREE.Vector3(), gp = new THREE.Vector3();
function geeseTick(dt) {
  const autumn = state.seasons && Math.floor(state.year * 4) === 2;
  if (!flight) {
    geese.visible = false; gooseCd -= dt;
    if (gooseCd > 0 || !autumn || night > 0.4 || world.raining) return;
    gooseCd = 90 + Math.random() * 120;
    const span = Math.max(W, D), x0 = W * (0.2 + Math.random() * 0.6);
    flight = { x: x0, z: -span * 0.4, y: RIM + 11 + Math.random() * 4, sp: 3.5 * Math.max(1, span / 64), t: 0 };   // in from the north, out to the south
    return;
  }
  const f = flight; f.t += dt; f.z += f.sp * dt; geese.visible = true;
  for (let i = 0; i < GEESE; i++) {
    const row = Math.ceil(i / 2), side = i === 0 ? 0 : (i % 2 ? -1 : 1);
    gp.set(f.x + side * row * 2.2, f.y + Math.sin(f.t * 0.7 + i) * 0.25, f.z - row * 1.8);
    const flap = Math.sin(f.t * 7 + i * 0.7);
    ge.set(0, 0, flap * 0.35); gq.setFromEuler(ge); gs.set(2.2, 2.2, 2.2);
    gm.compose(gp, gq, gs); geese.setMatrixAt(i, gm);
  }
  geese.instanceMatrix.needsUpdate = true;
  if (f.z > D + Math.max(W, D) * 0.5) flight = null;
}
// ---- bats: on warm evenings a few bats flit about the trees near the camera at dusk
const BATS = 6, bats = new THREE.InstancedMesh(gooseGeo, new THREE.MeshBasicMaterial({ color: 0x1c1820, side: THREE.DoubleSide }), BATS);
bats.frustumCulled = false; bats.visible = false; grid.add(bats);
const batState = Array.from({ length: BATS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 })); let batT = 0, batHome = null, batCd = 0;
function batTick(dt) {
  const season = state.seasons ? Math.floor(state.year * 4) : 1, dusk = state.tod > 0.72 && state.tod < 0.9;
  if (!dusk || season === 3 || season === 0 || world.raining) { bats.visible = false; batHome = null; return; }
  if (!batHome || (batCd -= dt) <= 0) {   // roost near a tree close to where you are looking
    batCd = 25; const cx = cam.tx + W / 2, cz = cam.tz + D / 2; batHome = null;
    for (let k = 0; k < 40 && !batHome; k++) { const x = Math.floor(cx + (Math.random() - 0.5) * 30), z = Math.floor(cz + (Math.random() - 0.5) * 30); if (x > 2 && z > 2 && x < W - 2 && z < D - 2 && world.get(x, world.groundY(x, z) - 1, z) === LEAF) batHome = [x + 0.5, world.groundY(x, z) + 2, z + 0.5]; }
    if (!batHome) { bats.visible = false; return; }
    for (const b of batState) { b.x = batHome[0]; b.y = batHome[1]; b.z = batHome[2]; }
  }
  batT += dt; bats.visible = true;
  batState.forEach((b, i) => {
    if (Math.random() < dt * 4) { b.vx = (Math.random() - 0.5) * 7; b.vy = (Math.random() - 0.5) * 2.5; b.vz = (Math.random() - 0.5) * 7; }   // sudden darting turns
    b.vx += (batHome[0] - b.x) * dt * 0.8; b.vy += (batHome[1] + 1.5 - b.y) * dt * 1.2; b.vz += (batHome[2] - b.z) * dt * 0.8;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    gp.set(b.x, b.y, b.z); ge.set(0, Math.atan2(b.vx, b.vz), Math.sin(batT * 22 + i * 2) * 0.7, 'YXZ'); gq.setFromEuler(ge); gs.set(0.8, 0.8, 0.8);
    gm.compose(gp, gq, gs); bats.setMatrixAt(i, gm);
  });
  bats.instanceMatrix.needsUpdate = true;
}
// ---- dragonflies: on warm days a few dart and hover low over ponds near the camera
const FLIES = 5, flyGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.22), new THREE.Vector3(0, 0, -0.22), new THREE.Vector3(-0.2, 0, 0.06), new THREE.Vector3(0.2, 0, 0.06), new THREE.Vector3(-0.17, 0, -0.04), new THREE.Vector3(0.17, 0, -0.04)]);
flyGeo.setIndex([0, 2, 1, 0, 1, 3, 1, 4, 0, 1, 0, 5]);
const flies = new THREE.InstancedMesh(flyGeo, new THREE.MeshBasicMaterial({ color: 0x1fd0c0, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }), FLIES);
flies.frustumCulled = false; flies.visible = false; grid.add(flies);
const flyState = Array.from({ length: FLIES }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, hold: 0 })); let flyHome = null, flyCd = 0, flyT = 0;
function dragonflyTick(dt) {
  const season = state.seasons ? Math.floor(state.year * 4) : 1;
  if (night > 0.3 || world.raining || season === 3 || season === 0 && state.seasons && state.year * 4 < 0.5) { flies.visible = false; flyHome = null; return; }
  if (!flyHome || (flyCd -= dt) <= 0) {   // a pond near where you are looking
    flyCd = 30; const cx = cam.tx + W / 2, cz = cam.tz + D / 2; flyHome = null;
    for (let k = 0; k < 40 && !flyHome; k++) { const x = cx + (Math.random() - 0.5) * 30, z = cz + (Math.random() - 0.5) * 30, s = world.surfAt(x, z); if (x > 3 && z > 3 && x < W - 3 && z < D - 3 && s > 0 && world.depthAt(x, z) > 0.3 && world.depthAt(x, z) < 2.5) flyHome = [x, s, z]; }
    if (!flyHome) { flies.visible = false; return; }
    for (const f of flyState) { f.x = flyHome[0] + (Math.random() - 0.5) * 3; f.z = flyHome[2] + (Math.random() - 0.5) * 3; f.y = flyHome[1] + 0.6; }
  }
  flyT += dt; flies.visible = true;
  flyState.forEach((f, i) => {
    if ((f.hold -= dt) <= 0) { f.hold = 0.4 + Math.random() * 1.2; const a = Math.random() * 6.283, sp = Math.random() < 0.4 ? 0 : 3 + Math.random() * 3; f.vx = Math.cos(a) * sp; f.vz = Math.sin(a) * sp; }   // hover, then dart
    f.vx += (flyHome[0] - f.x) * dt * 1.5; f.vz += (flyHome[2] - f.z) * dt * 1.5;
    f.x += f.vx * dt; f.z += f.vz * dt; f.y = flyHome[1] + 0.5 + Math.sin(flyT * 3 + i) * 0.15;
    gp.set(f.x, f.y, f.z); ge.set(0, Math.atan2(f.vx, f.vz), Math.sin(flyT * 40 + i) * 0.25, 'YXZ'); gq.setFromEuler(ge); gs.set(1.7, 1.7, 1.7);
    gm.compose(gp, gq, gs); flies.setMatrixAt(i, gm);
  });
  flies.instanceMatrix.needsUpdate = true;
}
// ---- market stalls: plank posts, a striped cloth awning and crates of goods, facing the village fire
const stalls = new Map(), stallPost = new THREE.MeshLambertMaterial({ color: 0x7a5a3a, flatShading: true }), clothCols = [0xd9534f, 0x3a7fc1, 0xe8b23a, 0x4aa86a, 0xb05cc0].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, side: THREE.DoubleSide })), clothWhite = new THREE.MeshLambertMaterial({ color: 0xf4efe4, flatShading: true, side: THREE.DoubleSide }), goodsCols = [0xe0a040, 0xc0392b, 0x6ab04c, 0xf2d27a].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
function makeStall(i) {
  const g = new THREE.Group();
  for (const [x, z] of [[-0.8, -0.5], [0.8, -0.5], [-0.8, 0.5], [0.8, 0.5]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 0.08), stallPost); p.position.set(x, 0.75, z); g.add(p); }
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.6), stallPost); table.position.set(0, 0.6, 0.35); g.add(table);
  for (let k = 0; k < 5; k++) { const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 1.25), k % 2 ? clothWhite : clothCols[i % clothCols.length]); stripe.rotation.x = -Math.PI / 2 + 0.35; stripe.position.set(-0.72 + k * 0.36, 1.55, 0); g.add(stripe); }
  for (let k = 0; k < 3; k++) { const crate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.3), goodsCols[(i + k) % goodsCols.length]); crate.position.set(-0.5 + k * 0.5, 0.73, 0.35); g.add(crate); }
  g.traverse((o) => { o.castShadow = true; }); return g;
}
function syncStalls() {
  const want = new Set(); for (const v of critters.villages) for (const sp of v.market || []) want.add(sp.slice(0, 3).join(','));
  for (const [k, g] of stalls) if (!want.has(k)) { grid.remove(g); stalls.delete(k); }
  let i = 0;
  for (const v of critters.villages) for (const sp of v.market || []) {
    const key = sp.slice(0, 3).join(','); i++; if (stalls.has(key)) continue;
    const g = makeStall(i); g.position.set(sp[0] + 1, sp[1], sp[2] + 1); g.rotation.y = sp[3]; grid.add(g); stalls.set(key, g);
  }
}
// ---- streetlamps: a dark iron post with a lantern that glows after dusk
const streetLamps = new Map(), ironMat = new THREE.MeshLambertMaterial({ color: 0x2c2a2e, flatShading: true }), glassOff = new THREE.MeshLambertMaterial({ color: 0xd8c89a, flatShading: true });
function makeLampMesh() {
  const g = new THREE.Group(), post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.1, 6), ironMat); post.position.y = 1.05; post.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 4), ironMat); cap.position.y = 2.42; cap.rotation.y = Math.PI / 4;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), glassOff); glass.position.y = 2.22;
  g.add(post, cap, glass); g.userData.glass = glass; return g;
}
function syncStreetLamps() {
  const want = new Set(); for (const v of critters.villages) for (const l of v.lamps || []) want.add(l.join(','));
  for (const [k, g] of streetLamps) if (!want.has(k)) { grid.remove(g); streetLamps.delete(k); }
  for (const v of critters.villages) for (const l of v.lamps || []) {
    const key = l.join(','); if (streetLamps.has(key)) continue;
    const g = makeLampMesh(); g.position.set(l[0] + 0.5, l[1], l[2] + 0.5); grid.add(g); streetLamps.set(key, g);
  }
}
function lightStreetLamps() {   // lit after dusk, unless the town has been abandoned
  const dark = new Set(); for (const v of critters.villages) if (v.ruin) for (const l of v.lamps || []) dark.add(l.join(','));
  for (const [k, g] of streetLamps) g.userData.glass.material = night > 0.35 && !dark.has(k) ? lanternMat : glassOff;
  for (const g of decorMeshes.values()) if (g.userData.type === 'lamp') g.userData.glass.material = night > 0.35 ? lanternMat : glassOff;
}
// ---- haystacks: golden stacks in the autumn fields, gone again by spring
const hayMat = new THREE.MeshLambertMaterial({ color: 0xd9b04a, flatShading: true }), hayTop = new THREE.MeshLambertMaterial({ color: 0xc89a38, flatShading: true }), hayMeshes = new Map();
const shroomMeshes = new Map(), shroomStem = new THREE.MeshLambertMaterial({ color: 0xf2e8d6 }), shroomCaps = [0xc8382e, 0xb5552a, 0x9a6a44, 0xd8743a].map((c) => new THREE.MeshLambertMaterial({ color: c })), shroomSpot = new THREE.MeshLambertMaterial({ color: 0xfff8ee });
const shroomStemGeo = new THREE.CylinderGeometry(0.05, 0.065, 0.22, 6), shroomCapGeo = new THREE.SphereGeometry(0.15, 8, 5, 0, 6.283, 0, 1.4), shroomSpotGeo = new THREE.SphereGeometry(0.03, 4, 3);
// sandcastles: built on the beaches near villages in summer, washed away by autumn
const castleMeshes = new Map(), castleSnow = new THREE.MeshLambertMaterial({ color: 0xc8dcf0 }), castleSandMat = new THREE.MeshLambertMaterial({ color: 0xe6cf92 }), castleFlag = new THREE.MeshBasicMaterial({ color: 0xe0504a, side: THREE.DoubleSide });
function makeCastle(snow) {
  const castleSand = snow ? castleSnow : castleSandMat, g = new THREE.Group(), base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.18, 8), castleSand); base.position.y = 0.09; g.add(base);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4, t = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.32, 6), castleSand); t.position.set(Math.cos(a) * 0.28, 0.34, Math.sin(a) * 0.28); g.add(t); const c = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 6), castleSand); c.position.set(Math.cos(a) * 0.28, 0.56, Math.sin(a) * 0.28); g.add(c); }
  const keep = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.22), castleSand); keep.position.y = 0.39; g.add(keep);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 3), crowMats.pole); pole.position.y = 0.71; g.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.07), castleFlag); flag.position.set(0.06, 0.78, 0); g.add(flag);
  for (const m of g.children) m.castShadow = true;
  g.scale.setScalar(1.3); return g;
}
const leafPileMats = [0xd9622b, 0xe8a030, 0xb8402a, 0xc88a3a].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
function makeLeafPile() {   // a heap of autumn leaves
  const g = new THREE.Group();
  for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + Math.random() * 0.14, 0), leafPileMats[k % leafPileMats.length]); m.scale.y = 0.55; m.position.set((Math.random() - 0.5) * 0.6, 0.12 + Math.random() * 0.1, (Math.random() - 0.5) * 0.6); m.rotation.y = Math.random() * 6; m.castShadow = true; g.add(m); }
  g.scale.setScalar(1.3); return g;
}
function syncCastles() {
  const list = state.castles || [], want = new Set(list.map((h) => h.join(',')));
  for (const [k, g] of castleMeshes) if (!want.has(k)) { grid.remove(g); castleMeshes.delete(k); }
  for (const h of list) { const k = h.join(','); if (castleMeshes.has(k)) continue; const g = h[3] === 'leaves' ? makeLeafPile() : makeCastle(h[3] === 'snow'); g.position.set(h[0] + 0.5, h[1], h[2] + 0.5); g.rotation.y = (h[0] * 3 + h[2]) % 6; grid.add(g); castleMeshes.set(k, g); }
}
function buildSnowForts() {   // winter: the children pile up a snow fort near each village
  state.castles = [];
  for (const v of critters.villages) {
    if (v.ruin || state.castles.length >= 4) continue;
    for (let k = 0; k < 80; k++) {
      const x = Math.round(v.x + (Math.random() - 0.5) * 14), z = Math.round(v.z + (Math.random() - 0.5) * 14); if (x < 2 || z < 2 || x > W - 3 || z > D - 3 || Math.hypot(x - v.x, z - v.z) < 3) continue;
      const y = world.groundY(x, z), m = world.get(x, y, z); const below = world.get(x, y - 1, z); if (!OPAQUE[below] || below === LEAF || below === WOOD || below === 16 || below === 15 || world.wet(x, y, z) || (m !== 0 && m !== TUFT && m !== SNOW)) continue;
      state.castles.push([x, y, z, 'snow']); break;
    }
  }
  syncCastles();
  if (state.castles.length && booted) chronicle('The children built snow forts');
}
function rakeLeaves() {   // autumn: a leaf pile on open grass near each village
  state.castles = [];
  for (const v of critters.villages) {
    if (v.ruin || state.castles.length >= 4) continue;
    for (let k = 0; k < 80; k++) {
      const x = Math.round(v.x + (Math.random() - 0.5) * 14), z = Math.round(v.z + (Math.random() - 0.5) * 14); if (x < 2 || z < 2 || x > W - 3 || z > D - 3 || Math.hypot(x - v.x, z - v.z) < 3) continue;
      const y = world.groundY(x, z), m = world.get(x, y, z); if (world.get(x, y - 1, z) !== TURF || world.wet(x, y, z) || (m !== 0 && m !== TUFT)) continue;
      state.castles.push([x, y, z, 'leaves']); break;
    }
  }
  syncCastles();
  if (state.castles.length && booted) chronicle('The autumn leaves were raked into piles');
}
const picnicMeshes = new Map();
function syncPicnics() {   // summer picnic blankets laid out near the villages (villagers sit on them like the ones you build)
  const list = state.picnics || [], want = new Set(list.map((h) => h.join(',')));
  for (const [k, g] of picnicMeshes) if (!want.has(k)) { grid.remove(g); picnicMeshes.delete(k); }
  for (const h of list) { const k = h.join(','); if (picnicMeshes.has(k)) continue; const g = makePicnic(); g.position.set(h[0] + 0.5, h[1], h[2] + 0.5); g.rotation.y = h[3]; grid.add(g); picnicMeshes.set(k, g); }
}
function layPicnics() {
  state.picnics = [];
  for (const v of critters.villages) {
    if (v.ruin) continue;
    for (let n = 0, k = 0; k < 60 && n < 2; k++) {
      const x = Math.round(v.x + (Math.random() - 0.5) * 16), z = Math.round(v.z + (Math.random() - 0.5) * 16); if (x < 2 || z < 2 || x > W - 3 || z > D - 3 || Math.hypot(x - v.x, z - v.z) < 3) continue;
      const y = world.groundY(x, z), m = world.get(x, y, z); if (world.get(x, y - 1, z) !== TURF || world.wet(x, y, z) || (m !== 0 && m !== TUFT) || state.picnics.some((p) => Math.hypot(p[0] - x, p[2] - z) < 3)) continue;
      state.picnics.push([x, y, z, +(Math.random() * 6.28).toFixed(2)]); n++;
    }
  }
  syncPicnics();
}
function buildCastles() {
  state.castles = [];
  for (const v of critters.villages) {
    if (v.ruin || state.castles.length >= 4) continue;
    for (let k = 0; k < 200; k++) {
      const x = Math.round(v.x + (Math.random() - 0.5) * 36), z = Math.round(v.z + (Math.random() - 0.5) * 36); if (x < 2 || z < 2 || x > W - 3 || z > D - 3) continue;
      const y = world.groundY(x, z), m = world.get(x, y, z); if (world.get(x, y - 1, z) !== SAND || world.wet(x, y, z) || (m !== 0 && m !== TUFT)) continue;
      if (![[2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dz]) => world.depthAt(x + dx + 0.5, z + dz + 0.5) > 0.2)) continue;   // right by the water
      state.castles.push([x, y, z]); break;
    }
  }
  syncCastles();
  if (state.castles.length && booted) chronicle('Children built sandcastles on the beach');
}
function syncShrooms() {   // fairy rings of toadstools that come up under the trees in autumn
  const list = state.shrooms || [], want = new Set(list.map((h) => h.join(',')));
  for (const [k, g] of shroomMeshes) if (!want.has(k)) { grid.remove(g); shroomMeshes.delete(k); }
  for (const h of list) {
    const k = h.join(','); if (shroomMeshes.has(k)) continue;
    const g = new THREE.Group(), n = 7 + (h[0] + h[2]) % 4, r = 1.1 + ((h[0] * 3 + h[2]) % 5) * 0.12, cap = shroomCaps[(h[0] * 5 + h[2] * 11) % shroomCaps.length];
    for (let j = 0; j < n; j++) {
      const a = j / n * 6.283 + Math.sin(j * 7.1) * 0.25, x = h[0] + 0.5 + Math.cos(a) * r, z = h[2] + 0.5 + Math.sin(a) * r, gx = Math.floor(x), gz = Math.floor(z);
      if (gx < 0 || gz < 0 || gx >= W || gz >= D) continue;
      const y = world.groundY(gx, gz), m = world.get(gx, y, gz);
      if (Math.abs(y - h[1]) > 1 || world.wet(gx, y, gz) || (m !== 0 && m !== TUFT)) continue;
      const sc = 0.75 + ((j * 13 + h[0]) % 7) * 0.08, t = new THREE.Group();
      const stem = new THREE.Mesh(shroomStemGeo, shroomStem); stem.position.y = 0.11;
      const top = new THREE.Mesh(shroomCapGeo, cap); top.position.y = 0.2; top.scale.y = 0.75;
      t.add(stem, top);
      if (cap === shroomCaps[0]) for (let q = 0; q < 3; q++) { const sp = new THREE.Mesh(shroomSpotGeo, shroomSpot), b = q * 2.1 + j; sp.position.set(Math.cos(b) * 0.09, 0.3, Math.sin(b) * 0.09); t.add(sp); }
      t.position.set(x - h[0] - 0.5, y - h[1], z - h[2] - 0.5); t.scale.setScalar(sc); t.rotation.z = Math.sin(j * 3.3) * 0.12; g.add(t);
    }
    g.position.set(h[0] + 0.5, h[1], h[2] + 0.5); grid.add(g); shroomMeshes.set(k, g);
  }
}
// nests: songbirds build them in the treetops each spring; the chicks peep until summer's end
const nestMeshes = new Map(), nestMat = new THREE.MeshLambertMaterial({ color: 0x8a6440 }), nestEgg = new THREE.MeshLambertMaterial({ color: 0xbfe0f0 }), nestBird = new THREE.MeshLambertMaterial({ color: 0xe07a4a });
function syncNests() {
  const list = state.nests || [], want = new Set(list.map((h) => h.join(',')));
  for (const [k, g] of nestMeshes) if (!want.has(k)) { grid.remove(g); nestMeshes.delete(k); }
  for (const h of list) {
    const k = h.join(','); if (nestMeshes.has(k)) continue;
    const g = new THREE.Group(), bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.12, 8, 1, true), nestMat); nestMat.side = THREE.DoubleSide; bowl.position.y = 0.06; g.add(bowl);
    const eggs = [], chicks = [];
    for (let e = 0; e < 3; e++) { const egg = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 4), nestEgg); egg.position.set(Math.cos(e * 2.1) * 0.07, 0.05, Math.sin(e * 2.1) * 0.07); egg.scale.y = 1.3; g.add(egg); eggs.push(egg);
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.05, 5, 4), chickMat); ch.position.copy(egg.position); ch.visible = false; g.add(ch); chicks.push(ch); }
    g.userData.eggs = eggs; g.userData.chicks = chicks;
    const bird = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), nestBird); bird.position.set(0.18, 0.14, 0); bird.scale.set(1, 0.9, 1.3); g.add(bird); g.userData.bird = bird; g.userData.ph = Math.random() * 10;
    g.position.set(h[0] + 0.5, h[1], h[2] + 0.5); g.scale.setScalar(1.5); grid.add(g); nestMeshes.set(k, g);
  }
}
function buildNests() {   // the top of a leafy crown near each village
  state.nests = [];
  for (let k = 0; k < 400 && state.nests.length < Math.max(2, Math.round(W * D / 1200)); k++) {
    const x = 2 + ri(W - 4), z = 2 + ri(D - 4), y = world.groundY(x, z);
    if (world.get(x, y - 1, z) !== LEAF || world.get(x, y, z) !== 0 || state.nests.some((n) => Math.hypot(n[0] - x, n[2] - z) < 5)) continue;
    state.nests.push([x, y, z]);
  }
  syncNests();
}
let peepT = 4;
function nestPeeps(dt) {   // little chirps from the nearest nest
  if (!state.nests?.length || (peepT -= dt) > 0 || night > 0.5 || !booted || !callsOn) return;
  peepT = 3 + Math.random() * 6;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, n = state.nests.find((h) => Math.hypot(h[0] - cx, h[2] - cz) < 22); if (!n) return;
  const f = 2400 + Math.random() * 600; for (let k = 0; k < 3 + (Math.random() * 3 | 0); k++) setTimeout(() => sound.blip(f, 0.05, 'sine', 0.012), k * 120);
}
function sproutShrooms() {   // a few rings near tree trunks, on dry open ground
  state.shrooms = [];
  for (let tries = 0, want = Math.max(1, Math.round(W * D / 2500)); tries < 400 && state.shrooms.length < want; tries++) {
    const x = 3 + ri(W - 6), z = 3 + ri(D - 6), y = world.groundY(x, z), m = world.get(x, y, z);
    if (world.wet(x, y, z) || (m !== 0 && m !== TUFT) || ![TURF, SOIL, LEAF].includes(world.get(x, y - 1, z))) continue;
    let near = false; for (let dx = -3; dx <= 3 && !near; dx++) for (let dz = -3; dz <= 3 && !near; dz++) if (world.get(x + dx, y, z + dz) === WOOD || world.get(x + dx, y + 1, z + dz) === WOOD) near = true;
    if (near && !state.shrooms.some((o) => Math.hypot(o[0] - x, o[2] - z) < 8)) state.shrooms.push([x, y, z]);
  }
  syncShrooms();
}
function syncHay() {
  const list = state.hay || [], want = new Set(list.map((h) => h.join(',')));
  for (const [k, g] of hayMeshes) if (!want.has(k)) { grid.remove(g); hayMeshes.delete(k); }
  for (const h of list) {
    const k = h.join(','); if (hayMeshes.has(k)) continue;
    const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.7, 9), hayMat), top = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.5, 9), hayTop);
    body.position.y = 0.35; top.position.y = 0.95; body.castShadow = top.castShadow = true; g.add(body, top);
    g.position.set(h[0] + 0.5, h[1], h[2] + 0.5); g.rotation.y = (h[0] * 7 + h[2] * 3) % 6; grid.add(g); hayMeshes.set(k, g);
  }
}
// ---- scarecrows: a straw figure with a hat and a patched shirt watching over the fields
const crowMats = { pole: new THREE.MeshLambertMaterial({ color: 0x6a4a2e, flatShading: true }), sack: new THREE.MeshLambertMaterial({ color: 0xd8c08a, flatShading: true }), shirt: new THREE.MeshLambertMaterial({ color: 0x8a4a3a, flatShading: true }), straw: new THREE.MeshLambertMaterial({ color: 0xe8c860, flatShading: true }) };
const crows = new Map();
function makeCrowMesh() {
    const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 0.08), crowMats.pole); pole.position.y = 0.95;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.07), crowMats.pole); bar.position.y = 1.35;
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.22), crowMats.shirt); shirt.position.y = 1.25;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), crowMats.sack); head.position.y = 1.72;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 12), crowMats.straw); brim.position.y = 1.84;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.16, 10), crowMats.straw); crown.position.y = 1.93;
    for (const sd of [-1, 1]) { const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 5), crowMats.straw); tuft.position.set(sd * 0.6, 1.33, 0); tuft.rotation.z = sd * Math.PI / 2; g.add(tuft); }
    g.add(pole, bar, shirt, head, brim, crown); g.traverse((o) => { o.castShadow = true; }); return g;
}
function syncScarecrows() {
  const want = new Set(critters.villages.filter((v) => v.scarecrow).map((v) => v.scarecrow.slice(0, 3).join(',')));
  for (const [k, g] of crows) if (!want.has(k)) { grid.remove(g); crows.delete(k); }
  for (const v of critters.villages) {
    if (!v.scarecrow) continue; const [x, y, z, rot] = v.scarecrow, key = [x, y, z].join(','); if (crows.has(key)) continue;
    const g = makeCrowMesh();
    g.position.set(x + 0.5, y, z + 0.5); g.rotation.y = rot; grid.add(g); crows.set(key, g);
  }
}
// ---- winter trees: a little fir by the fire, strung with twinkling lights and a star on top
const firMat = new THREE.MeshLambertMaterial({ color: 0x1f5a34, flatShading: true }), bulbCols = [0xff4a4a, 0xffd24a, 0x4ab0ff, 0x6aff7a, 0xff7ae0].map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.8) })), starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 1.2) });
const xmasTrees = new Map();
function syncXmas() {
  const want = new Set(critters.villages.filter((v) => v.xmas).map((v) => v.xmas.join(',')));
  for (const [k, g] of xmasTrees) if (!want.has(k)) { grid.remove(g); xmasTrees.delete(k); }
  for (const v of critters.villages) {
    if (!v.xmas) continue; const key = v.xmas.join(','); if (xmasTrees.has(key)) continue;
    const g = new THREE.Group(); g.userData.bulbs = [];
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.4, 6), crowMats.pole); trunk.position.y = 0.2; g.add(trunk);
    [[0.75, 0.9, 0.75], [0.58, 0.8, 1.3], [0.38, 0.7, 1.8]].forEach(([r, h, y]) => { const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), firMat); c.position.y = y; c.castShadow = true; g.add(c); });
    for (let i = 0; i < 18; i++) { const t = i / 18, a = i * 2.4, y = 0.55 + t * 1.55, r = 0.72 * (1 - t * 0.82); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), bulbCols[i % bulbCols.length]); bulb.position.set(Math.cos(a) * r, y, Math.sin(a) * r); g.add(bulb); g.userData.bulbs.push(bulb); }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), starMat); star.position.y = 2.32; g.add(star); g.userData.star = star;
    g.position.set(v.xmas[0] + 0.5, v.xmas[1], v.xmas[2] + 0.5); grid.add(g); xmasTrees.set(key, g);
  }
}
// fairy lights along the eaves of every thatched roof in winter
const EAVE_MAX = 700, eaveMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), EAVE_MAX), eaveCols = [0xff5a5a, 0xffd84a, 0x5ab0ff, 0x6aff8a, 0xffffff].map((c) => new THREE.Color(c).multiplyScalar(1.6));
eaveMesh.count = 0; eaveMesh.frustumCulled = false; grid.add(eaveMesh);
for (let i = 0; i < EAVE_MAX; i++) eaveMesh.setColorAt(i, eaveCols[i % eaveCols.length]);
const icicleGeo = new THREE.ConeGeometry(0.065, 1, 5); icicleGeo.rotateX(Math.PI); icicleGeo.translate(0, -0.5, 0);   /* winter: icicles hang along the eaves */
const icicles = new THREE.InstancedMesh(icicleGeo, new THREE.MeshLambertMaterial({ color: 0xdcf0ff, transparent: true, opacity: 0.85, emissive: 0x4a6a7a }), EAVE_MAX * 2); icicles.count = 0; icicles.frustumCulled = false; grid.add(icicles);
let eaveKey = '', eaveSpots = [];
function syncEaves() {
  const on = !!world.winter && critters.villages.length > 0, key = on ? critters.villages.map((v) => v.x + ',' + v.z).join('|') + '|' + (critters.roofs || 0) : '';
  if (key === eaveKey) return; eaveKey = key; eaveSpots = [];
  if (on) for (const v of critters.villages) {
    if (v.ruin) continue;
    for (let x = Math.max(1, Math.floor(v.x - 12)); x < Math.min(W - 1, v.x + 12); x++) for (let z = Math.max(1, Math.floor(v.z - 12)); z < Math.min(D - 1, v.z + 12); z++) {
      const y = world.groundY(x, z) - 1; if (world.get(x, y, z) !== 16) continue;   // the top of a thatch roof
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (world.get(x + dx, y, z + dz) === 0 && world.get(x + dx, y - 1, z + dz) === 0 && eaveSpots.length < EAVE_MAX) eaveSpots.push([x + 0.5 + dx * 0.52, y + 0.05, z + 0.5 + dz * 0.52]);
    }
  }
  const m = new THREE.Matrix4(); eaveSpots.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); eaveMesh.setMatrixAt(i, m); });
  eaveMesh.count = eaveSpots.length; eaveMesh.instanceMatrix.needsUpdate = true;
  let ic = 0; const q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  for (const p of eaveSpots) for (const off of [-0.28, 0.12]) {
    const h = 0.3 + ((Math.sin(p[0] * 12.9 + p[2] * 78.2 + off * 40) * 43758.5) % 1 + 1) % 1 * 0.5, horiz = Math.abs(p[0] % 1 - 0.5) < 0.1;   /* along the roof edge */
    ps.set(p[0] + (horiz ? 0 : off), p[1] - 0.05, p[2] + (horiz ? off : 0)); sc.set(1, h, 1); m.compose(ps, q, sc); icicles.setMatrixAt(ic++, m);
  }
  icicles.count = ic; icicles.instanceMatrix.needsUpdate = true;
}
function twinkleEaves(t) {
  if (!eaveMesh.count) return;
  const c = new THREE.Color();
  for (let i = 0; i < eaveMesh.count; i++) { c.copy(eaveCols[i % eaveCols.length]).multiplyScalar(0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.6 + i * 2.1))); eaveMesh.setColorAt(i, c); }
  eaveMesh.instanceColor.needsUpdate = true;
}
function nestLife(t) {   // the eggs hatch a few weeks into spring; the chicks bob their heads, mouths open for food
  const hatched = state.seasons ? (state.year % 1) > 0.12 : true;
  for (const g of nestMeshes.values()) {
    const u = g.userData; if (!u.eggs) continue;
    const b = u.bird, c = (t + u.ph) % 10;
    if (hatched && night < 0.5 && c < 5) { const a = c / 5 * 6.283; b.position.set(Math.sin(a) * 2.2, 0.6 + Math.sin(a * 2) * 0.4, Math.cos(a) * 2.2 - 2.2 + 0.0); b.rotation.y = a + Math.PI / 2; }   // off to find food and back again
    else { b.position.set(0.18, 0.14, 0); b.rotation.y = 0; }
    u.eggs.forEach((e, i) => { e.visible = !hatched; const c = u.chicks[i]; c.visible = hatched; if (hatched) c.position.y = 0.09 + Math.max(0, Math.sin(t * 6 + i * 2)) * 0.06; });
  }
}
function twinkle(t) { twinkleEaves(t); nestLife(t); wishMarker(t); for (const g of xmasTrees.values()) { g.userData.bulbs.forEach((b, i) => { b.visible = Math.sin(t * 2.2 + i * 1.7) > -0.6; }); g.userData.star.rotation.y = t; } }
// ---- maypoles: a tall white pole with a flower crown and ribbons fanning out to the grass, turning gently
const ribbonCols = [0xe84a6a, 0xf0c030, 0x4aa0e8, 0x6ac86a, 0xb070e0, 0xff8a3a].map((c) => new THREE.LineBasicMaterial({ color: c })), poleWhite = new THREE.MeshLambertMaterial({ color: 0xf2ece0, flatShading: true }), crownMat = new THREE.MeshLambertMaterial({ color: 0xff9ac0, flatShading: true });
const maypoles = new Map();
function syncMaypoles() {
  const want = new Set(critters.villages.filter((v) => v.maypole).map((v) => v.maypole.join(',')));
  for (const [k, g] of maypoles) if (!want.has(k)) { grid.remove(g); maypoles.delete(k); }
  for (const v of critters.villages) {
    if (!v.maypole) continue; const key = v.maypole.join(','); if (maypoles.has(key)) continue;
    const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8), poleWhite); pole.position.y = 1.8; pole.castShadow = true;
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 6, 12), crownMat); crown.rotation.x = Math.PI / 2; crown.position.y = 3.5;
    const spin = new THREE.Group(); spin.position.y = 3.45;
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(Math.cos(a) * 2.2 * t, -3.3 * t + Math.sin(t * Math.PI) * 0.4, Math.sin(a) * 2.2 * t)); } spin.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ribbonCols[i % ribbonCols.length])); }
    g.add(pole, crown, spin); g.userData.spin = spin; g.position.set(v.maypole[0] + 0.5, v.maypole[1], v.maypole[2] + 0.5); grid.add(g); maypoles.set(key, g);
  }
}
function turnMaypoles(t) { for (const g of maypoles.values()) g.userData.spin.rotation.y = t * 0.25; }
// ---- beehives: a straw skep on a little stand, with a few bees looping round it by day
const skepMat = new THREE.MeshLambertMaterial({ color: 0xd8b25a, flatShading: true }), beeMat = new THREE.MeshBasicMaterial({ color: 0x2a2010 }), beeGold = new THREE.MeshBasicMaterial({ color: 0xf2c030 });
const hives = new Map();
function makeHiveMesh() {
    const g = new THREE.Group(), stand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), crowMats.pole); stand.position.y = 0.175;
    const skep = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 1), skepMat); skep.position.y = 0.35; skep.castShadow = true;
    for (let r = 0; r < 3; r++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3 - r * 0.07, 0.025, 4, 14), skepMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.38 + r * 0.12; g.add(ring); }
    const door = new THREE.Mesh(new THREE.CircleGeometry(0.06, 8), beeMat); door.position.set(0, 0.42, 0.29); g.add(stand, skep, door);
    g.userData.bees = []; for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), i % 2 ? beeMat : beeGold); g.add(b); g.userData.bees.push(b); }
  return g;
}
function syncHives() {
  const want = new Set(critters.villages.filter((v) => v.hive).map((v) => v.hive.join(',')));
  for (const [k, g] of hives) if (!want.has(k)) { grid.remove(g); hives.delete(k); }
  for (const v of critters.villages) {
    if (!v.hive) continue; const key = v.hive.join(','); if (hives.has(key)) continue;
    const g = makeHiveMesh();
    g.position.set(v.hive[0] + 0.5, v.hive[1], v.hive[2] + 0.5); grid.add(g); hives.set(key, g);
  }
}
function buzz(t) {
  const out = night < 0.4 && !world.raining && !(state.seasons && Math.floor(state.year * 4) === 3);
  for (const g of [...hives.values(), ...[...decorMeshes.values()].filter((o) => o.userData.type === 'hive')]) g.userData.bees.forEach((b, i) => { b.visible = out; if (out) { const a = t * (1.6 + i * 0.3) + i * 1.7; b.position.set(Math.cos(a) * (0.5 + (i % 2) * 0.3), 0.6 + Math.sin(t * 3 + i) * 0.2, Math.sin(a * 1.3) * (0.5 + (i % 2) * 0.3)); } });
}
// ---- decor you place yourself from the Build tab: scarecrows, beehives, streetlamps and market stalls
const flowerCols = [0xe84a6a, 0xf0c030, 0xffffff, 0xb070e0, 0xff8a3a].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true })), leafGreen = new THREE.MeshLambertMaterial({ color: 0x4a9a44, flatShading: true });
function makeBench() {
  const g = new THREE.Group(), seat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.07, 0.36), crowMats.pole); seat.position.y = 0.42;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.3, 0.06), crowMats.pole); back.position.set(0, 0.68, -0.17); back.rotation.x = -0.15;
  for (const x of [-0.55, 0.55]) for (const z of [-0.13, 0.13]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), ironMat); leg.position.set(x, 0.21, z); g.add(leg); }
  g.add(seat, back); g.traverse((o) => { o.castShadow = true; }); return g;
}
function makeTub(i) {
  const g = new THREE.Group(), tub = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.36, 10), crowMats.pole); tub.position.y = 0.18; tub.castShadow = true;
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 10), new THREE.MeshLambertMaterial({ color: 0x5a3e28 })); soil.position.y = 0.36; g.add(tub, soil);
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.08 + (k % 3) * 0.09, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.16 + (k % 4) * 0.05;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, h, 4), leafGreen); stem.position.set(x, 0.38 + h / 2, z);
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), flowerCols[(i + k) % flowerCols.length]); bloom.position.set(x, 0.4 + h, z); g.add(stem, bloom); }
  return g;
}
function makePicnic() {   // a red-and-white checked blanket with a wicker basket
  const g = new THREE.Group(), red = new THREE.MeshLambertMaterial({ color: 0xd8443c }), white = new THREE.MeshLambertMaterial({ color: 0xf4efe4 });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.3), (i + j) % 2 ? red : white); t.position.set(-0.45 + i * 0.3, 0.02, -0.45 + j * 0.3); g.add(t); }
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.22), skepMat); basket.position.set(0.3, 0.12, -0.3); basket.castShadow = true;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.015, 4, 10, Math.PI), crowMats.pole); handle.position.set(0.3, 0.22, -0.3);
  g.add(basket, handle); return g;
}
function makeSwing() {   // an A-frame with a rope seat that sways
  const g = new THREE.Group();
  for (const x of [-0.7, 0.7]) for (const z of [-0.35, 0.35]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.8, 0.07), crowMats.pole); leg.position.set(x, 0.85, z * 0.5); leg.rotation.x = z > 0 ? -0.2 : 0.2; leg.castShadow = true; g.add(leg); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), crowMats.pole); beam.position.y = 1.72; g.add(beam);
  const hang = new THREE.Group(); hang.position.y = 1.7;
  for (const x of [-0.2, 0.2]) { const rope = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.25, 0.02), crowMats.sack); rope.position.set(x, -0.62, 0); hang.add(rope); }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.22), crowMats.pole); seat.position.y = -1.25; hang.add(seat);
  g.add(hang); g.userData.hang = hang; return g;
}
function swaySwings(t) {
  for (const [k, g] of decorMeshes) if (g.userData.hang) {
    const rider = critters.list.find((c) => c.sitting && c.bench?.key === k), a = Math.sin(t * 2.2) * (rider ? 0.5 : 0.05); g.userData.hang.rotation.x = a;
    if (rider) { const r = g.rotation.y, dz = -Math.sin(a) * 1.25; rider.swingPos = [g.position.x + Math.sin(r) * dz, g.position.y + 1.7 - Math.cos(a) * 1.25 - 0.05, g.position.z + Math.cos(r) * dz]; rider.mesh.rotation.y = r; }
  }
}
const fountainStone = new THREE.MeshLambertMaterial({ color: 0xb8b4ac, flatShading: true }), fountainWater = new THREE.MeshLambertMaterial({ color: 0x5aa8d8, transparent: true, opacity: 0.85 });
function makeFountain() {   // a round stone basin with a central column; the spray is particles (fountainSpray)
  const g = new THREE.Group(), basin = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.4, 14), fountainStone); basin.position.y = 0.2; basin.castShadow = true;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.04, 14), fountainWater); water.position.y = 0.38;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.8, 8), fountainStone); col.position.y = 0.7;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.12, 0.14, 10), fountainStone); bowl.position.y = 1.1;
  g.add(basin, water, col, bowl); g.userData.fountain = true; return g;
}
let sprayT = 0;
function fountainSpray(dt) {
  if (!gfx.motes || world.snowing || (sprayT -= dt) > 0) return; sprayT = 0.06;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2;
  for (const g of decorMeshes.values()) {
    if (!g.userData.fountain || Math.hypot(g.position.x - cx, g.position.z - cz) > 30) continue;
    for (let k = 0; k < 3; k++) { const a = Math.random() * 6.283, sp = 0.5 + Math.random() * 0.4; fx.emit(g.position.x, g.position.y + 1.25, g.position.z, Math.cos(a) * sp, 2.2 + Math.random() * 0.6, Math.sin(a) * sp, 0xd8eef8, 0.9, 1); }
  }
}
const buntCols = [0xe0504a, 0xf0c03a, 0x3a86d0, 0x52b870, 0xb866d0, 0xf08a3a].map((c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })), buntTri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.1, 0, 0), new THREE.Vector3(0.1, 0, 0), new THREE.Vector3(0, -0.24, 0)]);
function makeBunting() {   // two poles with a sagging string of little flags between them
  const g = new THREE.Group(), pole = new THREE.CylinderGeometry(0.04, 0.05, 2, 5);
  for (const x of [-1.5, 1.5]) { const p = new THREE.Mesh(pole, crowMats.pole); p.position.set(x, 1, 0); p.castShadow = true; g.add(p); }
  const pts = []; for (let i = 0; i <= 12; i++) { const x = -1.5 + i * 0.25; pts.push(new THREE.Vector3(x, 1.95 - (1 - (x / 1.5) ** 2) * 0.35, 0)); }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf4efe4 })));
  const flags = []; for (let i = 1; i < 12; i++) { const f = new THREE.Mesh(buntTri, buntCols[i % buntCols.length]); f.position.copy(pts[i]); g.add(f); flags.push(f); }
  g.userData.flags = flags; return g;
}
function makeBirdhouse() {   // a little house on a pole, with a round door
  const g = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: 0xc89a62 }), roof = new THREE.MeshLambertMaterial({ color: 0x8a4a3a });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.4, 5), crowMats.pole); pole.position.y = 0.7;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.3), wood); box.position.y = 1.55;
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.22, 4), roof); top.position.y = 1.82; top.rotation.y = Math.PI / 4;
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.06, 8), new THREE.MeshBasicMaterial({ color: 0x2a1a14 })); door.position.set(0, 1.58, 0.152);
  const perch = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 4), crowMats.pole); perch.rotation.x = Math.PI / 2; perch.position.set(0, 1.5, 0.2);
  for (const m of [pole, box, top]) m.castShadow = true;
  const bird = new THREE.Group(), bb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshLambertMaterial({ color: [0x4a7ad0, 0xe06a3a, 0xf0c03a][(Math.random() * 3) | 0] })), bk = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.04, 4), new THREE.MeshLambertMaterial({ color: 0xf0b030 }));
  bb.scale.set(1, 0.9, 1.3); bk.rotation.x = Math.PI / 2; bk.position.z = 0.08; bird.add(bb, bk); bird.scale.setScalar(1.8); bird.visible = false; g.add(bird);
  g.add(pole, box, top, door, perch); g.userData.bird = bird; g.userData.phase = Math.random() * 20; return g;
}
const decorFlags = [];
function birdhouseTick(t) {   // a little bird comes and goes; bunting flutters in the breeze
  for (let k = decorFlags.length - 1; k >= 0; k--) if (!decorFlags[k].parent) decorFlags.splice(k, 1);
  for (const g of [...decorMeshes.values(), ...decorFlags]) {
    if (g.userData.crops) { const season = state.seasons ? Math.floor(state.year * 4) : 1; g.userData.crops.visible = season !== 3; g.userData.crops.scale.setScalar(season === 0 ? 0.6 : 1); }   // bare in winter, small in spring
    if (g.userData.flags) g.userData.flags.forEach((f, i) => { f.rotation.x = Math.sin(t * 3 + i * 0.9) * 0.35; });
    const b = g.userData.bird; if (!b) continue;
    const c = (t + g.userData.phase) % 20, day = night < 0.6 && !world.raining;
    if (!day || c > 9) { b.visible = false; continue; }
    b.visible = true;
    if (c < 1) b.position.set(0, 1.55, 0.2 + c * 0.05);   // peeks out of the door
    else if (c < 4) b.position.set(0, 1.56, 0.25);   // sits on the perch
    else if (c < 8) { const a = (c - 4) / 4 * 6.283; b.position.set(Math.sin(a) * 1.4, 2 + Math.sin(a * 2) * 0.3, 0.25 + Math.cos(a) * 1.4 - 1.4 * 0); b.rotation.y = a + Math.PI / 2; }   // a loop about the garden
    else { b.position.set(0, 1.56, 0.25); b.rotation.y = 0; }
  }
}
const vegMats = { soil: new THREE.MeshLambertMaterial({ color: 0x5a3e2a }), cab: new THREE.MeshLambertMaterial({ color: 0x8ac46a, flatShading: true }), leaf: new THREE.MeshLambertMaterial({ color: 0x4a9a3a }), carrot: new THREE.MeshLambertMaterial({ color: 0xf08a2a }), frame: new THREE.MeshLambertMaterial({ color: 0x8a6a44 }) };
function makeGarden() {   // a raised bed: two rows of cabbages and a row of carrot tops
  const crops = new THREE.Group(), g = new THREE.Group(), bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 1.2), vegMats.soil); bed.position.y = 0.08; bed.receiveShadow = true; g.add(bed);
  for (const [x, z, w, d] of [[0, 0.62, 1.9, 0.08], [0, -0.62, 1.9, 0.08], [0.93, 0, 0.08, 1.2], [-0.93, 0, 0.08, 1.2]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), vegMats.frame); f.position.set(x, 0.11, z); g.add(f); }
  for (let i = 0; i < 5; i++) for (const z of [-0.35, 0]) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), vegMats.cab); c.position.set(-0.68 + i * 0.34, 0.24, z); c.scale.y = 0.8; c.castShadow = true; crops.add(c); }
  for (let i = 0; i < 7; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 4), vegMats.leaf); t.position.set(-0.72 + i * 0.24, 0.26, 0.35); crops.add(t); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.01, 0.06, 4), vegMats.carrot); r.position.set(-0.72 + i * 0.24, 0.17, 0.35); crops.add(r); }
  g.add(crops); g.userData.crops = crops; return g;
}
const decorMeshes = new Map(), DECOR = { garden: () => makeGarden(), bunting: () => makeBunting(), birdhouse: () => makeBirdhouse(), fountain: () => makeFountain(), swing: () => makeSwing(), hammock: (i) => makeHammock(i), picnic: () => makePicnic(), crow: () => makeCrowMesh(), hive: () => makeHiveMesh(), lamp: () => makeLampMesh(), stall: (i) => makeStall(i), bench: () => makeBench(), tub: (i) => makeTub(i) };
function syncDecor() {
  const list = state.decor || [], want = new Set(list.map((d) => d.join(',')));
  for (const [k, g] of decorMeshes) if (!want.has(k)) { grid.remove(g); decorMeshes.delete(k); }
  list.forEach((d, i) => {
    const k = d.join(','); if (decorMeshes.has(k)) return;
    const [type, x, y, z, rot] = d, g = DECOR[type](i); g.position.set(x + 0.5 + (type === 'stall' ? 0.5 : 0), y, z + 0.5 + (type === 'stall' ? 0.5 : 0)); g.rotation.y = rot; g.userData.type = type; grid.add(g); decorMeshes.set(k, g);
  });
}
// ---- bonfire night: on the last evenings of autumn each village lights a great bonfire near its fire
const bonfires = new Map(), flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.1, 0.3), transparent: true, opacity: 0.9 });
let sparkT = 0;
function bonfireNight(dt, t) {
  const on = state.seasons && state.year > 0.7 && state.year < 0.75 && night > 0.4 && !world.raining && !world.snowing;
  const want = new Set(on ? critters.villages.filter((v) => !v.ruin && v.tier >= 1).map((v) => v.name) : []);
  for (const [k, g] of bonfires) if (!want.has(k)) { grid.remove(g); bonfires.delete(k); }
  for (const v of critters.villages) {
    if (!want.has(v.name) || bonfires.has(v.name)) continue;
    let x = v.x + 3.5, z = v.z + 0.5;
    for (let k = 0; k < 40; k++) {   // a clear patch of open ground near the village, away from huts
      const a = k * 2.4, r = 3 + (k % 5), cx = Math.round(v.x + Math.cos(a) * r), cz = Math.round(v.z + Math.sin(a) * r);
      let ok = true; for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) { const gy = world.groundY(cx + dx, cz + dz), m = world.get(cx + dx, gy, cz + dz); if (world.wet(cx + dx, gy, cz + dz) || (m !== 0 && m !== TUFT) || Math.abs(gy - world.groundY(cx, cz)) > 0 || world.get(cx + dx, gy + 1, cz + dz) !== 0) ok = false; }
      if (ok) { x = cx + 0.5; z = cz + 0.5; break; }
    }
    const y = world.groundY(Math.floor(x), Math.floor(z)), g = new THREE.Group();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.6, 5), crowMats.pole); log.position.set(Math.cos(a) * 0.35, 0.6, Math.sin(a) * 0.35); log.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45); g.add(log); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 8), flameMat); flame.position.y = 1.0; g.add(flame); g.userData.flame = flame;
    g.position.set(x, y, z); grid.add(g); bonfires.set(v.name, g);
    if (booted && bonfires.size === 1) chronicle('Bonfires were lit as autumn ended');
  }
  sparkT -= dt;
  for (const g of bonfires.values()) {
    const f = g.userData.flame; f.scale.set(1 + Math.sin(t * 11) * 0.08, 1 + Math.sin(t * 7.3) * 0.15, 1 + Math.cos(t * 9) * 0.08);
    if (sparkT <= 0 && gfx.motes) for (let k = 0; k < 2; k++) fx.emit(g.position.x + (Math.random() - 0.5) * 0.4, g.position.y + 1.6, g.position.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6, 0xffb040, 1.4, -0.1);
  }
  if (sparkT <= 0) sparkT = 0.08;
  critters.bonfires = Object.fromEntries([...bonfires].map(([k, g]) => [k, [g.position.x, g.position.z]]));   // villagers gather here instead
}
// ---- washing lines: coloured cloths pegged on a line that flap in the wind, taken in when it rains
const lines = new Map(), clothCols2 = [0xf4efe4, 0xd9534f, 0x3a86d0, 0xf0c03a, 0x6ab06a, 0xe8a0c0].map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
function syncLaundry() {
  const want = new Set(critters.villages.filter((v) => v.laundry).map((v) => v.laundry.join(',')));
  for (const [k, g] of lines) if (!want.has(k)) { grid.remove(g); lines.delete(k); }
  critters.villages.forEach((v, vi) => {
    if (!v.laundry) return; const key = v.laundry.join(','); if (lines.has(key)) return;
    const g = new THREE.Group(); g.userData.cloths = [];
    for (const x of [-1.4, 1.4]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.6, 0.07), crowMats.pole); post.position.set(x, 0.8, 0); post.castShadow = true; g.add(post); }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1.4, 1.52, 0), new THREE.Vector3(0, 1.45, 0), new THREE.Vector3(1.4, 1.52, 0)]), new THREE.LineBasicMaterial({ color: 0xe8e0d0 })));
    for (let i = 0; i < 5; i++) { const w = 0.3 + ((i + vi) % 3) * 0.08, cloth = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.42).translate(0, -0.21, 0), clothCols2[(i + vi * 2) % clothCols2.length]); cloth.position.set(-1.05 + i * 0.52, 1.48, 0); cloth.castShadow = true; g.add(cloth); g.userData.cloths.push(cloth); }
    g.position.set(v.laundry[0] + 0.5, v.laundry[1], v.laundry[2] + 0.5); g.rotation.y = v.laundry[3]; grid.add(g); lines.set(key, g);
  });
}
function flapLaundry(t) {
  const out = !world.raining && !world.snowing && night < 0.5, wind = 0.3 + U.uWind.value;
  for (const g of lines.values()) g.userData.cloths.forEach((c, i) => { c.visible = out; if (out) { c.rotation.x = Math.sin(t * 3 + i * 1.3) * 0.25 * wind - 0.2 * wind; c.rotation.y = Math.sin(t * 2.1 + i) * 0.1; } });
}
// ---- village signs: a plank on a post with the village's name painted on both sides
const signs = new Map();
function signTexture(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#ecd8a8'; g.fillRect(0, 0, 256, 64); g.fillStyle = 'rgba(120,80,40,0.12)'; for (let y = 10; y < 64; y += 14) g.fillRect(0, y, 256, 2);
  g.fillStyle = '#2a1608'; let size = 40; g.font = `700 ${size}px Georgia, serif`; while (g.measureText(name).width > 236 && size > 14) { size -= 2; g.font = `700 ${size}px Georgia, serif`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function syncSigns() {
  const want = new Set(critters.villages.filter((v) => v.sign).map((v) => v.sign.join(',') + v.name));
  for (const [k, g] of signs) if (!want.has(k)) { grid.remove(g); g.traverse((o) => { for (const m of [].concat(o.material || [])) m.map?.dispose(); }); signs.delete(k); }
  for (const v of critters.villages) {
    if (!v.sign) continue; const key = v.sign.join(',') + v.name; if (signs.has(key)) continue;
    const g = new THREE.Group(), post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.5, 0.09), crowMats.pole); post.position.y = 0.75; post.castShadow = true;
    const mat = new THREE.MeshLambertMaterial({ map: signTexture(v.name) }), edge = crowMats.pole;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.38, 0.05), [edge, edge, edge, edge, mat, mat]); board.position.y = 1.35; board.castShadow = true;
    g.add(post, board); g.position.set(v.sign[0] + 0.5, v.sign[1], v.sign[2] + 0.5); g.rotation.y = v.sign[3]; grid.add(g); signs.set(key, g);
  }
}
// ---- clock faces: each clock tower shows the time of day on all four sides
const clockFaces = new Map(), faceMat = new THREE.MeshBasicMaterial({ color: 0xf4ecd8 }), handMat = new THREE.MeshBasicMaterial({ color: 0x2a2420 }), rimMat = new THREE.MeshLambertMaterial({ color: 0x6a4a2e });
function syncClocks() {
  const want = new Set(critters.villages.filter((v) => v.clock).map((v) => v.clock.join(',')));
  for (const [k, g] of clockFaces) if (!want.has(k)) { grid.remove(g); clockFaces.delete(k); }
  for (const v of critters.villages) {
    if (!v.clock) continue; const key = v.clock.join(','); if (clockFaces.has(key)) continue;
    const g = new THREE.Group(), [x, y, z] = v.clock; g.userData.hands = [];
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Group(); side.rotation.y = i * Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), rimMat); rim.position.z = 1.51; side.add(rim);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.54, 20), faceMat); face.position.z = 1.52; side.add(face);
      const hour = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.02).translate(0, 0.14, 0), handMat); hour.position.z = 1.53;
      const minute = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.02).translate(0, 0.21, 0), handMat); minute.position.z = 1.54;
      side.add(hour, minute); g.add(side); g.userData.hands.push([hour, minute]);
    }
    g.position.set(x + 0.5, y + 7.5, z + 0.5); grid.add(g); clockFaces.set(key, g);
  }
}
let bellTod = 0;
function tickClocks() {
  if (clockFaces.size && bellTod < 0.5 && state.tod >= 0.5 && state.tod - bellTod < 0.1) {   // the clock towers ring at noon
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2;
    for (const v of critters.villages) if (v.clock) { const d = Math.hypot(v.clock[0] - cx, v.clock[2] - cz); if (d < 50) { const vol = 0.05 * (1 - d / 50); for (let k = 0; k < 3; k++) setTimeout(() => { sound.blip(392, 2.2, 'sine', vol); sound.blip(784, 1.4, 'sine', vol * 0.4); }, k * 900); break; } }
  }
  if (callsOn && bellTod < 0.24 && state.tod >= 0.24 && state.tod - bellTod < 0.1 && !world.raining && !(state.seasons && Math.floor(state.year * 4) === 3)) {   // a cockerel crows the morning in, somewhere near
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2;
    const v = critters.villages.filter((v) => v.huts > 0 || critters.population(critters.villages.indexOf(v)) > 0).sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0];
    if (v) { const d = Math.hypot(v.x - cx, v.z - cz); if (d < 60) { sound.crow(0.055 * (1 - d / 60)); if (d < 40) setTimeout(() => sound.crow(0.03 * (1 - d / 60)), 2600); } }
  }
  bellTod = state.tod;
  for (const g of clockFaces.values()) for (const [hour, minute] of g.userData.hands) { hour.rotation.z = -state.tod * Math.PI * 4; minute.rotation.z = -state.tod * Math.PI * 48; }   // the day is two turns of the hour hand
}
// ---- gulls: by day a few white gulls wheel over the fishing boats, or over a stretch of open sea
const GULLS = 7, gulls = new THREE.InstancedMesh(gooseGeo, new THREE.MeshBasicMaterial({ color: 0xe9ecee, side: THREE.DoubleSide }), GULLS);   // unlit, so they read as white from below too
gulls.frustumCulled = false; gulls.visible = false; grid.add(gulls);
let gullT = 0, gullAt = null, gullCd = 3;
// ---- hens: a few chickens peck about every lived-in village, one for every three folk
const hens = [], henMats = { white: new THREE.MeshLambertMaterial({ color: 0xf4efe4 }), brown: new THREE.MeshLambertMaterial({ color: 0xa8603a }), speck: new THREE.MeshLambertMaterial({ color: 0x5a4a40 }), comb: new THREE.MeshLambertMaterial({ color: 0xd8382e }), beak: new THREE.MeshLambertMaterial({ color: 0xf0b030 }) };
const henBody = new THREE.SphereGeometry(0.2, 8, 6), henHead = new THREE.SphereGeometry(0.09, 6, 5), henComb = new THREE.BoxGeometry(0.03, 0.07, 0.09), henBeak = new THREE.ConeGeometry(0.03, 0.08, 4), henTail = new THREE.BoxGeometry(0.12, 0.16, 0.06), henLeg = new THREE.CylinderGeometry(0.012, 0.012, 0.14, 3);
let henCd = 0;
const petHitGeo = new THREE.SphereGeometry(0.5, 6, 4), petHitMat = new THREE.MeshBasicMaterial({ visible: false });   // an invisible, roomier target for clicks
function makeHen(i) {
  const g = new THREE.Group(), coat = [henMats.white, henMats.brown, henMats.speck][i % 3];
  const body = new THREE.Mesh(henBody, coat); body.scale.set(0.85, 0.85, 1.15); body.position.y = 0.3;
  const neck = new THREE.Group(); neck.position.set(0, 0.42, 0.16);
  const head = new THREE.Mesh(henHead, coat), comb = new THREE.Mesh(henComb, henMats.comb), beak = new THREE.Mesh(henBeak, henMats.beak);
  head.position.set(0, 0.06, 0.04); comb.position.set(0, 0.15, 0.04); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.05, 0.14);
  neck.add(head, comb, beak);
  const tail = new THREE.Mesh(henTail, coat); tail.position.set(0, 0.42, -0.2); tail.rotation.x = -0.4;
  const l1 = new THREE.Mesh(henLeg, henMats.beak), l2 = l1.clone(); l1.position.set(0.06, 0.08, 0); l2.position.set(-0.06, 0.08, 0);
  const wings = [1, -1].map((sd) => { const w = new THREE.Group(), m = new THREE.Mesh(henTail, coat); m.scale.set(0.5, 1, 1.6); m.position.set(sd * 0.02, -0.06, 0); w.add(m); w.position.set(sd * 0.16, 0.36, 0); return w; });
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.position.y = 0.35;
  g.add(body, neck, tail, l1, l2, ...wings, hit); body.castShadow = true; g.userData.neck = neck; g.userData.wings = wings; g.scale.setScalar(1.25);
  return g;
}
// ---- cows: a bigger village keeps a few cows that graze out past the huts, heads down, with a calf or two in spring
const cows = [], cowMats = [0xf4f0e8, 0x8a5a3a, 0x2e2a28].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true })), cowPatch = new THREE.MeshLambertMaterial({ color: 0x2e2a28, flatShading: true }), cowNose = new THREE.MeshLambertMaterial({ color: 0xe8a8a0 }), hornMat = new THREE.MeshLambertMaterial({ color: 0xe8e0c8 });
const cowBody = new THREE.BoxGeometry(0.6, 0.5, 1.1), cowHead = new THREE.BoxGeometry(0.34, 0.34, 0.38), cowLeg = new THREE.BoxGeometry(0.13, 0.42, 0.13), cowSpot = new THREE.BoxGeometry(0.62, 0.3, 0.34), cowMuz = new THREE.BoxGeometry(0.3, 0.16, 0.12), cowHorn = new THREE.ConeGeometry(0.04, 0.16, 4);
let cowCd = 0;
function makeCow(coat) {
  const g = new THREE.Group(), mat = cowMats[coat % 3], body = new THREE.Mesh(cowBody, mat); body.position.y = 0.66; body.castShadow = true; g.add(body);
  if (coat % 3 === 0) for (const [z, y] of [[0.15, 0.72], [-0.3, 0.62]]) { const sp = new THREE.Mesh(cowSpot, cowPatch); sp.position.set(0, y, z); sp.scale.set(1.01, 0.7 + (z > 0 ? 0.2 : 0), 1); g.add(sp); }
  const neck = new THREE.Group(); neck.position.set(0, 0.8, 0.55); g.add(neck);
  const head = new THREE.Mesh(cowHead, mat); head.position.set(0, 0, 0.16); const muz = new THREE.Mesh(cowMuz, cowNose); muz.position.set(0, -0.08, 0.38);
  const h1 = new THREE.Mesh(cowHorn, hornMat), h2 = h1.clone(); h1.position.set(0.13, 0.2, 0.1); h2.position.set(-0.13, 0.2, 0.1); h1.rotation.z = -0.5; h2.rotation.z = 0.5; neck.add(head, muz, h1, h2);
  for (const [x, z] of [[0.2, 0.4], [-0.2, 0.4], [0.2, -0.4], [-0.2, -0.4]]) { const l = new THREE.Mesh(cowLeg, mat); l.position.set(x, 0.21, z); g.add(l); }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.04), mat); tail.position.set(0, 0.62, -0.56); tail.rotation.x = 0.15; g.add(tail);
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.position.y = 0.6; hit.scale.setScalar(1.6); g.add(hit);
  g.userData.neck = neck; g.userData.tail = tail; return g;
}
function cowSpot2(v, r0, r1) {
  for (let k = 0; k < 10; k++) {
    const a = Math.random() * 6.283, r = r0 + Math.random() * (r1 - r0), x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r; if (x < 1.5 || z < 1.5 || x > W - 2.5 || z > D - 2.5) continue;
    const y = world.groundY(x | 0, z | 0), m = world.get(x | 0, y, z | 0), gnd = world.get(x | 0, y - 1, z | 0); if (world.wet(x | 0, y, z | 0) || (m !== 0 && m !== TUFT) || (gnd !== 3 && gnd !== 21)) continue;
    return [x, y, z];
  }
  return null;
}
function cowTick(dt) {
  if ((cowCd -= dt) <= 0) {
    cowCd = 4;
    for (let k = cows.length - 1; k >= 0; k--) { const c = cows[k]; if (!critters.villages.includes(c.v) || critters.population(critters.villages.indexOf(c.v)) === 0 || (c.mom && !cows.includes(c.mom))) { grid.remove(c.g); cows.splice(k, 1); } }
    critters.villages.forEach((v, vi) => {
      if (v.ruin) return; const pop = critters.population(vi), want = pop >= 3 ? Math.min(3, 1 + Math.floor(pop / 6)) : 0;
      let have = cows.filter((c) => c.v === v && !c.mom).length;
      for (let tries = 0; have < want && tries < 6; tries++) { const p = cowSpot2(v, 8, 14); if (!p) continue; const coat = (cows.length + vi) % 3, g = makeCow(coat); g.position.set(p[0], p[1], p[2]); g.rotation.y = Math.random() * 6.28; grid.add(g); cows.push({ g, v, x: p[0], y: p[1], z: p[2], tx: p[0], tz: p[2], wait: Math.random() * 5, graze: 0, coat, cow: true }); have++; }
      while (have > want) { const k = cows.findIndex((c) => c.v === v && !c.mom); grid.remove(cows[k].g); cows.splice(k, 1); have--; }
    });
    if ((!state.seasons || Math.floor(state.year * 4) === 0) && night < 0.5) for (const c of cows) {   /* spring: a calf */
      if (c.mom || c.calved === state.yearN || cows.some((o) => o.mom === c) || Math.random() > 0.08) continue;
      c.calved = state.yearN; const g = makeCow(c.coat); g.scale.setScalar(0.55); g.position.set(c.x, c.y, c.z); grid.add(g);
      cows.push({ g, v: c.v, mom: c, x: c.x + 0.8, y: c.y, z: c.z, tx: c.x, tz: c.z, wait: 0, graze: 0, coat: c.coat, cow: true, calf: true });
      if (booted) chronicle('A calf was born in ' + c.v.name);
    }
    if (state.seasons && Math.floor(state.year * 4) === 2) for (let k = cows.length - 1; k >= 0; k--) if (cows[k].calf && Math.random() < 0.1) { cows[k].calf = false; cows[k].mom = null; cows[k].g.scale.setScalar(1); }   /* autumn: calves grow up */
  }
  const t = performance.now() / 1000;
  if (cows.length && night < 0.6 && booted && callsOn && Math.random() < dt * 0.05) {   /* a low moo from a nearby herd */
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2, c = cows[(Math.random() * cows.length) | 0], dist = Math.hypot(c.x - cx, c.z - cz);
    if (dist < 30) { const vol = 0.05 * (1 - dist / 30), f = c.calf ? 190 : 110; sound.blip(f, 0.5, 'sawtooth', vol * 0.5); setTimeout(() => sound.blip(f * 0.82, 0.7, 'sawtooth', vol * 0.5), 380); }
  }
  for (const c of cows) {
    const asleep = night > 0.7;
    if (c.mom) { c.tx = c.mom.x + Math.sin(t * 0.2 + c.coat) * 0.9; c.tz = c.mom.z + Math.cos(t * 0.2 + c.coat) * 0.9; }
    else if (!asleep && (c.wait -= dt) <= 0 && Math.hypot(c.tx - c.x, c.tz - c.z) < 0.15) { c.wait = 6 + Math.random() * 10; const p = cowSpot2(c.v, 7, 15); if (p && Math.abs(p[1] - c.y) <= 1 && Math.hypot(p[0] - c.x, p[2] - c.z) < 5) { c.tx = p[0]; c.tz = p[2]; } }
    const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz), walking = !asleep && d > (c.mom ? 0.5 : 0.15);
    if (walking) {
      const st = Math.min(d, dt * (c.calf ? 0.7 : 0.45)); c.x += dx / d * st; c.z += dz / d * st;
      const gy = world.groundY(c.x | 0, c.z | 0); if (Math.abs(gy - c.y) <= 1.01 && !world.wet(c.x | 0, gy, c.z | 0)) c.y += (gy - c.y) * Math.min(1, dt * 8); else { c.x -= dx / d * st; c.z -= dz / d * st; c.tx = c.x; c.tz = c.z; }
      const want = Math.atan2(dx, dz); let da = want - c.g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); c.g.rotation.y += da * Math.min(1, dt * 3);
    }
    c.g.position.set(c.x, c.y + (walking ? Math.abs(Math.sin(t * 5 + c.x)) * 0.02 : 0), c.z);
    const down = !walking && !asleep ? 0.75 : asleep ? 0.3 : 0.1; c.g.userData.neck.rotation.x += (down - c.g.userData.neck.rotation.x) * Math.min(1, dt * 2);
    c.g.userData.tail.rotation.z = Math.sin(t * 2.2 + c.coat * 2) * 0.25;
  }
}
// ---- wild horses: on open grassland a small herd roams free, grazing, and now and then bolts off at a gallop together
const horses = [], HORSE_BIOMES = new Set([4, 19, 25, 40, 74, 92, 121, 124]), horseCoats = [[0x6a3a1e, 0x1e1410], [0xa0582a, 0x7a3e1a], [0xc8c4bc, 0x8a8680], [0x2a2422, 0x141010], [0xd8b88a, 0xf4eee0]].map(([a, b]) => [new THREE.MeshLambertMaterial({ color: a, flatShading: true }), new THREE.MeshLambertMaterial({ color: b, flatShading: true })]);
const hBody = new THREE.BoxGeometry(0.5, 0.5, 1.15), hNeck = new THREE.BoxGeometry(0.24, 0.62, 0.28), hHead = new THREE.BoxGeometry(0.22, 0.24, 0.5), hLeg = new THREE.BoxGeometry(0.11, 0.62, 0.11), hMane = new THREE.BoxGeometry(0.06, 0.6, 0.16), hTail = new THREE.BoxGeometry(0.08, 0.55, 0.1);
let horseKey = '', horseCd = 0, herd = null;
function makeHorse(coat) {
  const [m, dark] = horseCoats[coat % horseCoats.length], g = new THREE.Group(), body = new THREE.Mesh(hBody, m); body.position.y = 0.92; body.castShadow = true; g.add(body);
  const neck = new THREE.Group(); neck.position.set(0, 1.05, 0.48); g.add(neck);
  const n = new THREE.Mesh(hNeck, m); n.position.set(0, 0.24, 0.08); n.rotation.x = 0.45; const mane = new THREE.Mesh(hMane, dark); mane.position.set(0, 0.26, -0.02); mane.rotation.x = 0.45;
  const head = new THREE.Mesh(hHead, m); head.position.set(0, 0.5, 0.32); head.rotation.x = 0.35; neck.add(n, mane, head);
  const legs = []; for (const [x, z] of [[0.17, 0.42], [-0.17, 0.42], [0.17, -0.42], [-0.17, -0.42]]) { const lg = new THREE.Group(), l = new THREE.Mesh(hLeg, dark); l.position.y = -0.31; lg.add(l); lg.position.set(x, 0.66, z); g.add(lg); legs.push(lg); }
  const tail = new THREE.Mesh(hTail, dark); tail.position.set(0, 0.85, -0.62); tail.rotation.x = 0.35; g.add(tail);
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.position.y = 0.9; hit.scale.setScalar(1.8); g.add(hit);
  g.userData = { neck, legs, tail }; return g;
}
function horseGround(x, z) { if (x < 2 || z < 2 || x > W - 3 || z > D - 3) return null; const y = world.groundY(x | 0, z | 0), m = world.get(x | 0, y, z | 0), gnd = world.get(x | 0, y - 1, z | 0); if (world.wet(x | 0, y, z | 0) || (m !== 0 && m !== TUFT && m !== SNOW) || (gnd !== 3 && gnd !== 21 && gnd !== 2)) return null; return y; }
function horseTick(dt) {
  const key = 'g' + worldGen;
  if ((horseCd -= dt) <= 0 || key !== horseKey) {
    horseCd = 8;
    if (key !== horseKey) { for (const h of horses) grid.remove(h.g); horses.length = 0; herd = null; }
    horseKey = key;
    if (!horses.length) {   /* a herd only where open grassland covers a good part of the land */
      let open = 0, n = 0; for (let k = 0; k < 400; k++) { const x = 2 + Math.random() * (W - 4), z = 2 + Math.random() * (D - 4); n++; if (HORSE_BIOMES.has(world.biome[(x | 0) + (z | 0) * W]) && horseGround(x, z) !== null) open++; }
      if (open / n > 0.22) for (let k = 0; k < 60 && !herd; k++) {
        const x = 4 + Math.random() * (W - 8), z = 4 + Math.random() * (D - 8), y = horseGround(x, z);
        if (y === null || !HORSE_BIOMES.has(world.biome[(x | 0) + (z | 0) * W]) || critters.villages.some((v) => Math.hypot(v.x - x, v.z - z) < 10)) continue;
        herd = { x, z, tx: x, tz: z, gallop: 0, wait: 5 };
        const count = 4 + (Math.random() * 3 | 0); for (let i = 0; i < count; i++) { const coat = (Math.random() * horseCoats.length) | 0, g = makeHorse(coat), ox = (Math.random() - 0.5) * 4, oz = (Math.random() - 0.5) * 4, hy = horseGround(x + ox, z + oz) ?? y; g.position.set(x + ox, hy, z + oz); g.rotation.y = Math.random() * 6.28; grid.add(g); horses.push({ g, x: x + ox, y: hy, z: z + oz, ox, oz, coat, foal: i === count - 1 && Math.random() < 0.6, horse: true, phase: Math.random() * 6 }); }
        for (const h of horses) if (h.foal) h.g.scale.setScalar(0.62);
      }
    }
  }
  if (!herd || !horses.length) return;
  const t = performance.now() / 1000, asleep = night > 0.75;
  if (!asleep && (herd.wait -= dt) <= 0) {   /* the lead mare picks the next patch, or the herd bolts */
    const bolt = Math.random() < 0.3; herd.wait = bolt ? 6 : 10 + Math.random() * 14;
    for (let k = 0; k < 20; k++) { const r = bolt ? 12 + Math.random() * 10 : 3 + Math.random() * 5, a = Math.random() * 6.283, x = herd.x + Math.cos(a) * r, z = herd.z + Math.sin(a) * r; if (horseGround(x, z) === null || critters.villages.some((v) => Math.hypot(v.x - x, v.z - z) < 8)) continue; herd.tx = x; herd.tz = z; herd.gallop = bolt ? 1 : 0; if (bolt && booted && Math.hypot(x - (cam.tx + W / 2), z - (cam.tz + D / 2)) < 35) { sound.blip(420, 0.35, 'sawtooth', 0.012); setTimeout(() => sound.blip(330, 0.4, 'sawtooth', 0.01), 260); } break; }
  }
  const hd = Math.hypot(herd.tx - herd.x, herd.tz - herd.z), hs = herd.gallop ? 3.4 : 0.55;
  if (hd > 0.2) { const st = Math.min(hd, dt * hs); herd.x += (herd.tx - herd.x) / hd * st; herd.z += (herd.tz - herd.z) / hd * st; } else herd.gallop = 0;
  for (const h of horses) {
    const tx = herd.x + h.ox, tz = herd.z + h.oz, dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz), moving = d > 0.3 && !asleep, fast = moving && (herd.gallop || d > 3);
    if (moving) {
      const st = Math.min(d, dt * (fast ? 3.6 : 0.6)), nx = h.x + dx / d * st, nz = h.z + dz / d * st, ny = horseGround(nx, nz);
      if (ny !== null && Math.abs(ny - h.y) <= 1.01) { h.x = nx; h.z = nz; h.y += (ny - h.y) * Math.min(1, dt * 10); } else { h.ox = (Math.random() - 0.5) * 4; h.oz = (Math.random() - 0.5) * 4; }
      const want = Math.atan2(dx, dz); let da = want - h.g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); h.g.rotation.y += da * Math.min(1, dt * (fast ? 6 : 3));
    }
    const ud = h.g.userData, sw = fast ? 0.7 : moving ? 0.3 : 0, f = fast ? 12 : 6;
    ud.legs.forEach((l, i) => { l.rotation.x = Math.sin(t * f + h.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * sw; });
    h.g.position.set(h.x, h.y + (fast ? Math.abs(Math.sin(t * f + h.phase)) * 0.12 : 0), h.z);
    const down = moving ? (fast ? -0.2 : 0) : asleep ? 0.2 : 1.0; ud.neck.rotation.x += (down - ud.neck.rotation.x) * Math.min(1, dt * 2.5);
    ud.tail.rotation.z = Math.sin(t * 2 + h.phase) * 0.2; ud.tail.rotation.x = fast ? 0.9 : 0.35;
  }
}
// ---- otters: where there's plenty of open water a few otters play, swimming, floating on their backs and diving
const otters = [], otterMat = new THREE.MeshLambertMaterial({ color: 0x5a3a22, flatShading: true }), otterBelly = new THREE.MeshLambertMaterial({ color: 0xa88a6a, flatShading: true });
const oEar = new THREE.BoxGeometry(0.04, 0.04, 0.03), otterNose = new THREE.MeshLambertMaterial({ color: 0x1a1210 }), oBody = new THREE.BoxGeometry(0.22, 0.16, 0.56), oHead = new THREE.BoxGeometry(0.18, 0.15, 0.17), oTail = new THREE.BoxGeometry(0.08, 0.06, 0.34), oBellyG = new THREE.BoxGeometry(0.18, 0.04, 0.4);
let otterKey = '', otterCd = 0;
function makeOtter() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const b = new THREE.Mesh(oBody, otterMat), bl = new THREE.Mesh(oBellyG, otterBelly), h = new THREE.Mesh(oHead, otterMat), t = new THREE.Mesh(oTail, otterMat);
  bl.position.set(0, -0.07, 0.02); h.position.set(0, 0.04, 0.34); t.position.set(0, -0.02, -0.42); body.add(b, bl, h, t);
  for (const sx of [-0.06, 0.06]) { const e = new THREE.Mesh(oEar, otterMat); e.position.set(sx, 0.13, 0.31); body.add(e); }
  const nose = new THREE.Mesh(oEar, otterNose); nose.position.set(0, 0.06, 0.43); body.add(nose);
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.scale.setScalar(1.2); g.add(hit); g.userData.body = body; g.scale.setScalar(1.3); return g;
}
function otterWater(x, z) { return x > 1.5 && z > 1.5 && x < W - 1.5 && z < D - 1.5 && world.surfAt(x, z) > 0 && world.depthAt(x, z) > 0.5; }
function otterTick(dt) {
  const key = 'g' + worldGen;
  if ((otterCd -= dt) <= 0 || key !== otterKey) {
    otterCd = 10;
    if (key !== otterKey) { for (const o of otters) grid.remove(o.g); otters.length = 0; otterKey = key; }
    for (let k = otters.length - 1; k >= 0; k--) if (!otterWater(otters[k].x, otters[k].z) && otters[k].mode !== 'dive') { grid.remove(otters[k].g); otters.splice(k, 1); }   /* frozen or drained: off they go */
    if (!otters.length && !world.winter) {
      let wet = 0; for (let k = 0; k < 300; k++) if (otterWater(2 + Math.random() * (W - 4), 2 + Math.random() * (D - 4))) wet++;
      if (wet > 30 && Math.random() < 0.7) for (let k = 0; k < 200 && otters.length < 3; k++) {
        const x = 2 + Math.random() * (W - 4), z = 2 + Math.random() * (D - 4); if (!otterWater(x, z) || otters.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
        const g = makeOtter(); grid.add(g); otters.push({ g, x, z, a: Math.random() * 6.28, mode: 'swim', t: 3 + Math.random() * 5, otter: true, roll: 0, sink: 0 });
      }
    }
  }
  const tt = performance.now() / 1000;
  for (const o of otters) {
    if ((o.t -= dt) <= 0) {
      const r = Math.random(); o.mode = r < 0.35 ? 'back' : r < 0.55 ? 'dive' : 'swim'; o.t = o.mode === 'back' ? 6 + Math.random() * 8 : o.mode === 'dive' ? 2.5 : 4 + Math.random() * 6;
      if (o.mode === 'dive') { const s = world.surfAt(o.x, o.z); if (s > 0) { fx.burst(o.x, s + 0.05, o.z, 6, 0xd8f0ff, 1.4); world.ripple(o.x, o.z, 0.1); } }
    }
    const spd = o.mode === 'swim' ? 0.9 : o.mode === 'dive' ? 1.6 : 0.08;
    o.a += Math.sin(tt * 0.7 + o.x) * dt * 0.8; const nx = o.x + Math.sin(o.a) * spd * dt, nz = o.z + Math.cos(o.a) * spd * dt;
    if (otterWater(nx, nz)) { o.x = nx; o.z = nz; } else o.a += Math.PI * (0.6 + Math.random() * 0.8);
    const surf = world.surfAt(o.x, o.z); if (surf < 0) continue;
    o.sink += ((o.mode === 'dive' ? 0.7 : 0) - o.sink) * Math.min(1, dt * 3); o.roll += ((o.mode === 'back' ? Math.PI : 0) - o.roll) * Math.min(1, dt * 2.5);
    if (o.mode === 'dive' && o.t < 0.2 && !o.up) { o.up = true; fx.burst(o.x, surf + 0.05, o.z, 5, 0xd8f0ff, 1.2); } if (o.mode !== 'dive') o.up = false;
    o.g.position.set(o.x, surf - 0.02 - o.sink + Math.sin(tt * 2 + o.x) * 0.015, o.z); o.g.rotation.y = o.a; o.g.userData.body.rotation.z = o.roll;
    if (o.mode === 'swim' && Math.random() < dt * 2) world.ripple(o.x, o.z, 0.03);
  }
}
// chicks: in spring a hen hatches a few, who scurry after her until summer's end
const chicks = [], chickMat = new THREE.MeshLambertMaterial({ color: 0xffe066 }), chickBody = new THREE.SphereGeometry(0.1, 7, 5), chickHead = new THREE.SphereGeometry(0.065, 6, 4);
function makeChick() {
  const g = new THREE.Group(), b = new THREE.Mesh(chickBody, chickMat), hd = new THREE.Mesh(chickHead, chickMat), bk = new THREE.Mesh(henBeak, henMats.beak);
  b.position.y = 0.1; hd.position.set(0, 0.2, 0.07); bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.19, 0.14); bk.scale.setScalar(0.6);
  g.add(b, hd, bk); g.scale.setScalar(1.8); return g;
}
function chickTick(dt, t) {
  const season = state.seasons ? Math.floor(state.year * 4) : 0;
  for (let k = chicks.length - 1; k >= 0; k--) { const c = chicks[k]; if (!hens.includes(c.mom) || season >= 2) { grid.remove(c.g); chicks.splice(k, 1); } }   // grown into the flock by autumn
  for (const c of chicks) {
    const m = c.mom, tx = m.x - Math.sin(m.g.rotation.y + c.a) * c.r, tz = m.z - Math.cos(m.g.rotation.y + c.a) * c.r, dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
    if (d > 6) { c.x = tx; c.z = tz; c.y = m.y; }
    const moving = d > 0.12 && night < 0.65;
    if (moving) { const st = Math.min(d, dt * (d > 1 ? 2.4 : 1.2)); c.x += dx / d * st; c.z += dz / d * st; const gy = world.groundY(c.x | 0, c.z | 0); if (Math.abs(gy - c.y) <= 1.01) c.y += (gy - c.y) * Math.min(1, dt * 10); c.g.rotation.y = Math.atan2(dx, dz); }
    c.g.position.set(c.x, c.y + (moving ? Math.abs(Math.sin(t * 20 + c.a * 9)) * 0.05 : 0), c.z);
  }
}
// ---- weddings: now and then two villagers of the same village are wed by the fire
// ---- wishes: now and then a village asks the sky for something; grant it and they are grateful
const WISHES = [
  { id: 'rain', text: 'wishes for rain on their fields', ok: (v) => !world.raining && !world.winter, done: () => world.raining && !world.snowing, thanks: 'danced in the rain' },
  { id: 'bench', text: 'would love a bench to sit on', ok: () => true, done: (v) => (state.decor || []).some((d) => d[0] === 'bench' && Math.hypot(d[1] - v.x, d[3] - v.z) < 14), thanks: 'sat on their new bench' },
  { id: 'floaters', text: 'dreams of lanterns drifting on the water', ok: (v) => !world.winter && !!deepCell(v.x + 0.5, v.z + 0.5, 2, 18, 0.3), done: (v) => lastFloat && performance.now() - lastFloat.t < 60000 && Math.hypot(lastFloat.x - v.x, lastFloat.z - v.z) < 30, thanks: 'watched the lanterns drift away on the water' },
  { id: 'fireworks', text: 'hopes for fireworks tonight', ok: () => true, done: (v) => wowAt && performance.now() < wowAt.until && Math.hypot(wowAt.x - v.x, wowAt.z - v.z) < (wowAt.r || 28), thanks: 'cheered at the fireworks' },
  { id: 'rainbow', text: 'longs to see a rainbow', ok: () => night < 0.4, done: () => (state.rainbow || 0) > 0.6, thanks: 'gazed at the rainbow' },
  { id: 'swing', text: 'wishes the children had a swing', ok: () => true, done: (v) => (state.decor || []).some((d) => d[0] === 'swing' && Math.hypot(d[1] - v.x, d[3] - v.z) < 14), thanks: 'watched the children on their new swing' },
  { id: 'hammock', text: 'longs for a hammock to doze in', ok: () => !world.winter, done: (v) => (state.decor || []).some((d) => d[0] === 'hammock' && Math.hypot(d[1] - v.x, d[3] - v.z) < 14), thanks: 'dozed the afternoon away in their new hammock' },
  { id: 'fountain', text: 'dreams of a fountain in the square', ok: () => true, done: (v) => (state.decor || []).some((d) => d[0] === 'fountain' && Math.hypot(d[1] - v.x, d[3] - v.z) < 14), thanks: 'gathered round their new fountain' },
  { id: 'snow', text: 'hopes for snow for the children', ok: () => world.winter && !world.snowing, done: () => world.snowing, thanks: 'played in the falling snow' },
  { id: 'petals', text: 'would love to see blossom on the wind', ok: () => night < 0.5, done: () => (state.petalT || 0) > 20, thanks: 'danced among the falling petals' },
  { id: 'garden', text: 'would like a vegetable patch', ok: () => !world.winter, done: (v) => (state.decor || []).some((d) => d[0] === 'garden' && Math.hypot(d[1] - v.x, d[3] - v.z) < 14), thanks: 'planted their new veg patch' },
];
let wishT = 90, wishSprite = null;
function wishMarker(t) {   // a little dream bubble floats over the village that's wishing
  const w = state.wish, v = w && critters.villages.find((q) => q.name === w.v);
  if (!v || !chatTex.length) { if (wishSprite) wishSprite.visible = false; return; }
  if (!wishSprite) { wishSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: chatTex[8], depthWrite: false, depthTest: false, sizeAttenuation: false })); wishSprite.scale.set(0.075, 0.075, 1); wishSprite.renderOrder = 5; grid.add(wishSprite); }
  wishSprite.visible = true; wishSprite.material.map = chatTex[Math.floor(t / 1.5) % 2 ? 8 : 4];
  wishSprite.position.set(v.x + 0.5, world.groundY(Math.round(v.x), Math.round(v.z)) + 6.5 + Math.sin(t * 1.6) * 0.2, v.z + 0.5);
}
function wishes(dt) {
  const w = state.wish;
  if (w) {
    const v = critters.villages.find((q) => q.name === w.v), def = WISHES.find((q) => q.id === w.id);
    if (!v || !def || v.ruin) { state.wish = null; return; }
    if (def.done(v)) {
      state.wish = null; state.granted = (state.granted || 0) + 1; wishT = 150 + Math.random() * 150;
      const vi = critters.villages.indexOf(v); for (const c of critters.list) if (c.kind === 'villager' && c.vid === vi && !c.dead) c.meal = (c.meal || 0) + 2;   // a happy village eats well and grows
      v.granted = (v.granted || 0) + 1;
      if (v.granted >= 3 && !v.shrine) for (let k = 0; k < 40; k++) {   // three wishes granted: they raise a little shrine to the kind sky
        const a = Math.random() * 6.283, r = 3 + Math.random() * 3, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z);
        if (world.wet(x, y, z) || (m !== 0 && m !== TUFT) || world.get(x, y + 1, z) !== 0) continue;
        v.shrine = [x, y, z]; chronicle(`${v.name} raised a shrine to the kind sky`); syncShrines(); break;
      }
      chronicle(`${v.name} ${def.thanks} and thanked the sky`); toast(`Wish granted: ${v.name} ${def.thanks}`);
      const y = world.groundY(Math.round(v.x), Math.round(v.z)); for (let k = 0; k < 3; k++) setTimeout(() => fx.burst(v.x, y + 2, v.z, 14, 0xff8aa8, 2), k * 300);
      [659, 784, 988, 1319].forEach((f, k) => setTimeout(() => sound.blip(f, 0.4, 'triangle', 0.035), k * 140));
      wowAt = { x: v.x, z: v.z, until: performance.now() + 4000 };
    }
    return;
  }
  if ((wishT -= dt) > 0 || !booted || !critters.villages.length) return;
  wishT = 60;
  const live = critters.villages.filter((v) => !v.ruin && critters.population(critters.villages.indexOf(v)) > 0); if (!live.length) return;
  const v = live[(Math.random() * live.length) | 0], opts = WISHES.filter((q) => q.ok(v) && !q.done(v)); if (!opts.length) return;
  const def = opts[(Math.random() * opts.length) | 0];
  state.wish = { v: v.name, id: def.id }; toast(`${v.name} ${def.text}`); chronicle(`${v.name} ${def.text}`);
}
let weddingT = 60;
function weddings(dt) {
  if ((weddingT -= dt) > 0 || night > 0.6 || world.raining) return;
  weddingT = 140 + Math.random() * 160;
  const vi = Math.floor(Math.random() * critters.villages.length), v = critters.villages[vi]; if (!v || v.ruin) return;
  const single = critters.list.filter((c) => c.kind === 'villager' && !c.dead && !c.young && c.vid === vi && !c.spouse && c.name && !c.swim);
  if (single.length < 2) return;
  const a = single[(Math.random() * single.length) | 0], b = single.filter((c) => c !== a)[(Math.random() * (single.length - 1)) | 0];
  a.spouse = b.name; b.spouse = a.name;
  const hy = world.groundY(Math.round(v.x + 1.5), Math.round(v.z));   // they stand together by the village fire
  a.x = v.x + 1.2; a.z = v.z; a.y = hy + 0.02; b.x = v.x + 2; b.z = v.z; b.y = hy + 0.02; a.vy = b.vy = 0;
  const len = 9; a.chat = { o: b, until: a.age + len, first: true, love: true }; b.chat = { o: a, until: b.age + len, love: true };
  const y = world.groundY(Math.round(v.x), Math.round(v.z));
  for (let k = 0; k < 4; k++) setTimeout(() => fx.burst(v.x + (Math.random() - 0.5) * 3, y + 2, v.z + (Math.random() - 0.5) * 3, 16, [0xffc0d8, 0xffffff, 0xffe0a0][k % 3], 2.2, 0.3), k * 400);
  [784, 659, 523, 659, 784, 1047].forEach((f, k) => setTimeout(() => sound.blip(f, 0.9, 'sine', 0.03), k * 280));   // wedding bells
  chronicle(`${a.name} and ${b.name} of ${v.name} were wed`);
  state.weddings = (state.weddings || 0) + 1;
}
let peckT = 12;
function woodpecker(dt) {   // in daytime woods a woodpecker drums on a trunk now and then
  if ((peckT -= dt) > 0 || !booted || !callsOn) return;
  peckT = 14 + Math.random() * 22;
  const cx = Math.round(cam.tx + W / 2), cz = Math.round(cam.tz + D / 2);
  if (night > 0.35 || world.raining || cx < 0 || cz < 0 || cx >= W || cz >= D) return;
  const bio = BIO[world.biome[cx + cz * W]]; if (!bio || (bio.trees || 0) < 1.2 || HOT[world.biome[cx + cz * W]]) return;
  const n = 10 + (Math.random() * 8 | 0), f = 700 + Math.random() * 300;
  for (let k = 0; k < n; k++) setTimeout(() => sound.blip(f, 0.025, 'triangle', 0.03 * (1 - k / n * 0.5)), k * 55);
}
let cicadaT = 6;
function cicadas(dt) {   // hot summer afternoons in warm lands buzz with cicadas
  if ((cicadaT -= dt) > 0 || !booted || !callsOn) return;
  cicadaT = 6 + Math.random() * 10;
  const summer = state.seasons && Math.floor(state.year * 4) === 1, cx = Math.round(cam.tx + W / 2), cz = Math.round(cam.tz + D / 2);
  if (!summer || night > 0.3 || world.raining || state.tod < 0.4 || state.tod > 0.7 || cx < 0 || cz < 0 || cx >= W || cz >= D || !HOT[world.biome[cx + cz * W]]) return;
  sound.cicada();
}
let carolT = 0, carolStep = 0;
const CAROL = [392, 392, 440, 392, 523, 494, 392, 392, 440, 392, 587, 523];   // a simple, old-sounding tune
function carols(dt) {   // when a winter circle is near the camera, a soft tune drifts over
  if ((carolT -= dt) > 0 || !booted || !world.winter || !callsOn) return;
  carolT = 0.55;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, singer = critters.list.find((c) => c.circle && !c.dead && Math.hypot(c.x - cx, c.z - cz) < 28);
  if (!singer) { carolStep = 0; return; }
  const f = CAROL[carolStep % CAROL.length]; carolStep++;
  if (carolStep % CAROL.length === 0) carolT = 3;   // a breath between verses
  sound.blip(f, 0.45, 'triangle', 0.018); sound.blip(f * 1.5, 0.4, 'sine', 0.006);
}
let owlT = 8;
function owlHoots(dt) {   // on dark nights an owl near the camera calls: hoo... hoo-hoo
  if ((owlT -= dt) > 0 || night < 0.65 || world.raining || !booted || !callsOn) return;
  owlT = 9 + Math.random() * 16;
  const cx = cam.tx + W / 2, cz = cam.tz + D / 2, owl = critters.list.find((c) => c.kind === 'owl' && !c.dead && Math.hypot(c.x - cx, c.z - cz) < 35);
  if (!owl) return;
  const vol = 0.04 * (1 - Math.hypot(owl.x - cx, owl.z - cz) / 35), f = 330 + Math.random() * 40;
  [[0, 0.5], [700, 0.25], [1000, 0.45]].forEach(([at, len]) => setTimeout(() => sound.hoot(f, len, vol), at));
}
function henTick(dt) {
  if ((henCd -= dt) <= 0) {
    henCd = 3;   // match the flock to the village
    for (let k = hens.length - 1; k >= 0; k--) { const h = hens[k]; if (!critters.villages.includes(h.v) || critters.population(critters.villages.indexOf(h.v)) === 0) { grid.remove(h.g); hens.splice(k, 1); } }
    critters.villages.forEach((v, vi) => {
      const pop = critters.population(vi), want = pop > 0 ? Math.min(4, Math.ceil(pop / 3)) : 0;
      let have = hens.filter((h) => h.v === v).length;
      for (let tries = 0; have < want && tries < 12; tries++) {
        const x = v.x + (Math.random() - 0.5) * 8, z = v.z + (Math.random() - 0.5) * 8; if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue;
        const y = world.groundY(x | 0, z | 0), m = world.get(x | 0, y, z | 0); if (world.wet(x | 0, y, z | 0) || (m !== 0 && m !== TUFT)) continue;
        const coat = (hens.length + vi) % 3, g = makeHen(coat); g.position.set(x, y, z); grid.add(g);
        hens.push({ g, v, x, z, y, tx: x, tz: z, wait: Math.random() * 3, peck: 0, coat, hen: true }); have++;
      }
      while (have > want) { const k = hens.findIndex((h) => h.v === v); grid.remove(hens[k].g); hens.splice(k, 1); have--; }
    });
  }
  if (henCd === 3 && (!state.seasons || Math.floor(state.year * 4) === 0) && night < 0.5) for (const h of hens) {   // spring: now and then a hen hatches a brood
    if (h.brood === state.yearN || chicks.some((c) => c.mom === h) || Math.random() > 0.12) continue;
    h.brood = state.yearN;
    for (let n = 2 + (Math.random() * 3 | 0), k = 0; k < n; k++) { const g = makeChick(), c = { g, mom: h, x: h.x, z: h.z, y: h.y, a: (k - (n - 1) / 2) * 0.7, r: 0.6 + k * 0.3 }; g.position.set(h.x, h.y, h.z); grid.add(g); chicks.push(c); }
    if (booted && !state.ms?.includes('chicks')) chronicle('Chicks hatched in ' + h.v.name);
  }
  chickTick(dt, performance.now() / 1000);
  const t = performance.now() / 1000;
  if (hens.length && night < 0.6 && booted && callsOn && Math.random() < dt * 0.25) {   // now and then a cluck from the nearest flock
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2, h = hens[(Math.random() * hens.length) | 0], dist = Math.hypot(h.x - cx, h.z - cz);
    if (dist < 30) { const vol = 0.035 * (1 - dist / 30), f = 520 + Math.random() * 140; for (let k = 0; k < 2 + (Math.random() * 3 | 0); k++) setTimeout(() => sound.blip(f * (1 + k * 0.04), 0.06, 'square', vol), k * 110); }
  }
  for (const h of hens) {
    const asleep = night > 0.65;
    if (!asleep && (h.wait -= dt) <= 0 && Math.hypot(h.tx - h.x, h.tz - h.z) < 0.15) {
      h.wait = 1.5 + Math.random() * 4;
      for (let k = 0; k < 6; k++) {
        const x = h.v.x + (Math.random() - 0.5) * 10, z = h.v.z + (Math.random() - 0.5) * 10; if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue;
        const y = world.groundY(x | 0, z | 0), m = world.get(x | 0, y, z | 0);
        if (!world.wet(x | 0, y, z | 0) && (m === 0 || m === TUFT) && Math.abs(y - h.y) <= 1) { h.tx = x; h.tz = z; break; }
      }
    }
    const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz), walking = !asleep && d > 0.15;
    if (walking) {
      const st = Math.min(d, dt * (h.flap > 0 ? 3.2 : 0.9)); h.x += dx / d * st; h.z += dz / d * st;
      const gy = world.groundY(h.x | 0, h.z | 0); if (Math.abs(gy - h.y) <= 1.01) h.y += (gy - h.y) * Math.min(1, dt * 10); else { h.tx = h.x; h.tz = h.z; }
      h.g.rotation.y = Math.atan2(dx, dz);
    }
    if (h.flap > 0) h.flap -= dt;
    h.g.position.set(h.x, h.y + (h.flap > 0 ? Math.sin(Math.min(1, 1.2 - h.flap) * Math.PI) * 0.35 : walking ? Math.abs(Math.sin(t * 14 + h.x)) * 0.04 : 0), h.z);
    h.g.userData.wings.forEach((w, k) => { w.rotation.z = (k ? -1 : 1) * (h.flap > 0 ? 0.4 + Math.abs(Math.sin(t * 30)) * 1.1 : 0.1); });
    const neck = h.g.userData.neck;   // a quick bob as it walks; a peck at the ground while it stands
    if (asleep) { neck.rotation.x = 0.5; neck.position.z = 0.1; }
    else if (walking) { neck.rotation.x = 0; neck.position.z = 0.16 + Math.sin(t * 14 + h.x) * 0.03; }
    else { const p = Math.max(0, Math.sin(t * 3 + h.z * 5)); neck.rotation.x = p > 0.7 ? 1.3 : 0; neck.position.z = 0.16; }
  }
}
// ---- dogs: a village of five folk or more keeps a dog that trots at its owner's heels
const DOG_NAMES = ['Biscuit', 'Pip', 'Bramble', 'Nutmeg', 'Rufus', 'Toffee', 'Scout', 'Juniper', 'Bodhi', 'Moss', 'Pickle', 'Hazel', 'Barley', 'Clover', 'Sprocket', 'Maple', 'Otis', 'Fern', 'Pudding', 'Ziggy'];
const dogs = [], dogMats = [0xc89a5a, 0x5a504c, 0xe8dcc8, 0x9a6440].map((c) => new THREE.MeshLambertMaterial({ color: c })), dogNose = new THREE.MeshLambertMaterial({ color: 0x1a1414 });
const dogBodyG = new THREE.BoxGeometry(0.22, 0.2, 0.46), dogHeadG = new THREE.BoxGeometry(0.2, 0.19, 0.2), dogSnoutG = new THREE.BoxGeometry(0.11, 0.09, 0.12), dogEarG = new THREE.BoxGeometry(0.06, 0.1, 0.04), dogLegG = new THREE.BoxGeometry(0.06, 0.2, 0.06), dogTailG = new THREE.BoxGeometry(0.04, 0.04, 0.2);
let dogCd = 0, dogWet = false;
function makeDog(i) {
  const g = new THREE.Group(), coat = dogMats[i % dogMats.length], b = new THREE.Group(); g.add(b);
  const body = new THREE.Mesh(dogBodyG, coat); body.position.y = 0.3; body.castShadow = true;
  const head = new THREE.Group(); head.position.set(0, 0.45, 0.25);
  const skull = new THREE.Mesh(dogHeadG, coat), snout = new THREE.Mesh(dogSnoutG, coat), nose = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.03), dogNose);
  snout.position.set(0, -0.03, 0.14); nose.position.set(0, 0, 0.21);
  const e1 = new THREE.Mesh(dogEarG, coat), e2 = e1.clone(); e1.position.set(0.08, 0.1, -0.03); e2.position.set(-0.08, 0.1, -0.03); e1.rotation.z = -0.3; e2.rotation.z = 0.3;
  head.add(skull, snout, nose, e1, e2);
  const legs = [[0.07, 0.15], [-0.07, 0.15], [0.07, -0.15], [-0.07, -0.15]].map(([x, z]) => { const l = new THREE.Mesh(dogLegG, coat); l.geometry = dogLegG; l.position.set(x, 0.1, z); return l; });
  const tail = new THREE.Group(); tail.position.set(0, 0.36, -0.23); const tm = new THREE.Mesh(dogTailG, coat); tm.position.z = -0.09; tail.add(tm); tail.rotation.x = 0.6;
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.position.y = 0.35; hit.scale.set(1, 1, 1.2);
  b.add(body, head, tail, ...legs); g.add(hit); g.userData = { b, head, tail, legs };
  g.scale.setScalar(1.45); return g;
}
function bark(d) {   // a soft woof or two, if the camera is near enough to hear
  const dist = Math.hypot(d.x - (cam.tx + W / 2), d.z - (cam.tz + D / 2)); if (dist > 35 || !booted || !callsOn) return;
  const vol = 0.06 * (1 - dist / 35);
  for (let k = 0; k < 1 + (Math.random() < 0.5); k++) setTimeout(() => { sound.blip(260, 0.09, 'square', vol * 0.5); sound.blip(170, 0.12, 'triangle', vol); }, k * 260);
}
function scare(h, d) {   // a hen flaps off away from the dog
  if (h.flap > 0) return;
  const a = Math.atan2(h.x - d.x, h.z - d.z) + (Math.random() - 0.5);
  for (const r of [3, 2, 1.2]) { const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r; if (x < 1 || z < 1 || x > W - 2 || z > D - 2) continue; const y = world.groundY(x | 0, z | 0), m = world.get(x | 0, y, z | 0); if (!world.wet(x | 0, y, z | 0) && (m === 0 || m === TUFT) && Math.abs(y - h.y) <= 1) { h.tx = x; h.tz = z; break; } }
  h.flap = 1.2; h.wait = 2;
}
function dogTick(dt) {
  if ((dogCd -= dt) <= 0) {
    dogCd = 3;
    for (let k = dogs.length - 1; k >= 0; k--) { const d = dogs[k]; if (!critters.villages.includes(d.v) || critters.population(critters.villages.indexOf(d.v)) < 4) { grid.remove(d.g); dogs.splice(k, 1); } }
    critters.villages.forEach((v, vi) => {
      if (critters.population(vi) < 5 || dogs.some((d) => d.v === v)) return;
      const folk = critters.list.filter((c) => c.kind === 'villager' && !c.dead && c.vid === vi && !c.young); if (!folk.length) return;
      const o = folk[(Math.random() * folk.length) | 0], g = makeDog(vi + (o.name?.length || 0)); grid.add(g);
      const name = state.petNames?.[v.name + ':dog'] || DOG_NAMES[[...(v.name || 'x')].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 99991, 7) % DOG_NAMES.length];   // the same village always names its dog the same
      dogs.push({ g, v, owner: o, name, x: o.x + 0.8, z: o.z, y: o.y, wag: 0, sit: 0 });
    });
  }
  const t = performance.now() / 1000, wet = world.raining && !world.snowing;
  if (dogWet && !wet) for (const d of dogs) d.shake = 1.2;   // the rain's over: a good shake
  dogWet = wet;
  for (const d of dogs) {
    let o = d.owner;
    if (!o || o.dead || !critters.list.includes(o) || o.swim) {   // a new owner if the old one is gone (or out in the boat)
      const vi = critters.villages.indexOf(d.v), folk = critters.list.filter((c) => c.kind === 'villager' && !c.dead && c.vid === vi && !c.swim);
      if (folk.length && (!o || o.dead || !critters.list.includes(o))) d.owner = o = folk[(Math.random() * folk.length) | 0];
      if (!o || o.swim) o = null;
    }
    if (d.chase && (d.chase.t -= dt) <= 0) d.chase = null;
    if (!d.chase && o && !o.walk && night < 0.5 && Math.random() < dt * 0.04) {   // a bit of fun: dash at a hen
      const hen = hens.find((h) => h.v === d.v && Math.hypot(h.x - d.x, h.z - d.z) < 6);
      if (hen) { d.chase = { hen, t: 3 + Math.random() * 2 }; bark(d); }
    }
    let tx = o ? o.x - Math.sin(o.heading || 0) * 0.9 + 0.4 : d.x, tz = o ? o.z - Math.cos(o.heading || 0) * 0.9 : d.z;
    if (d.chase) { const h = d.chase.hen; tx = h.x; tz = h.z; if (Math.hypot(h.x - d.x, h.z - d.z) < 2.5) scare(h, d); }
    if (!d.chase && night < 0.5) {   // children at play: the dog bounds along with them
      if (!d.play || !d.play.playing || d.play.dead || Math.hypot(d.play.x - d.x, d.play.z - d.z) > 18) d.play = Math.random() < dt * 0.5 ? critters.list.find((c) => c.kind === 'villager' && c.young && c.playing && !c.dead && c.vid === critters.villages.indexOf(d.v) && Math.hypot(c.x - d.x, c.z - d.z) < 16) || null : d.play && d.play.playing ? d.play : null;
      if (d.play) { tx = d.play.x + 0.6; tz = d.play.z + 0.6; }
    } else d.play = null;
    const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz), asleep = night > 0.7 && (!o || !o.walk);
    if (dist > 14) { d.x = tx; d.z = tz; d.y = world.groundY(tx | 0, tz | 0); }   // caught up off-screen
    const moving = !asleep && dist > 0.5;
    if (moving) {
      const st = Math.min(dist - 0.4, dt * (dist > 3 ? 3.2 : 1.6)), nx = d.x + dx / dist * st, nz = d.z + dz / dist * st, gy = world.groundY(nx | 0, nz | 0);
      if (Math.abs(gy - d.y) <= 1.01 && !world.wet(nx | 0, gy, nz | 0)) { d.x = nx; d.z = nz; d.y += (gy - d.y) * Math.min(1, dt * 12); }
      d.g.rotation.y = Math.atan2(dx, dz); d.sit = Math.max(0, d.sit - dt * 4);
    } else { d.sit = Math.min(1, d.sit + dt * 2); if (o && !asleep) d.g.rotation.y += ((Math.atan2(o.x - d.x, o.z - d.z) - d.g.rotation.y + 9.42) % 6.283 - 3.14) * Math.min(1, dt * 3); }
    const u = d.g.userData, ph = t * (dist > 3 ? 16 : 11);
    if (d.happy > 0) d.happy -= dt;
    d.g.position.set(d.x, d.y + (d.happy > 0 ? Math.abs(Math.sin(d.happy * 9)) * 0.3 : moving ? Math.abs(Math.sin(ph)) * 0.04 : 0), d.z);
    u.legs.forEach((l, k) => { l.rotation.x = moving ? Math.sin(ph + (k % 2 ? Math.PI : 0) + (k > 1 ? Math.PI / 2 : 0)) * 0.6 : 0; });
    u.b.rotation.x = asleep ? 0 : -d.sit * 0.45; u.b.position.y = asleep ? -0.18 : -d.sit * 0.05;   // sit back on its haunches; lie flat to sleep
    u.legs[2].visible = u.legs[3].visible = !asleep && d.sit < 0.8;
    u.tail.rotation.y = d.happy > 0 ? Math.sin(t * 30) * 0.8 : asleep ? 0 : Math.sin(t * (o && Math.hypot(o.x - d.x, o.z - d.z) < 2 ? 18 : 6)) * 0.6;
    u.head.rotation.x = asleep ? 0.35 : 0;
    if (d.shake > 0) { d.shake -= dt; u.b.rotation.z = Math.sin(d.shake * 40) * 0.35 * Math.min(1, d.shake); if (Math.random() < dt * 20) fx.burst(d.x, d.y + 0.4, d.z, 2, 0xbfe6ff, 1.4); } else u.b.rotation.z = 0;
  }
}
// ---- cats: a village of three or more keeps a cat that prowls, naps in the sun and pounces at butterflies
const CAT_NAMES = ['Mittens', 'Smudge', 'Tabby', 'Socks', 'Ginger', 'Whiskers', 'Pebble', 'Marmalade', 'Shadow', 'Button', 'Sooty', 'Willow', 'Tansy', 'Mog', 'Puddle', 'Sage'];
const cats = [], catMats = [0xe8a050, 0x4a4442, 0xd8d0c4, 0x8a7a6a].map((c) => new THREE.MeshLambertMaterial({ color: c })), catPink = new THREE.MeshLambertMaterial({ color: 0xf0a0a8 });
const catBodyG = new THREE.BoxGeometry(0.16, 0.15, 0.36), catHeadG = new THREE.BoxGeometry(0.17, 0.15, 0.14), catEarG = new THREE.ConeGeometry(0.04, 0.08, 4), catLegG = new THREE.BoxGeometry(0.045, 0.15, 0.045), catTailG = new THREE.BoxGeometry(0.035, 0.035, 0.3);
let catCd = 0;
const catEyeG = new THREE.BoxGeometry(0.03, 0.022, 0.01), catEyeMat = new THREE.MeshBasicMaterial({ color: 0xc8ff6a });   // eyes that catch the light after dark
function makeCat(i) {
  const g = new THREE.Group(), coat = catMats[i % catMats.length], b = new THREE.Group(); g.add(b);
  const body = new THREE.Mesh(catBodyG, coat); body.position.y = 0.22; body.castShadow = true;
  const head = new THREE.Group(); head.position.set(0, 0.33, 0.2);
  const skull = new THREE.Mesh(catHeadG, coat), e1 = new THREE.Mesh(catEarG, coat), e2 = e1.clone(), nose = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.02), catPink);
  e1.position.set(0.05, 0.1, 0); e2.position.set(-0.05, 0.1, 0); nose.position.set(0, -0.01, 0.075); head.add(skull, e1, e2, nose);
  const eyes = [0.04, -0.04].map((x) => { const e = new THREE.Mesh(catEyeG, catEyeMat); e.position.set(x, 0.025, 0.072); head.add(e); return e; });
  const legs = [[0.05, 0.12], [-0.05, 0.12], [0.05, -0.12], [-0.05, -0.12]].map(([x, z]) => { const l = new THREE.Mesh(catLegG, coat); l.position.set(x, 0.075, z); return l; });
  const tail = new THREE.Group(); tail.position.set(0, 0.27, -0.17); const tm = new THREE.Mesh(catTailG, coat); tm.position.z = -0.14; tail.add(tm); tail.rotation.x = -0.9;
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.position.y = 0.3; hit.scale.setScalar(0.85);
  b.add(body, head, tail, ...legs); g.add(hit); g.userData = { b, head, tail, legs, eyes }; g.scale.setScalar(1.4);
  return g;
}
function catTick(dt) {
  if ((catCd -= dt) <= 0) {
    catCd = 3;
    for (let k = cats.length - 1; k >= 0; k--) { const c = cats[k]; if (!critters.villages.includes(c.v) || critters.population(critters.villages.indexOf(c.v)) < 2) { grid.remove(c.g); cats.splice(k, 1); } }
    critters.villages.forEach((v, vi) => {
      if (critters.population(vi) < 3 || cats.some((c) => c.v === v)) return;
      const x0 = v.x + 2.5, z0 = v.z + 1.5, y = world.groundY(x0 | 0, z0 | 0), g = makeCat(vi + 1); g.position.set(x0, y, z0); grid.add(g);
      cats.push({ g, v, x: x0, z: z0, y, tx: x0, tz: z0, mode: 'nap', t: 4, name: state.petNames?.[v.name + ':cat'] || CAT_NAMES[[...(v.name || 'x')].reduce((n, ch) => (n * 17 + ch.charCodeAt(0)) % 99991, 3) % CAT_NAMES.length], prey: null });
    });
  }
  const t = performance.now() / 1000;
  for (const c of cats) {
    c.g.visible = !(world.raining && !world.snowing);   // cats go indoors when it rains
    c.t -= dt;
    if (c.mode === 'pounce' && (!c.prey || c.prey.dead)) c.mode = 'prowl';
    if (c.t <= 0) {   // choose: nap in the sun, prowl about, or stalk a butterfly that's flitting nearby
      const fly = night < 0.5 && critters.list.find((o) => o.kind === 'butterfly' && !o.dead && Math.hypot(o.x - c.x, o.z - c.z) < 5);
      if (fly && Math.random() < 0.5) { c.mode = 'pounce'; c.prey = fly; c.t = 3; }
      else if (night > 0.7 || Math.random() < 0.45) { c.mode = 'nap'; c.t = 8 + Math.random() * 14; }
      else {
        c.mode = 'prowl'; c.t = 4 + Math.random() * 5;
        for (let k = 0; k < 6; k++) { const x = c.v.x + (Math.random() - 0.5) * 12, z = c.v.z + (Math.random() - 0.5) * 12; if (x < 1 || z < 1 || x > W - 2 || z > D - 2 || Math.hypot(x - c.v.x, z - c.v.z) < 2.2) continue; const y = world.groundY(x | 0, z | 0), m = world.get(x | 0, y, z | 0); if (!world.wet(x | 0, y, z | 0) && (m === 0 || m === TUFT)) { c.tx = x; c.tz = z; break; } }   // never on the hearth fire
      }
    }
    if (c.mode === 'pounce') { c.tx = c.prey.x; c.tz = c.prey.z; }
    const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz), moving = c.mode !== 'nap' && d > 0.2;
    let hop = 0;
    if (moving) {
      const sp = c.mode === 'pounce' ? (d < 1.2 ? 4 : 0.7) : 1.1, st = Math.min(d, dt * sp), nx = c.x + dx / d * st, nz = c.z + dz / d * st, gy = world.groundY(nx | 0, nz | 0);
      if (Math.abs(gy - c.y) <= 1.01 && !world.wet(nx | 0, gy, nz | 0) && Math.hypot(nx - c.v.x, nz - c.v.z) > 1.6) { c.x = nx; c.z = nz; c.y += (gy - c.y) * Math.min(1, dt * 12); } else c.t = 0;
      c.g.rotation.y = Math.atan2(dx, dz);
      if (c.mode === 'pounce' && d < 1.2) hop = Math.sin(Math.min(1, (1.2 - d) / 1.2) * Math.PI) * 0.35;
    }
    const u = c.g.userData, ph = t * 10;
    c.g.position.set(c.x, c.y + hop, c.z);
    u.legs.forEach((l, k) => { l.rotation.x = moving ? Math.sin(ph + (k % 2 ? Math.PI : 0) + (k > 1 ? Math.PI / 2 : 0)) * 0.5 : 0; l.visible = c.mode !== 'nap'; });
    const crouch = c.mode === 'pounce' && d >= 1.2;
    u.b.position.y = c.mode === 'nap' ? -0.13 : crouch ? -0.05 : 0;
    u.head.rotation.x = c.mode === 'nap' ? 0.5 : 0; u.head.position.y = c.mode === 'nap' ? 0.27 : 0.33;
    for (const e of u.eyes) e.visible = night > 0.55 && c.mode !== 'nap';
    u.tail.rotation.x = c.mode === 'nap' ? -0.1 : -0.9; u.tail.rotation.y = c.mode === 'nap' ? 1.2 : Math.sin(t * (crouch ? 9 : 2)) * 0.4;
  }
}
// ---- swans: a pair glides together on still water by day
const swans = [], swanWhite = new THREE.MeshLambertMaterial({ color: 0xfbfaf6 }), swanBeak = new THREE.MeshLambertMaterial({ color: 0xf08a2a });
let swanCd = 0;
const cygnets = [], cygMat = new THREE.MeshLambertMaterial({ color: 0xb8b4ae });
function makeCygnet() { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 5), cygMat), h = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), cygMat); b.scale.set(0.9, 0.7, 1.2); b.position.y = 0.04; h.position.set(0, 0.16, 0.12); g.add(b, h); g.scale.setScalar(1.6); return g; }
function makeSwan() {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), swanWhite);
  body.scale.set(0.85, 0.6, 1.3); body.position.y = 0.08;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.42, 5), swanWhite); neck.position.set(0, 0.32, 0.2); neck.rotation.x = 0.25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), swanWhite); head.position.set(0, 0.53, 0.27); head.scale.z = 1.3;
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.1, 4), swanBeak); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.52, 0.37);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 5), swanWhite); tail.rotation.x = -2.2; tail.position.set(0, 0.14, -0.3);
  const hit = new THREE.Mesh(petHitGeo, petHitMat); hit.position.y = 0.2;
  g.add(body, neck, head, beak, tail, hit); g.scale.setScalar(2.1); return g;
}
function swanTick(dt) {
  if ((swanCd -= dt) <= 0) {
    swanCd = 6;
    for (const sw of swans) if (world.depthAt(sw.x, sw.z) < 0.5) sw.lost = true;   // their water drained or froze
    if (swans.some((sw) => sw.lost) || (swans.length && (world.winter || night > 0.75))) { for (const sw of swans) grid.remove(sw.g); swans.length = 0; }
    if (!swans.length && !world.winter && night < 0.6) {
      let spot = null;
      for (let k = 0; k < 120 && !spot; k++) { const x = 4 + Math.random() * (W - 8), z = 4 + Math.random() * (D - 8); if (world.depthAt(x, z) > 1 && world.depthAt(x + 3, z) > 0.7 && world.depthAt(x - 3, z) > 0.7 && world.depthAt(x, z + 3) > 0.7 && world.depthAt(x, z - 3) > 0.7 && !world.isFrozen?.(x, z)) spot = [x, z]; }
      if (spot) for (let k = 0; k < 2; k++) { const g = makeSwan(); grid.add(g); swans.push({ g, x: spot[0] + k * 0.8, z: spot[1], tx: spot[0], tz: spot[1], t: 0, home: spot, swan: true }); }
    }
  }
  const spring = !state.seasons || Math.floor(state.year * 4) <= 1;   // cygnets hatch in spring and stay until summer's end
  if (!swans.length || !spring) { for (const c of cygnets) grid.remove(c.g); cygnets.length = 0; }
  else if (swans.length === 2 && !cygnets.length && swans[0].brood !== state.yearN && Math.random() < dt * 0.05) {
    swans[0].brood = state.yearN;
    for (let k = 0, n = 2 + (Math.random() * 3 | 0); k < n; k++) { const g = makeCygnet(); grid.add(g); cygnets.push({ g, x: swans[0].x, z: swans[0].z, k }); }
  }
  const t = performance.now() / 1000;
  for (const c of cygnets) {   // paddling in a line behind the lead swan
    const l = swans[0], r = 1 + c.k * 0.7, tx = l.x - Math.sin(l.g.rotation.y) * r, tz = l.z - Math.cos(l.g.rotation.y) * r, dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
    if (d > 0.05) { const st = Math.min(d, dt * 1.2); c.x += dx / d * st; c.z += dz / d * st; c.g.rotation.y = Math.atan2(dx, dz); }
    c.g.position.set(c.x, world.surfAt(c.x, c.z) - 0.03 + Math.sin(t * 2 + c.k) * 0.015, c.z);
  }
  swans.forEach((sw, k) => {
    sw.t -= dt;
    if (k === 0 && sw.t <= 0) {   // the lead swan picks somewhere new; its mate follows a little behind
      sw.t = 5 + Math.random() * 6;
      for (let n = 0; n < 10; n++) { const x = sw.home[0] + (Math.random() - 0.5) * 16, z = sw.home[1] + (Math.random() - 0.5) * 16; if (x > 2 && z > 2 && x < W - 2 && z < D - 2 && world.depthAt(x, z) > 0.8) { sw.tx = x; sw.tz = z; break; } }
    }
    if (k === 1) { const l = swans[0]; sw.tx = l.x - Math.sin(l.g.rotation.y) * 0.9 + Math.cos(l.g.rotation.y) * 0.5; sw.tz = l.z - Math.cos(l.g.rotation.y) * 0.9 - Math.sin(l.g.rotation.y) * 0.5; }
    const dx = sw.tx - sw.x, dz = sw.tz - sw.z, d = Math.hypot(dx, dz);
    if (d > 0.1) { const st = Math.min(d, dt * 0.6), nx = sw.x + dx / d * st, nz = sw.z + dz / d * st; if (world.depthAt(nx, nz) > 0.6) { sw.x = nx; sw.z = nz; } else sw.t = 0; const a = Math.atan2(dx, dz), r = sw.g.rotation.y; sw.g.rotation.y = r + ((a - r + 9.42) % 6.283 - 3.14) * Math.min(1, dt * 2); }
    sw.g.position.set(sw.x, world.surfAt(sw.x, sw.z) - 0.05 + Math.sin(t * 1.3 + k) * 0.02, sw.z);
    if (d > 0.3 && Math.random() < dt * 3) world.ripple?.(sw.x, sw.z, 0.012);
  });
}
// ---- litters: in spring the village dog and cat have young that tumble along behind them until autumn
const litter = [];
function litterTick(dt) {
  const season = state.seasons ? Math.floor(state.year * 4) : 1;
  for (let k = litter.length - 1; k >= 0; k--) { const y = litter[k]; if (season >= 2 || !(dogs.includes(y.mom) || cats.includes(y.mom))) { grid.remove(y.g); litter.splice(k, 1); } }
  if (season === 0 && Math.random() < dt * 0.05) for (const m of [...dogs, ...cats]) {
    if (m.litter === state.yearN || litter.some((y) => y.mom === m)) continue;
    m.litter = state.yearN; const isDog = dogs.includes(m), n = 2 + (Math.random() * 2 | 0);
    for (let k = 0; k < n; k++) { const g = isDog ? makeDog(Math.floor(Math.random() * 4)) : makeCat(Math.floor(Math.random() * 4)); g.scale.setScalar(0.75); g.traverse((o) => { if (o.material === petHitMat) o.scale.multiplyScalar(2); }); grid.add(g); litter.push({ g, mom: m, pup: isDog ? 'puppy' : 'kitten', x: m.x, z: m.z, y: m.y, a: (k - (n - 1) / 2) * 0.8, r: 0.8 + k * 0.35 }); }
    if (booted) chronicle(`${m.name} had ${isDog ? 'puppies' : 'kittens'} in ${m.v.name}`);
    break;
  }
  const t = performance.now() / 1000;
  for (const y of litter) {
    const m = y.mom, h = m.g.rotation.y, tx = m.x - Math.sin(h + y.a) * y.r, tz = m.z - Math.cos(h + y.a) * y.r, dx = tx - y.x, dz = tz - y.z, d = Math.hypot(dx, dz);
    if (d > 8) { y.x = tx; y.z = tz; y.y = m.y; }
    const moving = d > 0.15 && night < 0.7;
    if (moving) { const st = Math.min(d, dt * (d > 1.5 ? 3 : 1.5)); y.x += dx / d * st; y.z += dz / d * st; const gy = world.groundY(y.x | 0, y.z | 0); if (Math.abs(gy - y.y) <= 1.01) y.y += (gy - y.y) * Math.min(1, dt * 10); y.g.rotation.y = Math.atan2(dx, dz); }
    y.g.position.set(y.x, y.y + (moving ? Math.abs(Math.sin(t * 14 + y.a * 5)) * 0.06 : 0), y.z);
    const u = y.g.userData; if (u.legs) u.legs.forEach((l, k) => { l.rotation.x = moving ? Math.sin(t * 14 + (k % 2 ? Math.PI : 0)) * 0.6 : 0; });
  }
}
function gullTick(dt) {
  gullT += dt;
  if ((gullCd -= dt) <= 0) {   // pick what to circle: a boat that's out, else open sea, else nothing
    gullCd = 20;
    const out = boats.filter((b) => b.mode !== 'moored');
    if (night > 0.4 || world.raining || state.storm) gullAt = null;
    else if (out.length) { const b = out[(Math.random() * out.length) | 0]; gullAt = { boat: b, x: b.x, z: b.z }; }
    else { gullAt = null; for (let k = 0; k < 40 && !gullAt; k++) { const x = 6 + Math.random() * (W - 12), z = 6 + Math.random() * (D - 12); if (world.depthAt(x, z) > 1.2 && world.depthAt(x + 5, z) > 0.6 && world.depthAt(x - 5, z) > 0.6) gullAt = { x, z }; } }
  }
  if (gullAt?.boat && !boats.includes(gullAt.boat)) gullCd = 0;   // its boat is gone (or the world changed)
  gulls.visible = !!gullAt; if (!gullAt) return;
  if (gullAt.boat) { gullAt.x += (gullAt.boat.x - gullAt.x) * Math.min(1, dt); gullAt.z += (gullAt.boat.z - gullAt.z) * Math.min(1, dt); }
  const base = Math.max(world.surfAt(gullAt.x, gullAt.z), RIM) + 7;
  for (let i = 0; i < GULLS; i++) {
    const r = 3 + (i % 3) * 1.6, a = gullT * (0.35 + (i % 4) * 0.07) * (i % 2 ? 1 : -1) + i * 0.9;
    gp.set(gullAt.x + Math.cos(a) * r, base + Math.sin(gullT * 0.5 + i) * 1.2 + (i % 3), gullAt.z + Math.sin(a) * r);
    const flap = Math.sin(gullT * (i % 3 ? 5 : 2) + i) * (Math.sin(gullT * 0.4 + i) > 0 ? 0.45 : 0.08);   // flap, then glide
    ge.set(0, -a + (i % 2 ? 0 : Math.PI), flap + (i % 2 ? 0.25 : -0.25), 'YXZ'); gq.setFromEuler(ge); gs.set(1.1, 1.1, 1.1);
    gm.compose(gp, gq, gs); gulls.setMatrixAt(i, gm);
  }
  gulls.instanceMatrix.needsUpdate = true;
}
// ---- minimap: a small top-down map of land, water and villages; click it to look there
let mapOn = false; try { mapOn = localStorage.getItem('brimful-map') === '1'; } catch { /* unavailable */ }
$('gMap').checked = mapOn; $('minimap').classList.toggle('on', mapOn);
$('gMap').onchange = (e) => { mapOn = e.target.checked; $('minimap').classList.toggle('on', mapOn); try { localStorage.setItem('brimful-map', mapOn ? '1' : '0'); } catch { /* unavailable */ } mapT = 99; };
let mapT = 99;
const mapCol = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
function drawMap(dt) {
  if (!mapOn) return; mapT += dt; if (mapT < 1.5) return; mapT = 0;
  const cv = $('minimap'), g = cv.getContext('2d'), img = g.createImageData(160, 160), d = img.data, sc = Math.max(W, D) / 160;
  for (let py = 0; py < 160; py++) for (let px = 0; px < 160; px++) {
    const x = Math.floor(px * sc), z = Math.floor(py * sc), k = (py * 160 + px) * 4;
    if (x >= W || z >= D) { d[k + 3] = 0; continue; }
    const gy = world.groundY(x, z), m = world.get(x, gy - 1, z), depth = world.depthAt(x + 0.5, z + 0.5);
    let c = m === 3 ? mapCol(BIO[world.biome[x + z * W]].turf) : mapCol(MATERIAL_COLORS[m] ?? 0x888888);
    if (depth > 0.05) { const t = Math.min(1, depth / 4); c = [60 - 30 * t, 150 - 50 * t, 200 - 40 * t]; }
    const shade = 0.75 + Math.min(0.35, gy / 80);   // higher ground a little lighter
    d[k] = c[0] * shade; d[k + 1] = c[1] * shade; d[k + 2] = c[2] * shade; d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (const v of critters.villages) { g.fillStyle = v.ruin ? '#777' : hex(v.colour); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(v.x / sc, v.z / sc, 4, 0, 6.283); g.fill(); g.stroke(); }
  g.font = '600 9px system-ui, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round';
  for (const v of critters.villages) {   // names, turned to read upright however the map is rotated
    g.save(); g.translate(v.x / sc, v.z / sc); g.rotate(-mapAngle);
    g.strokeStyle = 'rgba(40,28,20,.75)'; g.lineWidth = 3; g.strokeText(v.name, 0, -7); g.fillStyle = '#fff8ec'; g.fillText(v.name, 0, -7); g.restore();
  }
  const vx = (camGoal.tx + W / 2) / sc, vz = (camGoal.tz + D / 2) / sc;   // where the camera is looking
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.strokeRect(vx - 8, vz - 8, 16, 16);
}
// the map turns with the camera so that up on the map is the way the camera faces
let mapAngle = 0;
const mapFwd = new THREE.Vector3();
function turnMap() {
  if (!mapOn) return;
  camera.getWorldDirection(mapFwd); if (Math.hypot(mapFwd.x, mapFwd.z) < 1e-3) return;
  mapAngle = -Math.PI / 2 - Math.atan2(mapFwd.z, mapFwd.x);
  $('minimap').style.transform = `rotate(${mapAngle}rad)`;
}
$('minimap').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); const el = e.currentTarget, r = el.getBoundingClientRect(), sc = Math.max(W, D), size = el.offsetWidth - 10;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = e.clientX - cx, dy = e.clientY - cy, c = Math.cos(-mapAngle), sn = Math.sin(-mapAngle);
  const u = (dx * c - dy * sn) / size + 0.5, v = (dx * sn + dy * c) / size + 0.5;   // undo the turn to find the map spot
  camGoal.tx = Math.max(-W * 0.6, Math.min(W * 0.6, u * sc - W / 2));
  camGoal.tz = Math.max(-D * 0.6, Math.min(D * 0.6, v * sc - D / 2)); mapT = 99;
});
function buildMill(x, z) { const at = world.windmill(x, z); if (at) addMill(at); return at; }
// ---- lighthouses: a slow beam sweeps the water at night
const lights = [];   // { at, g }
const beamMat = new THREE.ShaderMaterial({   // brightest at the lamp, fading to nothing over the water
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { opacity: { value: 0 } },
  vertexShader: 'varying float vV; void main(){ vV = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform float opacity; varying float vV; void main(){ gl_FragColor = vec4(vec3(1.0, 0.93, 0.72) * pow(vV, 2.2) * opacity, 1.0); }',
});
function addLight(at) {
  const g = new THREE.Group(); g.position.set(at[0] + 0.5, at[1] + 0.5, at[2] + 0.5);
  for (const s of [1, -1]) { const cone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 26, 16, 1, true).translate(0, -13, 0).rotateZ(s * Math.PI / 2), beamMat); g.add(cone); }
  g.rotation.y = rnd() * 6.28; grid.add(g); lights.push({ at, g });
}
function syncLights(list) { for (const l of lights) grid.remove(l.g); lights.length = 0; for (const at of list || []) addLight(at); }
function turnLights(dt) {
  beamMat.uniforms.opacity.value = Math.max(0, night - 0.35) * 0.5 * (1 - overcast * 0.4);
  for (let i = lights.length - 1; i >= 0; i--) {
    const l = lights[i];
    if (world.get(l.at[0], l.at[1], l.at[2]) !== 19) { grid.remove(l.g); lights.splice(i, 1); continue; }
    l.g.rotation.y += dt * 0.7;
  }
}
function buildLight(x, z) { const at = world.lighthouse(x, z); if (at) addLight(at); return at; }
// ---- mist: pools low over the land at dawn and after rain, and burns off as the day warms
const mist = makeMist(); for (const m of mist) grid.add(m);
function updateMist(dt) {
  state.rainbow = Math.max(0, (state.rainbow || 0) - dt / 70); U.uRainbow.value = Math.min(1, state.rainbow * 3) * (1 - overcast);
  state.damp = Math.max(0, Math.min(1, (state.damp || 0) + (world.raining ? dt * 0.05 : -dt * 0.004)));
  const dawn = Math.max(0, 1 - Math.abs(state.tod - 0.25) / 0.09), want = gfx.level === 0 ? 0 : Math.min(1, dawn * (0.55 + state.damp * 0.6) + state.damp * 0.25 + night * 0.15) * (state.mistOn === false ? 0 : 1);
  state.mistV = (state.mistV || 0) + (want - (state.mistV || 0)) * Math.min(1, dt * 0.5);
  const lvl = (world.waterLevel ?? 11) + 1.2;
  mist.forEach((m, k) => { m.visible = state.mistV > 0.01; m.material.uniforms.uMist.value = state.mistV; m.scale.set(W - 1, 1, D - 1); m.position.set(W / 2, lvl + k * 1.6, D / 2); });
}
function resetScene() {
  history.clear();
  for (const o of live) { grid.remove(o); o.geometry?.dispose(); }
  live.clear(); transients.length = 0; critters.skims = []; critters.paperBoats = [];
  fx.clear(); skyFx.clear(); world.events.length = 0;
  state.shake = 0; state.flash = 0; state.painting = false; state.weatherT = 90; state.year = 0.1;
  pourLevel = 0; sound.pour(0); sound.babble(0);
  acc = 0; ember.intensity = 0; glowGoal = 0; overcast = 0; U.uRain.value = 0; U.uUnder.value = 0;
  pointers.clear(); drag = null; cursor.visible = false; selectedVillage = -1; inspect(null);
}

function topOf(x, z) { const b = world.bed[x + z * W] | 0; return { y: b - 1, m: b > 0 ? world.get(x, b - 1, z) : STONE }; }
function raiseCol(x, z) {
  const { y, m } = topOf(x, z); if (y >= H - 6) return;
  if (m === TURF) { world.set(x, y, z, SOIL); world.set(x, y + 1, z, TURF); }
  else world.set(x, y + 1, z, m === LAVA || m === WOOD ? STONE : m);
}
function lowerCol(x, z) {
  const { y } = topOf(x, z); if (y < 1) return;
  const m = world.get(x, y, z);
  world.set(x, y, z, AIR);
  for (let k = 1; k < 3; k++) { const u = world.get(x, y + k, z); if (u === TUFT || u === WEED || u === SEED) world.set(x, y + k, z, AIR); }
  if (m === TURF && world.get(x, y - 1, z) === SOIL) world.set(x, y - 1, z, TURF);
}

// ---------------------------------------------------------------- the chronicle: what happened, and when
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'], TIERS = ['hamlet', 'village', 'town', 'city'];
const vname = (c) => (critters.villages[c.vid] || {}).name || 'the wilds';
// ---- festivals: on the first night of each season every village sets off fireworks over its hearth
const FIRE_COLS = [0xff5a6a, 0xffd84a, 0x6ad0ff, 0xb08aff, 0x7aff9a, 0xffffff, 0xff9a3a];
function firework(x, y, z, big = false) {
  let t = 0, py = y; const top = y + (big ? 13 : 9) + rnd() * 6, col = FIRE_COLS[ri(FIRE_COLS.length)], col2 = FIRE_COLS[ri(FIRE_COLS.length)];
  sound.blip(300 + rnd() * 200, 0.5, 'sine', 0.025);
  transients.push((dt) => {
    t += dt; py += dt * 16;
    fx.emit(x + (rnd() - 0.5) * 0.2, py, z + (rnd() - 0.5) * 0.2, 0, -1, 0, 0xffd8a0, 0.35, 0.2);
    if (py < top) return false;
    for (let k = 0, n = big ? 150 : 120; k < n; k++) {
      const u = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - u * u), sp = (big ? 8 : 6) + rnd() * 1.5;
      skyFx.emit(x, py, z, Math.cos(a) * r * sp, u * sp, Math.sin(a) * r * sp, k & 1 ? col : col2, (big ? 1.6 : 1.1) + rnd() * 0.8, big ? 0.22 : 0.12);
    }
    sound.boom(0.08, 0.6, 600); return true;
  });
}
function pickWeather(season) {   // the next spell of weather, decided ahead so the census can forecast it
  const r = Math.random();
  if (season === 3) return r < 0.65 ? 'snow' : 'clear';
  if (season === 1) return r < 0.15 ? 'storm' : r < 0.3 ? 'rain' : 'clear';
  return r < 0.4 ? 'rain' : 'clear';
}
function forecast() {
  const now = world.snowing ? 'Snowing' : state.storm ? 'Stormy' : world.raining ? 'Raining' : state.dust ? 'Dust storm' : 'Fair';
  const wx = state.nextWx, soon = state.weatherT < 25 ? 'soon' : 'later';
  const next = !wx || (wx === 'clear' && now === 'Fair') ? 'more of the same' : wx === 'clear' ? `clearing ${soon}` : wx === 'snow' ? `snow ${soon}` : wx === 'storm' ? `a storm ${soon}` : `rain ${soon}`;
  return `${now}, ${next}`;
}
function seasonTurned(prev) {   // what happens as one season gives way to the next
  const now = Math.floor(state.year * 4);
  if (prev === 3) state.yearN++;
  if (now === 0 && state.hay?.length) { state.hay = []; syncHay(); }
  if (now === 2) sproutShrooms(); else if (state.shrooms?.length) { state.shrooms = []; syncShrooms(); }
  if (now === 0) buildNests(); else if (now === 2 && state.nests?.length) { state.nests = []; syncNests(); }
  if (now === 1) layPicnics(); else if (state.picnics?.length) { state.picnics = []; syncPicnics(); }
  if (now === 1) buildCastles(); else if (now === 2) rakeLeaves(); else if (now === 3) buildSnowForts(); else if (state.castles?.length) { state.castles = []; syncCastles(); }
  chronicle(`${SEASONS[now]} came`); if (critters.villages.length) state.festival = 'due'; migrate(now); tickClock();
}
const festBunting = new Map();
// ---- shrines: a stone lantern a grateful village raises, its light warm after dark
const shrines = new Map(), shrineStone = new THREE.MeshLambertMaterial({ color: 0xb0aaa0, flatShading: true }), shrineGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.5, 0.6) });
function syncShrines() {
  const want = new Set(critters.villages.filter((v) => v.shrine && !v.ruin).map((v) => v.shrine.join(',')));
  for (const [k, g] of shrines) if (!want.has(k)) { grid.remove(g); shrines.delete(k); }
  for (const v of critters.villages) {
    if (!v.shrine || v.ruin) continue; const k = v.shrine.join(','); if (shrines.has(k)) continue;
    const g = new THREE.Group(), base = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.6), shrineStone), post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 6), shrineStone), box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.42), shrineStone), light = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.44), shrineGlow), light2 = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.3), shrineGlow), roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 4), shrineStone);
    base.position.y = 0.1; post.position.y = 0.55; box.position.y = 1.05; light.position.y = light2.position.y = 1.05; roof.position.y = 1.36; roof.rotation.y = Math.PI / 4;
    g.add(base, post, box, light, light2, roof); for (const m of [base, post, box, roof]) m.castShadow = true;
    g.position.set(v.shrine[0] + 0.5, v.shrine[1], v.shrine[2] + 0.5); g.scale.setScalar(1.3); grid.add(g); shrines.set(k, g); g.userData.lights = [light, light2];
  }
  for (const g of shrines.values()) for (const l of g.userData.lights) l.visible = night > 0.4;
}
// ---- statues: a city honours one of its people with a stone statue near the fire
const statues = new Map(), statueStone = new THREE.MeshLambertMaterial({ color: 0xc8c2b8, flatShading: true }), plinthStone = new THREE.MeshLambertMaterial({ color: 0x9a948c, flatShading: true });
function raiseStatue(v, vi) {
  const folk = critters.list.filter((c) => c.kind === 'villager' && !c.dead && !c.young && c.vid === vi && c.name); if (!folk.length) return;
  const who = folk.reduce((a, b) => ((b.skills || 0) > (a.skills || 0) ? b : a));   // the most skilled of them
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * 6.283, r = 2.5 + Math.random() * 2.5, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z);
    if (world.wet(x, y, z) || (m !== 0 && m !== TUFT) || world.get(x, y + 1, z) !== 0 || world.get(x, y + 2, z) !== 0) continue;
    v.statue = [x, y, z, who.name]; chronicle(`${v.name} raised a statue of ${who.name}`); syncStatues(); return;
  }
}
function syncStatues() {
  const want = new Set(critters.villages.filter((v) => v.statue && !v.ruin).map((v) => v.statue.join(',')));
  for (const [k, g] of statues) if (!want.has(k)) { grid.remove(g); statues.delete(k); }
  for (const v of critters.villages) {
    if (!v.statue || v.ruin) continue; const k = v.statue.join(','); if (statues.has(k)) continue;
    const g = new THREE.Group(), pl = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.8), plinthStone); pl.position.y = 0.25; g.add(pl);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), plinthStone); cap.position.y = 0.54; g.add(cap);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.7, 7), statueStone); body.position.y = 0.93; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), statueStone); head.position.y = 1.4; g.add(head);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 5), statueStone); arm.position.set(0.22, 1.3, 0); arm.rotation.z = -0.5; g.add(arm);   // one hand raised in greeting
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.45, 5), statueStone); arm2.position.set(-0.2, 0.95, 0); arm2.rotation.z = 0.15; g.add(arm2);
    for (const m of g.children) m.castShadow = true;
    g.position.set(v.statue[0] + 0.5, v.statue[1], v.statue[2] + 0.5); g.rotation.y = Math.atan2(v.x - v.statue[0], v.z - v.statue[2]); g.scale.setScalar(1.4); grid.add(g); statues.set(k, g);
  }
}
function syncFestBunting() {   // from the turn of the season until the festival night is over, bunting hangs by each village fire
  const on = state.festival === 'due' || typeof state.festival === 'number';
  const want = new Set(on ? critters.villages.filter((v) => !v.ruin).map((v) => v.name) : []);
  for (const [k, g] of festBunting) if (!want.has(k)) { grid.remove(g); festBunting.delete(k); }
  for (const v of critters.villages) {
    if (!want.has(v.name) || festBunting.has(v.name)) continue;
    const x = Math.round(v.x) - 2, z = Math.round(v.z) + 2, g = makeBunting();
    g.position.set(x + 0.5, world.groundY(x, z), z + 0.5); g.rotation.y = 0.6; grid.add(g); festBunting.set(v.name, g); decorFlags.push(g);
  }
}
function festivals(dt) {
  if (state.festival === 'due' && night > 0.6) {
    state.festival = 22; chronicle(`The villages held a${state.seasons ? ' ' + SEASONS[Math.floor(state.year * 4)].toLowerCase() : ''} festival`);
    if (state.seasons && Math.floor(state.year * 4) === 3) skyCd = 3;   // a winter festival ends with lanterns rising
  }
  if (typeof state.festival !== 'number') return;
  state.festival -= dt;
  if (state.festival <= 0) { state.festival = null; return; }
  for (const v of critters.villages) if (rnd() < dt * 0.7) { firework(v.x + (rnd() - 0.5) * 4, world.groundY(Math.round(v.x), Math.round(v.z)), v.z + (rnd() - 0.5) * 4); wowAt = { x: v.x, z: v.z, until: performance.now() + 3000 }; }
}
// ---- migration: songbirds leave in autumn, bees and butterflies sleep through winter; all return in spring
const AWAY = { songbird: 2, bee: 3, butterfly: 3 };   // the season each one leaves in
function migrate(season) {
  state.away ||= {};
  if (season === 0) { // spring: everyone comes back, arriving from the edges
    let n = 0;
    for (const [k, cnt] of Object.entries(state.away)) for (let j = 0; j < cnt; j++) {
      const x = 3 + rnd() * (W - 6), z = 3 + rnd() * (D - 6); if (critters.spawn(k, x, world.groundY(x, z) + 3 + rnd() * 3, z, true)) n++;
    }
    state.away = {};
    if (n) chronicle('The birds, bees and butterflies came back for spring');
    return;
  }
  const leaving = Object.keys(AWAY).filter((k) => AWAY[k] === season);
  let gone = 0;
  for (const c of [...critters.list]) if (leaving.includes(c.kind) && !c.dead && critters.possessed !== c && rnd() < 0.85) {
    state.away[c.kind] = (state.away[c.kind] || 0) + 1; gone++;
    fx.burst(c.x, c.y + 0.5, c.z, 4, c.kind === 'songbird' ? 0xffc9bd : 0xfff2b0, 1.5, -0.3); critters.remove(c);
  }
  if (gone) chronicle(season === 2 ? 'The songbirds flew south for the winter' : 'The bees and butterflies went to sleep for the winter');
}
// ---- eruptions: a lava-filled crater high up rumbles now and then and throws glowing bombs down its slopes
let vents = [], ventT = 0, eruptT = 0, eruptCd = 120 + Math.random() * 120;
function findVents() {
  vents = [];
  for (let z = 2; z < D - 2; z += 2) for (let x = 2; x < W - 2; x += 2) { const g = world.groundY(x, z); if (g > 15 && world.get(x, g - 1, z) === LAVA) vents.push([x, g, z]); }
}
function lavaBomb(v) {
  const a = rnd() * 6.283, sp = 3 + rnd() * 5; let x = v[0] + 0.5, y = v[1] + 1, z = v[2] + 0.5, vx = Math.cos(a) * sp, vz = Math.sin(a) * sp, vy = 9 + rnd() * 7;
  transients.push((dt) => {
    vy -= 14 * dt; x += vx * dt; y += vy * dt; z += vz * dt;
    fx.emit(x, y, z, 0, 0.3, 0, rnd() < 0.5 ? 0xff8a2a : 0x5a5050, 0.5, -0.1);
    if (x < 1 || z < 1 || x > W - 2 || z > D - 2) return true;
    const gy = world.groundY(x | 0, z | 0);
    if (y > gy) return false;
    fx.burst(x, gy + 0.3, z, 10, 0xff6a1a, 2.5);
    if (world.wet(x | 0, gy, z | 0)) { world.set(x | 0, gy, z | 0, 7, 6); sound.sizzle(); }   // hisses into steam
    else if (rnd() < 0.5) world.set(x | 0, gy, z | 0, LAVA, 3); else world.ignite(x | 0, gy, z | 0);
    return true;
  });
}
function eruptions(dt) {
  if (calm && eruptT <= 0) return;
  ventT -= dt; if (ventT <= 0) { ventT = 30; findVents(); }
  if (!vents.length) return;
  if (eruptT > 0) {
    eruptT -= dt;
    for (const v of vents) {
      if (rnd() < dt * 2.5) lavaBomb(v);
      if (rnd() < dt * 20) fx.emit(v[0] + rnd(), v[1] + 1, v[2] + rnd(), (rnd() - 0.5) * 1.5, 4 + rnd() * 3, (rnd() - 0.5) * 1.5, rnd() < 0.3 ? 0xff9a3a : 0x4a4446, 2.5, -0.05);
    }
    return;
  }
  for (const v of vents) if (rnd() < dt * 0.5) fx.emit(v[0] + rnd(), v[1] + 0.5, v[2] + rnd(), (rnd() - 0.5) * 0.4, 1.5 + rnd(), (rnd() - 0.5) * 0.4, 0x8a8486, 3, -0.03);   // a lazy plume between eruptions
  eruptCd -= dt;
  if (eruptCd <= 0) { eruptCd = 150 + rnd() * 240; eruptT = 9; state.shake = Math.max(state.shake, 0.8); sound.boom(0.6, 3, 70); chronicle('The volcano erupted'); }
}
function dateLabel() { return `Day ${state.day}` + (state.seasons ? `, ${SEASONS[Math.floor(state.year * 4)].toLowerCase()} of year ${state.yearN}` : ''); }
function chronicle(text) {
  const last = state.chron[state.chron.length - 1];
  if (last && last.t === text && last.d === dateLabel()) { last.n = (last.n || 1) + 1; }
  else state.chron.push({ d: dateLabel(), t: text });
  if (state.chron.length > 80) state.chron.splice(0, state.chron.length - 80);
}

function strike(p) {
  // a jagged bolt from the sky
  const pts = []; let x = p.x + 0.5, z = p.z + 0.5;
  for (let y = p.y; y <= H + 14; y += 2.5) { pts.push(new THREE.Vector3(x, y, z)); x += (Math.random() - 0.5) * 2.4; z += (Math.random() - 0.5) * 2.4; }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(6, 6.5, 8) }));
  grid.add(line); live.add(line); let life = 0.2;
  transients.push((dt) => { life -= dt; line.visible = Math.random() < 0.8; if (life <= 0) { grid.remove(line); live.delete(line); line.geometry.dispose(); return true; } });
  state.flash = 0.5; state.shake = Math.max(state.shake, 0.35);
  if (!state.storm || Math.random() < 0.15) chronicle('Lightning struck');
  for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (dx * dx + dy * dy + dz * dz > 5) continue;
    const X = p.x + dx, Y = p.y + dy, Z = p.z + dz;
    if (!world.ignite(X, Y, Z) && world.get(X, Y, Z) === AIR && Math.random() < 0.25 && !world.wet(X, Y, Z)) world.set(X, Y, Z, FIRE, 4);
    if (world.get(X, Y, Z) === SAND && Math.random() < 0.3) world.set(X, Y, Z, BASALT);
  }
  critters.blast(p.x + 0.5, p.y, p.z + 0.5, 2.2, 0xffffff);
  fx.burst(p.x + 0.5, p.y + 0.5, p.z + 0.5, 24, 0xfff2a8, 6);
  sound.boom(0.6, 1.6, 160); sound.sizzle();
}

function meteor(p, size, quiet) {
  if (!quiet) chronicle('A meteor struck');
  const R = 2 + size * 0.8;
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 + size * 0.2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, 0.8) }));
  const from = new THREE.Vector3(p.x + 0.5 + 26, p.y + 60, p.z + 0.5 - 14), to = new THREE.Vector3(p.x + 0.5, p.y + 0.5, p.z + 0.5);
  grid.add(rock); live.add(rock); let t = 0;
  transients.push((dt) => {
    t += dt / 1.1; rock.position.lerpVectors(from, to, Math.min(1, t * t)); rock.rotation.x += dt * 9;
    for (let k = 0; k < 3; k++) fx.emit(rock.position.x, rock.position.y, rock.position.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, Math.random() < 0.5 ? 0xffd24a : 0xff6a1a, 0.7, 0.1);
    if (t < 1) return false;
    grid.remove(rock); live.delete(rock); rock.geometry.dispose();
    const Ri = Math.ceil(R + 1);
    for (let dy = -Ri; dy <= Ri; dy++) for (let dz = -Ri; dz <= Ri; dz++) for (let dx = -Ri; dx <= Ri; dx++) {
      const d2 = dx * dx + dy * dy * 1.6 + dz * dz, X = p.x + dx, Y = p.y + dy, Z = p.z + dz;
      if (!world.inb(X, Y, Z) || Y < 1) continue;
      const m = world.get(X, Y, Z);
      if (d2 <= R * R) world.set(X, Y, Z, dy < -R * 0.45 && d2 > R * R * 0.4 && Math.random() < 0.5 ? LAVA : AIR, 8);
      else if (d2 <= (R + 1.2) ** 2) { if (OPAQUE[m] && m !== WOOD) world.set(X, Y, Z, Math.random() < 0.6 ? BASALT : m); else if (!world.ignite(X, Y, Z) && m === AIR && Math.random() < 0.15) world.set(X, Y, Z, FIRE, 5); }
    }
    // shove the water outward: a ring wave
    for (let dz = -Ri - 3; dz <= Ri + 3; dz++) for (let dx = -Ri - 3; dx <= Ri + 3; dx++) {
      const r = Math.hypot(dx, dz), X = p.x + dx, Z = p.z + dz;
      if (r <= R) { const got = world.takeWater(X, Z, 99); if (got > 0) { const a = Math.atan2(dz, dx); world.addWater(Math.round(p.x + Math.cos(a) * (R + 2)), Math.round(p.z + Math.sin(a) * (R + 2)), got); } }
    }
    critters.blast(to.x, to.y, to.z, R + 2.5, 0xffb060);
    fx.burst(to.x, to.y, to.z, 60, 0xffa040, 9); fx.burst(to.x, to.y, to.z, 40, 0x6a5a4a, 6);
    state.shake = 1; state.flash = 0.35; sound.boom(0.9, 2.2, 110);
    return true;
  });
}

function quake(p, size) {
  chronicle('The ground shook');
  const R = 4 + size * 1.5, ph = Math.random() * 6.28, ang = Math.random() * 3.14;
  for (let dz = -Math.ceil(R); dz <= R; dz++) for (let dx = -Math.ceil(R); dx <= R; dx++) {
    const r = Math.hypot(dx, dz); if (r > R) continue;
    const x = p.x + dx, z = p.z + dz; if (x < 0 || z < 0 || x >= W || z >= D) continue;
    const s = Math.sin((dx * Math.cos(ang) + dz * Math.sin(ang)) * 0.7 + ph) * (1 - r / R) + (Math.random() - 0.5) * 0.5;
    if (Math.abs(s) < 0.42) continue;
    const mat = world.mat, aux = world.aux, WDn = W * D, c = x + z * W;
    if (s > 0) { for (let y = H - 1; y > 0; y--) { mat[c + y * WDn] = mat[c + (y - 1) * WDn]; aux[c + y * WDn] = aux[c + (y - 1) * WDn]; } mat[c] = STONE; }
    else { for (let y = 1; y < H - 1; y++) { mat[c + y * WDn] = mat[c + (y + 1) * WDn]; aux[c + y * WDn] = aux[c + (y + 1) * WDn]; } }
    world.markDirty(x, z);
  }
  state.shake = Math.max(state.shake, 0.8); sound.boom(0.7, 1.8, 70);
}

function tornado(p) {
  chronicle('A tornado touched down');
  let x = p.x + 0.5, z = p.z + 0.5, life = 11, ang = Math.random() * 6.28, t = 0;
  sound.boom(0.35, 3, 240);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(5, 0.6, 18, 20, 6, true), new THREE.MeshBasicMaterial({ color: 0xb9bcc6, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
  { const pa = funnel.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const yy = pa.getY(i); pa.setX(i, pa.getX(i) + Math.sin(yy * 0.5) * 0.9); pa.setZ(i, pa.getZ(i) + Math.cos(yy * 0.4) * 0.9); } }
  funnel.renderOrder = 5; grid.add(funnel); live.add(funnel);
  transients.push((dt) => {
    life -= dt; t += dt; ang += (Math.random() - 0.5) * dt * 3;
    x = Math.max(4, Math.min(W - 4, x + Math.cos(ang) * 5 * dt)); z = Math.max(4, Math.min(D - 4, z + Math.sin(ang) * 5 * dt));
    const gy = world.groundY(x, z);
    funnel.position.set(x, gy + 9, z); funnel.rotation.y = t * 7; funnel.material.opacity = 0.32 * Math.min(1, life, t * 2);
    if (life <= 0) { grid.remove(funnel); live.delete(funnel); funnel.geometry.dispose(); }
    for (let k = 0; k < 14; k++) { // the funnel
      const h = Math.random() * 16, r = 0.8 + h * 0.28, a = t * 9 + h * 0.9 + k;
      fx.emit(x + Math.cos(a) * r, gy + h, z + Math.sin(a) * r, -Math.sin(a) * 7, 1.5, Math.cos(a) * 7, k % 3 ? 0xc9c9d2 : 0x8f8f9a, 0.35, 0);
    }
    if (!state.paused) for (let k = 0; k < 3; k++) { // rip up the ground and throw it
      const cx = Math.floor(x + (Math.random() - 0.5) * 5), cz = Math.floor(z + (Math.random() - 0.5) * 5);
      if (cx < 1 || cz < 1 || cx >= W - 1 || cz >= D - 1) continue;
      const top = world.groundY(cx, cz) - 1, m = world.get(cx, top, cz);
      if (top > 1 && m !== AIR && m !== STONE && m !== BASALT && m !== LAVA) {
        world.set(cx, top, cz, AIR);
        const tx = cx + ri(13) - 6, tz = cz + ri(13) - 6, ty = Math.min(H - 2, top + 5 + ri(6));
        if (OPAQUE[m] && world.inb(tx, ty, tz) && world.get(tx, ty, tz) === AIR) world.set(tx, ty, tz, m === TURF ? SOIL : m === WOOD ? SAND : m);
      }
      const got = world.takeWater(cx, cz, 0.4); if (got > 0) world.addWater(Math.max(0, Math.min(W - 1, cx + ri(11) - 5)), Math.max(0, Math.min(D - 1, cz + ri(11) - 5)), got);
    }
    for (const c of critters.list) if (!c.dead && Math.hypot(c.x - x, c.z - z) < 3.2 && c !== critters.possessed) { c.vy = 9; c.y += 0.3; c.x = Math.max(1, Math.min(W - 1, c.x + (Math.random() - 0.5) * 3)); c.z = Math.max(1, Math.min(D - 1, c.z + (Math.random() - 0.5) * 3)); c.ground = false; }
    state.shake = Math.max(state.shake, 0.12); pourLevel = 1; sound.pour(1, 300);
    return life <= 0;
  });
}
function surge(p) {
  // a ridge of water across the world through the point, along whichever axis the camera faces
  const alongX = Math.abs(Math.sin(cam.yaw)) > Math.abs(Math.cos(cam.yaw));
  const n = alongX ? D : W;
  for (let k = 0; k < n; k++) for (let o = -1; o <= 1; o++) { const x = alongX ? p.x + o : k, z = alongX ? k : p.z + o; world.addWater(x, z, 2.2 - Math.abs(o) * 0.6); }
  state.shake = Math.max(state.shake, 0.4); sound.boom(0.5, 2.4, 300);
}

function useTool(first) {
  const tool = toolById[state.tool], type = tool.type;
  if (type === 'look') return;
  if (type === 'possess') {
    if (!first) return;
    const r = gridRay(), c = critters.pick(r.o, r.d);
    if (c) possess(c); else toast('Click a creature to ride along');
    return;
  }
  let hit = pick();
  if (!hit && (type === 'aurora' || type === 'petals' || type === 'fireworks' || type === 'rainbow' || type === 'starfall' || type === 'comet' || type === 'season')) { const x = Math.round(camGoal.tx + W / 2), z = Math.round(camGoal.tz + D / 2); hit = { p: { x, y: world.groundY(x, z), z } }; }   // a sky power works even when you click the sky
  if (!hit) return;
  toolTick++;
  const R = state.size * 0.75, Ri = Math.ceil(R), p = hit.p, at = hit.c || p;
  const each = (cx, cy, cz, fn) => {
    for (let dy = -Ri; dy <= Ri; dy++) for (let dz = -Ri; dz <= Ri; dz++) for (let dx = -Ri; dx <= Ri; dx++) {
      if (dx * dx + dy * dy + dz * dz > R * R) continue;
      const x = cx + dx, y = cy + dy, z = cz + dz;
      if (world.inb(x, y, z)) fn(x, y, z, world.get(x, y, z));
    }
  };
  const cols = (cx, cz, fn, rr = R) => {
    const q = Math.ceil(rr);
    for (let dz = -q; dz <= q; dz++) for (let dx = -q; dx <= q; dx++) {
      const r = Math.hypot(dx, dz); if (r > rr) continue;
      const x = cx + dx, z = cz + dz; if (x >= 0 && z >= 0 && x < W && z < D) fn(x, z, r / Math.max(rr, 0.01));
    }
  };
  const liftY = () => { let y = p.y; for (let k = 0; k < 6 && y < H - 1 && world.get(p.x, y + 1, p.z) === AIR; k++) y++; return y; };

  switch (type) {
    case 'pour': {
      const y = liftY(); const any = first && tool.mat === SEED;
      each(p.x, y, p.z, (x, yy, z, m) => {
        if (m !== AIR) return;
        if (rnd() < tool.p || (any && x === p.x && z === p.z && yy === y)) world.set(x, yy, z, tool.mat, tool.a || 0);
      });
      pourLevel = 1; sound.pour(1, tool.hz); break;
    }
    case 'water': {
      const y = liftY();
      cols(p.x, p.z, (x, z) => {
        world.addWaterF(x + rnd(), z + rnd(), 0.07);
        if (rnd() < 0.5) fx.emit(x + rnd(), y + 0.5, z + rnd(), 0, -4, 0, 0x9fdcf2, 0.5, 1.2);
      });
      pourLevel = 1; sound.pour(1, 2400); break;
    }
    case 'cloud': {
      cols(p.x, p.z, (x, z) => {
        if (rnd() < 0.5) world.addWaterF(x + rnd(), z + rnd(), 0.06);
        if (rnd() < 0.25) fx.emit(x + rnd(), Math.min(H + 4, p.y + 16), z + rnd(), 0, -16, 0, 0xbfe6f7, 0.9, 0.6);
      }, R + 3);
      pourLevel = 1; sound.pour(1, 3200); break;
    }
    case 'build':
      each(p.x, p.y, p.z, (x, y, z, m) => { if (!OPAQUE[m]) world.set(x, y, z, tool.mat); });
      if (first) sound.blip(180, 0.08, 'triangle', 0.1); break;
    case 'dig': {
      if (state.decor?.length) { const before = state.decor.length; state.decor = state.decor.filter((d) => Math.hypot(d[1] - at.x, d[3] - at.z) > R + 0.6); if (state.decor.length !== before) syncDecor(); }   // scooping also clears placed decor
      let n = 0;
      if (hit.c && hit.m > 0) each(hit.c.x, hit.c.y, hit.c.z, (x, y, z, m) => {
        if (m === AIR) return;
        world.set(x, y, z, AIR);
        if (n++ % 5 === 0 && MATERIAL_COLORS[m]) fx.burst(x + 0.5, y + 0.5, z + 0.5, 1, MATERIAL_COLORS[m], 2.2);
      });
      cols(at.x, at.z, (x, z) => { const c = x + z * W; if (world.cd[c] > 0.02 && Math.abs(world.cs[c] - at.y) < R + 1.5) { n += world.takeWater(x, z, 0.5) > 0 ? 1 : 0; } });
      if (n) { pourLevel = 0.6; sound.pour(0.6, 900); } break;
    }
    case 'raise': if (toolTick % 4 === 0) cols(at.x, at.z, (x, z, f) => { if (rnd() > f * 0.8) raiseCol(x, z); }); break;
    case 'lower': if (toolTick % 4 === 0) cols(at.x, at.z, (x, z, f) => { if (rnd() > f * 0.8) lowerCol(x, z); }); break;
    case 'smooth': if (toolTick % 3 === 0) {
      let sum = 0, cnt = 0; cols(at.x, at.z, (x, z) => { sum += world.bed[x + z * W]; cnt++; });
      const avg = sum / Math.max(1, cnt);
      cols(at.x, at.z, (x, z) => { const b = world.bed[x + z * W]; if (b > avg + 0.6) lowerCol(x, z); else if (b < avg - 0.6) raiseCol(x, z); });
    } break;
    case 'biome': cols(at.x, at.z, (x, z) => world.setBiome(x, z, state.biome), R + 1); break;
    case 'fire': {
      let lit = 0;
      each(at.x, at.y, at.z, (x, y, z) => { if (world.ignite(x, y, z)) lit++; });
      each(p.x, p.y, p.z, (x, y, z, m) => { if (m === AIR && rnd() < 0.25 && !world.wet(x, y, z)) world.set(x, y, z, FIRE, 3); });
      if (first || lit) sound.sizzle(); break;
    }
    case 'bolt': if (first || toolTick % 8 === 0) strike(at); break;
    case 'meteor': if (first) meteor(at, state.size); break;
    case 'quake': if (first || toolTick % 12 === 0) quake(at, state.size); break;
    case 'tornado': if (first) tornado(at); break;
    case 'surge': if (first) surge(at); break;
    case 'dry':
      cols(at.x, at.z, (x, z) => {
        const got = world.takeWater(x, z, 0.12); if (got <= 0) return;
        if (rnd() < got * 6) { const y = Math.min(H - 1, Math.ceil(world.cs[x + z * W]) + 1); if (world.get(x, y, z) === AIR) world.set(x, y, z, STEAM, 8); }
      }, R + 1);
      pourLevel = 0.5; sound.pour(0.5, 5000); break;
    case 'freeze': cols(at.x, at.z, (x, z) => world.freeze(x, z), R + 1); if (first) sound.blip(1500, 0.3, 'sine', 0.08); break;
    case 'thaw': each(at.x, at.y, at.z, (x, y, z, m) => { if (m === ICE) world.melt(x, y, z); }); break;
    case 'bloom':
      cols(at.x, at.z, (x, z) => {
        const { y, m } = topOf(x, z), up = world.get(x, y + 1, z); if (world.wet(x, y + 1, z)) return;
        if (m === SOIL && up === AIR) world.set(x, y, z, TURF);
        else if (m === TURF && up === AIR && rnd() < 0.06) world.set(x, y + 1, z, rnd() < 0.04 ? SEED : TUFT, ri(256));
        else if (up === SEED && (m === TURF || m === SOIL)) world.set(x, y + 1, z, WOOD, 3 + ri(4));
        if (rnd() < 0.02) fx.emit(x + 0.5, y + 1.5, z + 0.5, 0, 1.5, 0, 0xffb0d8, 0.8, -0.05);
      }, R + 1);
      world.randomTicks(1200);
      if (first) sound.blip(990, 0.3, 'triangle', 0.08); break;
    case 'surface': // turn the top of the ground into something else
      cols(at.x, at.z, (x, z) => {
        const y = world.groundY(x, z) - 1, m = world.get(x, y, z);
        if ((m === TURF || m === SOIL || m === SAND) && !world.wet(x, y + 1, z)) { world.set(x, y, z, tool.to, 255); const u = world.get(x, y + 1, z); if (u === TUFT || u === SNOW) world.set(x, y + 1, z, AIR); }
      }, Math.max(0.6, R - 0.5));
      break;
    case 'field':
      cols(at.x, at.z, (x, z) => {
        const y = world.groundY(x, z) - 1, m = world.get(x, y, z), u = world.get(x, y + 1, z);
        if ((m === TURF || m === SOIL) && (u === AIR || u === TUFT) && !world.wet(x, y + 1, z) && ((x + z) & 1) === 0) { world.set(x, y, z, SOIL); world.set(x, y + 1, z, 20, 0); }
      }, R + 0.5);
      break;
    case 'post': {
      if (!first && toolTick % 4) break;
      const y = tool.mat === 19 ? p.y : world.groundY(p.x, p.z);
      if (world.get(p.x, y, p.z) === AIR) { world.set(p.x, y, p.z, tool.mat); sound.blip(tool.mat === 19 ? 880 : 200, 0.06, 'triangle', 0.06); }
      break;
    }
    case 'well': case 'tower': {
      if (!first) break;
      const gy = world.groundY(at.x, at.z);
      if (type === 'well' ? world.well(at.x, gy, at.z) : world.tower(at.x, gy, at.z)) sound.blip(300, 0.2, 'triangle', 0.07);
      else toast(`A ${type} needs a flat, dry 3×3 patch`);
      break;
    }
    case 'settlers': {
      if (!first) break;
      const gy = world.groundY(at.x, at.z), top = world.get(at.x, gy - 1, at.z);
      if (world.wet(at.x, gy, at.z) || !(top === 3 || top === 2 || top === 4 || top === 26)) { toast('Settlers need dry ground to stand on'); break; }
      const vid = critters.found(at.x, at.z);
      for (let k = 0; k < 4; k++) { const x = at.x + 0.5 + (rnd() - 0.5) * 3, z = at.z + 0.5 + (rnd() - 0.5) * 3, c = critters.spawn('villager', x, world.groundY(x, z) + 0.2, z); if (c) { c.hx = at.x; c.hz = at.z; c.vid = vid; c.meal = 2; } }
      for (let k = 0; k < 2; k++) { const x = at.x + 0.5 + (rnd() - 0.5) * 6, z = at.z + 0.5 + (rnd() - 0.5) * 6, s = critters.spawn('sheep', x, world.groundY(x, z) + 0.2, z); if (s) { s.hx = at.x; s.hz = at.z; } }
      for (let k = 0; k < 12; k++) { const a = rnd() * 6.283, r = 3 + rnd() * 3, hx = Math.round(at.x + Math.cos(a) * r), hz = Math.round(at.z + Math.sin(a) * r); if (world.hut(hx, world.groundY(hx, hz), hz)) break; }
      fx.burst(at.x + 0.5, gy + 1, at.z + 0.5, 20, 0xfff2c8, 3); sound.blip(440, 0.3, 'triangle', 0.08);
      break;
    }
    case 'gift': {
      if (!first && toolTick % 10) break;
      let fed = 0;
      for (const c of critters.list) if (c.kind === 'villager' && !c.dead && Math.hypot(c.x - at.x, c.z - at.z) < R + 5) { c.meal = (c.meal || 0) + 3; c.food = (c.food || 0) + 3; fed++; fx.burst(c.x, c.y + 1.2, c.z, 5, 0xf2d27a, 1.5); }
      cols(at.x, at.z, (x, z) => { const y = world.groundY(x, z); if (world.get(x, y - 1, z) === 20) world.set(x, y - 1, z, 20, 3); else if (world.get(x, y, z) === 20) world.set(x, y, z, 20, 3); }, R + 4);
      if (first) { sound.blip(660, 0.35, 'triangle', 0.07); if (fed) chronicle(`${fed} villager${fed > 1 ? 's were' : ' was'} given a harvest gift`); }
      break;
    }
    case 'shower': {
      if (!first) break;
      chronicle('A meteor shower fell');
      for (let k = 0; k < 7; k++) {
        let wait = 0.25 + k * 0.35 + rnd() * 0.3;
        const x = Math.max(2, Math.min(W - 3, Math.round(at.x + (rnd() - 0.5) * 22))), z = Math.max(2, Math.min(D - 3, Math.round(at.z + (rnd() - 0.5) * 22)));
        transients.push((dt) => { wait -= dt; if (wait > 0) return false; meteor({ x, y: world.groundY(x, z), z }, 1, true); return true; });
      }
      break;
    }
    case 'landform': { // a mountain, volcano or sinkhole rises or sinks over a second and a half
      if (!first) break;
      const form = tool.form, cx = at.x, cz = at.z, r = 4 + state.size * 2.2, peak = form === 'sinkhole' ? 7 + state.size : 9 + state.size * 2.5;
      const want = new Map(), got = new Map(); let t = 0;
      for (let z = Math.max(1, Math.floor(cz - r)); z <= Math.min(D - 2, Math.ceil(cz + r)); z++) for (let x = Math.max(1, Math.floor(cx - r)); x <= Math.min(W - 2, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x - cx, z - cz) / r; if (d > 1) continue;
        let h = form === 'sinkhole' ? (1 - sstep(0.55, 1, d)) * peak : (1 - d) ** 1.4 * peak * (0.85 + rnd() * 0.3);
        if (form === 'volcano' && d < 0.22) h -= (0.22 - d) * peak * 2.5;
        want.set(x + z * W, Math.max(0, Math.round(h)));
      }
      chronicle(form === 'sinkhole' ? 'The ground gave way' : form === 'volcano' ? 'A volcano rose from the land' : 'A mountain rose from the land');
      sound.boom(0.4, 2.2, form === 'sinkhole' ? 120 : 80); state.shake = Math.max(state.shake, 0.6);
      transients.push((dt) => {
        t += dt; const goal = Math.min(1, t / 1.6);
        for (const [c, h] of want) {
          const x = c % W, z = (c / W) | 0, step = Math.round(h * goal) - (got.get(c) || 0);
          for (let k = 0; k < step; k++) form === 'sinkhole' ? lowerCol(x, z) : raiseCol(x, z);
          got.set(c, Math.round(h * goal));
          if (step > 0 && rnd() < 0.05) fx.burst(x + 0.5, world.bed[c] + 0.5, z + 0.5, 2, form === 'sinkhole' ? 0x7f5638 : 0x9d9ca6, 2);
        }
        if (goal < 1) return false;
        if (form !== 'sinkhole') for (const [c, h] of want) { // bare rock up high, snow on a tall peak, black basalt on a volcano
          const x = c % W, z = (c / W) | 0, y = world.groundY(x, z) - 1, m = world.get(x, y, z);
          if (m !== TURF && m !== SOIL) continue;
          const f = h / peak + (rnd() - 0.5) * 0.15, up = world.get(x, y + 1, z);
          if (form === 'volcano' ? f > 0.25 : f > 0.5) { world.set(x, y, z, form === 'volcano' ? BASALT : STONE); if (up === TUFT) world.set(x, y + 1, z, AIR); }
          if (form === 'mountain' && f > 0.78 && peak > 12 && world.get(x, y + 1, z) === AIR) world.set(x, y + 1, z, SNOW, 2);
        }
        if (form === 'volcano') {
          const y = world.groundY(cx, cz);
          for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) { world.set(x, world.groundY(x, z) - 1, z, BASALT); world.set(x, world.groundY(x, z), z, LAVA, 8); }
          world.set(cx, y, cz, LAVA, 8); world.set(cx, y + 1, cz, LAVA, 8);
          fx.burst(cx + 0.5, y + 2, cz + 0.5, 40, 0xff6a1a, 5);
        }
        return true;
      });
      break;
    }
    case 'forest': {
      if (!first && toolTick % 6) break;
      let n = 0;
      cols(at.x, at.z, (x, z) => {
        if (rnd() > 0.12) return;
        const y = world.groundY(x, z), m = world.get(x, y - 1, z);
        if ((m !== TURF && m !== SOIL) || world.wet(x, y, z) || world.get(x, y, z) !== AIR && world.get(x, y, z) !== TUFT) return;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (world.get(x + dx, y, z + dz) === WOOD) return;
        if (m === SOIL) world.set(x, y - 1, z, TURF);
        world.set(x, y, z, SEED); n++;
      }, R + 3);
      world.randomTicks(3000);
      if (n && first) { sound.blip(520, 0.3, 'triangle', 0.07); chronicle('A forest was sown'); }
      break;
    }
    case 'wither':
      each(at.x, at.y, at.z, (x, y, z, m) => {
        if (m === LEAF || m === TUFT || m === 20 || m === 22 || m === 23) { world.set(x, y, z, AIR); if (rnd() < 0.1) fx.burst(x + 0.5, y + 0.5, z + 0.5, 1, 0x8a7a5a, 1.5); }
        else if (m === TURF && rnd() < 0.3) world.set(x, y, z, SOIL);
        else if (m === WOOD && rnd() < 0.02) world.set(x, y, z, AIR);
      });
      if (first) sound.blip(160, 0.4, 'sawtooth', 0.04);
      break;
    case 'boat': {
      if (!first) break;
      const fx0 = at.x + 0.5, fz0 = at.z + 0.5;
      if (world.depthAt(fx0, fz0) < 0.6) { toast('A boat needs open water'); break; }
      let best = null, bd = 48; for (const v of critters.villages) { const d = Math.hypot(v.x - fx0, v.z - fz0); if (!v.ruin && d < bd) { bd = d; best = v; } }
      if (!best) { toast('A boat needs a village nearby to crew it'); break; }
      if (boats.length >= 16) { toast('The water is crowded with boats already'); break; }
      addBoat(best, [fx0, fz0], 1); world.ripple(fx0, fz0, 0.15); sound.blip(440, 0.2, 'triangle', 0.06); chronicle(`${best.name} launched a rowboat`);
      break;
    }
    case 'decor': {
      if (!first) break;
      const y = world.groundY(at.x, at.z), m = world.get(at.x, y, at.z);
      if (world.wet(at.x, y, at.z) || (m !== 0 && m !== TUFT && m !== SNOW) || !OPAQUE[world.get(at.x, y - 1, at.z)]) { toast('That needs a dry spot of open ground'); break; }
      state.decor ||= [];
      const rot = Math.atan2(camera.position.x - (at.x - W / 2), camera.position.z - (at.z - D / 2));   // faces you
      state.decor = state.decor.filter((d) => !(d[1] === at.x && d[3] === at.z)); state.decor.push([tool.decor, at.x, y + (m === SNOW ? 0.2 : 0), at.z, +rot.toFixed(2)]);
      if (state.decor.length > 200) state.decor.shift();
      syncDecor(); sound.blip(420, 0.15, 'triangle', 0.06);
      break;
    }
    case 'pier': {
      if (!first) break;
      let built = 0;
      const spots = []; for (let oz = -2; oz <= 2; oz++) for (let ox = -2; ox <= 2; ox++) spots.push([at.x + ox, at.z + oz]);
      spots.sort((a, b) => Math.hypot(a[0] - at.x, a[1] - at.z) - Math.hypot(b[0] - at.x, b[1] - at.z));   // the clicked cell first, then its neighbours
      for (const [px, pz] of spots) {
        if (built || world.depthAt(px + 0.5, pz + 0.5) > 0) continue;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort((a, b) => world.depthAt(px + b[0] * 3 + 0.5, pz + b[1] * 3 + 0.5) - world.depthAt(px + a[0] * 3 + 0.5, pz + a[1] * 3 + 0.5));   // deepest water first
        for (const [dx, dz] of dirs) if (!built && world.depthAt(px + dx * 2 + 0.5, pz + dz * 2 + 0.5) > 0.3) built = world.pier(px, pz, dx, dz, 7);
      }
      if (built) { sound.blip(330, 0.2, 'triangle', 0.07); const v = critters.villages.find((o) => Math.hypot(o.x - at.x, o.z - at.z) < 22); if (v) v.pier = true; }
      else toast('Click dry shore right beside water to build a pier');
      break;
    }
    case 'season':
      if (!first) break;
      if (!state.seasons) { toast('Seasons are switched off in this world'); break; }
      const prev = Math.floor(state.year * 4); state.year = ((prev + 1) / 4 + 0.002) % 1; seasonTurned(prev);   // the usual festival, migration and chronicle
      sound.blip(520, 0.2, 'triangle', 0.05); setTimeout(() => sound.blip(780, 0.3, 'triangle', 0.05), 150);
      break;
    case 'petals':   // a soft shower of blossom drifting down all around
      if (!first) break;
      state.petalT = 25; wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 6000 }; chronicle('Petals drifted down over the land'); [659, 784, 988].forEach((f, k) => setTimeout(() => sound.blip(f, 0.5, 'sine', 0.03), k * 180));
      break;
    case 'floaters': {   // glowing paper lanterns set afloat on the water
      if (!first) break;
      const { x, z } = hit.p; let n = 0;
      for (let k = 0; k < 40 && n < 14; k++) { const lx = x + 0.5 + (rnd() - 0.5) * 7, lz = z + 0.5 + (rnd() - 0.5) * 7; if (world.surfAt(lx, lz) > 0 && world.depthAt(lx, lz) > 0.2) { setTimeout(() => floatLantern(lx, lz), n * 220); n++; } }
      if (!n) { toast('Water lanterns need a pond, lake or the sea'); break; }
      lastFloat = { x: x + 0.5, z: z + 0.5, t: performance.now() }; wowAt = { x: x + 0.5, z: z + 0.5, until: performance.now() + 6000 }; chronicle('Lanterns were set afloat on the water'); [523, 659, 784].forEach((f, k) => setTimeout(() => sound.blip(f, 0.6, 'sine', 0.025), k * 240));
      break;
    }
    case 'fireworks': {   // a show: a volley of rockets from where you click, best after dark
      if (!first) break;
      const { x, y, z } = hit.p;
      wowAt = { x: x + 0.5, z: z + 0.5, until: performance.now() + 5000 };
      for (let k = 0; k < 9; k++) setTimeout(() => firework(x + 0.5 + (rnd() - 0.5) * 5, y, z + 0.5 + (rnd() - 0.5) * 5, true), k * 320 + rnd() * 200);
      if (night < 0.4) toast('Fireworks look best after dark');
      chronicle('Fireworks lit up the sky');
      break;
    }
    case 'rainbow':
      if (!first) break;
      if (night > 0.4) { toast('A rainbow needs the sun: try this by day'); break; }
      state.rainbow = 1; wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 6000 }; if (world.raining) setRain(false); [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => sound.blip(f, 0.6, 'sine', 0.035), i * 160));
      chronicle('A rainbow was painted across the sky');
      break;
    case 'comet':
      if (!first) break;
      wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 6000 }; state.comet = { from: state.day + state.tod - 1.2, dir: [rnd() - 0.5, 0.13 + rnd() * 0.12, rnd() - 0.5] };   // already near its brightest; it fades over the next two days
      toast(night > 0.5 ? 'A comet hangs in the sky' : 'A comet will show once it is dark'); chronicle('A comet was called into the sky');
      if (night > 0.5) { const d = state.comet.dir; camGoal.yaw = Math.atan2(-d[0], -d[2]); camGoal.pitch = 0.12; camGoal.look = 0.35; }   // turn to face it sound.blip(440, 1.2, 'sine', 0.04);
      break;
    case 'starfall':
      if (!first) break;
      if (night < 0.6) { toast('Shooting stars need a dark sky: try this at night'); break; }
      wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 6000 }; state.starfallT = 30; toast('Make a wish'); chronicle('Stars fell across the night sky');
      break;
    case 'aurora':
      if (!first) break;
      wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 6000 }; state.auroraT = 120; sound.blip(660, 0.6, 'sine', 0.05); setTimeout(() => sound.blip(990, 0.8, 'sine', 0.04), 250);
      toast(night > 0.5 ? 'The northern lights unfurl overhead' : 'The northern lights will show once it is dark'); chronicle('The northern lights were called down');
      break;
    case 'lighthouse':
      if (!first) break;
      if (buildLight(at.x, at.z)) sound.blip(300, 0.25, 'triangle', 0.07); else toast('A lighthouse needs a dry 3×3 patch with room above');
      break;
    case 'windmill':
      if (!first) break;
      if (buildMill(at.x, at.z)) sound.blip(260, 0.2, 'triangle', 0.07); else toast('A windmill needs a dry 3×3 patch with room above');
      break;
    case 'hall':
      if (!first) break;
      if (world.hall(at.x, world.groundY(at.x, at.z), at.z)) { sound.boom(0.15, 0.6, 300); const v = critters.villageAt(at.x, at.z); if (critters.villages[v]) critters.villages[v].hall = true; }
      else toast('A town hall needs a dry 5×5 patch with no big dips');
      break;
    case 'hut':
      if (!first) break;
      if (world.hut(at.x, world.groundY(at.x, at.z), at.z)) {
        const c = critters.spawn('villager', at.x + 0.5, world.groundY(at.x, at.z + 2) + 0.2, at.z + 2.5); if (c) { c.hx = at.x; c.hz = at.z; c.vid = critters.villageAt(at.x, at.z); }
        sound.blip(330, 0.2, 'triangle');
      } else toast('A hut needs a flat, dry 3×3 patch');
      break;
    case 'critter': {
      if (!first && critterCd > 0) return;
      critterCd = 0.22;
      const k = tool.id; let y = p.y + 0.1;
      if ((k === 'minnow' || k === 'koi') && hit.m === -1) y = Math.max(world.bed[at.x + at.z * W] + 0.3, world.cs[at.x + at.z * W] - 1);
      if (k === 'glimmer' || k === 'butterfly' || k === 'songbird' || k === 'bee' || k === 'owl') y += 2;
      const c = critters.spawn(k, p.x + 0.5, y, p.z + 0.5);
      if (c) { sound.blip(500 + KIND_IDS.indexOf(k) * 110, 0.14); fx.burst(c.x, c.y, c.z, 6, 0xffffff, 1.5); }
      else if (first) toast(`The world is full of ${KINDS[k].name === 'butterfly' ? 'butterflies' : KINDS[k].name + 's'}`);
    }
  }
}

let camSaved = null;
function possess(c) {
  critters.possessed = c;
  camSaved = { dist: camGoal.dist, tx: camGoal.tx, ty: camGoal.ty, tz: camGoal.tz, pitch: camGoal.pitch };
  camGoal.dist = c.kind === 'minnow' || c.kind === 'koi' ? 7 : 12; camGoal.pitch = c.kind === 'minnow' || c.kind === 'koi' ? 0.12 : 0.35;
  document.body.classList.add('riding'); $('ride').classList.add('on');
  $('rideName').textContent = `You are a ${KINDS[c.kind].name}`;
  $('rideHint').textContent = document.body.classList.contains('touch') ? 'Stick to move · drag to look' : KINDS[c.kind].hint + ' · V view · Esc to let go';
  sound.blip(700, 0.25); cursor.visible = false; setFP(false);
}
function setFP(v) {
  state.fp = v && !!critters.possessed; $('bView').textContent = state.fp ? 'Third person' : 'First person';
  for (const c of critters.list) c.mesh.visible = true;
  if (state.fp) { critters.possessed.mesh.visible = false; camGoal.pitch = 0.05; }
  camera.near = critters.possessed ? 0.12 : 1; camera.updateProjectionMatrix();
}
function release() {
  if (!document.body.classList.contains('riding')) return;
  setFP(false); critters.possessed = null; camera.near = 1; camera.updateProjectionMatrix();
  document.body.classList.remove('riding'); $('ride').classList.remove('on');
  if (camSaved) Object.assign(camGoal, camSaved);
}
let songCd = 0; setInterval(() => { songCd = Math.max(0, songCd - 1); }, 1000);
critters.onEvent = (t, c, extra) => {
  if (t === 'lost') { release(); toast('Your creature is gone'); }
  else if (t === 'chirp') { sound.blip(1700 + Math.random() * 700, 0.09, 'sine', 0.04); setTimeout(() => sound.blip(2100 + Math.random() * 500, 0.07, 'sine', 0.035), 110); }
  else if (t === 'chop') sound.blip(140, 0.07, 'square', 0.05);
  else if (t === 'build') { sound.blip(392, 0.25, 'triangle', 0.07); if (booted) chronicle(`${c.name || 'A villager'} built a hut in ${vname(c)}`); }
  else if (t === 'fish') sound.blip(820, 0.1, 'sine', 0.05);
  else if (t === 'trade' && booted) chronicle(`Traders from ${vname(c)} reached ${extra?.name || 'a neighbouring village'}`);
  else if (t === 'hall' && booted) { chronicle(`${vname(c)} raised a town hall`); sound.boom(0.2, 0.8, 300); }
  else if (t === 'founded' && booted) { toast(`A new village: ${c.name}`); chronicle(`${c.name} was founded`); }
  else if (t === 'born' && booted) chronicle(`${c.name} was born in ${vname(c)}`);
  else if (t === 'died' && booted) chronicle(`${c.name || 'A villager'} of ${vname(c)} was lost`);
  else if (t === 'hunt' && booted && (c.name || Math.random() < 0.35)) chronicle(c.name ? `A fox caught ${c.name} the ${c.kind}` : `A fox caught a${/^[aeiou]/.test(c.kind) ? 'n' : ''} ${c.kind}`);
  else if (t === 'howl') { sound.blip(300, 1.2, 'sine', 0.035); setTimeout(() => sound.blip(390, 1.0, 'sine', 0.03), 500); if (booted && Math.random() < 0.15) chronicle('Wolves howled in the night'); }
  else if (t === 'dam') { sound.blip(180, 0.06, 'square', 0.04); if (booted && Math.random() < 0.08) chronicle('Beavers worked on their dam'); }
  else if (t === 'plop') sound.blip(520 + Math.random() * 200, 0.08, 'sine', 0.035);
  else if (t === 'hoot') { sound.blip(330, 0.3, 'sine', 0.05); setTimeout(() => sound.blip(290, 0.45, 'sine', 0.05), 380); }
  else if (t === 'song') {   // someone at the fire starts a tune; the circle joins in
    const near = critters.list.filter((o) => o.circle && !o.dead && o.vid === c.vid).length;
    if (near < 3 || songCd > 0) return; songCd = 25;
    const d = Math.hypot(c.x - W / 2 - cam.tx, c.z - D / 2 - cam.tz), vol = Math.max(0, 1 - d / 60) * 0.035;
    const tune = [[0, 523], [1, 587], [2, 659], [3, 784], [4, 659], [5, 587], [6, 523], [7.5, 392], [8, 523]];
    if (vol > 0.003) for (const [k, f] of tune) setTimeout(() => sound.blip(f, 0.32, 'triangle', vol), k * 330);
    for (let k = 0; k < 6; k++) setTimeout(() => fx.burst(extra.x + 0.5 + (Math.random() - 0.5) * 3, world.groundY(extra.x, extra.z) + 1.8, extra.z + 0.5 + (Math.random() - 0.5) * 3, 3, 0xffe8a0, 1.2), k * 500);
    if (booted && Math.random() < 0.3) chronicle(`${extra.name} sang round the fire`);
  }
  else if (t === 'harvest') {   // in autumn the cut crop is stacked into a haystack at the field's edge
    if (!state.seasons || Math.floor(state.year * 4) !== 2) return;
    state.hay ||= []; if (state.hay.length >= 24 || state.hay.some((h) => Math.hypot(h[0] - extra[0], h[2] - extra[2]) < 3)) return;
    const ring = []; for (let r = 1; r <= 3; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) ring.push([dx, dz]);   // the nearest spot just off the field
    for (const [dx, dz] of ring) { const x = extra[0] + dx, z = extra[2] + dz, y = world.groundY(x, z), m = world.get(x, y, z); if (!world.wet(x, y, z) && (m === 0 || m === TUFT) && world.get(x, y - 1, z) !== 20) { state.hay.push([x, y, z]); syncHay(); if (state.hay.length === 1 && booted) chronicle('The harvest was stacked in the fields'); return; } }
  }
  else if (t === 'croak') { sound.blip(150 + Math.random() * 50, 0.12, 'square', 0.03); setTimeout(() => sound.blip(170, 0.1, 'square', 0.025), 160); }
};

// ---------------------------------------------------------------- input
const pointers = new Map();
let drag = null, pinch = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  sound.init();
  canvas.setPointerCapture(e.pointerId);
  state.mx = e.clientX; state.my = e.clientY;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const riding = !!critters.possessed, looking = state.tool === 'look' || riding;
  if (e.pointerType === 'touch') {
    document.body.classList.add('touch');
    if (pointers.size >= 2) {
      state.painting = false; drag = 'gesture';
      const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y);
      return;
    }
    if (looking) drag = 'orbit'; else { history.push(); state.painting = true; useTool(true); }
    return;
  }
  if (e.button === 2 || (e.button === 0 && (e.altKey || e.ctrlKey || e.metaKey))) drag = 'orbit';   // Option/Ctrl/Cmd-drag works on a trackpad
  else if (e.button === 1 || (e.button === 0 && e.shiftKey)) drag = 'pan';
  else if (e.button === 0) { if (looking) drag = 'orbit'; else { history.push(); state.painting = true; useTool(true); } }
});
canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  const dx = prev ? e.clientX - prev.x : 0, dy = prev ? e.clientY - prev.y : 0;
  if (prev) { prev.x = e.clientX; prev.y = e.clientY; }
  state.pointerIn = e.pointerType !== 'touch' || state.painting;
  if (drag === 'gesture' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch > 0) camGoal.dist = clampDist(camGoal.dist * pinch / Math.max(20, dist));
    pinch = dist; orbit(dx * 0.5, dy * 0.5);
    return;
  }
  state.mx = e.clientX; state.my = e.clientY;
  if (drag === 'orbit') orbit(dx, dy);
  else if (drag === 'pan') pan(dx, dy);
});
// a click that did not turn into a drag, made with the Look tool, picks a creature to inspect
let downAt = null, selected = null;
canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
let selectedVillage = -1;   // a village picked by clicking its banner
let selectedDog = null;   // a village dog picked by clicking it
let follow = null;   // a creature the camera trails without steering it; panning or closing the card lets go
function unfollow() { if (!follow) return; follow = null; $('cardFollow').textContent = 'Follow'; }
function inspect(c) {
  selected = c && !c.dead ? c : null; if (selected) { selectedVillage = -1; selectedDog = null; }
  $('card').classList.toggle('on', !!selected || selectedVillage >= 0 || !!selectedDog);
  $('cardRide').style.display = $('cardFollow').style.display = (selectedVillage >= 0 || selectedDog) && !selected ? 'none' : '';
  $('cardFollow').textContent = follow && follow === selected ? 'Following' : 'Follow';
  if (selected || selectedVillage >= 0 || selectedDog) syncCard();
}
function inspectVillage(i) { selected = null; selectedDog = null; selectedVillage = i; inspect(null); }
function inspectDog(d) { selected = null; selectedVillage = -1; selectedDog = d; inspect(null); d.happy = 1.4; fx.burst(d.x, d.y + 0.9, d.z, 8, 0xff8aa8, 1.2); bark(d); }   // a pat: it jumps up, delighted
function villageCard(i) {
  const v = critters.villages[i]; if (!v) { selectedVillage = -1; inspect(null); return; }
  const pop = critters.population(i), built = [v.hall && 'a town hall', v.clock && 'a clock tower', v.market && 'a market', v.lamps && 'streetlamps', v.mill && 'a windmill', lights.some((l) => Math.hypot(l.at[0] - v.x, l.at[2] - v.z) < 22) && 'a lighthouse', v.hive && 'a beehive', v.scarecrow && 'a scarecrow', v.laundry && 'a washing line', v.statue && `a statue of ${v.statue[3]}`, v.shrine && 'a shrine to the sky', (() => { const n = hens.filter((h) => h.v === v).length; return n ? (n > 1 ? n + ' hens' : 'a hen') : ''; })(), (() => { const d = dogs.find((d) => d.v === v); return d ? 'a dog called ' + d.name : ''; })(), (() => { const c = cats.find((c) => c.v === v); return c ? 'a cat called ' + c.name : ''; })()].filter(Boolean);
  const links = critters.villages.map((o, j) => (j !== i && (v.roadTo === j || o.roadTo === i) ? o.name : null)).filter(Boolean);
  const nm = $('cardName'); nm.contentEditable = 'plaintext-only'; nm.title = 'Click to rename this village';
  if (document.activeElement !== nm) nm.textContent = v.ruin ? `${v.name}, abandoned` : `${v.name}, a ${TIERS[v.tier ?? 0]}`;
  const crafts = {}; for (const c of critters.list) if (c.kind === 'villager' && !c.dead && c.vid === i) { const k = critters.craftOf(c); if (k) crafts[k] = (crafts[k] || 0) + 1; }
  let couples = 0, kids = 0; for (const c of critters.list) if (c.kind === 'villager' && !c.dead && c.vid === i) { if (c.spouse) couples++; if (c.young) kids++; }
  couples = Math.floor(couples / 2);   // each spouse counted once per pair
  const craftText = Object.entries(crafts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`).join(', ');
  $('cardWhat').textContent = `${pop} ${pop === 1 ? 'person' : 'people'}` + (craftText ? ` (${craftText})` : '') + (built.length ? ` · has ${built.length > 1 ? built.slice(0, -1).join(', ') + ' and ' + built.at(-1) : built[0]}` : '') + (links.length ? ` · road to ${links.join(' and ')}` : '')
    + (boats.some((b) => b.v === v) ? ` · a rowboat${b0(v)}` : '') + (v.fish ? ` · ${v.fish} fish landed` : '') + (couples || kids ? ` · ${[couples && `${couples} couple${couples > 1 ? 's' : ''}`, kids && `${kids} child${kids > 1 ? 'ren' : ''}`].filter(Boolean).join(', ')}` : '') + (state.wish?.v === v.name ? ` · ★ ${WISHES.find((q) => q.id === state.wish.id)?.text || ''}` : '');
}
function b0(v) { const b = boats.find((o) => o.v === v); return b.mode === 'fish' ? ' out fishing' : b.mode === 'moored' ? ' moored' : ' on the water'; }
// renaming a village: click its name on the card, type, press Enter
$('cardName').addEventListener('focus', () => { if (!selected && selectedDog?.name) { $('cardName').textContent = selectedDog.name; const r = document.createRange(); r.selectNodeContents($('cardName')); getSelection().removeAllRanges(); getSelection().addRange(r); return; } const v = selected ? { name: selected.name || '' } : critters.villages[selectedVillage]; if (selected || (selectedVillage >= 0 && v)) { $('cardName').textContent = v.name; const r = document.createRange(); r.selectNodeContents($('cardName')); getSelection().removeAllRanges(); getSelection().addRange(r); } });
$('cardName').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); $('cardName').blur(); } if (e.key === 'Escape') { $('cardName').textContent = ''; $('cardName').blur(); } });
$('cardName').addEventListener('blur', () => {
  const name = $('cardName').textContent.replace(/\s+/g, ' ').trim().slice(0, 28);
  if (!selected && selectedDog?.name) {   // a village dog or cat: a new name, remembered for that village
    const a = selectedDog, kind = dogs.includes(a) ? 'dog' : 'cat';
    if (name && name !== a.name) { chronicle(`${a.name} the ${kind} is now called ${name}`); a.name = name; state.petNames ||= {}; state.petNames[a.v.name + ':' + kind] = name; toast(`Named ${name}`); }
    syncCard(); return;
  }
  if (selected) {   // a creature: villagers keep a name, animals may be given one
    if (name && name !== selected.name) { const was = selected.name; selected.name = name; chronicle(was ? `${was} is now called ${name}` : `A ${selected.kind} was named ${name}`); toast(`Named ${name}`); }
    syncCard(); return;
  }
  const v = critters.villages[selectedVillage];
  if (v && name && name !== v.name) { const old = v.name; v.name = name; chronicle(`${old} was renamed ${name}`); toast(`Renamed to ${name}`); }
  if (selectedVillage >= 0) villageCard(selectedVillage);
});
$('censusVillages').addEventListener('pointerdown', (e) => {   // a village in the list: fly there and open its card
  const row = e.target.closest('.vil'); if (!row) return;
  const v = critters.villages[+row.dataset.i]; if (!v) return;
  unfollow(); camGoal.tx = v.x + 0.5 - W / 2; camGoal.tz = v.z + 0.5 - D / 2; if (camGoal.dist > 60) camGoal.dist = 45; inspectVillage(+row.dataset.i);
});
const kindTurn = {};   // which one of each kind was shown last, so repeated clicks step through them
$('censusList').addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.kind'); if (!row) return;
  const all = critters.list.filter((c) => c.kind === row.dataset.k && !c.dead); if (!all.length) return;
  const c = all[(kindTurn[row.dataset.k] = ((kindTurn[row.dataset.k] ?? -1) + 1) % all.length)];
  inspect(c); follow = c; $('cardFollow').textContent = 'Following'; if (camGoal.dist > 40) camGoal.dist = 30;
});
$('censusPets').addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.pet'); if (!row) return;
  if (row.dataset.vp) {   // a village dog or cat: fly over and open its card
    const [k, i] = row.dataset.vp.split(':'), a = (k === 'dog' ? dogs : cats)[+i]; if (!a) return;
    unfollow(); selected = null; selectedVillage = -1; selectedDog = a; inspect(null);
    camGoal.tx = a.x - W / 2; camGoal.tz = a.z - D / 2; camGoal.ty = a.y; camGoal.dist = Math.min(camGoal.dist, 26); return;
  }
  const c = critters.list[+row.dataset.i]; if (!c || c.dead) return;
  inspect(c); follow = c; $('cardFollow').textContent = 'Following'; if (camGoal.dist > 40) camGoal.dist = 30;
});
function syncCard() {
  if (!selected && selectedVillage >= 0) { villageCard(selectedVillage); return; }
  if (!selected && selectedDog) {
    if (selectedDog.pup) {
      const y = selectedDog; if (!litter.includes(y)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'false'; nm.title = '';
      nm.textContent = `A ${y.pup} of ${y.mom.name}'s`.replace(/'s$/, '\u2019s'); $('cardWhat').textContent = `Tumbling along after ${y.mom.name} \u00b7 ${y.mom.v.name}`;
      return;
    }
    if (selectedDog.swan) {
      if (!swans.includes(selectedDog)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'false'; nm.title = '';
      nm.textContent = 'A pair of swans'; $('cardWhat').textContent = 'Gliding together on the still water \u00b7 they pair for life';
      return;
    }
    if (selectedDog.prey !== undefined) {   // a cat
      const c = selectedDog; if (!cats.includes(c)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'plaintext-only'; nm.title = 'Click to rename'; if (document.activeElement !== nm) nm.textContent = `${c.name}, ${c.v.name}\u2019s cat`;
      $('cardWhat').textContent = world.raining && !world.snowing ? 'Indoors, out of the rain' : c.mode === 'nap' ? (night > 0.6 ? 'Curled up for the night' : 'Napping in the sun') : c.mode === 'pounce' ? 'Stalking a butterfly\u2026' : 'Prowling about';
      return;
    }
    if (selectedDog.otter) {
      const o = selectedDog; if (!otters.includes(o)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'false'; nm.title = ''; nm.textContent = 'An otter';
      $('cardWhat').textContent = o.mode === 'back' ? 'Floating on its back' : o.mode === 'dive' ? 'Diving for fish' : 'Swimming about';
      return;
    }
    if (selectedDog.horse) {
      const h = selectedDog; if (!horses.includes(h)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'false'; nm.title = '';
      nm.textContent = `A wild ${['bay', 'chestnut', 'grey', 'black', 'palomino'][h.coat % 5]} ${h.foal ? 'foal' : 'horse'}`;
      $('cardWhat').textContent = night > 0.75 ? 'Dozing on its feet' : herd?.gallop ? 'Galloping with the herd!' : Math.hypot(herd.x + h.ox - h.x, herd.z + h.oz - h.z) > 0.3 ? 'Wandering with the herd' : 'Grazing';
      return;
    }
    if (selectedDog.cow) {
      const c = selectedDog; if (!cows.includes(c)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'false'; nm.title = '';
      nm.textContent = `A ${['black-and-white', 'brown', 'black'][c.coat % 3]} ${c.calf ? 'calf' : 'cow'}`;
      $('cardWhat').textContent = (night > 0.7 ? 'Lying down for the night' : c.calf ? 'Trotting after its mother' : Math.hypot(c.tx - c.x, c.tz - c.z) > 0.15 ? 'Ambling to fresh grass' : 'Grazing') + ` · ${c.v.name}`;
      return;
    }
    if (selectedDog.hen) {   // a hen: no name, just what it's up to
      const h = selectedDog; if (!hens.includes(h)) { selectedDog = null; inspect(null); return; }
      const nm = $('cardName'); nm.contentEditable = 'false'; nm.title = '';
      nm.textContent = `A ${['white', 'russet', 'speckled'][h.coat || 0]} hen`;
      $('cardWhat').textContent = (night > 0.65 ? 'Roosting for the night' : h.flap > 0 ? 'Fleeing the dog!' : Math.hypot(h.tx - h.x, h.tz - h.z) > 0.15 ? 'Strutting about' : 'Pecking at the ground') + ` · ${h.v.name}`;
      return;
    }
    const d = selectedDog, o = d.owner; if (!dogs.includes(d)) { selectedDog = null; inspect(null); return; }
    const nm = $('cardName'); nm.contentEditable = 'plaintext-only'; nm.title = 'Click to rename'; if (document.activeElement !== nm) nm.textContent = `${d.name}, ${o?.name ? o.name + '\u2019s' : 'a village'} dog`;
    $('cardWhat').textContent = night > 0.7 && (!o || !o.walk) ? 'Curled up asleep' : d.chase ? 'Chasing the hens!' : d.play ? 'Playing with the children' : d.sit > 0.6 ? `Sitting by ${o?.name || 'its person'}, tail wagging` : `Trotting at ${o?.name || 'its person'}\u2019s heels`;
    $('cardWhat').textContent += ` · ${d.v.name}`;
    return;
  }
  if (!selected || selected.dead) { inspect(null); return; }
  const k = (selected.young ? 'young ' : '') + selected.kind, an = /^[aeiou]/.test(k) ? 'An ' : 'A ';
  const vil = selected.kind === 'villager' && critters.villages[selected.vid];
  const craft = selected.kind === 'villager' && critters.craftOf(selected);
  const nm = $('cardName'); nm.contentEditable = 'plaintext-only'; nm.title = selected.kind === 'villager' ? 'Click to rename' : 'Click to give it a name';
  if (document.activeElement !== nm) nm.textContent = selected.kind === 'villager' && selected.name ? `${selected.name} of ${vil ? vil.name : 'nowhere yet'}${craft ? ', ' + craft : ''}` : selected.name ? `${selected.name} the ${k}` : an + k;
  const dog = dogs.find((d) => d.owner === selected);
  $('cardWhat').textContent = describe(selected, world, night) + (selected.spouse ? ` \u00b7 married to ${selected.spouse}` : '') + (selected.parents && selected.kind === 'villager' ? ` \u00b7 child of ${selected.parents}` : '') + (dog ? ` · with ${dog.name} the dog${dog.chase ? ', who is chasing the hens' : ''}` : '');
}
$('cardRide').onclick = () => { if (selected && !selected.dead) { const c = selected; unfollow(); inspect(null); possess(c); } };
$('cardFollow').onclick = () => { if (follow) { unfollow(); return; } if (selected && !selected.dead) { follow = selected; $('cardFollow').textContent = 'Following'; if (camGoal.dist > 40) camGoal.dist = 30; } };
$('cardClose').onclick = () => { selectedVillage = -1; selectedDog = null; unfollow(); inspect(null); };

const endPointer = (e) => {
  if (downAt && state.tool === 'look' && !critters.possessed && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6 && performance.now() - downAt.t < 500) {
    state.mx = e.clientX; state.my = e.clientY;
    const r = gridRay(), c = critters.pick(r.o, r.d);
    const wishHit = wishSprite?.visible ? raycaster.intersectObject(wishSprite)[0] : null;   // the wish bubble opens its village's card
    let wishOpen = false; if (wishHit) { const i = critters.villages.findIndex((q) => q.name === state.wish?.v); if (i >= 0) { inspectVillage(i); wishOpen = true; } }
    const pets = [...litter, ...dogs, ...cats, ...hens, ...cows, ...horses, ...otters, ...swans], dogHit = pets.length ? raycaster.intersectObjects(pets.map((d) => d.g), true)[0] : null;   // a dog or hen under the cursor beats a villager close by
    if (wishOpen) { /* its village's card is open */ }
    else if (c && !dogHit) inspect(c);
    else if (dogHit) { let g = dogHit.object; while (g && !pets.some((d) => d.g === g)) g = g.parent; const d = pets.find((q) => q.g === g); if (d?.swan || d?.pup) { selected = null; selectedVillage = -1; selectedDog = d; inspect(null); if (d.pup === 'kitten') sound.meow(0.03); else sound.blip(d.pup ? 700 : 440, d.pup ? 0.08 : 0.25, 'triangle', 0.025); }
    else if (d?.hen || d?.prey !== undefined) { selected = null; selectedVillage = -1; selectedDog = d; inspect(null); if (d.hen) sound.blip(900, 0.08, 'square', 0.02); else { sound.meow(); fx.burst(d.x, d.y + 0.6, d.z, 6, 0xff8aa8, 0.9); if (d.mode === 'nap' && night < 0.6) d.t = 0; } } else if (d) inspectDog(d); }
    else {   // no creature under the click: perhaps a village banner
      const hit = raycaster.intersectObjects(banners.group.children, true)[0];   // gridRay left the shared raycaster aimed in world space
      let g = hit && hit.object; while (g && g.parent !== banners.group) g = g.parent;
      const i = g ? banners.group.children.indexOf(g) : -1;
      if (i >= 0) inspectVillage(i); else { selectedVillage = -1; selectedDog = null; inspect(null); }
    }
  }
  downAt = null;
  pointers.delete(e.pointerId);
  if (pointers.size === 0) { drag = null; state.painting = false; }
  else if (drag === 'gesture' && pointers.size < 2) drag = null;
  if (e.pointerType === 'touch') state.pointerIn = false;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pointers.size) state.pointerIn = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  // trackpads: pinch (reported with ctrlKey) or a vertical swipe zooms, a sideways swipe turns the view
  if (e.ctrlKey) camGoal.dist = clampDist(camGoal.dist * Math.exp(e.deltaY * 0.01));
  else {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2) camGoal.yaw -= e.deltaX * 0.004;
    else camGoal.dist = clampDist(camGoal.dist * Math.exp(e.deltaY * 0.0012));
  }
}, { passive: false });

const clampDist = (d) => Math.max(critters.possessed ? 3 : 24, Math.min(300 * SF, d));
function orbit(dx, dy) {
  const s = state.fp ? -1 : 1, lo = critters.possessed ? -1.2 : 0.06;
  camGoal.yaw -= dx * 0.006;
  let p = camGoal.pitch + dy * 0.006 * s;
  if (!critters.possessed) {   // past the lowest orbit, keep dragging to tilt the gaze up at the sky; drag back to bring it down first
    if (p < lo) { camGoal.look = Math.min(1.1, camGoal.look + (lo - p)); p = lo; }
    else if (camGoal.look > 0 && p > camGoal.pitch) { const back = Math.min(camGoal.look, p - camGoal.pitch); camGoal.look -= back; p -= back; }
  }
  camGoal.pitch = Math.max(lo, Math.min(1.5, p));
}
function pan(dx, dy) {
  if (critters.possessed) return; unfollow();
  const k = camGoal.dist * 0.0013, cy = Math.cos(camGoal.yaw), sy = Math.sin(camGoal.yaw);
  camGoal.tx = Math.max(-W * 0.6, Math.min(W * 0.6, camGoal.tx - dx * k * cy - dy * k * sy * 0.8));
  camGoal.tz = Math.max(-D * 0.6, Math.min(D * 0.6, camGoal.tz + dx * k * sy - dy * k * cy * 0.8));
}

// ---- photo: hide the interface for one frame and save the canvas as a picture
let photoDue = false, thumbDue = null;
// a small picture of the world for the save list, taken right after a frame is drawn
function makeThumb() {
  try {
    const src = renderer.domElement, c = document.createElement('canvas'); c.width = 160; c.height = 100;
    const sw = src.width, sh = src.height, k = Math.min(sw / 160, sh / 100), cw = 160 * k * 0.8, ch = 100 * k * 0.8;   // a centred crop
    c.getContext('2d').drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, 160, 100);
    return c.toDataURL('image/jpeg', 0.72);
  } catch { return null; }
}
// inside claude.ai the viewer saves through the artifact's downloads capability; elsewhere a plain download link works
const downloadsNs = window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
function framedPhoto(src) {   // an instant-camera print: a square-ish crop in a white frame, the name written underneath
  const side = Math.min(src.width, src.height), m = Math.round(side * 0.06), foot = Math.round(side * 0.2);
  const out = document.createElement('canvas'); out.width = side + m * 2; out.height = side + m + foot;
  const g = out.getContext('2d'); g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, out.width, out.height);
  g.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, m, m, side, side);
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2; g.strokeRect(m, m, side, side);
  g.fillStyle = '#3a3040'; g.textAlign = 'center'; g.font = `italic ${Math.round(foot * 0.32)}px 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive`;
  g.fillText(state.name || 'Brimful', out.width / 2, side + m + foot * 0.45);
  g.font = `${Math.round(foot * 0.16)}px system-ui, sans-serif`; g.fillStyle = 'rgba(58,48,64,0.6)'; g.fillText(dateLabel(), out.width / 2, side + m + foot * 0.75);
  savePhoto(out);
}
function savePhoto(out) {
  state.photos = (state.photos || 0) + 1;
  out.toBlob(async (blob) => {
    if (!blob) { toast('Could not take a picture here'); return; }
    const filename = `${(state.name || 'brimful').replace(/[^\w -]+/g, '').trim() || 'brimful'} - ${dateLabel().replace(/[^\w ,-]+/g, '')}.png`;
    sound.blip(1200, 0.08, 'square', 0.03);
    const dl = window.claude?.use ? await downloadsNs : null;
    if (dl) {
      try { await dl.save({ filename, data: blob }); toast('Picture saved'); }
      catch (e) { if (e?.code === 'rate_limited') toast('A save is already waiting for you'); else if (e?.code !== 'declined') toast('Pictures cannot be saved here'); }
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Picture saved');
  }, 'image/png');
}
function takePhoto() {
  photoDue = false;
  // a postcard caption in the corner: the world's name and the day, in a soft rounded label
  const src = renderer.domElement, out = document.createElement('canvas'); out.width = src.width; out.height = src.height;
  if (photoStyle === 'polaroid') { framedPhoto(src); return; }
  const g2 = out.getContext('2d'); g2.drawImage(src, 0, 0); photoFilter(g2, out.width, out.height);
  const sc = Math.max(1, src.width / 1400), title = state.name || 'Brimful', sub = dateLabel();
  g2.font = `600 ${Math.round(22 * sc)}px Georgia, 'Times New Roman', serif`; const tw = g2.measureText(title).width;
  g2.font = `${Math.round(14 * sc)}px system-ui, sans-serif`; const sw = g2.measureText(sub).width;
  const pad = 14 * sc, bw = Math.max(tw, sw) + pad * 2, bh = 62 * sc, bx = 18 * sc, by = out.height - bh - 18 * sc;
  g2.fillStyle = 'rgba(253, 249, 240, 0.86)'; g2.beginPath(); g2.roundRect(bx, by, bw, bh, 12 * sc); g2.fill();
  g2.fillStyle = '#3a2e26'; g2.font = `600 ${Math.round(22 * sc)}px Georgia, 'Times New Roman', serif`; g2.fillText(title, bx + pad, by + 28 * sc);
  g2.fillStyle = 'rgba(58, 46, 38, 0.7)'; g2.font = `${Math.round(14 * sc)}px system-ui, sans-serif`; g2.fillText(sub, bx + pad, by + 50 * sc);
  savePhoto(out);
}
$('bPhoto').onclick = (e) => { e.stopPropagation(); photoDue = true; };
addEventListener('keydown', (e) => {
  if (cine.poke()) return;   // the first key only wakes the view
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z' && e.target.tagName !== 'INPUT') { e.preventDefault(); if (e.shiftKey) history.redo(); else history.undo(); return; }
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'y' && e.target.tagName !== 'INPUT') { e.preventDefault(); history.redo(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.add(k);
  if (e.repeat) return;
  if (k === 'Escape') { if ($('help').classList.contains('open')) showHelp(false); else if (follow) unfollow(); else release(); return; }
  if (critters.possessed) { if (k === ' ' || k.startsWith('Arrow')) e.preventDefault(); if (k === 'e') release(); if (k === 'v') setFP(!state.fp); return; }
  if (k >= '1' && k <= '9') { const ids = TOOLS.filter((t) => t.tab === state.tab).map((t) => t.id); if (ids[+k - 1]) setTool(ids[+k - 1]); }
  else if (k === '0') setTool('look');
  else if (k === '[') setSize(state.size - 1);
  else if (k === ']') setSize(state.size + 1);
  else if (k === 'p' || k === ' ') { e.preventDefault(); setPaused(!state.paused); }
  else if (k === 'r') setRain(!world.raining);
  else if (k === 'c') cine.start(false);
  else if (k === 'f') { if (follow) unfollow(); else if (selected && !selected.dead) $('cardFollow').click(); else toast('Click a creature with Look first, then F follows it'); }
  else if (k === 'u') { document.body.classList.toggle('hideui'); if (document.body.classList.contains('hideui')) toast('Photo mode: press U to bring the controls back'); }
  else if (k === 'k') photoDue = true;
  else if (k === 'h' || k === '?') showHelp(!$('help').classList.contains('open'));
});
addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => keys.clear());

{ // touch stick for riding
  const el = $('stick'), nub = el.firstElementChild; let id = null;
  const move = (e) => {
    const r = el.getBoundingClientRect();
    let x = (e.clientX - r.left - 60) / 45, y = (e.clientY - r.top - 60) / 45;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    stick.x = x; stick.y = y; nub.style.transform = `translate(${x * 35}px,${y * 35}px)`;
  };
  el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); move(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = () => { id = null; stick.x = stick.y = 0; nub.style.transform = ''; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  for (const [b, v] of [[$('bUp'), 1], [$('bDown'), -1]]) {
    b.addEventListener('pointerdown', () => { touchUp = v; });
    b.addEventListener('pointerup', () => { touchUp = 0; }); b.addEventListener('pointercancel', () => { touchUp = 0; });
  }
}

// keyboard camera when not riding: WASD / arrows pan, Q E turn, Z X zoom, T G tilt
function keyCamera(dt) {
  if (critters.possessed || !keys.size) return;
  const has = (...k) => k.some((q) => keys.has(q));
  const f = (has('w', 'ArrowUp') ? 1 : 0) - (has('s', 'ArrowDown') ? 1 : 0), s = (has('d', 'ArrowRight') ? 1 : 0) - (has('a', 'ArrowLeft') ? 1 : 0);
  if (f || s) {
    unfollow(); const k = camGoal.dist * 0.6 * dt, sy = Math.sin(camGoal.yaw), cy = Math.cos(camGoal.yaw);
    camGoal.tx = Math.max(-W * 0.6, Math.min(W * 0.6, camGoal.tx + (-sy * f + cy * s) * k));
    camGoal.tz = Math.max(-D * 0.6, Math.min(D * 0.6, camGoal.tz + (-cy * f - sy * s) * k));
  }
  if (has('q')) camGoal.yaw += dt * 1.6; if (has('e')) camGoal.yaw -= dt * 1.6;
  if (has('z')) camGoal.dist = clampDist(camGoal.dist * (1 - dt * 1.4)); if (has('x')) camGoal.dist = clampDist(camGoal.dist * (1 + dt * 1.4));
  if (has('t')) camGoal.pitch = Math.min(1.5, camGoal.pitch + dt); if (has('g')) camGoal.pitch = Math.max(0.06, camGoal.pitch - dt);
}

function readInput() {
  let f = 0, s = 0;
  if (keys.has('w') || keys.has('ArrowUp')) f += 1;
  if (keys.has('s') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('d') || keys.has('ArrowRight')) s += 1;
  if (keys.has('a') || keys.has('ArrowLeft')) s -= 1;
  f -= stick.y; s += stick.x;
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  input.x = -sy * f + cy * s; input.z = -cy * f - sy * s;
  input.up = (keys.has(' ') ? 1 : 0) - (keys.has('Shift') ? 1 : 0) + touchUp;
}

// ---------------------------------------------------------------- sky & light
const SKY = {
  day: [new THREE.Color(0x7fbdec), new THREE.Color(0xcfe6f4)],
  dusk: [new THREE.Color(0x565a9c), new THREE.Color(0xf7b78c)],
  night: [new THREE.Color(0x0c1130), new THREE.Color(0x27315c)],
};
const cTop = U.uSkyTop.value, cBot = U.uSkyBot.value, cTmp = new THREE.Color(), cWhite = new THREE.Color(0xffffff);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let night = 0, overcast = 0;
function updateSky() {
  const ang = (state.tod - 0.25) * Math.PI * 2, sy = Math.sin(ang), cx = Math.cos(ang);
  const day = smooth(-0.12, 0.3, sy), dusk = Math.max(0, 1 - Math.abs(sy) / 0.32) * 0.85;
  murmuration(dusk);
  night = 1 - day;
  const gathering = !world.raining && !world.snowing && state.seasons && ['rain', 'storm', 'snow'].includes(state.nextWx) && state.weatherT < 25 ? (state.nextWx === 'storm' ? 0.4 : 0.25) * (1 - state.weatherT / 25) : 0;   // clouds gather before forecast weather
  overcast += ((world.raining ? (state.storm ? 1 : 0.6) : world.snowing ? 0.7 : gathering) - overcast) * 0.02;
  if (gathering && state.nextWx === 'storm' && state.weatherT < 14 && !state.paused && Math.random() < 0.004) sound.boom(0.05 + Math.random() * 0.04, 2.4, 55 + Math.random() * 25);   // far-off thunder before the storm
  cTop.copy(SKY.night[0]).lerp(SKY.day[0], day).lerp(SKY.dusk[0], dusk).lerp(cTmp.set(0x55606e).multiplyScalar(0.25 + 0.75 * day), overcast * 0.85);
  cBot.copy(SKY.night[1]).lerp(SKY.day[1], day).lerp(SKY.dusk[1], dusk).lerp(cTmp.set(0x9aa4ae).multiplyScalar(0.25 + 0.75 * day), overcast * 0.85);
  if (state.dustV > 0.01) { cTop.lerp(cTmp.set(0xb88a58).multiplyScalar(0.3 + 0.7 * day), state.dustV * 0.6); cBot.lerp(cTmp.set(0xd8b078).multiplyScalar(0.3 + 0.7 * day), state.dustV * 0.75); }
  const su = sky.material.uniforms;
  su.uSunDir.value.set(cx * 70, 25 + sy * 95, 45).normalize();
  su.uSunCol.value.set(0xffb070).lerp(cTmp.set(0xfff4e0), smooth(0.05, 0.5, sy));
  if (sy > -0.02) {
    sun.position.set(cx * 70, 25 + sy * 95, 45).multiplyScalar(SF);
    sun.intensity = 2.9 * smooth(-0.02, 0.28, sy) * (1 - overcast * 0.6);
    sun.color.set(0xffc38a).lerp(cTmp.set(0xfff6e6), smooth(0.05, 0.5, sy));
  } else {
    sun.position.set(-40, 100, -30).multiplyScalar(SF);
    sun.intensity = 1.1 * smooth(-0.02, -0.25, sy);
    sun.color.set(0xa9bdff);
  }
  hemi.intensity = 0.95 + 0.15 * day + dusk * 0.15;
  hemi.color.set(0x7f93d8).lerp(cTmp.copy(cTop).lerp(cWhite, 0.45), day);
  hemi.groundColor.set(0x4a5078).lerp(cTmp.set(0x9a8468), day);
  { const y = state.seasons ? state.year : 0.3, bump = (a, b) => smooth(a, a + 0.07, y) * (1 - smooth(b - 0.07, b, y));
    U.uAutumn.value = bump(0.5, 0.8); U.uWinter.value = Math.max(bump(0.74, 1.0), y < 0.04 ? 1 - y / 0.04 : 0); }
  { let cold = 0; for (let k = 0; k < 64; k++) cold += BIO[world.biome[ri(W * D)]].snowy ? 1 : 0;   // the lights show over snowy lands, and anywhere in deep winter
    state.cold = (state.cold ?? 0) * 0.97 + cold / 64 * 0.03;
    let dryN = 0; for (let k = 0; k < 32; k++) { const b = BIO[world.biome[ri(W * D)]]; if (b.sandy && !b.snowy) dryN++; }
    state.dry = (state.dry ?? 0) * 0.97 + dryN / 32 * 0.03;
    U.uAurora.value = Math.max(Math.min(1, state.cold * 2.2 + U.uWinter.value * 0.5), Math.min(1, (state.auroraT || 0) / 10)) * (1 - overcast * 0.6); }
  U.uMoonPhase.value = ((state.day - 1 + state.tod) % 8) / 8;
  U.uWind.value += ((state.storm ? 1.6 : world.raining ? 0.8 : state.dust ? 1.2 : 0.3) - U.uWind.value) * 0.01;   // trees thrash in storms
  // a comet visits for about three nights, every month or two of game days; it rises and fades over its stay
  if (!state.comet && state.day > 3 && state.day % 37 === 0 && state.tod > 0.7 && state.tod < 0.72 && rnd() < 0.5) { wowAt = { x: W / 2, z: D / 2, r: 999, until: performance.now() + 8000 }; state.comet = { from: state.day, dir: [rnd() - 0.5, 0.13 + rnd() * 0.12, rnd() - 0.5] }; chronicle('A comet appeared in the night sky'); }
  if (state.comet) { const age = state.day + state.tod - state.comet.from; U.uComet.value = age > 3.2 ? 0 : Math.sin(Math.min(1, age / 3.2) * Math.PI); U.uCometDir.value.set(...state.comet.dir).normalize(); if (age > 3.2) state.comet = null; } else U.uComet.value = 0;
  { const se = Math.floor(state.year * 4); world.bloom = !state.seasons ? 1 : se === 0 ? 3 : se === 3 ? 0.4 : 1; }   // a full cycle every eight days
  U.uNight.value = night; U.uCaustic.value = (0.25 + 0.75 * day) * (1 - overcast * 0.7);
  U.uCloud.value = day * (0.55 + overcast * 0.45); U.uRain.value += ((world.raining ? 1 : 0) - U.uRain.value) * 0.03;
  U.uWet.value = world.raining ? Math.min(1, U.uWet.value + 0.004) : Math.max(0, U.uWet.value - 0.0006);   // puddles fill over a few seconds and take about half a minute to dry
  U.uSky.value.copy(cTop).lerp(cBot, 0.5).multiplyScalar(0.25 + 0.75 * day);
  U.uSunDir.value.copy(sun.position).normalize();
  U.uSunCol.value.copy(sun.color).multiplyScalar(Math.min(1.2, sun.intensity / 2.4));
  U.uAmb.value = 0.3 + 0.7 * day;
  setNightGlow(night);
}

// ---------------------------------------------------------------- loop
function handleEvents() {
  for (const e of world.events) {
    const x = e.x + 0.5, y = e.y + 0.5, z = e.z + 0.5;
    if (e.t === 'sizzle') { sound.sizzle(); for (let k = 0; k < 3; k++) fx.emit(x, y + 0.5, z, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5, 0xffffff, 0.7, -0.05); }
    else if (e.t === 'ember') fx.emit(x, y + 0.4, z, (Math.random() - 0.5), 2 + Math.random() * 2.5, (Math.random() - 0.5), Math.random() < 0.5 ? 0xffd24a : 0xff7a1a, 0.6 + Math.random() * 0.5, -0.02);
    else if (e.t === 'drop') fx.emit(x, y, z, 0, -6, 0, 0xbfe6f7, 1.2, 1);
    else {
      const col = e.t === 'spill' ? 0x7fd0ea : e.t === 'drip' ? 0xff8a2a : 0xe2cf9a;
      fx.emit(x, y, z, (Math.random() - 0.5) * 0.6, 0.5, (Math.random() - 0.5) * 0.6, col, 1.3, 1);
    }
  }
  world.events.length = 0;
}

let glowT = 0, glowGoal = 0, scapeT = 0;
const glowPos = new THREE.Vector3(0, 12, 0);
function trackGlow() {
  const mat = world.mat; let n = 0, sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < mat.length; i += 3) {
    const m = mat[i]; if (m !== LAVA && m !== FIRE && m !== 24) continue;
    n++; sx += i % W; sz += ((i / W) | 0) % D; sy += (i / (W * D)) | 0;
  }
  glowGoal = Math.min(1, n / 40);
  if (n) glowPos.set(sx / n - W / 2, sy / n + 5, sz / n - D / 2);
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  if (post) { post.composer.setPixelRatio(renderer.getPixelRatio()); post.composer.setSize(innerWidth, innerHeight); post.grade.uniforms.uAspect.value = innerWidth / innerHeight; }
  motes.material.uniforms.uScale.value = innerHeight * renderer.getPixelRatio() * 0.9;
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.9 ? 48 : 34;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const sunDir = new THREE.Vector3(), fwd = new THREE.Vector3(), sunNdc = new THREE.Vector3();
let last = performance.now(), acc = 0, toolAcc = 0, saveT = 0, statT = 0, frames = 0;
const TICK = 1 / 30;
// battery saver: draw at most about 30 frames a second (every other frame on a 60 Hz screen)
let saver = TABLET; try { const v = localStorage.getItem('brimful-saver'); if (v !== null) saver = v === '1'; } catch { /* unavailable */ }   // on by default on tablets
$('gSaver').checked = saver;
$('gSaver').onchange = (e) => { saver = e.target.checked; try { localStorage.setItem('brimful-saver', saver ? '1' : '0'); } catch { /* unavailable */ } };
function frame(now) {
  requestAnimationFrame(frame);
  if (saver && now - last < 30) return;   // skip this frame; the next drawn one takes the whole step
  const raw = now - last, dt = Math.min(0.05, raw / 1000); last = now; frames++;
  perf.frame(raw);

  if (!state.paused) {
    acc += dt * state.speed;
    let n = 0;
    while (acc >= TICK && n++ < (state.speed > 4 ? 8 : 4)) { world.step(); acc -= TICK; handleEvents(); }
    if (acc > TICK) acc = 0;
    checkMilestones(dt);
    if (!state.paused) { eruptions(dt * state.speed); sampleHistory(dt * state.speed); festivals(dt); turnMills(dt * state.speed); }
    turnLights(dt); updateMist(dt); lanterns(); shootingStars(dt); drawMap(dt); turnMap(); heartsFaceCamera(now / 1000); tickClocks(); twinkle(now / 1000); turnMaypoles(now / 1000); buzz(now / 1000); swaySwings(now / 1000); bonfireNight(dt, now / 1000); flapLaundry(now / 1000); birdhouseTick(now / 1000); if (hatTick % 2 === 0) chatBubbles(); if ((hatTick = (hatTick || 0) + 1) % 30 === 0) { wearHats(); tickClock(); } if (!state.paused) { balloonTick(dt); geeseTick(dt); whaleTick(dt * state.speed); boatTick(dt * state.speed); leavesTick(dt); leapTick(dt * state.speed); kiteTick(dt); syncHammocks(); swayHammocks(now / 1000); syncStorks(dt); storkTick(now / 1000); skimTick(); paperBoatTick(dt); syncHopscotch(dt); anglerTick(dt * state.speed); snowballTick(dt * state.speed); skateSounds(dt); skyLanternTick(dt * state.speed); gullTick(dt); weddings(dt * state.speed); wishes(dt * state.speed); owlHoots(dt); nestPeeps(dt); carols(dt); cicadas(dt); woodpecker(dt); swanTick(dt * state.speed); henTick(dt * state.speed); cowTick(dt * state.speed); horseTick(dt * state.speed); otterTick(dt * state.speed); dogTick(dt * state.speed); catTick(dt * state.speed); litterTick(dt * state.speed); batTick(dt); fallSpray(); fountainSpray(dt); dragonflyTick(dt); footprints(dt); } rainRings(dt); puddles(dt * state.speed);
    if (state.timeMode === 'auto') { const before = state.tod; state.tod = (state.tod + dt * state.speed / 300) % 1; if (state.tod < before) state.day++; }
    if (state.seasons) { // a year is six day-lengths: spring, summer, autumn, winter
      const season0 = Math.floor(state.year * 4);
      state.year = (state.year + dt * state.speed / (1800 * seasonLen)) % 1;
      if (Math.floor(state.year * 4) !== season0) seasonTurned(season0);
      state.weatherT -= dt * state.speed;
      if (state.weatherT <= 0) {
        const season = Math.floor(state.year * 4), r = Math.random(), on = world.raining || world.snowing;
        if (state.dust) { state.dust = false; state.weatherT = 80 + Math.random() * 120; }
        else if (on) { setRain(false); state.weatherT = 70 + Math.random() * 110; }
        else if (!calm && (state.dry || 0) > 0.3 && season !== 3 && r < 0.35) { state.dust = true; state.weatherT = 40 + Math.random() * 40; chronicle('A dust storm blew in'); }   // dry lands get dust instead of rain
        else {
          const wx = state.nextWx || pickWeather(season);   // what the forecast promised
          if (wx === 'snow') setRain(false, false, true); else if (wx === 'storm') setRain(true, true); else if (wx === 'rain') setRain(true);
          state.weatherT = (world.raining || world.snowing) ? 35 + Math.random() * 45 : 60 + Math.random() * 60;
        }
        state.nextWx = world.raining || world.snowing ? 'clear' : pickWeather(Math.floor(state.year * 4));
      }
    }
    if (state.storm && !calm && Math.random() < dt * 0.22) { const x = 2 + ri(W - 4), z = 2 + ri(D - 4); strike({ x, y: Math.max(world.groundY(x, z), Math.ceil(world.cs[x + z * W])), z }); }
    if (world.snowing) for (let k = 0; k < Math.ceil(2 * SF * SF); k++) fx.emit(Math.random() * W, H + 2, Math.random() * D, (Math.random() - 0.5) * 1.5, -3.5, (Math.random() - 0.5) * 1.5, 0xffffff, 9, 0.004);
    if (world.raining) for (let k = 0; k < Math.ceil((gfx.clouds ? 1.5 : 3) * SF * SF); k++) fx.emit(Math.random() * W, H + 2, Math.random() * D, 0, -22, 0, 0xbfe6f7, 1.3, 0.5);
  }
  if (state.timeMode !== 'auto') {
    const goal = { noon: 0.5, dusk: 0.765, night: 0.02 }[state.timeMode];
    let d = goal - state.tod; d -= Math.round(d);
    state.tod = (state.tod + d * Math.min(1, dt * 2.5) + 1) % 1;
  }

  if (gfx.level > 0) banners.wave(now / 1000);
  clouds.update(dt);
  lamps.update(dt);
  // smoke curls from a few roofs
  if (!state.paused && gfx.motes && Math.random() < 0.35) {
    const x = ri(W), z = ri(D), y = world.groundY(x, z) - 1;
    if (world.get(x, y, z) === 19 && world.get(x, y - 1, z) === 16) fx.emit(x + 0.5, y + 0.6, z + 0.5, 0.25 + Math.random() * 0.3, 0.9, (Math.random() - 0.5) * 0.3, 0xd9d6d0, 4, -0.012);
  }
  // petals and leaves drift down in the blossom and autumn biomes
  if (!state.paused && gfx.motes) for (let k = 0; k < 2; k++) {
    const x = ri(W), z = ri(D), bio = BIO[world.biome[x + z * W]];
    const pc = bio.petals;   // turning leaves are flakes of their own (leavesTick)
    if (!pc) continue;
    const y = world.groundY(x, z) - 1;
    if (world.get(x, y, z) !== 9) continue;
    fx.emit(x + Math.random(), y - 0.2, z + Math.random(), 0.5 + Math.random() * 0.6, -0.3, (Math.random() - 0.5) * 0.8, Math.random() < 0.5 || !bio.petals ? pc : bio.leaf[0], 4.5, 0.045);
  }

  toolAcc += dt; critterCd -= dt;
  if (toolAcc >= TICK) { toolAcc %= TICK; if (state.painting && !critters.possessed) useTool(false); }
  pourLevel = Math.max(0, pourLevel - dt * 6);
  if (pourLevel <= 0) sound.pour(0);
  for (let i = transients.length - 1; i >= 0; i--) if (transients[i](dt)) transients.splice(i, 1);

  readInput(); keyCamera(dt); cine.update(dt);
  if (state.auroraT > 0) state.auroraT -= dt;
  critters.tod = state.tod; critters.castles = state.castles || []; critters.puddles = puddleT > 0.25 ? puddleSpots : null; critters.benches = (state.decor || []).filter((d) => d[0] === 'bench' || d[0] === 'picnic' || d[0] === 'swing' || d[0] === 'fountain' || d[0] === 'garden').concat((state.picnics || []).map((p) => ['picnic', p[0], p[1], p[2], p[3]])).concat(critters.villages.filter((v) => v.shrine && !v.ruin).map((v) => ['shrine', v.shrine[0], v.shrine[1], v.shrine[2], Math.atan2(v.x - v.shrine[0], v.z - v.shrine[2])])); critters.festive = typeof state.festival === 'number'; critters.winter = world.winter = state.seasons && Math.floor(state.year * 4) === 3; if (!state.paused) critters.update(dt * Math.min(3, state.speed), input, night);
  fx.update(dt); skyFx.update(dt);
  remesh(gfx.level === 0 ? 3 : 6);
  water.update(world);
  updateSky();
  sound.ambient(night);
  sound.babble(state.paused ? 0 : (world.flow || 0) * 0.5 + (world.raining ? 0.035 : 0));
  scapeT -= dt;
  if (scapeT <= 0 && sound.ctx) { // what is around the point the camera looks at
    scapeT = 0.5;
    const cx = cam.tx + W / 2, cz = cam.tz + D / 2, r = Math.min(24, Math.max(8, cam.dist * 0.25)), near = Math.max(0, 1 - cam.dist / (220 * SF));
    let wet = 0, leaf = 0, hot = 0, hi = 0, n = 0;
    for (let k = 0; k < 40; k++) {
      const x = Math.floor(cx + (Math.random() - 0.5) * r * 2), z = Math.floor(cz + (Math.random() - 0.5) * r * 2);
      if (x < 0 || z < 0 || x >= W || z >= D) continue;
      n++; const c = x + z * W, g = world.groundY(x, z);
      if (world.cd[c] > 0.6) wet++;
      if (world.get(x, g - 1, z) === 9) leaf++;
      for (let y = g - 2; y <= g; y++) { const m = world.get(x, y, z); if (m === LAVA || m === FIRE || m === 24) { hot++; break; } }
      hi += Math.max(0, g - 16) / 14;
    }
    n = Math.max(1, n);
    const day = 1 - night, dawn = Math.max(0, 1 - Math.abs(state.tod - 0.27) / 0.08);
    sound.scape({
      wind: Math.min(1, 0.25 + hi / n + overcast * 0.5 + (state.storm ? 0.4 : 0) + (state.dustV || 0) * 0.8) * (0.5 + 0.5 * near),
      waves: Math.min(1, (wet / n) * 1.6) * near * (0.6 + 0.4 * (world.flow > 0.01 ? 1 : 0.5)),
      rain: world.raining ? (state.storm ? 1 : 0.6) : 0,
      fire: Math.min(1, (hot / n) * 6) * near,
      birds: world.raining || world.snowing ? 0 : Math.min(1, (leaf / n) * 5) * (day * 0.5 + dawn * 1.2) * near,
    });
  }
  glowT -= dt; if (glowT <= 0) { glowT = 0.4; trackGlow(); }
  ember.position.lerp(glowPos, Math.min(1, dt * 3));
  ember.intensity += (glowGoal * (50 + night * 90) * (0.9 + 0.1 * Math.sin(now * 0.011)) - ember.intensity) * Math.min(1, dt * 4);

  // camera
  const ride = critters.possessed;
  if (follow && (follow.dead || ride)) unfollow();
  if (ride) { camGoal.tx = ride.x - W / 2; camGoal.ty = ride.y + (ride.kind === 'villager' ? 1.0 : 0.5); camGoal.tz = ride.z - D / 2; }
  else if (follow) { camGoal.tx = follow.x - W / 2; camGoal.ty = follow.y + 0.5; camGoal.tz = follow.z - D / 2; }
  else if (!cine.shot) camGoal.ty = 10;
  const k = Math.min(1, dt * 9);
  if (critters.possessed || cine.on) camGoal.look = 0;
  for (const p of ['yaw', 'pitch', 'dist', 'tx', 'ty', 'tz', 'look']) cam[p] += (camGoal[p] - cam[p]) * k;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  state.shake = Math.max(0, state.shake - dt * 1.6);
  const shx = (Math.random() - 0.5) * state.shake * 2.5, shy = (Math.random() - 0.5) * state.shake * 2.5;
  if (state.fp && ride) {
    camera.position.set(cam.tx, cam.ty + 0.1, cam.tz);
    camera.lookAt(cam.tx - cp * sy, cam.ty + 0.1 - sp, cam.tz - cp * cy);
    ride.yaw = Math.atan2(-sy, -cy);
  } else {
    camera.position.set(cam.tx + cam.dist * cp * sy + shx, cam.ty + cam.dist * sp + shy, cam.tz + cam.dist * cp * cy);
    { const gx = Math.floor(camera.position.x + W / 2), gz = Math.floor(camera.position.z + D / 2);   // never sink into a hillside
      if (gx >= 0 && gz >= 0 && gx < W && gz < D) { const floor = Math.max(world.groundY(gx, gz), world.surfAt(gx + 0.5, gz + 0.5)) + 1.2; if (camera.position.y < floor) camera.position.y = floor; } }
    camera.lookAt(cam.tx + shx, cam.ty + shy + cam.dist * Math.tan(cam.look), cam.tz);
  }

  // brush preview
  const tool = toolById[state.tool];
  let show = false;
  if (state.pointerIn && !ride && !drag && tool.type !== 'look' && tool.type !== 'possess') {
    const hit = pick();
    if (hit) {
      const at = (tool.type === 'pour' || tool.type === 'build' || tool.type === 'water' || tool.type === 'critter') ? hit.p : (hit.c || hit.p);
      const r = tool.type === 'critter' || tool.type === 'hut' || tool.type === 'bolt' ? 0.8 : Math.max(0.6, state.size * 0.75);
      cursor.position.set(at.x + 0.5, at.y + 0.5, at.z + 0.5); cursor.scale.setScalar(r);
      cursor.material.color.set(tool.type === 'dig' || tool.type === 'lower' ? 0xff6a5a : tool.tab === 'powers' ? 0xffe98a : 0xffffff);
      show = true;
    }
  }
  if (selected && !ride) { // a ring of light on whoever is being inspected
    if (selected.dead) inspect(null);
    else { cursor.position.set(selected.x, selected.y + 0.4, selected.z); cursor.scale.setScalar(0.75); cursor.material.color.set(0xfff0b0); show = true; }
  }
  cursor.visible = show;

  // atmosphere + post
  U.uTime.value = now / 1000;
  sky.position.copy(camera.position);
  const gx = camera.position.x + W / 2, gz = camera.position.z + D / 2;
  const inWater = gx > 0 && gz > 0 && gx < W && gz < D && world.surfAt(gx, gz) > camera.position.y && world.bedAt(gx, gz) < camera.position.y + 0.3;
  U.uUnder.value += ((inWater ? 1 : 0) - U.uUnder.value) * Math.min(1, dt * 6);
  const un = U.uUnder.value;
  scene.fog.color.copy(cBot).lerp(cTmp.set(0x06313f).multiplyScalar(0.35 + 0.65 * (1 - night)), un);
  scene.fog.density = 0.0008 / SF + un * 0.05;
  state.dustV = (state.dustV || 0) + ((state.dust ? 1 : 0) - (state.dustV || 0)) * Math.min(1, dt * 0.4);
  if (state.dustV > 0.01) {   // a dust storm: the air turns ochre and sand streams past on the wind
    scene.fog.color.lerp(cTmp.set(0xd0a060).multiplyScalar(0.35 + 0.65 * (1 - night)), state.dustV * 0.7);
    scene.fog.density += state.dustV * 0.0075 / SF;
    if (!state.paused) for (let k = 0; k < Math.ceil(18 * state.dustV * SF); k++) fx.emit(-2 + Math.random() * W * 0.3, 1 + Math.random() * 18, Math.random() * D, 9 + Math.random() * 6, (Math.random() - 0.3) * 1.5, (Math.random() - 0.5) * 2, Math.random() < 0.5 ? 0xd8b070 : 0xb88a50, 6, 0.02);
  }
  state.flash = Math.max(0, state.flash - dt * 2.2);
  if (usePost) {
    sunDir.copy(sun.position).normalize();
    camera.getWorldDirection(fwd);
    const facing = Math.max(0, fwd.dot(sunDir));
    sunNdc.copy(camera.position).addScaledVector(sunDir, 300).project(camera);
    const g = post.grade.uniforms;
    g.uTime.value = U.uTime.value; g.uNight.value = night; g.uUnder.value = un; g.uFlash.value = state.flash;
    g.uSunPos.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
    g.uRays.value = gfx.rays ? (0.3 + facing * 0.9) * (1 - night * 0.7) * (fwd.dot(sunDir) > -0.2 ? 1 : 0) * (1 - un * 0.5) : 0;
    g.uRayCol.value.copy(sun.color);
    g.uTilt.value = gfx.tilt && !ride ? 1 : 0;
    post.bloom.strength = 0.4 + night * 0.35 + un * 0.2;
    post.composer.render();
  } else renderer.render(scene, camera);
  if (photoDue) takePhoto();
  if (thumbDue) { const done = thumbDue; thumbDue = null; done(makeThumb()); }

  statT += dt;
  if (statT > 0.5) {
    statT = 0; if (selected || selectedVillage >= 0 || selectedDog) syncCard(); banners.sync(); syncClocks(); syncStalls(); syncStreetLamps(); syncScarecrows(); syncXmas(); syncEaves(); syncFestBunting(); syncStatues(); syncShrines(); syncMaypoles(); syncHives(); syncLaundry(); syncSigns(); lightPumpkins(); lightStreetLamps();
    critters.villages.forEach((v, i) => { // hamlets grow into villages and villages into towns
      const pop = critters.population(i), tier = pop >= 20 && v.hall ? 3 : pop >= 15 ? 2 : pop >= 6 ? 1 : 0;
      if (v.tier === undefined) v.tier = tier;
      else if (tier > v.tier) { v.tier = tier; chronicle(`${v.name} grew into a ${TIERS[tier]}`); toast(`${v.name} is now a ${TIERS[tier]}`); }
      if (v.tier === 3 && !v.statue && !v.ruin) raiseStatue(v, i);
      // a village with nobody left is abandoned after a while and slowly falls to ruin; newcomers can resettle it
      if (pop === 0) {
        v.empty = (v.empty || 0) + 0.5;
        if (!v.ruin && v.hadPeople && v.empty > 90) { v.ruin = true; chronicle(`${v.name} was abandoned`); banners.sync(true); }
        if (v.ruin && rnd() < 0.3) for (let k = 0; k < 6; k++) {
          const x = Math.round(v.x + (rnd() - 0.5) * 16), z = Math.round(v.z + (rnd() - 0.5) * 16), y = world.groundY(x, z) - 1, m = world.get(x, y, z);
          if (m === 16 || m === 19) world.set(x, y, z, AIR);                                    // thatch rots and lanterns go out
          else if (m === 15 && rnd() < 0.25) world.set(x, y, z, rnd() < 0.5 ? AIR : STONE);    // walls crumble
          else if ((m === TURF || m === 26) && world.get(x, y + 1, z) === AIR && rnd() < 0.4) world.set(x, y + 1, z, TUFT, ri(256));   // grass takes back the paths
        }
      } else {
        v.empty = 0; v.hadPeople = true;
        if (v.ruin) { v.ruin = false; chronicle(`${v.name} was resettled`); banners.sync(true); }
      }
      if (v.tier >= 1 && !v.mill && rnd() < 0.12) { // a village with fields puts up a windmill
        for (let k = 0; k < 12 && !v.mill; k++) { const a = rnd() * 6.283, r = 6 + rnd() * 5, at = buildMill(Math.round(v.x + Math.cos(a) * r), Math.round(v.z + Math.sin(a) * r)); if (at) { v.mill = true; chronicle(`${v.name} built a windmill`); } }
      }
      const isWinter = state.seasons && Math.floor(state.year * 4) === 3;
      if (!isWinter && v.xmas) v.xmas = null;   // taken down when winter ends
      if (isWinter && !v.ruin && !v.xmas && rnd() < 0.3) {   // a village puts up a lit tree near its fire for the winter
        for (let k = 0; k < 30 && !v.xmas; k++) {
          const a = rnd() * 6.283, r = 2.5 + rnd() * 2, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z);
          if (!world.wet(x, y, z) && (m === 0 || m === TUFT || m === SNOW) && OPAQUE[world.get(x, y - 1, z)]) { v.xmas = [x, m === SNOW ? y + 0.15 : y, z]; if (booted) chronicle(`${v.name} put up a lit tree for the winter`); }
        }
      }
      const isSpring = state.seasons && Math.floor(state.year * 4) === 0;
      if (!isSpring && v.maypole) v.maypole = null;
      if (isSpring && !v.ruin && !v.maypole && rnd() < 0.3) {   // in spring a village raises a ribboned maypole near its fire
        for (let k = 0; k < 30 && !v.maypole; k++) {
          const a = rnd() * 6.283, r = 3 + rnd() * 2, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z);
          if (!world.wet(x, y, z) && (m === 0 || m === TUFT) && OPAQUE[world.get(x, y - 1, z)]) { v.maypole = [x, y, z]; if (booted) chronicle(`${v.name} raised a maypole for spring`); }
        }
      }
      if (!v.sign && !v.ruin && rnd() < 0.2) {   // a signpost at the edge of the village with its name
        for (let k = 0; k < 30 && !v.sign; k++) {
          const a = rnd() * 6.283, r = 7 + rnd() * 3, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z);
          if (x > 2 && z > 2 && x < W - 3 && z < D - 3 && !world.wet(x, y, z) && (m === 0 || m === TUFT || m === SNOW) && OPAQUE[world.get(x, y - 1, z)]) v.sign = [x, y, z, Math.atan2(x - v.x, z - v.z)];   // facing out, to greet travellers
        }
      }
      if (v.tier >= 1 && !v.laundry && rnd() < 0.12) {   // a washing line strung up between two posts near the huts
        for (let k = 0; k < 30 && !v.laundry; k++) {
          const a = rnd() * 6.283, r = 4 + rnd() * 4, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), dx = Math.abs(Math.cos(a)) > 0.7 ? 0 : 1, dz = 1 - dx;
          let ok = true; for (let t = -1; t <= 1 && ok; t++) { const cx = x + dx * t, cz = z + dz * t, gy = world.groundY(cx, cz), m = world.get(cx, gy, cz); if (gy !== y || world.wet(cx, gy, cz) || (m !== 0 && m !== TUFT && m !== SNOW) || world.get(cx, gy + 1, cz) !== 0) ok = false; }
          if (ok) v.laundry = [x, y, z, dx ? 0 : Math.PI / 2];
        }
      }
      if (v.tier >= 1 && !v.hive && rnd() < 0.12) {   // a village keeps bees in a straw skep at its edge
        for (let k = 0; k < 30 && !v.hive; k++) {
          const a = rnd() * 6.283, r = 6 + rnd() * 4, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z);
          if (x > 2 && z > 2 && x < W - 3 && z < D - 3 && !world.wet(x, y, z) && (m === 0 || m === TUFT) && OPAQUE[world.get(x, y - 1, z)]) v.hive = [x, y, z];
        }
      }
      if (v.tier >= 1 && !v.scarecrow && rnd() < 0.15) {   // a village with a field puts up a scarecrow beside it
        for (let k = 0; k < 40 && !v.scarecrow; k++) {
          const x = Math.round(v.x + (rnd() - 0.5) * 24), z = Math.round(v.z + (rnd() - 0.5) * 24), y = world.groundY(x, z);
          if (world.get(x, y - 1, z) !== 20) continue;   // find a crop cell, then stand on dry ground next to it
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const gx = x + dx, gz = z + dz, gy = world.groundY(gx, gz), m = world.get(gx, gy, gz), u = world.get(gx, gy - 1, gz); if (!v.scarecrow && !world.wet(gx, gy, gz) && (m === 0 || m === TUFT) && u !== 20 && OPAQUE[u]) v.scarecrow = [gx, gy, gz, rnd() * 6.283]; }
        }
      }
      if (v.tier >= 3 && !v.lamps && rnd() < 0.3) {   // a city lights its lanes: a ring of streetlamps round the fire
        const lamps = [];
        for (let k = 0; k < 60 && lamps.length < 7; k++) {
          const a = rnd() * 6.283, r = 6 + rnd() * 5, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z), m = world.get(x, y, z), under = world.get(x, y - 1, z);
          if (x < 2 || z < 2 || x > W - 3 || z > D - 3 || world.wet(x, y, z) || (m !== 0 && m !== TUFT && m !== SNOW) || (under !== TURF && under !== SOIL && under !== 26 && under !== SAND) || lamps.some((q) => Math.hypot(q[0] - x, q[2] - z) < 3.5)) continue;
          lamps.push([x, y, z]);
        }
        if (lamps.length >= 3) v.lamps = lamps;
      }
      if (v.tier >= 3 && !v.market && rnd() < 0.35) {   // a city sets up market stalls round its fire
        const spots = [];
        for (let k = 0; k < 40 && spots.length < 3; k++) {
          const a = rnd() * 6.283, r = 3 + rnd() * 3, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r), y = world.groundY(x, z);
          if (world.wet(x, y, z) || spots.some((q) => Math.hypot(q[0] - x, q[2] - z) < 2.5)) continue;
          let ok = true; for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const g = world.groundY(x + dx, z + dz), m = world.get(x + dx, g, z + dz); if (g > y || g < y - 1 || (m !== 0 && m !== TUFT && m !== SNOW)) ok = false; }   // level, or a step down under one corner
          if (ok) spots.push([x, y, z, Math.atan2(v.x - x, v.z - z)]);
        }
        if (spots.length >= 2) { v.market = spots; chronicle(`${v.name} opened a market`); }
      }
      if (v.tier >= 3 && !v.clock && (v.clockTries || 0) < 6 && rnd() < 0.15) {   // a city raises a clock tower near its hall
        v.clockTries = (v.clockTries || 0) + 1;
        for (let k = 0; k < 30 && !v.clock; k++) { const a = rnd() * 6.283, r = 4 + rnd() * 8, at = world.clocktower(Math.round(v.x + Math.cos(a) * r), Math.round(v.z + Math.sin(a) * r)); if (at) { v.clock = at; chronicle(`${v.name} raised a clock tower`); sound.boom(0.15, 0.8, 300); } }
      }
      if (v.tier >= 2 && !v.light && rnd() < 0.1) { // a town by the sea raises a lighthouse on its shore
        let lit = false;
        for (let k = 0; k < 120 && !lit; k++) {
          const a = rnd() * 6.283, r = 4 + rnd() * 16, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r);
          if (world.depthAt(x + 0.5, z + 0.5) > 0) continue;
          const coast = [[3.5, 0.5], [-2.5, 0.5], [0.5, 3.5], [0.5, -2.5]].some(([ox, oz]) => world.depthAt(x + ox, z + oz) > 1.2);
          if (coast && buildLight(x, z)) lit = true;
        }
        v.lightTries = (v.lightTries || 0) + 1;
        if (lit) { v.light = true; chronicle(`${v.name} lit a lighthouse`); } else if (v.lightTries >= 4) v.light = true;   // an inland town stops looking
      }
      if (i === 0) { snowmanTick(); pumpkinTick(); }
      if (v.tier >= 1 && !v.pier && rnd() < 0.1) { // a village by the water builds a pier to fish from
        v.pierTries = (v.pierTries || 0) + 1;
        for (let k = 0; k < 60 && !v.pier; k++) {
          const a = rnd() * 6.283, r = 3 + rnd() * 12, x = Math.round(v.x + Math.cos(a) * r), z = Math.round(v.z + Math.sin(a) * r);
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!v.pier && world.depthAt(x + dx * 2 + 0.5, z + dz * 2 + 0.5) > 1 && world.pier(x, z, dx, dz, 5 + ri(3)) >= 3) { v.pier = true; chronicle(`${v.name} built a pier`); }
        }
        if (!v.pier && v.pierTries >= 4) v.pier = 'none';   // an inland village stops looking
      }
      if (v.tier >= 1 && !v.road) { // a growing village lays a road to its nearest neighbour
        v.road = true; let best = null, bd = Math.max(W, D) * 0.9;
        critters.villages.forEach((o, j) => { const d = Math.hypot(o.x - v.x, o.z - v.z); if (j !== i && d < bd && !(o.roadTo === i)) { bd = d; best = j; } });
        if (best !== null) { const o = critters.villages[best]; v.roadTo = best; if (world.road(v.x, v.z, o.x, o.z) > 4) chronicle(`A road now joins ${v.name} and ${o.name}`); for (const at of world.lastBridges || []) addBridge(at); if ((world.lastBridges || []).length) chronicle(`${v.name} bridged the water on the road to ${o.name}`); }
      }
    });
    renderCensus();
    $('fps').textContent = `${Math.round(perf.fps)} frames per second · ${gfx.mode === 'auto' ? 'Auto: ' + LEVEL_NAMES[gfx.level] : gfx.mode === 'custom' ? 'Custom' : LEVEL_NAMES[gfx.level]} · ${Math.round(innerWidth * renderer.getPixelRatio())}×${Math.round(innerHeight * renderer.getPixelRatio())}`;
  }
  saveT += dt;
  if (saveT > 20) { saveT = 0; autosave(); }
}
addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
addEventListener('pagehide', autosave);

// ---------------------------------------------------------------- boot
setTab('earth'); setTool('sand'); setSize(2); setTimeMode('auto');
applyGfx(false);
setAnimalStyle(gfx.animals || 'low');
loadModels().then(() => {
  if (!hasDetailed()) $('gAnimals').closest('.row').style.display = 'none';   // lite build: no detailed set to switch to   // the Blender-made creature models unpack first, then the world starts
  if (!restore(ls.get(AUTO_KEY))) { newWorld('valley', TABLET ? 48 : W, TABLET ? 48 : D); showHelp(true); }   // a smaller first world on tablets
  resize();
  remesh(999);
  updateSky();
  banners.sync(true); booted = true;
  requestAnimationFrame(frame);
});

window.__brimful = { storkGroup, otters, horses, getHerd: () => herd, floatLantern, cows, anglers, litter, wishes, buildNests, setRain, puddleMesh, layPicnics, raiseStatue, cineSubject, buildSnowForts, buildCastles, rakeLeaves, weddings, swans, cygnets, swanTick, hens, dogs, chicks, cats, inspectDog, sproutShrooms, shroomMeshes, sound, THREE, camera, scene, world, critters, state, cam: camGoal, gfx, perf, WM, setTool, setTab, newWorld, pick, possess, release, inspect, inspectVillage, setLevel, strike, meteor, quake, U, types: WORLD_TYPES.map((t) => t[0]), TABLET, music, musicPlaying, buildMill, mills, migrate, snowmen, snowmanTick, addSnowman, pumpkins, pumpkinTick, geese: () => { gooseCd = 0; }, launchBalloon: () => { balloonCd = 0; }, whale: () => { whaleCd = 0; }, erupt: () => { ventT = 0; eruptCd = 0; }, buildLight, lights, bridges, cine, syncClocks, syncStalls, syncStreetLamps, syncScarecrows, syncXmas, syncMaypoles, syncHives, syncDecor, addPumpkin, syncLaundry, syncSigns, boats, boatScan: () => { boatScan = 0; }, leap: () => { leapCd = 0; }, kites, kite: () => { kiteCd = 0; }, snowball: () => { snowCd = 0; }, skyLanterns: () => { skyCd = 0; }, gulls: () => { gullCd = 0; }, fallen, get frames() { return frames; } };
