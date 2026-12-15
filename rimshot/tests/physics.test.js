// Strike-detection tests: run with `node tests/physics.test.js`.
import * as THREE from 'three';
import { Stick, stepStick, sweepPiece, DEFAULT_PHYSICS, STICK } from '../src/physics.js';

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails++; console.error('FAIL:', msg); } };

const cfg = { ...DEFAULT_PHYSICS, lookaheadMs: 0 };

function piece(kind, R, pos, tiltX = 0, extra = {}) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, 0, 0));
  const m = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
  return { id: kind, kind, surface: kind === 'cymbal' ? 'cymbal' : 'drum', strikeable: true, radius: R, invMatrix: m.clone().invert(), bellFrac: 0.22, bellHeight: 0.025, ...extra };
}

// Grip pose such that the stick (pitched by `pitchDeg`, yawed by yawDeg) puts its tip at `tip`.
function gripFor(tip, pitchDeg, yawDeg = 0) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchDeg * Math.PI / 180, yawDeg * Math.PI / 180, 0, 'YXZ'));
  const pos = tip.clone().sub(new THREE.Vector3(0, 0, -STICK.tipFromGrip).applyQuaternion(q));
  return { pos, q };
}

function run(stick, poses, pieces, c = cfg, fps = 90) {
  const hits = [];
  let t = 0;
  for (const p of poses) {
    t += 1 / fps;
    stepStick(stick, p.pos, p.q, 1 / fps, pieces, c, (h) => hits.push(h), { time: t, whipGain: 0 });
  }
  return hits;
}

function stroke(tipXZ, yFrom, yTo, frames, pitch = -25) {
  const poses = [];
  for (let i = 0; i <= frames; i++) {
    const y = yFrom + (yTo - yFrom) * (i / frames);
    poses.push(gripFor(new THREE.Vector3(tipXZ.x, y, tipXZ.z), pitch));
  }
  return poses;
}

const snare = piece('snare', 0.178, new THREE.Vector3(0, 0.66, -0.3));

// 1. a fast downstroke through the centre: exactly one hit, centre zone, loud
{
  const s = new Stick('R');
  const hits = run(s, stroke({ x: 0, z: -0.3 }, 0.76, 0.6, 3), [snare]); // ~5 m/s
  ok(hits.length === 1, `one hit for a downstroke (got ${hits.length})`);
  ok(hits[0]?.zone === 'center', `centre zone (got ${hits[0]?.zone})`);
  ok(hits[0]?.vel > 0.8, `fast stroke is loud (vel ${hits[0]?.vel?.toFixed(2)})`);
}

// 2. a soft stroke gives a low velocity
{
  const s = new Stick('R');
  const hits = run(s, stroke({ x: 0, z: -0.3 }, 0.67, 0.655, 6), [snare]); // ~0.2 m/s
  ok(hits.length === 1 && hits[0].vel < 0.2, `soft stroke is quiet (vel ${hits[0]?.vel?.toFixed(2)})`);
}

// 3. edge zone by radius
{
  const s = new Stick('R');
  const hits = run(s, stroke({ x: 0.13, z: -0.3 }, 0.72, 0.6, 3), [snare]);
  ok(hits[0]?.zone === 'edge', `edge zone at r/R=0.73 (got ${hits[0]?.zone})`);
}

// 4. rim: tip lands on the rim itself
{
  const s = new Stick('R');
  const hits = run(s, stroke({ x: 0.178, z: -0.3 }, 0.72, 0.6, 3), [snare]);
  ok(hits[0]?.zone === 'rim', `rim zone at the rim (got ${hits[0]?.zone})`);
}

// 5. rimshot: a flat stick whose shaft crosses the rim as the tip lands on the head
{
  const s = new Stick('R');
  // tip 12 cm inside the near rim, stick nearly flat (pitch -6 deg), pointing away from the player
  const poses = [];
  for (let i = 0; i <= 3; i++) {
    const y = 0.7 - 0.06 * (i / 3);
    poses.push(gripFor(new THREE.Vector3(0, y, -0.3 + 0.178 - 0.125), -6));
  }
  const hits = run(s, poses, [snare]);
  ok(hits[0]?.zone === 'rimshot', `rimshot when the shaft crosses the rim (got ${hits[0]?.zone})`);
}

