// The drum kit: piece definitions, built-in layouts, procedural meshes and per-piece state
// (collision frame, hit flash, cymbal swing). Every piece can be moved, tilted, resized and
// retuned by the kit builder; diameter changes pitch and ring through the audio engine.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cymbalSurface } from './physics.js';

export const KINDS = {
  kick: { label: 'Kick', surface: null, dMin: 0.4, dMax: 0.66, depth: 0.4 },
  snare: { label: 'Snare', surface: 'drum', dMin: 0.28, dMax: 0.38, depth: 0.14 },
  tom: { label: 'Tom', surface: 'drum', dMin: 0.2, dMax: 0.46, depth: 0.22 },
  hihat: { label: 'Hi-hat', surface: 'cymbal', dMin: 0.3, dMax: 0.4, bellFrac: 0.2, bellHeight: 0.016 },
  crash: { label: 'Crash', surface: 'cymbal', dMin: 0.3, dMax: 0.51, bellFrac: 0.2, bellHeight: 0.024 },
  ride: { label: 'Ride', surface: 'cymbal', dMin: 0.45, dMax: 0.61, bellFrac: 0.24, bellHeight: 0.03 },
};

const inch = (n) => +(n * 0.0254).toFixed(4);

// Positions are the centre of the striking surface in kit space (player sits at the origin
// facing -Z). pitch tilts the surface toward the player, roll tilts it sideways (degrees).
export const PRESETS = {
  classic: {
    name: 'Classic 5-piece',
    color: '#8c1c22',
    pieces: [
      { id: 'kick', kind: 'kick', name: 'Kick', x: 0.04, y: 0, z: -0.5, diameter: inch(22), depth: 0.4 },
      { id: 'snare', kind: 'snare', name: 'Snare', x: -0.15, y: 0.66, z: -0.3, pitch: 8, roll: 0, diameter: inch(14), depth: 0.14 },
      { id: 'hihat', kind: 'hihat', name: 'Hi-hat', x: -0.47, y: 0.86, z: -0.3, pitch: 4, roll: -3, diameter: inch(14) },
      { id: 'tom1', kind: 'tom', name: 'Rack Tom 1', x: -0.1, y: 0.84, z: -0.56, pitch: 18, roll: -6, diameter: inch(10), depth: 0.2, tune: 1 },
      { id: 'tom2', kind: 'tom', name: 'Rack Tom 2', x: 0.18, y: 0.84, z: -0.56, pitch: 18, roll: 6, diameter: inch(12), depth: 0.22 },
      { id: 'tom3', kind: 'tom', name: 'Floor Tom', x: 0.46, y: 0.6, z: -0.28, pitch: 4, roll: 4, diameter: inch(16), depth: 0.4 },
      { id: 'crash1', kind: 'crash', name: 'Crash 16"', x: -0.42, y: 1.2, z: -0.66, pitch: 16, roll: -8, diameter: inch(16) },
      { id: 'crash2', kind: 'crash', name: 'Crash 18"', x: 0.38, y: 1.26, z: -0.8, pitch: 16, roll: 8, diameter: inch(18) },
      { id: 'ride', kind: 'ride', name: 'Ride 20"', x: 0.72, y: 1.0, z: -0.5, pitch: 10, roll: 14, diameter: inch(20) },
    ],
  },
  jazz: {
    name: 'Jazz 4-piece',
    color: '#2b4a6b',
    pieces: [
      { id: 'kick', kind: 'kick', name: 'Kick 18"', x: 0.04, y: 0, z: -0.46, diameter: inch(18), depth: 0.36, tune: 3 },
      { id: 'snare', kind: 'snare', name: 'Snare', x: -0.15, y: 0.64, z: -0.3, pitch: 10, diameter: inch(14), depth: 0.13, tune: 2 },
      { id: 'hihat', kind: 'hihat', name: 'Hi-hat', x: -0.47, y: 0.84, z: -0.3, pitch: 4, roll: -3, diameter: inch(14) },
      { id: 'tom1', kind: 'tom', name: 'Rack Tom 12"', x: 0.04, y: 0.8, z: -0.55, pitch: 18, diameter: inch(12), depth: 0.2, tune: 4 },
      { id: 'tom3', kind: 'tom', name: 'Floor Tom 14"', x: 0.44, y: 0.6, z: -0.28, pitch: 4, roll: 4, diameter: inch(14), depth: 0.35, tune: 3 },
      { id: 'crash1', kind: 'crash', name: 'Crash 16"', x: -0.4, y: 1.16, z: -0.64, pitch: 16, roll: -8, diameter: inch(16) },
      { id: 'ride', kind: 'ride', name: 'Ride 20"', x: 0.5, y: 1.04, z: -0.68, pitch: 12, roll: 10, diameter: inch(20), tune: -1 },
    ],
  },
  rock: {
    name: 'Big Rock',
    color: '#151515',
    pieces: [
      { id: 'kick', kind: 'kick', name: 'Kick 24"', x: 0.04, y: 0, z: -0.52, diameter: inch(24), depth: 0.46, tune: -1 },
      { id: 'snare', kind: 'snare', name: 'Snare', x: -0.15, y: 0.67, z: -0.3, pitch: 8, diameter: inch(14), depth: 0.17, tune: -1 },
      { id: 'hihat', kind: 'hihat', name: 'Hi-hat 15"', x: -0.48, y: 0.88, z: -0.3, pitch: 4, roll: -3, diameter: inch(15) },
      { id: 'tom1', kind: 'tom', name: 'Rack Tom 13"', x: -0.08, y: 0.88, z: -0.58, pitch: 18, roll: -6, diameter: inch(13), depth: 0.24, tune: -1 },
      { id: 'tom2', kind: 'tom', name: 'Floor Tom 16"', x: 0.42, y: 0.6, z: -0.26, pitch: 4, roll: 4, diameter: inch(16), depth: 0.4, tune: -1 },
      { id: 'tom3', kind: 'tom', name: 'Floor Tom 18"', x: 0.64, y: 0.56, z: -0.06, pitch: 4, roll: 6, diameter: inch(18), depth: 0.42, tune: -2 },
      { id: 'crash1', kind: 'crash', name: 'Crash 18"', x: -0.44, y: 1.24, z: -0.66, pitch: 16, roll: -8, diameter: inch(18) },
      { id: 'crash2', kind: 'crash', name: 'Crash 19"', x: 0.28, y: 1.32, z: -0.84, pitch: 16, roll: 6, diameter: inch(19), tune: -1 },
      { id: 'ride', kind: 'ride', name: 'Ride 22"', x: 0.78, y: 1.02, z: -0.42, pitch: 10, roll: 14, diameter: inch(22), tune: -1 },
    ],
  },
  compact: {
    name: 'Compact (small play space)',
    color: '#5a6b2a',
    pieces: [
      { id: 'kick', kind: 'kick', name: 'Kick 20"', x: 0.04, y: 0, z: -0.42, diameter: inch(20), depth: 0.36 },
      { id: 'snare', kind: 'snare', name: 'Snare', x: -0.12, y: 0.66, z: -0.28, pitch: 8, diameter: inch(13), depth: 0.13 },
      { id: 'hihat', kind: 'hihat', name: 'Hi-hat 13"', x: -0.4, y: 0.84, z: -0.28, pitch: 4, roll: -3, diameter: inch(13) },
      { id: 'tom1', kind: 'tom', name: 'Rack Tom 10"', x: 0.08, y: 0.82, z: -0.46, pitch: 18, diameter: inch(10), depth: 0.18, tune: 1 },
      { id: 'tom3', kind: 'tom', name: 'Floor Tom 14"', x: 0.36, y: 0.6, z: -0.24, pitch: 4, roll: 4, diameter: inch(14), depth: 0.33 },
      { id: 'crash1', kind: 'crash', name: 'Crash 16"', x: -0.32, y: 1.12, z: -0.52, pitch: 18, roll: -8, diameter: inch(16) },
      { id: 'ride', kind: 'ride', name: 'Ride 20"', x: 0.48, y: 1.0, z: -0.5, pitch: 12, roll: 12, diameter: inch(20) },
    ],
  },
};

