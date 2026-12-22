// The living things. Swimmers, walkers, hoppers, floaters, fliers — and villagers who fell trees and build huts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import animalsGlb from './animals.glb?inline';
import animalsLowGlb from './animals_low.glb?inline';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ICE, W, H, D, AIR, LAVA, STEAM, TUFT, WEED, FIRE, WOOD, LEAF, SEED, TURF, SOIL, THATCH, PLANK, CROP, DAM, OPAQUE, rnd, ri } from './world.js';
const DXS = [1, -1, 0, 0], DZS = [0, 0, 1, -1];

export const KINDS = {
  minnow: { name: 'minnow', cap: 70, hint: 'WASD swim · Space up · Shift down' },
  duck: { name: 'duck', cap: 30, hint: 'WASD paddle or waddle · Space hop' },
  frog: { name: 'frog', cap: 40, hint: 'WASD hop and swim · Space leap' },
  mossback: { name: 'mossback', cap: 45, hint: 'WASD walk · Space hop' },
  rabbit: { name: 'rabbit', cap: 45, hint: 'WASD hop · Space leap' },
  koi: { name: 'koi', cap: 16, hint: 'WASD swim · Space up · Shift down' },
  turtle: { name: 'turtle', cap: 20, hint: 'WASD paddle or plod · Space hop' },
  heron: { name: 'heron', cap: 10, hint: 'WASD wade · Space hop' },
  sheep: { name: 'sheep', cap: 30, hint: 'WASD walk · Space hop' },
  beaver: { name: 'beaver', cap: 14, hint: 'WASD swim or waddle · Space hop' },
  bear: { name: 'bear', cap: 6, hint: 'WASD lumber · Space rear up' },
  wolf: { name: 'wolf', cap: 12, hint: 'WASD lope · Space leap' },
  deer: { name: 'deer', cap: 25, hint: 'WASD walk · Space leap' },
  fox: { name: 'fox', cap: 12, hint: 'WASD run · Space leap' },
  camel: { name: 'camel', cap: 14, hint: 'WASD plod · Space hop' },
  goat: { name: 'goat', cap: 20, hint: 'WASD climb · Space leap' },
  penguin: { name: 'penguin', cap: 30, hint: 'WASD waddle or swim · Space hop' },
  flamingo: { name: 'flamingo', cap: 16, hint: 'WASD wade · Space hop' },
  squirrel: { name: 'squirrel', cap: 24, hint: 'WASD scamper · Space leap' },
  hedgehog: { name: 'hedgehog', cap: 16, hint: 'WASD trundle · Space hop' },
  seal: { name: 'seal', cap: 16, hint: 'WASD swim or flop · Space hop' },
  boar: { name: 'boar', cap: 14, hint: 'WASD trot · Space leap' },
  moose: { name: 'moose', cap: 8, hint: 'WASD stride · Space leap' },
  panda: { name: 'panda', cap: 10, hint: 'WASD amble · Space hop' },
  crocodile: { name: 'crocodile', cap: 10, hint: 'WASD swim or crawl · Space hop' },
  parrot: { name: 'parrot', cap: 24, hint: 'WASD fly · Space up · Shift down' },
  crab: { name: 'crab', cap: 25, hint: 'WASD scuttle · Space hop' },
  villager: { name: 'villager', cap: 60, hint: 'WASD walk · Space jump' },
  bee: { name: 'bee', cap: 40, hint: 'WASD fly · Space up · Shift down' },
  butterfly: { name: 'butterfly', cap: 45, hint: 'WASD fly · Space up · Shift down' },
  songbird: { name: 'songbird', cap: 30, hint: 'WASD fly · Space up · Shift down' },
  owl: { name: 'owl', cap: 12, hint: 'WASD fly · Space up · Shift down' },
  glimmer: { name: 'glimmer', cap: 50, hint: 'WASD fly · Space up · Shift down' },
};
export const KIND_IDS = Object.keys(KINDS);

const std = (color, o = {}) => new THREE.MeshLambertMaterial({ color, vertexColors: true, ...o });
const G = {
  body: new THREE.SphereGeometry(0.5, 10, 8),
  cone: new THREE.ConeGeometry(0.5, 1, 6),
  dome: new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  wing: new THREE.PlaneGeometry(1, 1),
  box: new THREE.BoxGeometry(1, 1, 1),
};
for (const g of Object.values(G)) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));   // stand-in parts are plain
const M = {
  fish: [std(0xc3ced2), std(0xa9b38a), std(0xd9b878), std(0xc99870)],
  fin: std(0xfff3dc), eye: std(0x1c1c22), white: std(0xfbf7ee), orange: std(0xf29a2e),
  shell: [std(0x7a9a4a), std(0x9a8250), std(0x6a8a6a)], skin: std(0xf2d9a8), bug: std(0x2b2a33),
  frog: [std(0x7a9a44), std(0x8a8a4a), std(0x5f8a52), std(0x9a7a4a)], belly: std(0xe9efc0),
  fur: [std(0xb9a284), std(0x9a9084), std(0xddd5c8), std(0x86705a)],
  duck: [std(0xf2eee4), std(0xa5865e), std(0xb4b2a8), std(0x8a7458)],
  bird: [std(0x8a6a4a), std(0x6a7f96), std(0x9a9a5a), std(0x5a5a62), std(0xb0563a)],
  tunic: [std(0xa8553e), std(0x4f7396), std(0x6a8a52), std(0xc49a4a), std(0x7a5a86), std(0xb9ae98)],
  face: [std(0xeec9a6), std(0xd6a67a), std(0xa8764e), std(0x7c563a)], hair: [std(0x3a2a22), std(0x7a5230), std(0xc9a85a), std(0x1c1c22), std(0x8a8884)],
  wing: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
  bfly: [0xf08a2a, 0x6aa8e8, 0xf2e06a, 0xf2f0e6, 0xd9603a].map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, vertexColors: true })),
  fox: std(0xe08a44), deer: [std(0xcaa274), std(0xb58a5e)], crab: [std(0xc9523a), std(0xd6814e), std(0x9a6a5a)], bee: std(0xf2c230), horn: std(0xe9dcc0),
  glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.8, 1.0) }),
};
export function setNightGlow(n) { for (const m of M.fish) m.emissive.copy(m.color).multiplyScalar(0.55 * n); }

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(240,255,170,1)'); gr.addColorStop(0.3, 'rgba(210,255,120,.45)'); gr.addColorStop(1, 'rgba(180,255,90,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
let glowTex = null;
const pickOf = (a) => a[ri(a.length)];

function part(geo, mat, sx, sy, sz, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; return m;
}
const eyes = (g, x, y, z, s = 0.08) => g.add(part(G.body, M.eye, s, s, s, x, y, z), part(G.body, M.eye, s, s, s, -x, y, z));

// ---- Blender-made models (tools/make_animals.py -> animals.glb, embedded in the bundle)
// two sets: smooth "detailed" ones and faceted "low poly" ones (Settings picks which)
const SETS = { detailed: {}, low: {} };
let MODELS = SETS.low;
export let animalStyle = 'low';
let modelsLoaded = false;
export const hasDetailed = () => Object.keys(SETS.detailed).length > 0;   // the lite build ships only the low-poly set
export function setAnimalStyle(s) { animalStyle = s === 'detailed' && (hasDetailed() || !modelsLoaded) ? 'detailed' : 'low'; MODELS = SETS[animalStyle]; }
function parseGlb(data, into) {
  return new Promise((ok) => {
    try {
      const bin = atob(data.split(',')[1]), buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new GLTFLoader().parse(buf.buffer, '', (g) => { for (const n of [...g.scene.children]) into[n.name] = compact(n); ok(true); }, () => ok(false));
    } catch { ok(false); }
  });
}
export function loadModels() {
  return Promise.all([parseGlb(animalsGlb, SETS.detailed), parseGlb(animalsLowGlb, SETS.low)]).then((r) => { modelsLoaded = true; if (!hasDetailed()) animalStyle = 'low'; MODELS = SETS[animalStyle]; return r[0] || r[1]; });
}
// Fold a model's static pieces together so a creature costs a few draw calls instead of a dozen:
// one mesh per tint slot, one vertex-coloured mesh for everything of fixed colour; hinged parts stay separate.
const MOVING = /^(tail|wing|ear|leg|arm)/;
const WHITE_C = new THREE.Color(1, 1, 1);
const fixedMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const boatMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
function compact(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = {}, out = new THREE.Group();
  out.name = root.name;
  const bake = (mesh, rel) => {
    const g = mesh.geometry.clone().applyMatrix4(rel);
    // the painted coat from Blender (shading and markings) rides along as vertex colour:
    // fixed-colour parts bake the material colour into it, tinted parts keep it to multiply the individual's tint
    const mn = mesh.material.name, slot = /^(tint|glow|wing)/.test(mn) ? mn : 'fixed';
    const src = g.attributes.color, c = slot === 'fixed' ? mesh.material.color : WHITE_C, n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r * (src ? src.getX(i) : 1); col[i * 3 + 1] = c.g * (src ? src.getY(i) : 1); col[i * 3 + 2] = c.b * (src ? src.getZ(i) : 1);
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return [slot, g];
  };
  for (const child of [...root.children]) {
    if (MOVING.test(child.name)) {
      // keep the hinge: a pivot group carrying the part's own merged geometry
      const pivot = new THREE.Group(); pivot.name = child.name; pivot.position.copy(child.position);
      child.updateMatrixWorld(true);
      const cinv = new THREE.Matrix4().copy(child.matrixWorld).invert(), parts = {};
      child.traverse((o) => { if (o.isMesh) { const [slot, g] = bake(o, new THREE.Matrix4().multiplyMatrices(cinv, o.matrixWorld)); (parts[slot] ||= []).push(g); } });
      for (const [slot, gs] of Object.entries(parts)) { const m = new THREE.Mesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], slot === 'fixed' ? fixedMat : new THREE.MeshBasicMaterial({ name: slot })); m.material.name = slot; pivot.add(m); }
      out.add(pivot);
    } else child.traverse((o) => { if (o.isMesh) { const [slot, g] = bake(o, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); (groups[slot] ||= []).push(g); } });
  }
  for (const [slot, gs] of Object.entries(groups)) { const m = new THREE.Mesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], slot === 'fixed' ? fixedMat : new THREE.MeshBasicMaterial({ name: slot })); m.material.name = slot; m.name = 'static-' + slot; out.add(m); }
  return out;
}
let critterShadows = true;
export function setCritterShadows(v) { critterShadows = v; }

const TINTS = {
  minnow: [M.fish], duck: [M.duck], frog: [M.frog], mossback: [M.shell], rabbit: [M.fur], deer: [M.deer], fox: [[M.fox]], crab: [M.crab],
  villager: [M.tunic, M.face, M.hair], butterfly: [M.bfly], songbird: [M.bird],
  wolf: [[std(0x9a9894), std(0x8a8680), std(0xb0aca4), std(0x6a6662)]], bear: [[std(0x7a5236), std(0x6a4630), std(0x8a6440)]], beaver: [[std(0x7a5232), std(0x6a462c)]],
  moose: [[std(0x5a4232), std(0x4a3628), std(0x6a4e3a)]], crocodile: [[std(0x5a6a3a), std(0x4a5a32), std(0x6a7442)]], parrot: [[std(0xe8402a), std(0x3ab84a), std(0x3a7ae8), std(0xf2c230)]],
  squirrel: [[std(0xb8602e), std(0x9a5a3a), std(0x8a8480)]], seal: [[std(0x8a8a90), std(0x6e6a66), std(0xa8a49c)]], boar: [[std(0x5a4636), std(0x6a5442), std(0x4a3a30)]],
  camel: [[std(0xd8b483), std(0xc9a070), std(0xe2c49a)]], goat: [[std(0xf2eee6), std(0x8a6a4a), std(0x4a4440), std(0xc8b49a)]],
  koi: [[std(0xf7f3ea), std(0xfbe8c8), std(0xf2ead8)]], turtle: [[std(0x7a8a4a), std(0x8a7a4e), std(0x5f7a5a)]], heron: [[std(0xdfe6ee), std(0xc2cedc)]], owl: [[std(0xa88a62), std(0xb9a27e), std(0xd6ccba)]],
};
const plain = {};   // one shared Lambert per exported material colour
const flatOf = new Map();   // low-poly style: each material's faceted twin, made once
function flat(m) {
  if (!m || m.flatShading || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) return m;
  let f = flatOf.get(m);
  if (!f) { f = m.clone(); f.flatShading = true; f.needsUpdate = true; flatOf.set(m, f); }
  return f;
}
function fromModel(kind) {
  const g = MODELS[kind].clone(true), u = g.userData, picks = (TINTS[kind] || []).map(pickOf);
  u.limbs = []; u.wings = []; u.ears = [];
  g.traverse((o) => {
    const n = o.name;
    if (n.startsWith('tail')) u.tail = o;
    else if (n.startsWith('wingL')) u.wings[0] = o; else if (n.startsWith('wingR')) u.wings[1] = o;
    else if (n.startsWith('ear')) u.ears.push(o);
    else if (n.startsWith('leg') || n.startsWith('arm')) u.limbs.push(o);
    if (!o.isMesh) return;
    const mn = o.material.name;
    o.castShadow = critterShadows && !FLY[kind];
    if (mn.startsWith('tint')) o.material = picks[mn === 'tint' ? 0 : mn === 'tint2' ? 1 : 2] || M.white;
    else if (mn === 'glow') { o.material = M.glow; o.castShadow = false; }
    else if (mn === 'wing') { o.material = M.wing; o.castShadow = false; }
    else o.material = fixedMat;
  });
  if (animalStyle === 'low') g.traverse((o) => { if (o.isMesh) o.material = flat(o.material); });
  if (!u.limbs.length) delete u.limbs; if (!u.ears.length) delete u.ears; if (u.wings.length < 2) delete u.wings;
  if (kind === 'glimmer') {
    glowTex ||= glowTexture();
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.scale.setScalar(2.2); g.add(sp); u.halo = sp;
  }
  return g;
}

