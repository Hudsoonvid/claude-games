// The drum kit: piece definitions, built-in layouts, procedural meshes and per-piece state
// (collision frame, hit flash, cymbal swing). Every piece can be moved, tilted, resized and
// retuned by the kit builder; diameter changes pitch and ring through the audio engine.
import * as THREE from 'three';
import { cymbalSurface } from './physics.js';
import { mats, buildDrum, buildKick, buildCymbalHardware, cymbalMaterial, StandRig, footboardGroup, floorLegAngle } from './hardware.js';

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

// ---------------------------------------------------------------- meshes

const isFloorTom = (spec) => spec.kind === 'tom' && (spec.floor ?? (spec.depth || KINDS.tom.depth) >= 0.3);

function cymbalGeometry(kindDef, R) {
  const piece = { radius: R, bellFrac: kindDef.bellFrac, bellHeight: kindDef.bellHeight };
  const pts = [];
  const N = 56;
  // cymbals taper: thick at the bell (~2.5 mm) to thin at the edge (~0.9 mm)
  for (let i = 0; i <= N; i++) { const r = (i / N) * R; pts.push(new THREE.Vector2(Math.max(0.004, r), cymbalSurface(piece, r))); }
  for (let i = N; i >= 0; i--) { const r = (i / N) * R; pts.push(new THREE.Vector2(Math.max(0.004, r), cymbalSurface(piece, r) - 0.0009 - (1 - i / N) * 0.0016)); }
  const g = new THREE.LatheGeometry(pts, 96);
  g.computeVertexNormals();
  return g;
}

const mesh = (geo, mat) => new THREE.Mesh(geo, mat);
const cyl = (rt, rb, h, mat, seg = 12) => () => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);

// ---------------------------------------------------------------- pieces

let _uid = 0;

export class Piece {
  static glow = false; // light up heads and cymbals on hits (off: they behave like real ones)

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
    this.press = 0; // how hard a stick or hand is pressing into the head (0..1), drawn as a dent
    this.sw = { ax: 0, az: 0, vx: 0, vz: 0 };
    this.chokeHeld = false;
    this.stand = new THREE.Group(); // in kit space
    this.rig = new StandRig(this.stand);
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
  get floorTom() { return isFloorTom(this.spec); }

  disposeMesh() {
    for (const c of [...this.swing.children]) {
      if (c.userData.keep) continue; // e.g. highway target rings parked on the head
      this.swing.remove(c);
      c.traverse((m) => { if (m.geometry && !m.userData.keep && !m.userData.keepGeo) m.geometry.dispose(); });
    }
    for (const c of [...this.group.children]) if (c !== this.swing) this.group.remove(c);
    this.headMesh = this.headMat = this.cymMat = this.beater = this.kickBoard = this.chain = null;
  }

  buildMesh() {
    this.disposeMesh();
    const R = this.radius;
    const s = this.spec;
    const color = s.color || this.kitColor;
    if (this.kind === 'snare' || this.kind === 'tom') {
      const depth = s.depth || KINDS[this.kind].depth;
      const d = buildDrum({ R, depth, color, snare: this.kind === 'snare', floor: this.floorTom });
      this.swing.add(...d.list);
      this.headMesh = d.head; this.headMat = d.headMat; this.rimMat = d.rimMat;
      this.depth = depth;
    } else if (this.kind === 'kick') {
      const depth = s.depth || KINDS.kick.depth;
      const d = buildKick({ R, depth, color });
      this.swing.add(...d.list);
      this.headMesh = d.head; this.headMat = d.headMat;
      this.beater = d.beater; this.kickBoard = d.board; this.chain = d.chain; this.camY = d.camY;
      this.rimMat = null;
      this.depth = depth;
    } else {
      const kd = KINDS[this.kind];
      this.cymMat = cymbalMaterial(this.kind, kd.bellFrac);
      const geo = cymbalGeometry(kd, R);
      const top = mesh(geo, this.cymMat);
      top.castShadow = top.receiveShadow = true;
      this.swing.add(top, ...buildCymbalHardware(this.kind, kd.bellHeight));
      if (this.kind === 'hihat') {
        const bottom = mesh(geo, cymbalMaterial('hihat', kd.bellFrac));
        bottom.rotation.x = Math.PI;
        bottom.position.y = -0.006;
        bottom.castShadow = bottom.receiveShadow = true;
        this.hatBottom = bottom;
        this.group.add(bottom);
      }
    }
    this.applyTransform();
  }