// Lane colours, shared with the note highway.
export const PIECE_COLORS = {
  kick: '#ff8a2a', snare: '#ff3b4a', hihat: '#ffd23a', tom1: '#3aa0ff', tom2: '#43d17a', tom3: '#b46bff',
  crash1: '#3af0e0', crash2: '#9ff03a', ride: '#ff6bd5',
};
export const colorFor = (id, kind) => PIECE_COLORS[id] || ({ tom: '#3aa0ff', crash: '#3af0e0', ride: '#ff6bd5' })[kind] || '#ffffff';

// ---------------------------------------------------------------- textures

let _tex = null;
function textures() {
  if (_tex) return _tex;
  const mk = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const head = mk(256, 256, (g, w, h) => {
    g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h);
    const id = g.getImageData(0, 0, w, h);
    for (let i = 0; i < id.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n;
    }
    g.putImageData(id, 0, 0);
    g.strokeStyle = 'rgba(0,0,0,0.06)'; g.lineWidth = 3;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.47, 0, Math.PI * 2); g.stroke();
    // worn patch near the centre from playing
    const grd = g.createRadialGradient(w / 2, h / 2 + 10, 2, w / 2, h / 2 + 10, 44);
    grd.addColorStop(0, 'rgba(90,80,60,0.14)'); grd.addColorStop(1, 'rgba(90,80,60,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
  const lathe = mk(8, 512, (g, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = 150 + Math.sin(y * 1.7) * 30 + Math.random() * 40;
      g.fillStyle = `rgb(${v},${v * 0.8},${v * 0.45})`;
      g.fillRect(0, y, w, 1);
    }
  });
  lathe.wrapS = lathe.wrapT = THREE.RepeatWrapping;
  const reso = mk(512, 512, (g, w, h) => {
    g.fillStyle = '#111'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4efe6';
    g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#16120f';
    g.font = 'bold 92px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('RIMSHOT', w / 2, h / 2 - 10);
    g.font = '28px Georgia, serif';
    g.fillText('— drum studio —', w / 2, h / 2 + 62);
    g.beginPath(); g.arc(w / 2, h * 0.78, 34, 0, Math.PI * 2); g.lineWidth = 6; g.stroke();
  });
  _tex = { head, lathe, reso };
  return _tex;
}