// 6. sub-stepping: a fast wrist rotation whose tip is above the head at both frame ends but
//    swings down through it mid-frame. One straight segment per frame misses it; sub-steps
//    along the rotation catch it.
{
  const head = 0.66;
  const grip = new THREE.Vector3(-0.2, head + 0.12, -0.3);
  const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)); // stick points along +X
  const q = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), deg * Math.PI / 180).multiply(base);
  const frames = [{ pos: grip, q: q(-20) }, { pos: grip, q: q(-160) }];
  const tipOf = (f) => new THREE.Vector3(0, 0, -STICK.tipFromGrip).applyQuaternion(f.q).add(f.pos);
  ok(tipOf(frames[0]).y > head && tipOf(frames[1]).y > head, 'flick test: tip is above the head at both frame ends');
  const hitsHi = run(new Stick('R'), frames, [snare], { ...cfg, hz: 480 });
  const hitsLo = run(new Stick('R'), frames, [snare], { ...cfg, hz: 1 });
  ok(hitsHi.length === 1, `sub-stepped arc detects the mid-frame strike (got ${hitsHi.length})`);
  ok(hitsLo.length === 0, `without sub-steps the same strike is missed (got ${hitsLo.length})`);
}

// 7. a roll: alternating up/down strokes at 12 strokes/s -> one hit per stroke
{
  const s = new Stick('L');
  const poses = [];
  const fps = 120;
  for (let f = 0; f < fps; f++) {
    const ph = (f / fps) * 12 * Math.PI * 2;
    const y = 0.66 + 0.025 + 0.04 * Math.cos(ph); // dips 1.5 cm below the head each stroke
    poses.push(gripFor(new THREE.Vector3(0.02, y, -0.3), -25));
  }
  const hits = run(s, poses, [snare], cfg, fps);
  ok(hits.length === 12, `12 strokes in one second -> 12 hits (got ${hits.length})`);
}

// 8. hitting from underneath never triggers
{
  const s = new Stick('R');
  const hits = run(s, stroke({ x: 0, z: -0.3 }, 0.5, 0.7, 4), [snare]);
  ok(hits.length === 0, `upward pass through the head is ignored (got ${hits.length})`);
}

// 9. predictive lookahead triggers before the tip reaches the head
{
  const s = new Stick('R');
  const c = { ...cfg, lookaheadMs: 12 };
  const poses = stroke({ x: 0, z: -0.3 }, 0.78, 0.6, 12); // 1.35 m/s... 0.18m over 12 frames at 90fps
  let hitFrame = -1, crossFrame = -1, f = 0, t = 0;
  for (const p of poses) {
    t += 1 / 90;
    stepStick(s, p.pos, p.q, 1 / 90, [snare], c, (h) => { if (hitFrame < 0) { hitFrame = f; ok(h.predicted, 'first hit was predicted'); } }, { time: t, whipGain: 0 });
    if (crossFrame < 0 && s.tip.y <= 0.66) crossFrame = f;
    f++;
  }
  ok(hitFrame >= 0 && hitFrame < crossFrame, `predicted hit fires before the crossing (hit frame ${hitFrame}, crossing ${crossFrame})`);
}

// 10. cymbal zones: bell, bow, edge; and a side-on edge crash
{
  const cym = piece('cymbal', 0.229, new THREE.Vector3(0, 1.2, -0.6));
  const z = (x, pitch = -35) => { const s = new Stick('R'); return run(s, stroke({ x, z: -0.6 }, 1.32, 1.12, 3, pitch), [cym])[0]?.zone; };
  ok(z(0.0) === 'bell', `bell at the centre (got ${z(0)})`);
  ok(z(0.12) === 'bow', `bow mid-way (got ${z(0.12)})`);
  ok(z(0.21) === 'edge', `edge at the outside (got ${z(0.21)})`);
  // side-on: tip slicing horizontally into the edge
  const s = new Stick('R');
  const poses = [];
  for (let i = 0; i <= 4; i++) poses.push(gripFor(new THREE.Vector3(0.32 - 0.05 * i, 1.2 - 0.0165, -0.6), -2, 90));
  const h = run(s, poses, [cym]);
  ok(h[0]?.zone === 'edge', `side-on stroke into the edge crashes (got ${h[0]?.zone})`);
}

// 11. sweepPiece on a tilted drum uses the drum's own normal
{
  const tom = piece('tom', 0.15, new THREE.Vector3(0, 0.84, -0.56), 18 * Math.PI / 180);
  const n = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), 18 * Math.PI / 180);
  const c = new THREE.Vector3(0, 0.84, -0.56);
  const a = c.clone().addScaledVector(n, 0.03), b = c.clone().addScaledVector(n, -0.01);
  const h = sweepPiece(tom, a, b, 1 / 480, 'tip', new THREE.Vector3(0, 0.3, 1).normalize(), cfg);
  ok(h && h.zone === 'center' && Math.abs(h.vn - 0.04 * 480) < 0.5, `tilted head hit along its normal (vn ${h?.vn?.toFixed(1)})`);
}

console.log(`physics: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