function build(kind) {
  if (MODELS[kind]) return fromModel(kind);
  const g = new THREE.Group(), u = g.userData; // fallback: primitive stand-ins, facing +Z
  if (kind === 'minnow') {
    g.add(part(G.body, pickOf(M.fish), 0.34, 0.42, 0.95));
    const tail = new THREE.Group(); tail.position.z = -0.42;
    const t = part(G.cone, M.fin, 0.08, 0.36, 0.5, 0, 0, -0.14); t.rotation.x = Math.PI / 2; tail.add(t);
    g.add(tail); u.tail = tail; eyes(g, 0.13, 0.06, 0.3);
    const fin = part(G.cone, M.fin, 0.05, 0.22, 0.3, 0, 0.22, -0.02); fin.rotation.x = -0.5; g.add(fin);
  } else if (kind === 'mossback') {
    g.add(part(G.dome, pickOf(M.shell), 0.8, 0.95, 0.95, 0, 0.05, -0.05), part(G.body, M.skin, 0.36, 0.3, 0.36, 0, 0.17, 0.42), part(G.body, M.skin, 0.62, 0.14, 0.8, 0, 0.07, 0));
    eyes(g, 0.1, 0.24, 0.57);
  } else if (kind === 'frog') {
    const m = pickOf(M.frog);
    g.add(part(G.body, m, 0.5, 0.34, 0.6, 0, 0.17, 0), part(G.body, M.belly, 0.42, 0.2, 0.5, 0, 0.1, 0.04));
    g.add(part(G.body, m, 0.16, 0.16, 0.16, 0.14, 0.34, 0.2), part(G.body, m, 0.16, 0.16, 0.16, -0.14, 0.34, 0.2));
    eyes(g, 0.16, 0.37, 0.25, 0.07);
    g.add(part(G.body, m, 0.2, 0.16, 0.34, 0.27, 0.08, -0.18), part(G.body, m, 0.2, 0.16, 0.34, -0.27, 0.08, -0.18));
  } else if (kind === 'rabbit') {
    const m = pickOf(M.fur);
    g.add(part(G.body, m, 0.46, 0.44, 0.66, 0, 0.26, -0.04), part(G.body, m, 0.34, 0.34, 0.36, 0, 0.5, 0.28));
    const e1 = part(G.body, m, 0.09, 0.4, 0.13, 0.09, 0.82, 0.22), e2 = part(G.body, m, 0.09, 0.4, 0.13, -0.09, 0.82, 0.22);
    e1.rotation.x = e2.rotation.x = -0.25; g.add(e1, e2); u.ears = [e1, e2];
    g.add(part(G.body, M.white, 0.17, 0.17, 0.17, 0, 0.3, -0.38)); eyes(g, 0.14, 0.55, 0.38, 0.06);
  } else if (kind === 'duck') {
    const m = pickOf(M.duck);
    g.add(part(G.body, m, 0.5, 0.4, 0.74, 0, 0.22, 0), part(G.body, m, 0.3, 0.3, 0.3, 0, 0.56, 0.3));
    const beak = part(G.cone, M.orange, 0.15, 0.2, 0.08, 0, 0.53, 0.5); beak.rotation.x = Math.PI / 2; g.add(beak);
    const tail = part(G.cone, m, 0.2, 0.26, 0.12, 0, 0.36, -0.4); tail.rotation.x = -1.0; g.add(tail);
    eyes(g, 0.12, 0.62, 0.4, 0.05);
  } else if (kind === 'fox') {
    g.add(part(G.body, M.fox, 0.36, 0.34, 0.8, 0, 0.36, 0), part(G.body, M.fox, 0.3, 0.28, 0.34, 0, 0.5, 0.42), part(G.cone, M.white, 0.13, 0.2, 0.13, 0, 0.44, 0.62));
    g.children[2].rotation.x = Math.PI / 2;
    const e1 = part(G.cone, M.fox, 0.1, 0.18, 0.1, 0.09, 0.7, 0.4), e2 = part(G.cone, M.fox, 0.1, 0.18, 0.1, -0.09, 0.7, 0.4); g.add(e1, e2);
    const tail = part(G.body, M.fox, 0.2, 0.2, 0.5, 0, 0.42, -0.56), tip = part(G.body, M.white, 0.16, 0.16, 0.2, 0, 0.44, -0.8); g.add(tail, tip);
    const L = [[0.12, 0.3], [-0.12, 0.3], [0.12, -0.26], [-0.12, -0.26]].map(([x, z]) => part(G.box, M.bug, 0.09, 0.3, 0.09, x, 0.14, z)); g.add(...L); u.limbs = L; eyes(g, 0.09, 0.56, 0.56, 0.045);
  } else if (kind === 'deer') {
    const m = pickOf(M.deer);
    g.add(part(G.body, m, 0.42, 0.44, 0.9, 0, 0.72, 0), part(G.box, m, 0.16, 0.5, 0.16, 0, 1.0, 0.36), part(G.body, m, 0.24, 0.24, 0.36, 0, 1.28, 0.46), part(G.body, M.white, 0.16, 0.16, 0.14, 0, 0.78, -0.46));
    g.add(part(G.cone, M.horn, 0.05, 0.3, 0.05, 0.1, 1.5, 0.4), part(G.cone, M.horn, 0.05, 0.3, 0.05, -0.1, 1.5, 0.4));
    const L = [[0.13, 0.3], [-0.13, 0.3], [0.13, -0.3], [-0.13, -0.3]].map(([x, z]) => part(G.box, m, 0.09, 0.56, 0.09, x, 0.28, z)); g.add(...L); u.limbs = L; eyes(g, 0.1, 1.32, 0.56, 0.045);
  } else if (kind === 'crab') {
    const m = pickOf(M.crab);
    g.add(part(G.body, m, 0.6, 0.26, 0.44, 0, 0.16, 0), part(G.body, m, 0.2, 0.16, 0.2, 0.36, 0.2, 0.22), part(G.body, m, 0.2, 0.16, 0.2, -0.36, 0.2, 0.22));
    for (const s of [1, -1]) for (const z of [-0.12, 0.04]) g.add(part(G.box, m, 0.22, 0.05, 0.05, s * 0.36, 0.08, z));
    g.add(part(G.box, m, 0.03, 0.14, 0.03, 0.1, 0.34, 0.14), part(G.box, m, 0.03, 0.14, 0.03, -0.1, 0.34, 0.14)); eyes(g, 0.1, 0.43, 0.14, 0.05);
  } else if (kind === 'bee') {
    g.add(part(G.body, M.bee, 0.2, 0.2, 0.3), part(G.body, M.bug, 0.21, 0.21, 0.1, 0, 0, -0.02), part(G.body, M.bug, 0.14, 0.14, 0.14, 0, 0, 0.17));
    const wl = new THREE.Group(), wr = new THREE.Group();
    const a = part(G.wing, M.wing, 0.26, 0.16, 1, 0.13, 0.1, 0), b = part(G.wing, M.wing, 0.26, 0.16, 1, -0.13, 0.1, 0);
    a.rotation.x = b.rotation.x = -Math.PI / 2; a.castShadow = b.castShadow = false; wl.add(a); wr.add(b); g.add(wl, wr); u.wings = [wl, wr];
  } else if (kind === 'villager') {
    const tunic = pickOf(M.tunic), face = pickOf(M.face);
    g.add(part(G.box, tunic, 0.42, 0.5, 0.28, 0, 0.6, 0), part(G.body, face, 0.36, 0.36, 0.36, 0, 1.03, 0), part(G.dome, pickOf(M.hair), 0.4, 0.34, 0.4, 0, 1.06, -0.02));
    const l1 = part(G.box, M.bug, 0.14, 0.36, 0.16, 0.11, 0.18, 0), l2 = part(G.box, M.bug, 0.14, 0.36, 0.16, -0.11, 0.18, 0);
    const a1 = part(G.box, face, 0.1, 0.36, 0.12, 0.27, 0.62, 0), a2 = part(G.box, face, 0.1, 0.36, 0.12, -0.27, 0.62, 0);
    g.add(l1, l2, a1, a2); u.limbs = [l1, l2, a1, a2]; eyes(g, 0.08, 1.05, 0.17, 0.045);
  } else if (kind === 'butterfly') {
    g.add(part(G.body, M.bug, 0.07, 0.07, 0.32));
    const m = pickOf(M.bfly), wl = new THREE.Group(), wr = new THREE.Group();
    const a = part(G.wing, m, 0.42, 0.5, 1, 0.21, 0, 0), b = part(G.wing, m, 0.42, 0.5, 1, -0.21, 0, 0);
    a.rotation.x = b.rotation.x = -Math.PI / 2; a.castShadow = b.castShadow = false; wl.add(a); wr.add(b); g.add(wl, wr); u.wings = [wl, wr];
  } else if (kind === 'songbird') {
    const m = pickOf(M.bird);
    g.add(part(G.body, m, 0.3, 0.3, 0.46, 0, 0.16, 0), part(G.body, m, 0.24, 0.24, 0.24, 0, 0.32, 0.18), part(G.body, M.belly, 0.24, 0.2, 0.34, 0, 0.1, 0.04));
    const beak = part(G.cone, M.orange, 0.07, 0.14, 0.07, 0, 0.31, 0.34); beak.rotation.x = Math.PI / 2; g.add(beak);
    const tail = part(G.box, m, 0.16, 0.03, 0.3, 0, 0.16, -0.34); g.add(tail); eyes(g, 0.09, 0.36, 0.26, 0.04);
    const wl = new THREE.Group(), wr = new THREE.Group(); wl.position.set(0.13, 0.22, 0); wr.position.set(-0.13, 0.22, 0);
    wl.add(part(G.box, m, 0.36, 0.03, 0.26, 0.18, 0, 0)); wr.add(part(G.box, m, 0.36, 0.03, 0.26, -0.18, 0, 0)); g.add(wl, wr); u.wings = [wl, wr];
  } else {
    g.add(part(G.body, M.bug, 0.16, 0.16, 0.26));
    const lamp = part(G.body, M.glow, 0.17, 0.17, 0.2, 0, 0, -0.17); lamp.castShadow = false; g.add(lamp);
    const wl = new THREE.Group(), wr = new THREE.Group();
    const a = part(G.wing, M.wing, 0.34, 0.2, 1, 0.17, 0.1, 0), b = part(G.wing, M.wing, 0.34, 0.2, 1, -0.17, 0.1, 0);
    a.rotation.x = b.rotation.x = -Math.PI / 2; a.castShadow = b.castShadow = false; wl.add(a); wr.add(b); g.add(wl, wr); u.wings = [wl, wr];
    glowTex ||= glowTexture();
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.scale.setScalar(2.2); g.add(sp); u.halo = sp;
  }
  return g;
}

const lerpAngle = (a, b, t) => { let d = (b - a) % 6.2832; if (d > 3.1416) d -= 6.2832; else if (d < -3.1416) d += 6.2832; return a + d * t; };
const FLY = { glimmer: 1, butterfly: 1, songbird: 1, bee: 1, owl: 1, parrot: 1 };
const SWIM = { minnow: 1, koi: 1 };
export const BEH = { camel: 'sheep', goat: 'deer', penguin: 'duck', flamingo: 'heron', squirrel: 'rabbit', hedgehog: 'mossback', seal: 'turtle', boar: 'sheep', moose: 'deer', panda: 'mossback', crocodile: 'turtle', parrot: 'songbird' };   // newer animals borrow an older one's habits
const GRAZE = { mossback: 1, rabbit: 1, deer: 1, sheep: 1 };

const NAME_A = ['Al', 'Bri', 'Cor', 'Del', 'El', 'Fen', 'Gar', 'Hal', 'Is', 'Jor', 'Kes', 'Lin', 'Mar', 'Nel', 'Or', 'Per', 'Ros', 'Sil', 'Tam', 'Wil'];
const NAME_B = ['a', 'an', 'da', 'den', 'en', 'eth', 'ia', 'in', 'is', 'la', 'ley', 'lo', 'mund', 'na', 'ra', 'ric', 'sa', 'ton', 'wyn', 'y'];
const TOWN_A = ['Ash', 'Brook', 'Elm', 'Fern', 'Holly', 'Mill', 'Oak', 'Thorn', 'Willow', 'Stone', 'Clay', 'Marsh', 'Pine', 'Red', 'Wind', 'Hazel', 'Bram', 'Lark', 'Moss', 'Sedge'];
const TOWN_B = ['ford', 'ham', 'by', 'wick', 'stead', 'field', 'ton', 'dale', 'mere', 'well', 'bury', 'combe', 'hollow', 'gate', 'stow'];
const COLOURS = [0xc8553a, 0x3f7fb0, 0x5a9a4a, 0xd9a53a, 0x8a5aa8, 0x2a9a9a, 0xd06a90, 0x6a6a7a];
export const townName = () => TOWN_A[ri(TOWN_A.length)] + TOWN_B[ri(TOWN_B.length)];
const personName = () => NAME_A[ri(NAME_A.length)] + NAME_B[ri(NAME_B.length)];