const chromeMat = () => new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 1, roughness: 0.22 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.8, roughness: 0.5 });
const sharedChrome = chromeMat();

function shellMat(color) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
}

function headMat() {
  return new THREE.MeshStandardMaterial({ map: textures().head, roughness: 0.75, metalness: 0, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0 });
}

function lugGeometry(R, depth, count, wide = false) {
  const geos = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.014, wide ? depth * 0.8 : 0.045, 0.02);
    g.translate(0, wide ? -depth / 2 : -depth * 0.3, 0);
    const m = new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeTranslation(0, 0, R + 0.008));
    g.applyMatrix4(m);
    geos.push(g);
  }
  return mergeGeometries(geos);
}

function cymbalGeometry(kindDef, R) {
  const piece = { radius: R, bellFrac: kindDef.bellFrac, bellHeight: kindDef.bellHeight };
  const pts = [];
  const N = 40;
  for (let i = 0; i <= N; i++) { const r = (i / N) * R; pts.push(new THREE.Vector2(Math.max(0.004, r), cymbalSurface(piece, r))); }
  for (let i = N; i >= 0; i--) { const r = (i / N) * R; pts.push(new THREE.Vector2(Math.max(0.004, r), cymbalSurface(piece, r) - 0.0022 - (1 - i / N) * 0.002)); }
  const g = new THREE.LatheGeometry(pts, 64);
  g.computeVertexNormals();
  return g;
}

function cymbalMat(kind) {
  const t = textures().lathe;
  return new THREE.MeshStandardMaterial({
    color: kind === 'ride' ? 0xc9a24c : 0xd9ae55, map: t, metalness: 0.95, roughness: kind === 'ride' ? 0.42 : 0.32,
    side: THREE.DoubleSide, emissive: new THREE.Color(0xffd27a), emissiveIntensity: 0,
  });
}

// ---------------------------------------------------------------- pieces

let _uid = 0;

export class Piece {
  constructor(spec, kitColor) {
    this.spec = { pitch: 0, roll: 0, yaw: 0, tune: 0, gain: 1, ...spec };
    this.id = this.spec.id || `${this.spec.kind}${++_uid}`;
    this.spec.id = this.id;
    this.kind = this.spec.kind;
    this.kitColor = kitColor;
    this.group = new THREE.Group();
    this.group.userData.piece = this;
    this.swing = new THREE.Group(); // collision frame (cymbals wobble)
    this.group.add(this.swing);
    this.invMatrix = new THREE.Matrix4();
    this.center = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.flash = 0;
    this.pulse = 0;
    this.sw = { ax: 0, az: 0, vx: 0, vz: 0 };
    this.chokeHeld = false;
    this.stand = new THREE.Group();
    this.applyKind();
    this.buildMesh();
  }