  // Position the group from the spec. floorY is the floor height in kit space.
  applyTransform(floorY = this._floorY ?? 0) {
    this._floorY = floorY;
    const s = this.spec;
    const d2r = Math.PI / 180;
    if (this.kind === 'kick') {
      this.group.position.set(s.x, floorY + this.radius, s.z);
      this.group.rotation.set(0, (s.yaw || 0) * d2r, 0);
    } else {
      this.group.position.set(s.x, s.y, s.z);
      this.group.rotation.set((s.pitch || 0) * d2r, (s.yaw || 0) * d2r, (s.roll || 0) * d2r, 'YXZ');
    }
    this.layoutStand();
  }

  // Re-pose the stand (or legs) to hold the piece where it is now.
  layoutStand() {
    const rig = this.rig;
    const m = mats();
    rig.begin();
    const fy = this._floorY ?? 0;
    this.group.updateMatrix();
    const G = this.group.matrix;
    const P = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(G);
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const C = P(0, 0, 0);
    const out = V3(C.x, 0, C.z);
    if (out.lengthSq() < 1e-4) out.set(0, 0, -1);
    out.normalize();
    const outYaw = Math.atan2(out.z, out.x);
    const q = new THREE.Quaternion().setFromRotationMatrix(G);
    const R = this.radius, depth = this.depth || 0;
    const k = this.kind;
    if (k === 'crash' || k === 'ride') {
      const T = P(0, -0.008, 0), T2 = P(0, -0.065, 0);
      const base = V3(C.x + out.x * 0.27, fy, C.z + out.z * 0.27);
      const top = rig.tripod('s', base, Math.min(T2.y - 0.17, fy + 1.25), 0.28, outYaw + Math.PI / 3);
      rig.tube('boom', 0.0085, top, T2);
      const dir = T2.clone().sub(top).normalize();
      const tail = top.clone().addScaledVector(dir, -0.14);
      rig.tube('boomTail', 0.0085, top, tail);
      rig.node('weight', cyl(0.017, 0.017, 0.05, m.chrome, 16), tail, new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir));
      rig.node('boomClamp', () => mesh(new THREE.BoxGeometry(0.036, 0.04, 0.036), m.darkMetal), top);
      rig.tube('tiltRod', 0.0055, T2, T, m.darkMetal);
      rig.node('tilter', cyl(0.012, 0.012, 0.03, m.darkMetal), T2, q);
    } else if (k === 'hihat') {
      const S = P(0, -0.006 - this.bellHeight - 0.012, 0);
      const base = V3(S.x, fy, S.z);
      rig.tripod('s', base, S.y - 0.01, 0.25, outYaw);
      rig.node('cup', cyl(0.022, 0.012, 0.012, m.darkMetal, 16), S);
      rig.node('cupFelt', cyl(0.019, 0.019, 0.008, m.felt, 16), V3(S.x, S.y + 0.009, S.z));
      const toP = out.clone().negate();
      const heel = V3(base.x + toP.x * 0.36, fy + 0.03, base.z + toP.z * 0.36);
      this.hatBoard = rig.node('board', footboardGroup, heel);
      this.hatBoard.rotation.y = Math.atan2(-out.x, -out.z);
      rig.node('pframe', () => mesh(new THREE.BoxGeometry(0.1, 0.012, 0.09), m.footboard), V3(base.x + toP.x * 0.07, fy + 0.006, base.z + toP.z * 0.07), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), this.hatBoard.rotation.y));
      rig.tube('pull', 0.0045, V3(base.x + toP.x * 0.07, fy + 0.012, base.z + toP.z * 0.07), V3(base.x, fy + 0.07, base.z), m.satin);
    } else if (k === 'snare') {
      const Sb = P(0, -depth - 0.022, 0);
      const hub = V3(Sb.x, Sb.y - 0.07, Sb.z);
      rig.tripod('s', V3(hub.x, fy, hub.z), hub.y - 0.018, 0.26, outYaw);
      rig.node('hub', () => mesh(new THREE.SphereGeometry(0.019, 16, 12), m.darkMetal), hub);
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + (i / 3) * Math.PI * 2;
        const A = P(Math.cos(a) * (R + 0.004), -depth - 0.017, Math.sin(a) * (R + 0.004));
        const K = P(Math.cos(a) * R * 0.45, -depth - 0.065, Math.sin(a) * R * 0.45);
        rig.tube('armA' + i, 0.0062, hub, K);
        rig.tube('armB' + i, 0.005, K, A);
        rig.node('tip' + i, () => mesh(new THREE.SphereGeometry(0.008, 10, 8), m.rubber), A);
      }
    } else if (k === 'tom' && !this.floorTom) {
      const Bk = P(0, -depth * 0.38, -R - 0.026);
      const base = V3(Bk.x + out.x * 0.15, fy, Bk.z + out.z * 0.15);
      const top = rig.tripod('s', base, Bk.y - 0.15, 0.27, outYaw + Math.PI / 3);
      const elbow = V3(top.x, top.y + 0.07, top.z);
      rig.tube('post', 0.0095, top, elbow);
      rig.node('ball', () => mesh(new THREE.SphereGeometry(0.017, 16, 12), m.darkMetal), elbow);
      rig.tube('arm', 0.0085, elbow, Bk);
    } else if (k === 'tom') {
      for (let i = 0; i < 3; i++) {
        const a = floorLegAngle(i);
        const B = P(Math.cos(a) * (R + 0.024), -depth * 0.3, Math.sin(a) * (R + 0.024));
        const d = V3(B.x - C.x, 0, B.z - C.z).normalize();
        const F = V3(B.x + d.x * 0.07, fy + 0.012, B.z + d.z * 0.07);
        rig.tube('leg' + i, 0.0078, V3(B.x, B.y + 0.035, B.z), F);
        rig.node('foot' + i, cyl(0.012, 0.014, 0.024, m.rubber), F);
      }
    }
    rig.end();
  }

  // world matrices / collision frame; call after the kit root moves or a cymbal swings
  updateFrame() {
    this.swing.updateWorldMatrix(true, false);
    this.invMatrix.copy(this.swing.matrixWorld).invert();
    this.center.setFromMatrixPosition(this.swing.matrixWorld);
    this.normal.set(0, 1, 0).transformDirection(this.swing.matrixWorld);
  }

  // Hit reaction: dent and ripple the head where it was struck, swing a cymbal around the hit point.
  react(vel, localPoint) {
    if (Piece.glow) this.flash = Math.min(1, this.flash + 0.35 + vel * 0.6);
    if (this.headMat) {
      const u = this.headMat.userData.head;
      if (this.kind === 'kick') u.uHitPos.value.set(0, -this.radius + 0.39);
      else if (localPoint) u.uHitPos.value.set(localPoint.x, -localPoint.z);
      else u.uHitPos.value.set(0, 0.02);
      u.uHitAmp.value = (this.kind === 'kick' ? 0.006 : 0.0048) * (0.3 + vel);
      u.uHitAge.value = 0;
    }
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
      this.swing.position.y = hatOpen * 0.022;
      if (this.hatBoard) this.hatBoard.rotation.x = 0.06 + hatOpen * 0.2;
    }
    if (this.beater) {
      this.beaterT = Math.max(0, (this.beaterT || 0) - dt * 9);
      const a = Math.sin(Math.min(1, this.beaterT) * Math.PI);
      this.beater.rotation.x = 0.5 - a * 0.68;
      if (this.kickBoard) this.kickBoard.rotation.x = 0.3 - a * 0.2;
      if (this.chain && this.kickBoard) {
        const b = this.kickBoard;
        const toe = new THREE.Vector3(0.02, b.position.y + Math.sin(b.rotation.x) * 0.24, b.position.z - Math.cos(b.rotation.x) * 0.24);
        const camA = this.beater.rotation.x - 0.5;
        const top = new THREE.Vector3(0.02, this.camY - 0.01 + Math.sin(camA) * 0.02, 0.06 + 0.022 * Math.cos(camA));
        const d = toe.clone().sub(top);
        this.chain.position.copy(top).addScaledVector(d, 0.5);
        this.chain.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
        this.chain.scale.set(1, d.length(), 1);
      }
    }
    if (this.headMat) {
      const u = this.headMat.userData.head;
      u.uHitAge.value = Math.min(10, u.uHitAge.value + dt);
      u.uPress.value += ((this.press * 0.006) - u.uPress.value) * Math.min(1, dt * 30);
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
    p.rig.clear();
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