// a few words on what a creature is up to, for the inspect card
export function describe(c, world, night) {
  const wet = world.surfAt(c.x, c.z) > c.y - 0.1 && world.depthAt(c.x, c.z) > 0.3, k = BEH[c.kind] || c.kind;
  if (c.flee > 0) return 'Running from a fox';
  if (c.rest > 0) return night > 0.6 || k === 'owl' ? 'Asleep on a perch' : 'Resting';
  if (k === 'minnow' || k === 'koi') return c.dry > 0.3 ? 'Stranded, gasping' : c.food < 4 ? 'Looking for waterweed' : 'Swimming with the school';
  if (k === 'villager') {
    if (wet) return 'Out in the boat' + ((c.meal || 0) < 2 ? ', fishing' : '');
    if (c.chat && !c.chat.o.dead) return c.chat.love ? 'Celebrating their wedding' : 'Chatting with ' + (c.chat.o.name || 'a neighbour');
    if (c.circle && describe.ctx?.winter) return 'Singing carols by the fire';
    if (c.circle && c.storyteller) return 'Telling a story by the fire';
    if (c.circle) return c.vid != null && describe.ctx?.bonfires?.[describe.ctx.villages?.[c.vid]?.name] ? 'Round the bonfire' : 'Gathered round the fire';
    if (c.angle?.on && !c.walk && Math.hypot(c.x - c.angle.x, c.z - c.angle.z) < 0.8) return (c.angle.ice ? 'Fishing through the ice' : 'Fishing from the bank') + (c.angle.got ? ' (caught ' + c.angle.got + ')' : '');
    if (c.atMarket) return 'At the market';
    if (c.playing) return c.playing === 'fly' ? 'Chasing a butterfly' : c.playing === 'sand' ? (c.sand?.snow ? 'Building a snow fort' : 'Building a sandcastle') : c.playing === 'leaves' ? 'Jumping in the leaves' : c.playing === 'puddle' ? 'Splashing in the puddles' : c.playing === 'angel' ? 'Making a snow angel' : c.playing === 'ducks' ? 'Feeding the ducks' : c.playing === 'skim' ? 'Skipping stones' : c.playing === 'paper' ? 'Sailing paper boats' : c.playing === 'hop' ? 'Playing hopscotch' : c.playing === 'sled' ? (c.sledding ? 'Sledging downhill' : 'Pulling the sled uphill') : 'Playing tag';
    if (c.stargazing) return 'Lying out under the stars';
    if (c.lounge) return 'Dozing in the hammock';
    if (c.sitting) return c.bench?.key.startsWith('picnic') ? 'Having a picnic' : c.bench?.key.startsWith('swing') ? 'On the swing' : c.bench?.key.startsWith('fountain') ? 'Sitting by the fountain' : c.bench?.key.startsWith('garden') ? 'Tending the vegetables' : c.bench?.key.startsWith('shrine') ? 'Paying respects at the shrine' : 'Resting on a bench';
    if (night > 0.7) return 'Home for the night';
    if (c.job) return 'Off to fell a tree';
    if (c.food >= 3) return 'Looking for a place to build';
    return (c.meal || 0) < 2 ? 'Tending the fields' : 'Out for a walk';
  }
  if (k === 'fox') return c.eatCd <= 0 ? 'Hunting' : 'Prowling, well fed';
  if (k === 'heron') return c.eatCd <= 0 ? 'Stalking fish' : 'Wading';
  if (k === 'villager' && c.trip != null && c.vid !== undefined) return 'Off to trade';
  if (c.onIce) return c.kind === 'villager' ? 'Skating on the ice' : 'Sliding about on the ice';
  if (k === 'bee') return 'Visiting flowers';
  if (k === 'butterfly' || k === 'glimmer' || k === 'songbird' || k === 'owl') return 'On the wing';
  if (wet) return k === 'duck' || k === 'turtle' ? (c.food < 4 ? 'Dabbling for weed' : 'Paddling') : 'Swimming';
  if (night > 0.7 && !c.walk) return 'Settled for the night';
  if (k === 'mossback' || k === 'rabbit' || k === 'deer' || k === 'sheep') return c.food < 5 ? 'Grazing' : 'Well fed, wandering';
  return c.walk ? 'Wandering' : 'Standing still';
}

export class Critters {
  constructor(world, scene, fx) {
    this.world = world; this.scene = scene; this.fx = fx;
    this.list = []; this.counts = {}; for (const k of KIND_IDS) this.counts[k] = 0;
    this.possessed = null; this.onEvent = () => {};
    this.villages = [];   // { name, x, z, colour }: villagers belong to one by index
  }

  found(x, z, name) {
    const used = new Set(this.villages.map((v) => v.name));
    let n = name || townName(); for (let k = 0; k < 8 && used.has(n); k++) n = townName();
    this.villages.push({ name: n, x: Math.round(x), z: Math.round(z), colour: COLOURS[this.villages.length % COLOURS.length] });
    this.onEvent('founded', this.villages[this.villages.length - 1]);
    return this.villages.length - 1;
  }
  // the village a new settler near (x, z) belongs to; settlers far from every village found their own
  villageAt(x, z) {
    let best = -1, bd = 22;
    this.villages.forEach((v, i) => { const d = Math.hypot(v.x - x, v.z - z); if (d < bd) { bd = d; best = i; } });
    return best >= 0 ? best : this.found(x, z);
  }
  restyle() { // swap every creature's model for the current style, keeping where it is and what it is doing
    for (const c of this.list) {
      if (c.dead) continue;
      const old = c.mesh, m = build(c.kind);
      m.position.copy(old.position); m.rotation.copy(old.rotation); m.scale.copy(old.scale);
      this.scene.remove(old); this.scene.add(m); c.mesh = m; c.lantern = null;
    }
  }
  // villagers become known for what they do most
  skill(c, k, n = 1) { (c.skills ||= {})[k] = +((c.skills[k] || 0) + n).toFixed(2); }
  craftOf(c) { let best = null, n = 2; for (const [k, v] of Object.entries(c.skills || {})) if (v > n) { n = v; best = k; } return best; }
  population(i) { let n = 0; for (const c of this.list) if (c.kind === 'villager' && !c.dead && c.vid === i) n++; return n; }

  birth(kind, x, y, z, mom) { const k = this.spawn(kind, x, y, z); if (k) { k.young = true; k.mom = mom; } return k; }   // a newborn: starts small and grows up
  spawn(kind, x, y, z, quiet) {
    if (this.counts[kind] >= KINDS[kind].cap) return null;
    const c = {
      kind, x, y, z, vx: 0, vy: 0, vz: 0, yaw: rnd() * 6.28, food: kind === 'beaver' ? 4 : 0, age: quiet ? rnd() * 40 : 0, dry: 0, t: rnd() * 10,
      tx: x, ty: y, tz: z, retarget: 0, ground: false, eatCd: 1 + rnd() * 3, hopCd: 0, walk: false, heading: rnd() * 6.28, rest: 0,
      hx: x, hz: z, mesh: build(kind), dead: false, size: quiet ? 1 : 0.2, name: kind === 'villager' ? personName() : '',
    };
    c.mesh.position.set(x, y, z);
    this.scene.add(c.mesh); this.list.push(c); this.counts[kind]++;
    return c;
  }

  remove(c, puff) {
    if (c.dead) return;
    c.dead = true; this.counts[c.kind]--;
    this.scene.remove(c.mesh);
    if (puff) this.fx.burst(c.x, c.y + 0.2, c.z, 10, puff, 2.5);
    if (puff && c.kind === 'villager') this.onEvent('died', c);
    if (this.possessed === c) { this.possessed = null; this.onEvent('lost', c); }
  }

  clear() { for (const c of this.list) this.scene.remove(c.mesh); this.list = []; this.villages = []; for (const k of KIND_IDS) this.counts[k] = 0; this.possessed = null; }