  applyKind() {
    const k = KINDS[this.kind];
    this.surface = k.surface;
    this.strikeable = !!k.surface;
    this.bellFrac = k.bellFrac || 0;
    this.bellHeight = k.bellHeight || 0;
  }

  get diameter() { return this.spec.diameter; }
  get radius() { return this.spec.diameter / 2; }
  get tune() { return this.spec.tune || 0; }
  get gain() { return this.spec.gain ?? 1; }
  get name() { return this.spec.name || KINDS[this.kind].label; }

  disposeMesh() {
    for (const o of [this.swing, this.stand]) {
      for (const c of [...o.children]) {
        if (c.userData.keep) continue; // e.g. highway target rings parked on the head
        o.remove(c);
        c.traverse((m) => { if (m.geometry && !m.userData.keep) m.geometry.dispose(); });
      }
    }
    for (const c of [...this.group.children]) if (c !== this.swing) this.group.remove(c);
  }

  buildMesh() {
    this.disposeMesh();
    const R = this.radius;
    const s = this.spec;
    const color = s.color || this.kitColor;
    this.rimMat = chromeMat();
    this.rimMat.emissive = new THREE.Color(0x66ccff);
    this.rimMat.emissiveIntensity = 0;
    if (this.kind === 'snare' || this.kind === 'tom') {
      const depth = s.depth || KINDS[this.kind].depth;
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.995, R * 0.995, depth, 48, 1, true), shellMat(color));
      shell.position.y = -depth / 2 - 0.004;
      this.headMat = headMat();
      const head = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 48), this.headMat);
      head.rotation.x = -Math.PI / 2; head.position.y = 0.0005;
      const bottom = new THREE.Mesh(new THREE.CircleGeometry(R * 0.98, 32), new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.8, side: THREE.DoubleSide }));
      bottom.rotation.x = Math.PI / 2; bottom.position.y = -depth - 0.004;
      const rimTop = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0065, 8, 56), this.rimMat);
      rimTop.rotation.x = Math.PI / 2; rimTop.position.y = 0.006;
      const rimBot = new THREE.Mesh(new THREE.TorusGeometry(R, 0.006, 6, 48), sharedChrome);
      rimBot.rotation.x = Math.PI / 2; rimBot.position.y = -depth - 0.004;
      const lugs = new THREE.Mesh(lugGeometry(R, depth, this.kind === 'snare' ? 10 : 8, this.kind === 'snare'), sharedChrome);
      lugs.position.y = -0.004;
      this.swing.add(shell, head, bottom, rimTop, rimBot, lugs);
      if (this.kind === 'snare') {
        const strainer = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.025), sharedChrome);
        strainer.position.set(R + 0.022, -depth / 2, 0);
        this.swing.add(strainer);
      }
      this.depth = depth;
    } else if (this.kind === 'kick') {
      const depth = s.depth || KINDS.kick.depth;
      const body = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(R, R, depth, 56, 1, true), shellMat(color));
      shell.rotation.x = Math.PI / 2; shell.position.z = -depth / 2;
      this.headMat = headMat();
      const batter = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 48), this.headMat);
      batter.position.z = 0.002;
      const reso = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 48), new THREE.MeshStandardMaterial({ map: textures().reso, roughness: 0.6 }));
      reso.position.z = -depth - 0.002; reso.rotation.y = Math.PI;
      const hoopMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.5 });
      const hoopA = new THREE.Mesh(new THREE.TorusGeometry(R + 0.006, 0.014, 8, 56), hoopMat);
      const hoopB = hoopA.clone(); hoopB.position.z = -depth;
      const lugs = new THREE.Mesh(lugGeometry(R, depth, 10, true), sharedChrome);
      lugs.rotation.x = Math.PI / 2;
      body.add(shell, batter, reso, hoopA, hoopB, lugs);
      // spurs
      for (const sx of [-1, 1]) {
        const spur = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, R * 1.1, 6), sharedChrome);
        spur.position.set(sx * R * 0.95, -R * 0.55, -depth * 0.6);
        spur.rotation.z = sx * 0.5;
        body.add(spur);
      }
      this.swing.add(body);
      // pedal and beater (in front of the batter head)
      const pedal = new THREE.Group();
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.26), darkMetal);
      board.position.set(0, -R + 0.03, 0.2); board.rotation.x = -0.25;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.05), darkMetal);
      frame.position.set(0, -R + 0.01, 0.06);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), sharedChrome);
      post.position.set(0.06, -R + 0.11, 0.06);
      const beaterPivot = new THREE.Group();
      beaterPivot.position.set(0, -R + 0.2, 0.08);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 6), sharedChrome);
      rod.position.y = 0.1;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.6 }));
      ball.position.y = 0.2;
      beaterPivot.add(rod, ball);
      pedal.add(board, frame, post, beaterPivot);
      this.beater = beaterPivot;
      this.beaterBoard = board;
      this.swing.add(pedal);
      this.depth = depth;
    } else {
      // cymbals and hats
      const kd = KINDS[this.kind];
      this.cymMat = cymbalMat(this.kind);
      const geo = cymbalGeometry(kd, R);
      const top = new THREE.Mesh(geo, this.cymMat);
      const felt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 12), new THREE.MeshStandardMaterial({ color: 0x8a1f1f, roughness: 1 }));
      felt.position.y = kd.bellHeight + 0.006;
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.02, 8), darkMetal);
      nut.position.y = kd.bellHeight + 0.018;
      this.swing.add(top, felt, nut);
      if (this.kind === 'hihat') {
        const bottom = new THREE.Mesh(geo, cymbalMat('hihat'));
        bottom.rotation.x = Math.PI;
        bottom.position.y = -0.006 + kd.bellHeight * 0.0;
        this.hatBottom = bottom;
        this.group.add(bottom);
      }
    }
    this.buildStand();
    this.applyTransform();
  }

  buildStand() {
    const m = sharedChrome;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 8), m);
    const legs = new THREE.Group();
    if (this.kind !== 'kick') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.36, 6), m);
        leg.position.set(Math.cos(a) * 0.12, 0.11, Math.sin(a) * 0.12);
        leg.rotation.z = Math.cos(a) * 0.95; leg.rotation.x = -Math.sin(a) * 0.95;
        legs.add(leg);
      }
      this.stand.add(rod, legs);
    }
    if (this.kind === 'hihat') {
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.26), darkMetal);
      pedal.position.set(0.0, 0.03, 0.18); pedal.rotation.x = -0.2;
      this.hatPedal = pedal;
      this.stand.add(pedal);
    }
    this.standRod = rod; this.standLegs = legs;
  }

  // Position the group from the spec. floorY is the floor height in kit space.
  applyTransform(floorY = this._floorY ?? 0) {
    this._floorY = floorY;
    const s = this.spec;
    const d2r = Math.PI / 180;
    if (this.kind === 'kick') {
      this.group.position.set(s.x, floorY + this.radius, s.z);
      this.group.rotation.set(0, (s.yaw || 0) * d2r, 0);
      this.stand.visible = false;
    } else {
      this.group.position.set(s.x, s.y, s.z);
      this.group.rotation.set((s.pitch || 0) * d2r, (s.yaw || 0) * d2r, (s.roll || 0) * d2r, 'YXZ');
      // stand from floor to under the piece
      const under = this.kind === 'snare' || this.kind === 'tom' ? (this.depth || 0.2) * Math.cos((s.pitch || 0) * d2r) + 0.02 : 0.02;
      const top = Math.max(floorY + 0.1, s.y - under);
      const h = top - floorY;
      this.stand.position.set(s.x, floorY, s.z);
      this.standRod.scale.set(1, h, 1);
      this.standRod.position.y = h / 2;
      this.stand.visible = true;
    }
  }

  // world matrices / collision frame; call after the kit root moves or a cymbal swings
  updateFrame() {
    this.swing.updateWorldMatrix(true, false);
    this.invMatrix.copy(this.swing.matrixWorld).invert();
    this.center.setFromMatrixPosition(this.swing.matrixWorld);
    this.normal.set(0, 1, 0).transformDirection(this.swing.matrixWorld);
  }

  // Hit reaction: flash the head, swing a cymbal around the hit point.
  react(vel, localPoint) {
    this.flash = Math.min(1, this.flash + 0.35 + vel * 0.6);
    if (this.surface === 'cymbal' && localPoint) {
      const r = Math.hypot(localPoint.x, localPoint.z) || 1;
      const k = vel * 6 * Math.min(1, r / this.radius + 0.2);
      // pushing down at +x tilts about -z, pushing down at +z tilts about +x
      this.sw.vz -= (localPoint.x / r) * k;
      this.sw.vx += (localPoint.z / r) * k;
    }
    if (this.kind === 'kick' && this.beater) this.beaterT = 1;
  }

  update(dt, hatOpen = 0) {
    if (this.surface === 'cymbal') {
      const w = this.sw;
      const k = this.kind === 'ride' ? 32 : 45, c = this.chokeHeld ? 25 : 1.4;
      w.vx += (-k * w.ax - c * w.vx) * dt; w.vz += (-k * w.az - c * w.vz) * dt;
      w.ax += w.vx * dt; w.az += w.vz * dt;
      const lim = this.kind === 'hihat' ? 0.04 : 0.25;
      w.ax = Math.max(-lim, Math.min(lim, w.ax)); w.az = Math.max(-lim, Math.min(lim, w.az));
      this.swing.rotation.set(w.ax, 0, w.az);
    }
    if (this.kind === 'hihat') {
      this.swing.position.y = hatOpen * 0.02;
      if (this.hatPedal) this.hatPedal.rotation.x = -0.05 - hatOpen * 0.25;
    }
    if (this.beater) {
      this.beaterT = Math.max(0, (this.beaterT || 0) - dt * 9);
      const a = Math.sin(Math.min(1, this.beaterT) * Math.PI);
      this.beater.rotation.x = 0.55 - a * 0.6;
      if (this.beaterBoard) this.beaterBoard.rotation.x = -0.25 + a * 0.15;
    }
    this.flash = Math.max(0, this.flash - dt * 5);
    this.pulse = Math.max(0, this.pulse - dt * 4);
    if (this.headMat) this.headMat.emissiveIntensity = this.flash * 0.35;
    if (this.cymMat) this.cymMat.emissiveIntensity = this.flash * 0.25;
    if (this.rimMat) this.rimMat.emissiveIntensity = this.pulse * 1.6;
    this.updateFrame();
  }
}

export class Kit {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'kit';
    this.pieces = [];
    this.presetKey = 'classic';
    this.color = '#8c1c22';
    this.offset = { height: 0, forward: 0, yaw: 0 };
    this.listeners = { add: [], remove: [] };
  }

  on(ev, fn) { this.listeners[ev].push(fn); }

  load(preset) {
    for (const p of [...this.pieces]) this.remove(p);
    this.color = preset.color || '#8c1c22';
    for (const spec of preset.pieces) this.add({ ...spec });
    this.applyOffset();
  }

  add(spec) {
    const p = new Piece(spec, this.color);
    this.root.add(p.group, p.stand);
    this.pieces.push(p);
    p.applyTransform(this.floorY());
    p.updateFrame();
    for (const fn of this.listeners.add) fn(p);
    return p;
  }

  remove(p) {
    this.root.remove(p.group, p.stand);
    p.disposeMesh();
    this.pieces = this.pieces.filter((q) => q !== p);
    for (const fn of this.listeners.remove) fn(p);
  }

  get(id) { return this.pieces.find((p) => p.id === id); }
  byKind(kind) { return this.pieces.filter((p) => p.kind === kind); }

  floorY() { return -this.offset.height; }

  applyOffset() {
    this.root.position.set(0, this.offset.height, -this.offset.forward);
    this.root.rotation.y = this.offset.yaw;
    this.root.updateMatrixWorld(true);
    for (const p of this.pieces) { p.applyTransform(this.floorY()); p.updateFrame(); }
  }

  setColor(c) {
    this.color = c;
    for (const p of this.pieces) { p.kitColor = c; if (!p.spec.color) p.buildMesh(); }
  }

  serialize(name) {
    return { name: name || 'Custom kit', color: this.color, offset: { ...this.offset }, pieces: this.pieces.map((p) => ({ ...p.spec })) };
  }

  update(dt, hatOpen) {
    for (const p of this.pieces) p.update(dt, hatOpen);
  }
}