  serialize() { return this.list.filter((c) => !c.dead).map((c) => [c.kind, +c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1), c.food, +c.hx.toFixed(0), +c.hz.toFixed(0), c.meal || 0, c.name, c.vid ?? -1, c.skills || 0, c.young ? Math.round(c.age) + 1 : 0, c.spouse || 0, c.parents || 0]); }
  deserialize(arr) {
    this.clear();
    const OLD = ['minnow', 'duck', 'frog', 'mossback', 'rabbit', 'villager', 'butterfly', 'songbird', 'glimmer'];
    for (const a of arr || []) {
      const k = typeof a[0] === 'number' ? OLD[a[0]] : a[0]; if (!KINDS[k]) continue;
      const c = this.spawn(k, a[1], a[2], a[3], true);
      if (c) { c.food = a[4] || 0; if (a.length > 5) { c.hx = a[5]; c.hz = a[6]; c.meal = a[7] || 0; if (a[8]) c.name = a[8]; if (a[9] >= 0) c.vid = a[9]; if (a[10]) c.skills = a[10]; if (a[11]) { c.young = true; c.age = a[11] - 1; c.size = Math.min(1, 0.5 + c.age / 180); } if (a[12]) c.spouse = a[12]; if (a[13]) c.parents = a[13]; } }
    }
  }

  // nearest creature to a ray (grid space)
  pick(o, d) {
    let best = null, bt = 1e9;
    for (const c of this.list) {
      const px = c.x - o.x, py = c.y + 0.3 - o.y, pz = c.z - o.z;
      const t = px * d.x + py * d.y + pz * d.z; if (t < 0) continue;
      const dist = Math.hypot(px - d.x * t, py - d.y * t, pz - d.z * t);
      if (dist < 1.8 && t + dist * 6 < bt) { bt = t + dist * 6; best = c; }
    }
    return best;
  }

  // everything within r of a point dies (meteors, lightning)
  blast(x, y, z, r, color) { for (const c of this.list) if (!c.dead && Math.hypot(c.x - x, c.y - y, c.z - z) < r) this.remove(c, color); }

  update(dt, input, night) {
    const w = this.world; this.night = night;
    this.censusT = (this.censusT || 0) - dt;
    if (this.censusT <= 0) { this.censusT = 6; this.roofs = w.count(19); }   // lanterns = roofed buildings: villages only grow as fast as they build
    for (const c of this.list) {
      if (c.dead) continue;
      c.age += dt; c.t += dt; c.eatCd -= dt; c.hopCd -= dt;
      const full = c.young ? Math.min(1, 0.5 + c.age / 180) : 1; if (c.young && full >= 1) c.young = false;
      if (c.size < full) c.size = Math.min(full, c.size + dt * 0.25);
      const ctl = this.possessed === c ? input : null;
      const cx = Math.floor(c.x), cy = Math.floor(c.y + 0.2), cz = Math.floor(c.z);
      const here = w.get(cx, cy, cz);
      if (here === LAVA || here === FIRE) { this.remove(c, 0xff9a3a); continue; }
      if (SWIM[c.kind]) this.minnow(c, dt, ctl, here, cx, cy, cz);
      else if (FLY[c.kind]) this.flier(c, dt, ctl, night);
      else this.lander(c, dt, ctl, here, cx, cy, cz, night);
      if (c.dead) continue;
      this.pose(c, night);
    }
    if (this.list.some((c) => c.dead)) this.list = this.list.filter((c) => !c.dead);
  }

  pose(c, night) {
    const m = c.mesh, u = m.userData, sp = Math.hypot(c.vx, c.vz);
    if (c.sitting && c.swingPos && c.bench?.key.startsWith('swing')) m.position.set(c.swingPos[0], c.swingPos[1], c.swingPos[2]);   // riding the swing seat
    else m.position.set(c.x, c.y - (c.sitting ? (c.bench?.key.startsWith('picnic') ? 0.45 : c.bench?.key.startsWith('swing') ? -0.1 : 0.22) : 0), c.z);   // sitting down on a bench
    if (c.stargazing || c.angel) m.position.y = c.y + 0.14;   // flat on their back, looking up
    if (c.lounge) m.position.y = c.lounge + Math.sin(c.t * 1.3) * 0.03;
    if (c.kind === 'villager') { // afloat: a boat appears under them
      const sf = this.world.surfAt(c.x, c.z), afloat = sf > 0 && c.y < sf + 0.15 && c.y > sf - 0.5 && this.world.depthAt(c.x, c.z) > 0.45;
      if (afloat && !u.boat && MODELS.boat) { u.boat = MODELS.boat.clone(true); u.boat.traverse((o) => { if (o.isMesh) { o.material = boatMat; o.castShadow = false; } }); u.boat.position.y = -0.1; u.boat.scale.setScalar(1.3); m.add(u.boat); }
      if (u.boat) u.boat.visible = afloat;
      if (afloat) m.position.y = c.y + 0.24 + Math.sin(c.t * 2) * 0.02;   // sit up in the boat, bobbing a little
    }
    m.scale.setScalar(c.size);
    if (SWIM[c.kind]) {
      if (c.leap > 0) { const f = 1 - c.leap / 0.75; m.position.y = c.y + Math.sin(f * Math.PI) * 0.9; m.rotation.set(-Math.cos(f * Math.PI) * 1.0, c.yaw, 0, 'YXZ'); u.tail.rotation.y = Math.sin(c.t * 22) * 0.4; return; }
      m.rotation.set(-Math.atan2(c.vy, Math.max(0.6, sp)) * 0.6, c.yaw, c.dry > 0.3 ? Math.PI / 2 : 0, 'YXZ');
      u.tail.rotation.y = Math.sin(c.t * (6 + sp * 4)) * 0.5;
    } else if (FLY[c.kind]) {
      m.rotation.set(0, c.yaw, 0);
      const resting = c.rest > 0;
      const f = c.kind === 'glimmer' || c.kind === 'bee' ? (resting ? 0.2 : Math.sin(c.t * 60) * 0.7) : c.kind === 'butterfly' ? (resting ? 1.1 + Math.sin(c.t * 2) * 0.15 : Math.sin(c.t * 16) * 1.1) : (resting ? -1.2 : Math.sin(c.t * 22) * 0.9);
      u.wings[0].rotation.z = f; u.wings[1].rotation.z = -f;
      if (u.halo) u.halo.material.opacity = (0.12 + night * 0.88) * (0.65 + 0.35 * Math.sin(c.t * 2.3));
    } else {
      const air = c.ground ? 0 : Math.max(-0.5, Math.min(0.5, c.vy * 0.06));
      m.rotation.set(c.kind === 'villager' ? (c.stargazing || c.angel || c.lounge ? -1.45 : 0) : -air, c.yaw + (c.kind === 'crab' ? 1.5708 : 0), Math.sin(c.t * 9) * 0.05 * Math.min(1, sp), 'YXZ');
      if (u.limbs) { const s = Math.sin(c.t * 10) * Math.min(1, sp) * 0.7; u.limbs[0].rotation.x = s; u.limbs[1].rotation.x = -s; if (u.limbs[3]) { u.limbs[2].rotation.x = -s; u.limbs[3].rotation.x = s; } }
      if (u.ears) { u.ears[0].rotation.x = u.ears[1].rotation.x = -0.12 - air + Math.sin(c.t * 1.3) * 0.05; }
    }
  }

  canSwim(fx, fy, fz) {
    const w = this.world; if (fx < 0.3 || fz < 0.3 || fx > W - 0.3 || fz > D - 0.3) return false;
    const s = w.surfAt(fx, fz);
    return s > 0 && w.depthAt(fx, fz) > 0.55 && fy > w.bedAt(fx, fz) + 0.12 && fy < s - 0.14;
  }

  minnow(c, dt, ctl, here, cx, cy, cz) {
    const w = this.world;
    if (here === STEAM) { this.remove(c, 0xffffff); return; }
    const surf = w.surfAt(c.x, c.z), bed = w.bedAt(c.x, c.z);
    if (surf > 0 && surf - bed > 0.45 && c.y < surf + 0.1 && !w.solid(cx, cy, cz)) {
      c.dry = 0;
      let dx = 0, dy = 0, dz = 0, sp = c.kind === 'koi' ? 1.7 : 2.6;
      if (ctl) { dx = ctl.x; dz = ctl.z; dy = ctl.up; sp = 4.5; }
      else {
        c.retarget -= dt;
        const tdx = c.tx - c.x, tdy = c.ty - c.y, tdz = c.tz - c.z, dist = Math.hypot(tdx, tdy, tdz);
        if (c.retarget <= 0 || dist < 0.5) {
          c.retarget = 1.5 + rnd() * 3;
          // schooling: more often than not, swim where a neighbour of the same kind is heading
          let mate = null;
          if (rnd() < 0.65) for (const o of this.list) if (o !== c && o.kind === c.kind && !o.dead && Math.hypot(o.x - c.x, o.z - c.z) < 5.5) { mate = o; if (rnd() < 0.4) break; }
          if (mate && this.canSwim(mate.tx + (rnd() - 0.5), mate.ty, mate.tz + (rnd() - 0.5))) { c.tx = mate.tx + (rnd() - 0.5) * 1.2; c.ty = mate.ty + (rnd() - 0.5) * 0.5; c.tz = mate.tz + (rnd() - 0.5) * 1.2; }
          else for (let k = 0; k < 10; k++) {
            const x = c.x + (rnd() - 0.5) * 13, z = c.z + (rnd() - 0.5) * 13, s = w.surfAt(x, z);
            if (s < 0 || w.depthAt(x, z) < 0.7) continue;
            const b = w.bedAt(x, z); c.tx = x; c.tz = z; c.ty = b + 0.3 + rnd() * Math.max(0, s - b - 0.6);
            if (c.food < 4 && k < 6) { if (w.get(Math.floor(x), Math.floor(b), Math.floor(z)) !== WEED) continue; c.ty = b + 0.4; }
            break;
          }
        } else { dx = tdx / dist; dy = tdy / dist; dz = tdz / dist; }
        sp *= 0.5 + 0.5 * Math.sin(c.t * 1.7) ** 2;
      }
      const k = Math.min(1, dt * 4);
      c.vx += (dx * sp - c.vx) * k; c.vy += (dy * sp - c.vy) * k; c.vz += (dz * sp - c.vz) * k;
      // the current carries fish along
      const nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
      if (this.canSwim(nx, c.y, c.z) && !w.solid(Math.floor(nx), cy, cz)) c.x = nx; else { c.vx *= -0.3; c.retarget = 0; }
      if (this.canSwim(c.x, c.y, nz) && !w.solid(Math.floor(c.x), cy, Math.floor(nz))) c.z = nz; else { c.vz *= -0.3; c.retarget = 0; }
      const s2 = w.surfAt(c.x, c.z), b2 = w.bedAt(c.x, c.z);
      c.y = Math.max(b2 + 0.15, Math.min(s2 > 0 ? s2 - 0.18 : c.y, c.y + c.vy * dt));
      // now and then a fish near the top jumps clear of the water
      if (c.leap > 0) {
        c.leap -= dt;
        if (c.leap <= 0) { this.fx.burst(c.x, s2, c.z, 7, 0xd8f0f8, 2); w.ripple(c.x, c.z, 0.12); this.onEvent('plop', c); }
      } else if (!ctl && s2 > 0 && c.y > s2 - 1.8 && rnd() < dt * (c.kind === 'koi' ? 0.015 : 0.03)) {
        c.leap = 0.75; this.fx.burst(c.x, s2, c.z, 6, 0xd8f0f8, 1.6); w.ripple(c.x, c.z, 0.08);
      }
      if (Math.hypot(c.vx, c.vz) > 0.2) c.yaw = lerpAngle(c.yaw, Math.atan2(c.vx, c.vz), Math.min(1, dt * 8));
      if (here === WEED && c.eatCd <= 0 && c.food < 6) { w.set(cx, cy, cz, AIR); c.food++; c.eatCd = 4; this.fx.burst(c.x, c.y, c.z, 4, 0x58c08a, 1); }
      if (c.food >= 5 && c.age > (c.kind === 'koi' ? 260 : 150) && c.eatCd <= 0) { c.food = 0; c.age = 0; this.birth(c.kind, c.x, c.y, c.z, c); }
    } else {
      if (w.solid(cx, cy, cz)) { c.y += 3 * dt; return; }
      c.dry += dt; c.vy -= 22 * dt;
      const ny = c.y + c.vy * dt;
      if (w.solid(cx, Math.floor(ny), cz)) {
        c.y = Math.floor(ny) + 1.02; c.vy = rnd() < 0.5 ? 3 + rnd() * 2 : 0;
        if (c.vy) { c.vx = (rnd() - 0.5) * 3; c.vz = (rnd() - 0.5) * 3; }
      } else c.y = ny;
      const nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
      if (!w.solid(Math.floor(nx), Math.floor(c.y + 0.2), Math.floor(nz))) { c.x = nx; c.z = nz; }
      c.vx *= 0.96; c.vz *= 0.96;
      if (c.dry > 9) this.remove(c, 0xcfd8dc);
    }
  }

  // sample for something nearby; returns [x, y, z] of a matching cell or null
  find(c, mat, r, tries = 8) {
    const w = this.world, cx = Math.floor(c.x), cy = Math.floor(c.y + 0.2), cz = Math.floor(c.z);
    for (let k = 0; k < tries; k++) {
      const x = cx + ri(r * 2 + 1) - r, z = cz + ri(r * 2 + 1) - r, y = cy + ri(5) - 2;
      if (w.get(x, y, z) === mat) return [x, y, z];
    }
    return null;
  }

  lander(c, dt, ctl, here, cx, cy, cz, night) {
    const w = this.world, kind = BEH[c.kind] || c.kind;
    if (w.solid(cx, cy, cz)) { c.y += 4 * dt; c.vy = 0; return; } // dig out when buried
    const surf = w.surfAt(c.x, c.z);
    // afloat with a little hysteresis, so something riding at the surface does not flicker between swimming and falling
    if (surf > c.y + 0.3) c.swim = true; else if (surf < c.y - 0.25 || surf - w.bedAt(c.x, c.z) < 0.3) c.swim = false;
    const deck = w.decks && w.decks.length ? w.deckAt(c.x, c.z) : -1;
    if (deck > 0 && c.y > deck - 1.3) { c.swim = false; if (c.y < deck) { c.y = deck; c.vy = Math.max(0, c.vy); } }   // up onto a bridge and across
    const inWater = c.swim;
    const hops = kind === 'frog' || kind === 'rabbit';
    let dx = 0, dz = 0, sp = { mossback: 1.3, rabbit: 3.4, frog: 3.6, duck: 1.2, villager: 1.7, deer: 2.2, fox: 2.8, crab: 1.2, sheep: 1.2, turtle: 0.8, heron: 1.3, wolf: 3.2, bear: 1.4, beaver: 1.1 }[kind], jump = false;
    if (ctl) {
      dx = ctl.x; dz = ctl.z; sp *= kind === 'mossback' ? 2.4 : 1.6; jump = ctl.up > 0;
    } else {
      c.retarget -= dt;
      if (c.retarget <= 0) {
        c.retarget = 2 + rnd() * 4; c.walk = rnd() < (kind === 'frog' ? 0.45 : 0.8);
        let ang = c.heading + (rnd() - 0.5) * 2.4, t = null;
        const herd = kind === 'sheep' || kind === 'deer' || kind === 'duck' || kind === 'wolf', dayAnimal = herd || kind === 'rabbit' || kind === 'mossback' || kind === 'heron';
        if (dayAnimal && this.night > 0.7 && !c.flee) c.walk = rnd() < 0.12;        // settle down after dark
        let herdAng = null;
        if (herd && rnd() < 0.75) { // keep with the herd: drift toward the nearest of its own kind when it strays
          let near = null, nd = 32;
          for (const o of this.list) if (o !== c && o.kind === kind && !o.dead) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < nd) { nd = d; near = o; } }
          if (near && nd > 2.6) herdAng = Math.atan2(near.x - c.x, near.z - c.z) + (rnd() - 0.5) * 0.5;
        }
        if (GRAZE[kind]) { if (c.food < 5) t = this.find(c, TUFT, 6); if (kind === 'sheep' && !t && Math.hypot(c.hx - c.x, c.hz - c.z) > 15) { ang = Math.atan2(c.hx - c.x, c.hz - c.z); c.walk = true; } }
        if (kind === 'rabbit' || kind === 'deer' || kind === 'duck' || kind === 'sheep') { // bolt from a fox that gets close
          for (const o of this.list) if ((o.kind === 'fox' || o.kind === 'wolf' || o.kind === 'bear') && !o.dead && Math.hypot(o.x - c.x, o.z - c.z) < 5.5) { t = null; ang = Math.atan2(c.x - o.x, c.z - o.z) + (rnd() - 0.5) * 0.6; c.walk = true; c.flee = 2.5; c.retarget = 1; break; }
        }
        else if (kind === 'wolf' && (this.night > 0.55 || c.food < 1) && c.eatCd <= 0) { // the pack hunts at night
          let bd = 16; for (const o of this.list) if (!o.dead && (o.kind === 'deer' || o.kind === 'sheep' || o.kind === 'rabbit')) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; t = [o.x - 0.5, 0, o.z - 0.5]; } }
          if (t) c.retarget = 0.5;
        } else if (kind === 'bear') {
          if (c.food < 4) for (let k = 0; k < 8 && !t; k++) { const x = c.x + (rnd() - 0.5) * 16, z = c.z + (rnd() - 0.5) * 16, d = w.depthAt(x, z); if (d > 0.3 && d < 1.2) t = [x, 0, z]; }
        } else if (kind === 'beaver') {
          if (!inWater || rnd() < 0.3) for (let k = 0; k < 8 && !t; k++) { const x = c.x + (rnd() - 0.5) * 14, z = c.z + (rnd() - 0.5) * 14; if (w.depthAt(x, z) > 0.4) t = [x, 0, z]; }
          if (c.food < 2 && rnd() < 0.5) { const tr = this.find(c, WOOD, 7, 10); if (tr) t = tr; }
        } else if (kind === 'fox') {
          if (c.eatCd <= 0) { let bd = 11; for (const o of this.list) if (!o.dead && (o.kind === 'rabbit' || o.kind === 'duck' || o.kind === 'mossback' || o.kind === 'sheep')) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; t = [o.x - 0.5, 0, o.z - 0.5]; } } if (t) c.retarget = 0.6; }
        } else if (kind === 'crab') {
          for (let k = 0; k < 8 && !t; k++) { const x = c.x + (rnd() - 0.5) * 14, z = c.z + (rnd() - 0.5) * 14, d = w.depthAt(x, z); if (d > 0.05 && d < 1.6) t = [x, 0, z]; }
        }
        else if (kind === 'duck' && inWater && this.list.some((o) => o.feed && o.playing === 'ducks' && !o.walk && Math.hypot(o.x - c.x, o.z - c.z) < 10)) {   // someone's throwing crumbs: paddle over
          const o = this.list.find((o) => o.feed && o.playing === 'ducks' && !o.walk && Math.hypot(o.x - c.x, o.z - c.z) < 10);
          for (let k = 0; k < 6 && !t; k++) { const x = o.x + (rnd() - 0.5) * 3, z = o.z + (rnd() - 0.5) * 3; if (w.depthAt(x, z) > 0.3) t = [x - 0.5, 0, z - 0.5]; }
          if (t) c.retarget = 1.2;
        }
        else if (kind === 'duck' || kind === 'frog' || kind === 'turtle' || kind === 'heron') {
          // drawn to water
          if (!inWater || rnd() < 0.5) for (let k = 0; k < 8 && !t; k++) {
            const x = c.x + (rnd() - 0.5) * 18, z = c.z + (rnd() - 0.5) * 18;
            const dd = w.depthAt(x, z);
            if (w.surfAt(x, z) > 0 && dd > (kind === 'duck' ? 0.6 : 0.2) && (kind !== 'heron' || dd < 1.1)) t = [x, 0, z];
          }
          if (kind === 'frog' && inWater && rnd() < 0.5) c.walk = false;
        } else if (kind === 'villager') ang = this.villagerPlan(c, ang);
        if (t) { ang = Math.atan2(t[0] + 0.5 - c.x, t[2] + 0.5 - c.z); c.walk = true; }
        if (herdAng !== null && !c.flee && (!t || rnd() < 0.5)) { ang = herdAng; c.walk = true; }
        if (c.young && c.mom && !c.mom.dead && this.list.includes(c.mom) && kind !== 'villager') {   // a youngster keeps close to its mother
          const md = Math.hypot(c.mom.x - c.x, c.mom.z - c.z);
          if (md > 2) { ang = Math.atan2(c.mom.x - c.x, c.mom.z - c.z); c.walk = true; c.retarget = Math.min(c.retarget, 1); } else if (rnd() < 0.5) c.walk = false;
        }
        c.heading = ang;
      }
      if (c.walk) { dx = Math.sin(c.heading); dz = Math.cos(c.heading); }
    }
    if (c.flee > 0) { c.flee -= dt; sp *= 1.6; }
    if (c.sledding && c.walk) sp *= 3.2;
    if (inWater && (dx || dz) && rnd() < dt * 6) w.ripple(c.x, c.z, kind === 'deer' || kind === 'villager' ? 0.04 : 0.025);
    if (kind === 'frog' && this.night > 0.6 && inWater && rnd() < dt * 0.04) this.onEvent('croak', c);
    // vertical
    if (inWater && (kind === 'crab' || kind === 'heron')) { c.vy -= 9 * dt; sp *= 0.8; if (jump && c.ground) c.vy = 4; } // crabs walk the bottom
    else if (inWater) {
      const sink = kind === 'beaver' ? 0.12 : kind === 'bear' ? 0.6 : kind === 'wolf' ? 0.4 : kind === 'duck' ? 0.16 : kind === 'frog' ? 0.22 : kind === 'deer' ? 0.7 : kind === 'villager' ? 0.05 : 0.3;
      if (kind === 'villager') sp *= 2.6;   // rowing is quicker than wading
      const want = Math.max(-3, Math.min(4, (surf - sink - c.y) * 9));
      c.vy += (want - c.vy) * Math.min(1, dt * 7);
      sp *= kind === 'duck' ? 1.5 : kind === 'frog' ? 0.7 : 0.55;
      if (jump && kind !== 'duck') c.vy = 5;
    } else {
      c.vy -= 24 * dt;
      if (c.ground) {
        if (jump) { c.vy = kind === 'frog' ? 9 : 7.5; c.ground = false; }
        else if (hops && (dx || dz) && c.hopCd <= 0) { c.vy = kind === 'frog' ? 6.5 : 5; c.ground = false; c.hopCd = kind === 'frog' ? 0.5 + rnd() * 1.2 : 0.12; }
        else if (c.young && kind !== 'villager' && kind !== 'mossback' && kind !== 'crab' && !hops && this.night < 0.5 && rnd() < dt * 0.5) { c.vy = 4 + rnd() * 1.5; c.ground = false; }   // youngsters frisk about with little bounces
      }
    }
    const moving = !hops || !c.ground || inWater;
    c.vx = moving ? dx * sp : 0; c.vz = moving ? dz * sp : 0;
    // on ice everything slides: speed builds and fades slowly, so villagers skate and animals skid
    c.onIce = c.ground && !inWater && w.get(cx, Math.floor(c.y - 0.5), cz) === ICE;
    if (c.onIce && c.angle?.on && !c.walk) { c.svx = c.svz = c.vx = c.vz = 0; }   /* sat fishing on the ice: no sliding */
    else if (c.onIce) {
      const k = Math.min(1, dt * 1.2); c.svx = (c.svx || 0) + (c.vx * 1.6 - (c.svx || 0)) * k; c.svz = (c.svz || 0) + (c.vz * 1.6 - (c.svz || 0)) * k;
      c.vx = c.svx; c.vz = c.svz;
      if (Math.hypot(c.vx, c.vz) > 1 && rnd() < dt * 3) this.fx.emit(c.x, c.y + 0.05, c.z, (rnd() - 0.5) * 0.6, 0.4, (rnd() - 0.5) * 0.6, 0xe8f6ff, 0.5, 0.5);
    } else { c.svx = c.vx; c.svz = c.vz; }
    const ox = c.x, oz = c.z;
    // horizontal with one-block step-up
    for (let axis = 0; axis < 2; axis++) {
      const v = axis ? c.vz : c.vx; if (!v) continue;
      const n = (axis ? c.z : c.x) + v * dt, pad = n + Math.sign(v) * 0.3;
      const px = Math.floor(axis ? c.x : pad), pz = Math.floor(axis ? pad : c.z), fy = Math.floor(c.y + 0.1);
      if (pad < 0.2 || pad > (axis ? D : W) - 0.2) { if (!ctl) c.heading += Math.PI; continue; }
      if (!w.solid(px, fy, pz)) { if (axis) c.z = n; else c.x = n; }
      else if ((c.ground || inWater) && !w.solid(px, fy + 1, pz) && !w.solid(Math.floor(c.x), fy + 1, Math.floor(c.z))) {
        c.y = fy + 1.02; if (axis) c.z = n; else c.x = n;
      } else if (!ctl) c.retarget = Math.min(c.retarget, 0.2);
    }
    // the rails keep walkers on a bridge until they reach a bank
    if (deck > 0 && w.deckAt(c.x, c.z) < 0 && w.surfAt(c.x, c.z) > 0) { c.x = ox; c.z = oz; if (!ctl) { c.heading += Math.PI * (0.5 + rnd()); c.retarget = Math.min(c.retarget, 0.3); } }
    const ny = c.y + c.vy * dt;
    c.ground = false;
    const deck2 = deck > 0 ? w.deckAt(c.x, c.z) : -1;
    if (deck2 > 0 && c.vy <= 0 && ny <= deck2 && c.y > deck2 - 1.3) { c.y = deck2; c.vy = 0; c.ground = true; }
    else if (c.vy <= 0 && w.solid(Math.floor(c.x), Math.floor(ny), Math.floor(c.z))) { c.y = Math.floor(ny) + 1; c.vy = 0; c.ground = true; }
    else if (c.vy > 0 && w.solid(Math.floor(c.x), Math.floor(ny + 0.6), Math.floor(c.z))) c.vy = 0;
    else c.y = ny;
    if (c.y > H - 1) c.y = H - 1;
    if (dx || dz) c.yaw = lerpAngle(c.yaw, Math.atan2(dx, dz), Math.min(1, dt * 7));

    // appetites
    if (kind === 'wolf') {
      if (c.eatCd <= 0) for (const o of this.list) if (!o.dead && (o.kind === 'deer' || o.kind === 'sheep' || o.kind === 'rabbit') && this.possessed !== o && Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < 1.5) {
        this.remove(o, 0xffffff); c.food += 2; c.eatCd = 90; this.onEvent('hunt', o); for (const m of this.list) if (m.kind === 'wolf' && Math.hypot(m.x - c.x, m.z - c.z) < 8) { m.food += 1; m.eatCd = 90; } break;
      }
      if (this.night > 0.65 && rnd() < dt * 0.012) this.onEvent('howl', c);
      if (c.food >= 4 && c.age > 400 && this.counts.wolf < 8) { c.food = 0; c.age = 0; this.birth('wolf', c.x, c.y + 0.2, c.z, c); }
    } else if (kind === 'bear') {
      if (c.eatCd <= 0 && inWater) for (const o of this.list) if (!o.dead && (o.kind === 'minnow' || o.kind === 'koi') && this.possessed !== o && Math.hypot(o.x - c.x, o.z - c.z) < 1.8) {
        this.fx.burst(o.x, surf, o.z, 10, 0xbfe6f7, 3); this.remove(o); c.food++; c.eatCd = 40; break;
      }
      if (here === TUFT && c.eatCd <= 0) { w.set(cx, cy, cz, AIR); c.food += 0.5; c.eatCd = 6; }
      if (c.food >= 6 && c.age > 600 && this.counts.bear < 4) { c.food = 0; c.age = 0; this.birth('bear', c.x, c.y + 0.2, c.z, c); }
    } else if (kind === 'beaver') {
      // gnaw a trunk at its foot: the beaver takes the whole tree for its dam
      if (c.eatCd <= 0 && !inWater) for (let k = 0; k < 12; k++) {
        const x = cx + ri(5) - 2, z = cz + ri(5) - 2, y0 = cy - 1 + ri(3);
        if (w.get(x, y0, z) === WOOD && w.get(x, y0 - 1, z) !== WOOD) { for (let y = y0; y < y0 + 12 && w.get(x, y, z) === WOOD; y++) w.set(x, y, z, AIR); c.food += 3; c.eatCd = 20; this.fx.burst(x + 0.5, cy + 0.5, z + 0.5, 8, 0x8a5a34, 2); this.skill(c, 'woodcutter', 1.5); this.onEvent('chop', c); break; }
      }
      // carry sticks to where the water is shallow, and build a dam there
      if (c.food >= 1 && inWater && c.eatCd <= 0 && rnd() < dt * 2) {
        for (let k = 0; k < 6; k++) {
          const x = cx + ri(7) - 3, z = cz + ri(7) - 3, d = w.depthAt(x + 0.5, z + 0.5);
          if (d < 0.15 || d > 2.2) continue;
          const by = Math.floor(w.bedAt(x + 0.5, z + 0.5));
          if (w.get(x, by, z) === AIR || w.get(x, by, z) === WEED) { w.set(x, by, z, DAM); c.food--; c.eatCd = 3; this.onEvent('dam', c); break; }
        }
      }
      if (c.food >= 4 && c.age > 400 && inWater && this.counts.beaver < 10) { c.food = 0; c.age = 0; this.birth('beaver', c.x, c.y + 0.2, c.z, c); }
    } else if (kind === 'fox') {
      if (c.eatCd <= 0) for (const o of this.list) if (!o.dead && (o.kind === 'rabbit' || o.kind === 'duck' || o.kind === 'mossback') && this.possessed !== o && Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < 1.3) { this.remove(o, 0xffffff); c.food++; c.eatCd = 70; this.onEvent('hunt', o); break; }
      if (c.food >= 4 && c.age > 320 && this.counts.fox < 5) { c.food = 0; c.age = 0; this.birth('fox', c.x, c.y + 0.2, c.z, c); }
    } else if (kind === 'crab') {
      if (c.age > 220 && inWater && rnd() < 0.01) { c.age = 0; this.birth('crab', c.x, c.y + 0.2, c.z, c); }
    } else if (kind === 'heron') {
      if (c.eatCd <= 0 && surf > 0) for (const o of this.list) if (!o.dead && o.kind === 'minnow' && this.possessed !== o && Math.hypot(o.x - c.x, o.z - c.z) < 2.2) {
        this.fx.burst(o.x, surf, o.z, 8, 0xbfe6f7, 2.5); this.remove(o); c.food++; c.eatCd = 45; break;
      }
      if (c.food >= 4 && c.age > 300) { c.food = 0; c.age = 0; this.spawn('heron', c.x, c.y + 0.2, c.z); }
    } else if (GRAZE[kind]) {
      if (here === TUFT && c.eatCd <= 0 && c.food < 6) { w.set(cx, cy, cz, AIR); c.food++; c.eatCd = kind === 'rabbit' ? 2 : 3; this.fx.burst(c.x, c.y + 0.3, c.z, 4, 0x86cf58, 1); }
      if (c.food >= 5 && c.age > 140) { c.food = 0; c.age = 0; this.spawn(kind, c.x, c.y + 0.2, c.z); }
    } else if (kind === 'frog') {
      if (c.eatCd <= 0) {
        c.eatCd = 1.5;
        for (const o of this.list) if (!o.dead && (o.kind === 'glimmer' || o.kind === 'butterfly') && this.possessed !== o && Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < 1.6) {
          this.remove(o, 0xe9ff8a); c.food++; c.eatCd = 12; c.vy = 5; break;
        }
      }
      if (c.food >= 3 && c.age > 90 && inWater) { c.food = 0; c.age = 0; this.spawn('frog', c.x, c.y, c.z); }
    } else if (kind === 'duck' || kind === 'turtle') {
      if (inWater && c.eatCd <= 0) {
        c.eatCd = 3; const b = Math.floor(w.bedAt(c.x, c.z));
        for (let y = b + 2; y >= b; y--) if (w.get(cx, y, cz) === WEED) { w.set(cx, y, cz, AIR); c.food++; c.eatCd = 8; this.fx.burst(c.x, c.y, c.z, 5, 0x9fe0f0, 1.5); break; }
      }
      if (c.food >= 4 && c.age > (kind === 'turtle' ? 260 : 110)) { c.food = 0; c.age = 0; this.spawn(kind, c.x, c.y + 0.2, c.z); }
    } else if (kind === 'villager') {
      if (c.vid === undefined || c.vid < 0 || !this.villages[c.vid]) c.vid = this.villageAt(c.hx, c.hz);
      if (c.ground && (dx || dz) && rnd() < dt * 5) w.wear(Math.floor(c.x), Math.floor(c.y - 0.5), Math.floor(c.z));
      this.villagerWork(c, cx, cy, cz);
    }
  }

  // villagers: gather wood, build huts near home, replant, and raise families beside a roof
  villagerPlan(c, ang) {
    const w = this.world, home = Math.hypot(c.hx - c.x, c.hz - c.z), vil = this.villages[c.vid];
    c.lounge = 0;
    // trade: now and then someone walks the road to a neighbouring village and comes back fed
    if (c.trip !== undefined && c.trip !== null) {
      const o = this.villages[c.trip];
      if (!o) c.trip = null;
      else if (Math.hypot(o.x - c.x, o.z - c.z) < 3) { c.trip = null; this.skill(c, 'trader'); this.skill(c, 'trader'); c.meal = (c.meal || 0) + 3; c.food = (c.food || 0) + 2; this.fx.burst(c.x, c.y + 1.2, c.z, 8, 0xf2d27a, 1.6); this.onEvent('trade', c, o); }
      else { c.walk = true; return Math.atan2(o.x - c.x, o.z - c.z); }
    }
    if (c.chat) {   // a chat with a neighbour: stand still and face them
      const o = c.chat.o;
      if (c.age > c.chat.until || o.dead || o.chat?.o !== c || Math.hypot(o.x - c.x, o.z - c.z) > 2.6 || this.night > 0.7) { c.chat = null; c.chatCd = c.age + 25 + rnd() * 25; }
      else { c.walk = false; c.retarget = 0.4; return Math.atan2(o.x - c.x, o.z - c.z); }
    }
    if (!c.young && !c.bench && !c.swim && this.night < 0.6 && !(c.chatCd > c.age) && this.possessed !== c && rnd() < 0.3) {
      const o = this.list.find((o) => o !== c && o.kind === 'villager' && !o.dead && !o.young && !o.chat && !o.bench && !o.swim && !o.circle && o.trip == null && this.possessed !== o && !(o.chatCd > o.age) && Math.abs(o.y - c.y) < 1 && Math.hypot(o.x - c.x, o.z - c.z) < 2.4);
      if (o) { const len = 5 + rnd() * 6; c.chat = { o, until: c.age + len, first: true }; o.chat = { o: c, until: o.age + len }; o.retarget = 0.05; c.walk = false; c.retarget = 0.4; return Math.atan2(o.x - c.x, o.z - c.z); }
    }
    if (vil && this.night < 0.5 && home < 8 && rnd() < 0.03) {
      const links = []; this.villages.forEach((o, j) => { if (j !== c.vid && (vil.roadTo === j || o.roadTo === c.vid)) links.push(j); });
      if (links.length && !this.list.some((o) => o.trip === links[0] && o.vid === c.vid && !o.dead)) { c.trip = links[ri(links.length)]; c.walk = true; return ang; }
    }
    if (home > 16) return Math.atan2(c.hx - c.x, c.hz - c.z);
    if (this.benches?.length && this.night < 0.6 && !this.world.raining && !c.trip) {   // a bench nearby: sit a while
      if (c.bench && (c.bench.t -= 3) <= 0) c.bench = null;
      if (!c.bench && rnd() < (c.young ? 0.3 : 0.08)) { const near = this.benches.filter((b) => (b[0] !== 'swing' || c.young) && (b[0] !== 'garden' || (!c.young && !this.winter)) && Math.hypot(b[1] + 0.5 - c.x, b[3] + 0.5 - c.z) < 14 && !this.list.some((o) => o !== c && o.bench && o.bench.key === b.join(','))); if (near.length) { const b = near[ri(near.length)]; const rim = b[0] === 'fountain', bed = b[0] === 'garden' || b[0] === 'shrine', ra = rim ? rnd() * 6.283 : b[0] === 'shrine' ? b[4] + (rnd() - 0.5) * 0.8 : bed ? b[4] + (rnd() < 0.5 ? 0 : Math.PI) : b[4]; c.bench = { key: b.join(','), x: b[1] + 0.5 + Math.sin(ra) * (rim ? 0.95 : bed ? 0.95 : 0.05), z: b[3] + 0.5 + Math.cos(ra) * (rim ? 0.95 : bed ? 0.95 : 0.05), face: rim ? ra : bed ? ra + Math.PI : b[4] + Math.PI, t: 20 + rnd() * 20 /* back to the backrest, or the water */ }; } }
      if (c.bench) {
        const d = Math.hypot(c.bench.x - c.x, c.bench.z - c.z);
        if (d > 0.35) { c.walk = true; c.sitting = false; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.bench.x - c.x, c.bench.z - c.z); }
        c.walk = false; c.sitting = true; return c.bench.face;
      }
    }
    c.sitting = false; c.sledding = false;
    if (!c.young && this.night < 0.4 && !this.world.raining && !this.winter && this.hammocks?.length && (c.hmk || rnd() < 0.04)) {   /* a lazy afternoon in the hammock */
      if (c.hmk && (c.age > c.hmk.end || !this.hammocks.includes(c.hmk.h))) { c.hmk = null; c.hmkCd = c.age + 150; }
      if (!c.hmk && !(c.hmkCd > c.age)) { const h = this.hammocks.find((h) => Math.hypot(h.x - c.x, h.z - c.z) < 18 && !this.list.some((o) => o !== c && o.hmk && o.hmk.h === h)); if (h) c.hmk = { h, end: c.age + 40 + rnd() * 40 }; }
      if (c.hmk) {
        const h = c.hmk.h, d = Math.hypot(h.x - c.x, h.z - c.z);
        if (d > 0.35) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(h.x - c.x, h.z - c.z); }
        c.walk = false; c.lounge = h.y; c.retarget = 2; return h.a;
      }
    } else c.hmk = null;
    if (!c.young && this.night < 0.35 && (!this.world.raining || this.world.snowing) && (c.angle || rnd() < 0.06)) {   /* a quiet hour fishing from the bank */
      if (c.angle && (c.angle.t -= 3) <= 0) { c.angle = null; c.angleCd = c.age + 200; }
      if (!c.angle && !(c.angleCd > c.age) && this.winter) for (let k = 0; k < 40; k++) {   /* winter: out onto the frozen lake to fish through a hole in the ice */
        const x = c.x + (rnd() - 0.5) * 26, z = c.z + (rnd() - 0.5) * 26, gx = Math.floor(x), gz = Math.floor(z);
        if (gx < 2 || gz < 2 || gx > W - 3 || gz > D - 3) continue;
        let ok = true; for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) { const y = this.world.groundY(gx + dx, gz + dz); ok = this.world.get(gx + dx, y - 1, gz + dz) === ICE; }
        if (ok) { c.angle = { x: gx + 0.5, z: gz + 0.5, a: rnd() * 6.283, t: 60 + rnd() * 60, got: 0, ice: true }; break; }
      }
      if (!c.angle && !(c.angleCd > c.age) && !this.winter) for (let k = 0; k < 40; k++) {
        const x = c.x + (rnd() - 0.5) * 22, z = c.z + (rnd() - 0.5) * 22, gx = Math.floor(x), gz = Math.floor(z), y = this.world.groundY(gx, gz);
        if (this.world.wet(gx, y, gz) || this.world.depthAt(x, z) > 0.05) continue;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => this.world.depthAt(x + dx * 1.5, z + dz * 1.5) > 0.3 && this.world.depthAt(x + dx * 3, z + dz * 3) > 0.4);
        if (dirs.length) { const [dx, dz] = dirs[ri(dirs.length)]; c.angle = { x, z, a: Math.atan2(dx, dz), t: 60 + rnd() * 60, got: 0 }; break; }
      }
      if (c.angle) {
        const d = Math.hypot(c.angle.x - c.x, c.angle.z - c.z);
        if (d > 0.35) { c.angle.on = false; c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.angle.x - c.x, c.angle.z - c.z); }
        c.angle.on = true; c.walk = false; c.sitting = true; c.retarget = 3; return c.angle.a;
      }
    } else c.angle = null;
    if (c.young && this.night < 0.4 && !this.world.raining && !this.winter && (c.feed || rnd() < 0.2)) {   // down to the water's edge to feed the ducks
      if (c.feed && (c.feed.t -= 3) <= 0) { c.feed = null; c.feedCd = c.age + 90; }
      if (!c.feed && !(c.feedCd > c.age)) {
        const duck = this.list.find((o) => o.kind === 'duck' && !o.dead && Math.hypot(o.x - c.x, o.z - c.z) < 16);
        if (duck) for (let k = 0; k < 40; k++) {   // a dry spot on the bank near the duck
          const x = duck.x + (rnd() - 0.5) * 12, z = duck.z + (rnd() - 0.5) * 12, gx = Math.floor(x), gz = Math.floor(z), y = this.world.groundY(gx, gz);
          if (!this.world.wet(gx, y, gz) && this.world.depthAt(x, z) < 0.05 && [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dz]) => this.world.depthAt(x + dx, z + dz) > 0.2)) { c.feed = { x, z, t: 15 + rnd() * 10, wx: duck.x, wz: duck.z }; break; }
        }
      }
      if (c.feed) {
        const d = Math.hypot(c.feed.x - c.x, c.feed.z - c.z); c.playing = 'ducks';
        if (d > 0.35) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.feed.x - c.x, c.feed.z - c.z); }
        c.walk = false; c.retarget = 1; if (rnd() < 0.5) this.fx.burst(c.x + Math.sin(c.heading || 0) * 0.8, c.y + 0.3, c.z + Math.cos(c.heading || 0) * 0.8, 4, 0xe8d0a0, 1.2);   // tossing crumbs
        return Math.atan2(c.feed.wx - c.x, c.feed.wz - c.z);
      }
    } else c.feed = null;
    if (c.young && this.night < 0.4 && !this.world.raining && !this.winter && this.hopscotch?.length && (c.hop || rnd() < 0.12)) {   /* hopscotch on the chalked squares */
      if (c.hop && (c.age > c.hop.end || !this.hopscotch.includes(c.hop.h))) { c.hop = null; c.hopCd2 = c.age + 70; }
      if (!c.hop && !(c.hopCd2 > c.age)) { const h = this.hopscotch.find((h) => Math.hypot(h.x0 - c.x, h.z0 - c.z) < 26 && !this.list.some((o) => o !== c && o.hop && o.hop.h === h)); if (h) c.hop = { h, i: 0, dir: 1, end: c.age + 45 + rnd() * 20 }; }
      if (c.hop) {
        const h = c.hop.h, k = c.hop.i * 0.95, tx = h.x0 - h.dx * 0.4 + h.dx * k, tz = h.z0 - h.dz * 0.4 + h.dz * k, d = Math.hypot(tx - c.x, tz - c.z); c.playing = 'hop';
        if (d < 0.3) { c.hop.i += c.hop.dir; if (c.hop.i >= 3 || c.hop.i <= 0) c.hop.dir *= -1; }
        c.walk = true; c.retarget = 0.3; if (c.hop.started && c.ground) c.vy = 4.2; if (d < 0.6) c.hop.started = true;
        return Math.atan2(tx - c.x, tz - c.z);
      }
    } else c.hop = null;
    if (c.young && this.night < 0.4 && !this.world.raining && !this.winter && (c.skim || rnd() < 0.1)) {   /* skipping stones across the water */
      if (c.skim && (c.skim.t -= 3) <= 0) { c.skim = null; c.skimCd = c.age + 80; }
      if (!c.skim && !(c.skimCd > c.age)) for (let k = 0; k < 50; k++) {
        const x = c.x + (rnd() - 0.5) * 26, z = c.z + (rnd() - 0.5) * 26, gx = Math.floor(x), gz = Math.floor(z), y = this.world.groundY(gx, gz);
        if (this.world.wet(gx, y, gz) || this.world.depthAt(x, z) > 0.05) continue;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => this.world.depthAt(x + dx * 1.5, z + dz * 1.5) > 0.3 && this.world.depthAt(x + dx * 3.5, z + dz * 3.5) > 0.25);
        if (dirs.length) { const [dx, dz] = dirs[ri(dirs.length)]; c.skim = { x, z, a: Math.atan2(dx, dz), t: 12 + rnd() * 10 }; break; }
      }
      if (c.skim) {
        const d = Math.hypot(c.skim.x - c.x, c.skim.z - c.z); c.playing = 'skim';
        if (d > 0.35) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.skim.x - c.x, c.skim.z - c.z); }
        c.walk = false; c.retarget = 1.2 + rnd(); if (this.puddles) { c.playing = 'paper'; if (rnd() < 0.25) (this.paperBoats ||= []).push({ x: c.x + Math.sin(c.skim.a) * 1.4, z: c.z + Math.cos(c.skim.a) * 1.4, a: c.skim.a }); } else if (rnd() < 0.55) (this.skims ||= []).push({ x: c.x, y: c.y + 0.8, z: c.z, a: c.skim.a + (rnd() - 0.5) * 0.5 });
        return c.skim.a;
      }
    } else c.skim = null;
    if (c.young && this.night < 0.4 && this.winter && !this.world.raining && (c.sled || rnd() < 0.15)) {   /* winter: up the hill with a sled, then whoosh down */
      if (c.sled && c.age > c.sled.end) { c.sled = null; c.sledding = false; c.sledCd = c.age + 90; }
      if (!c.sled && !(c.sledCd > c.age)) for (let k = 0; k < 40; k++) {
        const x = c.x + (rnd() - 0.5) * 24, z = c.z + (rnd() - 0.5) * 24, gx = Math.floor(x), gz = Math.floor(z), y = this.world.groundY(gx, gz);
        if (this.world.wet(gx, y, gz) || this.world.depthAt(x, z) > 0.02) continue;
        const a = rnd() * 6.283, bx = x + Math.sin(a) * 6, bz = z + Math.cos(a) * 6, by = this.world.groundY(Math.floor(bx), Math.floor(bz));
        if (y - by >= 2 && y - by <= 6 && this.world.depthAt(bx, bz) < 0.02 && !this.world.wet(Math.floor(bx), by, Math.floor(bz))) { c.sled = { tx: x, tz: z, bx, bz, a, up: true, end: c.age + 40 + rnd() * 30 }; break; }
      }
      if (c.sled) {
        const s = c.sled, gx = s.up ? s.tx : s.bx, gz = s.up ? s.tz : s.bz, d = Math.hypot(gx - c.x, gz - c.z); c.playing = 'sled';
        if (d < 0.6) s.up = !s.up;
        c.sledding = !s.up; c.walk = true; c.retarget = 0.4; c.sitting = c.sledding; return Math.atan2((s.up ? s.tx : s.bx) - c.x, (s.up ? s.tz : s.bz) - c.z);
      }
    } else { c.sled = null; c.sledding = false; }
    if (c.young && this.night < 0.4 && this.winter && (c.angel || c.angelGo || rnd() < 0.15)) {   // winter: flop down in the snow and make an angel
      if (c.angel && (c.angel.t -= 3) <= 0) { c.angel = null; c.angelGo = null; c.angelCd = c.age + 60; }
      else if (!c.angelGo && !c.angel && !(c.angelCd > c.age)) { const a = rnd() * 6.28, x = c.x + Math.cos(a) * 3, z = c.z + Math.sin(a) * 3, gx = Math.floor(x), gz = Math.floor(z), y = this.world.groundY(gx, gz); if (!this.world.wet(gx, y, gz)) c.angelGo = { x, z }; }
      if (c.angelGo && !c.angel) { const d = Math.hypot(c.angelGo.x - c.x, c.angelGo.z - c.z); if (d > 0.35) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.angelGo.x - c.x, c.angelGo.z - c.z); } c.angel = { t: 6 + rnd() * 6 }; }
      if (c.angel) { c.walk = false; c.playing = 'angel'; c.retarget = 1; return c.heading || ang; }
    } else { c.angel = null; c.angelGo = null; }
    if (c.young && this.night < 0.4 && !this.world.raining && this.puddles?.length && (c.splash || rnd() < 0.4)) {   // after the rain: off to jump in the puddles
      if (c.splash && (c.splash.t -= 3) <= 0) c.splash = null;
      if (!c.splash) { const near = this.puddles.filter((q) => Math.hypot(q[0] - c.x, q[2] - c.z) < 14); if (near.length) { const q = near[ri(near.length)]; c.splash = { x: q[0], z: q[2], t: 10 + rnd() * 10 }; } }
      if (c.splash) { const d = Math.hypot(c.splash.x - c.x, c.splash.z - c.z); c.playing = 'puddle'; if (d > 0.3) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.splash.x - c.x, c.splash.z - c.z); } c.walk = false; c.retarget = 0.5; if (c.ground && rnd() < 0.7) { c.vy = 5 + rnd() * 1.5; this.fx.burst(c.x, c.y + 0.1, c.z, 6, 0xbfe0ff, 1.8); } return ang; }
    } else c.splash = null;
    if (c.young && this.night < 0.4 && !this.world.raining && this.castles?.length && (c.sand || rnd() < 0.25)) {   // summer: off to the beach to work on a sandcastle
      if (c.sand && (c.sand.t -= 3) <= 0) c.sand = null;
      if (!c.sand) { const h = this.castles.find((h) => Math.hypot(h[0] + 0.5 - c.x, h[2] + 0.5 - c.z) < 22); if (h) { const a = rnd() * 6.283; c.sand = h[3] === 'leaves' ? { x: h[0] + 0.5 + Math.sin(a) * 0.3, z: h[2] + 0.5 + Math.cos(a) * 0.3, face: a, t: 12 + rnd() * 12, leaves: true } : { x: h[0] + 0.5 + Math.sin(a) * 0.9, z: h[2] + 0.5 + Math.cos(a) * 0.9, face: a + Math.PI, t: 15 + rnd() * 15, snow: h[3] === 'snow' }; } }
      if (c.sand) { const d = Math.hypot(c.sand.x - c.x, c.sand.z - c.z); c.playing = c.sand.leaves ? 'leaves' : 'sand'; if (d > 0.35) { c.walk = true; c.sitting = false; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.sand.x - c.x, c.sand.z - c.z); } c.walk = false; c.retarget = c.sand.leaves ? 0.5 : c.retarget; if (c.sand.leaves) { if (c.ground && rnd() < 0.6) c.vy = 5 + rnd() * 2; return c.sand.face; } c.sitting = true; return c.sand.face; }
      if (c.sitting && !c.bench) c.sitting = false;
    } else { if (c.sand && c.sitting && !c.bench) c.sitting = false; c.sand = null; }
    if (c.young && this.night < 0.4 && !this.world.raining && rnd() < 0.35) {   // or run after a butterfly
      const fly = this.list.find((o) => o.kind === 'butterfly' && !o.dead && Math.hypot(o.x - c.x, o.z - c.z) < 8);
      if (fly) { c.walk = true; c.retarget = 0.6 + rnd() * 0.6; c.playing = 'fly'; return Math.atan2(fly.x - c.x, fly.z - c.z); }
    }
    if (c.young && this.night < 0.4 && !this.world.raining) {   // children play tag: dash after another child of the village
      const pals = this.list.filter((o) => o !== c && o.young && o.kind === 'villager' && !o.dead && o.vid === c.vid && Math.hypot(o.x - c.x, o.z - c.z) < 14);
      if (pals.length && rnd() < 0.7) { const o = pals[ri(pals.length)]; c.walk = true; c.retarget = 0.8 + rnd(); c.playing = true; return Math.atan2(o.x - c.x, o.z - c.z) + (rnd() - 0.5) * 0.6; }
    }
    c.playing = false;
    if (vil && vil.market && this.night < 0.4 && !c.trip && !this.world.raining) {   // a city's market: browse a stall for a while
      if (c.shop && (c.shop.t -= 3) <= 0) c.shop = null;
      if (!c.shop && rnd() < 0.08) { const sp = vil.market[ri(vil.market.length)]; c.shop = { x: sp[0] + 1 + Math.sin(sp[3]) * 1.3, z: sp[2] + 1 + Math.cos(sp[3]) * 1.3, face: Math.atan2(sp[0] + 1 - (sp[0] + 1 + Math.sin(sp[3]) * 1.3), sp[2] + 1 - (sp[2] + 1 + Math.cos(sp[3]) * 1.3)), t: 25 + rnd() * 25 }; }
      if (c.shop) {
        const d = Math.hypot(c.shop.x - c.x, c.shop.z - c.z);
        if (d > 0.6) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); c.atMarket = false; return Math.atan2(c.shop.x - c.x, c.shop.z - c.z); }
        c.walk = false; c.atMarket = true; return c.shop.face;
      }
    }
    c.atMarket = false;
    if (vil && this.winter && this.night < 0.4 && !c.trip) {   // winter days: off to the frozen pond to skate
      if (c.onIce) {   // glide about, always toward more ice so no one skates off the edge
        c.skateTo = null;
        if (rnd() < 0.85) for (let k = 0; k < 12; k++) {
          const x = Math.floor(c.x) + ri(11) - 5, z = Math.floor(c.z) + ri(11) - 5, y = w.groundY(x, z) - 1;
          if (w.get(x, y, z) === ICE && w.surfAt(x + 0.5, z + 0.5) < y + 1.05 && Math.hypot(x - c.x, z - c.z) > 2) { c.walk = true; c.retarget = 1 + rnd(); return Math.atan2(x + 0.5 - c.x, z + 0.5 - c.z); }
        }
      }
      else {
        if (!c.skateTo && rnd() < 0.25) {   // the nearest dry ice that touches the shore, so no one has to swim to it
          let best = null, bd = 1e9;
          for (let k = 0; k < 24; k++) {
            const x = Math.floor(c.x) + ri(25) - 12, z = Math.floor(c.z) + ri(25) - 12, y = w.groundY(x, z) - 1;
            if (w.get(x, y, z) !== ICE || w.get(x, y + 1, z) !== AIR || w.surfAt(x + 0.5, z + 0.5) >= y + 1.05) continue;
            let shore = false;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ny = w.groundY(x + dx, z + dz) - 1; if (w.surfAt(x + dx + 0.5, z + dz + 0.5) < 0 && w.get(x + dx, ny, z + dz) !== ICE ) shore = true; }
            const d = Math.hypot(x - c.x, z - c.z) + (shore ? 0 : 8); if (d < bd) { bd = d; best = [x + 0.5, z + 0.5, 30]; }
          }
          c.skateTo = best;
        }
        if (c.skateTo && c.swim) c.skateTo = null;   // ended up in the water: give up and go home
        if (c.skateTo && (c.skateTo[2] -= 3) > 0) { const d = Math.hypot(c.skateTo[0] - c.x, c.skateTo[1] - c.z); c.walk = true; c.retarget = Math.max(0.3, Math.min(3, d / 1.7)); return Math.atan2(c.skateTo[0] - c.x, c.skateTo[1] - c.z); }
        c.skateTo = null;
      }
    }
    if (vil && !vil.ruin && ((this.tod > 0.71 && this.tod < 0.86) || this.festive) && !this.world.raining && !c.trip) {   // at dusk (and at festivals) the village gathers round its fire
      if (c.seat === undefined) c.seat = rnd() * 6.283;
      if (this.festive) c.seat += 0.9;   // festival: dance round the fire, stepping on to the next place each beat
      const bf = this.bonfires?.[vil.name], mp = this.festive && vil.maypole ? [vil.maypole[0] + 0.5, vil.maypole[2] + 0.5] : bf, fx = mp ? mp[0] : vil.x + 0.5, fz = mp ? mp[1] : vil.z + 0.5, tx = fx + Math.cos(c.seat) * 2.2, tz = fz + Math.sin(c.seat) * 2.2, d = Math.hypot(tx - c.x, tz - c.z);
      if (d < 26) {
        const fd = Math.hypot(fx - c.x, fz - c.z);
        if (this.festive && fd < 5) { c.walk = true; c.circle = true; c.retarget = 0.8; return Math.atan2(tx - c.x, tz - c.z); }
        if (d > 0.9 && (fd > 3.4 || fd < 1.2) && !(c.circle && fd < 3.8 && fd > 1)) { c.walk = true; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(tx - c.x, tz - c.z); }   // walk until near the fire, re-planning on arrival rather than overshooting
        c.walk = false; c.circle = true;
        if (rnd() < 0.004) this.onEvent('song', c, vil);
        return Math.atan2(fx - c.x, fz - c.z);   // face the fire
      }
    }
    c.circle = false;
    if (this.night > 0.8 && !this.world.raining && !this.world.snowing && !c.young && (c.gaze || rnd() < 0.03)) {   // a clear night: lie out on the grass and look at the stars
      if (c.gaze && (c.gaze.t -= 3) <= 0) { c.gaze = null; c.gazeCd = c.age + 120; }
      if (!c.gaze && !(c.gazeCd > c.age)) for (let k = 0; k < 8; k++) {
        const x = c.hx + (rnd() - 0.5) * 12, z = c.hz + (rnd() - 0.5) * 12, gx = Math.floor(x), gz = Math.floor(z), y = this.world.groundY(gx, gz);
        if (!this.world.wet(gx, y, gz) && [3, 26].includes(this.world.get(gx, y - 1, gz)) && Math.hypot(x - c.hx, z - c.hz) > 3) { c.gaze = { x, z, t: 25 + rnd() * 25, face: rnd() * 6.28 }; break; }
      }
      if (c.gaze) { const d = Math.hypot(c.gaze.x - c.x, c.gaze.z - c.z); if (d > 0.35) { c.walk = true; c.sitting = false; c.retarget = Math.max(0.25, d / 1.7 * 0.9); return Math.atan2(c.gaze.x - c.x, c.gaze.z - c.z); } c.walk = false; c.sitting = true; c.stargazing = true; return c.gaze.face; }
    } else if (c.gaze) { c.gaze = null; c.sitting = false; }
    c.stargazing = false;
    if (this.night > 0.7) { // evenings are spent by the huts
      if (home > 3.5) { c.walk = true; return Math.atan2(c.hx - c.x, c.hz - c.z); }
      c.walk = rnd() < 0.15; return ang;
    }
    if ((c.meal || 0) < 2) { // hungry: look for a ripe field
      for (let k = 0; k < 10; k++) {
        const x = Math.floor(c.x) + ri(15) - 7, z = Math.floor(c.z) + ri(15) - 7, y = w.groundY(x, z) - 1;
        if (w.get(x, y, z) === CROP && w.getAux(x, y, z) >= 3) { c.walk = true; return Math.atan2(x + 0.5 - c.x, z + 0.5 - c.z); }
      }
    }
    if (c.food < 3) {
      for (let k = 0; k < 14; k++) {
        const x = Math.floor(c.x) + ri(21) - 10, z = Math.floor(c.z) + ri(21) - 10, y = Math.floor(c.y) + ri(4) - 1;
        if (w.get(x, y, z) === WOOD && w.get(x, y - 1, z) !== WOOD && w.get(x, y + 1, z) === WOOD) { c.job = [x, y, z]; c.walk = true; return Math.atan2(x + 0.5 - c.x, z + 0.5 - c.z); }
      }
    }
    c.job = null;
    return ang;
  }
  villagerWork(c, cx, cy, cz) {
    const w = this.world;
    const here = w.get(cx, cy, cz);
    if (here === CROP && w.getAux(cx, cy, cz) >= 3) { w.set(cx, cy, cz, CROP, 0); c.meal = (c.meal || 0) + 1; this.fx.burst(c.x, c.y + 0.4, c.z, 6, 0xe0b040, 1.5); if (rnd() < 0.2) this.onEvent('harvest', c, [cx, cy, cz]); }
    if (c.eatCd > 0) return;
    // a town raises its hall near the hearth, once
    const vil = this.villages[c.vid];
    if (vil && vil.tier >= 2 && !vil.hall && c.ground && rnd() < 0.02 && Math.hypot(vil.x - c.x, vil.z - c.z) < 12) {
      for (let k = 0; k < 16; k++) {
        const a = rnd() * 6.283, r = 5 + rnd() * 5, hx = Math.round(vil.x + Math.cos(a) * r), hz = Math.round(vil.z + Math.sin(a) * r), hy = w.groundY(hx, hz);
        if (w.hall(hx, hy, hz)) { vil.hall = true; c.eatCd = 6; this.fx.burst(hx + 0.5, hy + 3, hz + 0.5, 30, 0xd9d0c0, 4); this.onEvent('hall', c); return; }
      }
    }
    // fish from the bank
    if ((c.meal || 0) < 2 && c.ground && w.surfAt(c.x + Math.sin(c.yaw) * 1.5, c.z + Math.cos(c.yaw) * 1.5) > 0) {
      for (const o of this.list) if (!o.dead && o.kind === 'minnow' && this.possessed !== o && Math.hypot(o.x - c.x, o.z - c.z) < 4) {
        this.fx.burst(o.x, w.surfAt(o.x, o.z), o.z, 8, 0xbfe6f7, 2.5); this.remove(o); c.meal = (c.meal || 0) + 1; c.eatCd = 12; this.skill(c, 'fisher', 2); this.onEvent('fish', c); return;
      }
    }
    // sow a field in rows near home
    if (c.ground && rnd() < 0.02 && (here === AIR || here === TUFT) && ((cx + cz) & 1) === 0 && Math.hypot(c.hx - c.x, c.hz - c.z) < 9 && Math.hypot(c.hx - c.x, c.hz - c.z) > 2.5) {
      const below = w.get(cx, cy - 1, cz);
      if (below === TURF || below === SOIL) { w.set(cx, cy - 1, cz, SOIL); w.set(cx, cy, cz, CROP, 0); c.eatCd = 2; this.skill(c, 'farmer', 0.3); return; }
    }
    if (c.job && Math.hypot(c.job[0] + 0.5 - c.x, c.job[2] + 0.5 - c.z) < 1.7) {
      const [x, y, z] = c.job; c.job = null; c.eatCd = 4;
      for (let k = 0; k < 9 && w.get(x, y + k, z) === WOOD; k++) w.set(x, y + k, z, AIR);
      c.food += 3; this.fx.burst(x + 0.5, y + 0.6, z + 0.5, 10, 0x8a5a34, 2.5); this.onEvent('chop', c);
      if (w.get(x + 1, y, z) === AIR && rnd() < 0.8) w.set(x + 1, y, z, SEED);
      return;
    }
    if (c.food >= 3 && c.ground) {
      c.eatCd = 3;
      const a = rnd() * 6.283, r = 3 + rnd() * 4, hx = Math.round(c.x + Math.cos(a) * r), hz = Math.round(c.z + Math.sin(a) * r), hy = w.groundY(hx, hz);
      const top = w.get(hx, hy - 1, hz);
      const nHuts = this.find(c, THATCH, 9, 30) ? 1 : 0, roll = rnd();
      const made = (top === TURF || top === SOIL) && Math.abs(hy - c.y) < 2.5 && (nHuts && roll < 0.2 ? w.well(hx, hy, hz) : nHuts && roll < 0.38 ? w.tower(hx, hy, hz) : w.hut(hx, hy, hz, (this.villages[c.vid]?.tier || 0) >= 3));
      if (made) {
        c.food = 0; c.hx = hx; c.hz = hz; this.fx.burst(hx + 0.5, hy + 1.5, hz + 0.5, 16, 0xd9b65a, 3); this.skill(c, 'builder', 2.5); this.onEvent('build', c);
      }
      return;
    }
    if (c.age > 120 && (c.meal || 0) >= 2 && this.counts.villager < 2 + 3 * (this.roofs || 0) && rnd() < (c.spouse ? 0.035 : 0.014) && this.find(c, THATCH, 4, 6)) { c.age = 0; c.meal = 0; const k = this.birth('villager', c.x, c.y + 0.2, c.z, c); if (k) { k.hx = c.hx; k.hz = c.hz; k.vid = c.vid; if (c.name) k.parents = c.spouse ? `${c.name} and ${c.spouse}` : c.name; this.onEvent('born', k); } }   // married couples are likelier to raise a family
  }

  flier(c, dt, ctl, night) {
    const w = this.world, kind = BEH[c.kind] || c.kind, bird = kind === 'songbird' || kind === 'owl';
    let dx = 0, dy = 0, dz = 0, sp = bird ? 5 : kind === 'butterfly' ? 1.7 : kind === 'bee' ? 2.8 : 2.2;
    const sleepy = ((kind === 'butterfly' || kind === 'bee') && night > 0.6) || (kind === 'songbird' && night > 0.75) || (kind === 'owl' && night < 0.4);
    if (ctl) { dx = ctl.x; dz = ctl.z; dy = ctl.up; sp = bird ? 8 : 6; c.rest = 0; }
    else if (c.rest > 0) {
      c.rest -= dt; c.vx = c.vy = c.vz = 0;
      if (sleepy) c.rest = Math.max(c.rest, 1);
      if (bird && rnd() < dt * (kind === 'owl' ? 0.08 : 0.25) && !sleepy) this.onEvent(kind === 'owl' ? 'hoot' : 'chirp', c);
      // the perch may have gone
      if (!w.solid(Math.floor(c.x), Math.floor(c.y - 0.3), Math.floor(c.z))) c.rest = 0;
      return;
    } else {
      c.retarget -= dt;
      const tx = c.tx - c.x, ty = c.ty - c.y, tz = c.tz - c.z, dist = Math.hypot(tx, ty, tz);
      if (dist < 0.6 && c.land) {
        c.rest = bird ? 3 + rnd() * 7 : kind === 'bee' ? 1 + rnd() : 2 + rnd() * 4; c.land = false; c.retarget = 0;
        if (kind === 'bee' && rnd() < 0.35) { // pollination: a new flower nearby
          const x = Math.floor(c.x) + ri(5) - 2, z = Math.floor(c.z) + ri(5) - 2, y = w.groundY(x, z);
          if (w.get(x, y - 1, z) === TURF && w.get(x, y, z) === AIR && !w.wet(x, y, z)) w.set(x, y, z, TUFT, ri(85) * 3);
        }
        return;
      }
      if (c.retarget <= 0 || dist < 0.6) {
        c.retarget = 2 + rnd() * 4; c.land = false;
        const range = bird ? 30 : 18;
        c.tx = Math.min(W - 2, Math.max(2, c.x + (rnd() - 0.5) * range));
        c.tz = Math.min(D - 2, Math.max(2, c.z + (rnd() - 0.5) * range));
        const gy = Math.max(w.groundY(c.tx, c.tz), w.surfAt(c.tx, c.tz));
        c.ty = Math.min(H - 2, gy + (kind === 'butterfly' ? 0.8 + rnd() * 1.6 : bird ? 3 + rnd() * 6 : 1.5 + rnd() * 3.5));
        if (kind !== 'glimmer' && (sleepy || rnd() < (bird ? 0.6 : kind === 'bee' ? 0.75 : 0.3))) {
          // pick somewhere to settle: birds like treetops, butterflies like flowers
          const t = this.find(c, bird ? LEAF : TUFT, 9, 12);
          if (t && w.get(t[0], t[1] + 1, t[2]) === AIR) { c.tx = t[0] + 0.5; c.ty = t[1] + (bird ? 1.02 : 0.9); c.tz = t[2] + 0.5; c.land = kind !== 'butterfly' || sleepy; c.retarget = 8; }
          else if (sleepy && w.surfAt(c.tx, c.tz) < 0) { c.ty = w.groundY(c.tx, c.tz) + 0.05; c.land = true; c.retarget = 8; }
        }
      } else { dx = tx / dist; dy = ty / dist; dz = tz / dist; }
      const wob = kind === 'butterfly' ? 1.3 : bird ? 0.15 : kind === 'bee' ? 0.3 : 0.5;
      dx += Math.sin(c.t * 2.1) * wob; dz += Math.cos(c.t * 1.7) * wob; dy += Math.sin(c.t * (kind === 'butterfly' ? 7 : 3.3)) * wob * 0.8;
    }
    const k = Math.min(1, dt * 3);
    c.vx += (dx * sp - c.vx) * k; c.vy += (dy * sp - c.vy) * k; c.vz += (dz * sp - c.vz) * k;
    const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt, nz = c.z + c.vz * dt;
    const free = (x, y, z) => { if (x < 0.5 || z < 0.5 || x > W - 0.5 || z > D - 0.5 || y < 0.3 || y > H - 0.5) return false; return !OPAQUE[w.get(Math.floor(x), Math.floor(y), Math.floor(z))] && !(w.surfAt(x, z) > y); };
    if (free(nx, c.y, c.z)) c.x = nx; else { c.vx *= -0.5; c.retarget = 0; }
    if (free(c.x, ny, c.z)) c.y = ny; else { c.vy = Math.abs(c.vy) * 0.5 + 0.5; c.retarget = 0; if (!free(c.x, c.y, c.z)) c.y += 3 * dt; }
    if (free(c.x, c.y, nz)) c.z = nz; else { c.vz *= -0.5; c.retarget = 0; }
    if (Math.hypot(c.vx, c.vz) > 0.3) c.yaw = lerpAngle(c.yaw, Math.atan2(c.vx, c.vz), Math.min(1, dt * 6));
    if (bird && c.eatCd <= 0) { // birds carry seeds about
      c.eatCd = 20 + rnd() * 30;
      const gy = w.groundY(c.x, c.z);
      if (w.get(Math.floor(c.x), gy, Math.floor(c.z)) === AIR && w.get(Math.floor(c.x), gy - 1, Math.floor(c.z)) === TURF && rnd() < 0.3) w.set(Math.floor(c.x), gy, Math.floor(c.z), SEED);
    }
  }
}
