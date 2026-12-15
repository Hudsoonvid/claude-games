// Stick physics and strike detection.
//
// The XR frame loop delivers one controller pose per display frame (90-144 Hz). Fast rolls can
// move the tip several centimetres between frames, so every frame is sub-stepped at a fixed
// physics rate (default 480 Hz): poses are interpolated (Catmull-Rom for position, slerp for
// rotation) and the segment between consecutive sub-step tip positions is swept against every
// drum head, rim and cymbal surface. Two probes ride on each stick: the tip, and a "shoulder"
// probe further up the shaft that catches cross-sticks and cymbal edge crashes.
//
// Strike zones come from where the probe crosses a surface (radial distance) and the stick's
// angle at impact. The rendered stick is offset by a spring-damper so it rebounds off heads
// instead of sinking through them; the raw controller tip still drives detection.
import * as THREE from 'three';

export const STICK = {
  length: 0.41,      // 16" stick
  tipFromGrip: 0.30, // grip point to tip
  shoulderFromTip: 0.11,
};

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
const _la = new THREE.Vector3(), _lb = new THREE.Vector3(), _ld = new THREE.Vector3();
const _p = new THREE.Vector3();

export const DEFAULT_PHYSICS = {
  hz: 480,
  lookaheadMs: 6,     // predictive strike: trigger this far ahead of an imminent crossing
  vMin: 0.12,         // m/s along the normal for the softest possible note
  vMax: 4.2,          // m/s for full velocity
  curve: 0.85,
  centerFrac: 0.58,   // r/R below this is "center"
  rimHeight: 0.014,   // rim sits above the head (generous for VR, no physical rim to feel)
  rimWidth: 0.018,
  rimshotTol: 0.03,
  rearmHeight: 0.008,
  minRetrigger: 0.018, // s between hits on the same piece by the same stick (buzz rolls can go faster via bounce)
};

export function velocityFromSpeed(vn, cfg) {
  const x = (vn - cfg.vMin) / (cfg.vMax - cfg.vMin);
  return Math.pow(Math.max(0.02, Math.min(1, x)), cfg.curve);
}

// Cymbal surface height above its local plane: a raised bell, then a gently sloping bow.
export function cymbalSurface(piece, r) {
  const R = piece.radius;
  const bellR = piece.bellFrac * R;
  if (r < bellR) return piece.bellHeight * (1 - (r / bellR) ** 2);
  return -0.07 * (r - bellR);
}

// Sweep one probe segment (world space a -> b over dt seconds) against a piece.
// stickDir: unit vector from tip toward the butt (world). Returns a hit or null.
export function sweepPiece(piece, a, b, dt, probe, stickDir, cfg = DEFAULT_PHYSICS) {
  const inv = piece.invMatrix;
  _la.copy(a).applyMatrix4(inv);
  _lb.copy(b).applyMatrix4(inv);
  const R = piece.radius;
  // quick reject: far from the piece
  const reach = R + 0.08;
  if ((_la.x * _la.x + _la.z * _la.z > reach * reach * 4) && (_lb.x * _lb.x + _lb.z * _lb.z > reach * reach * 4)) return null;
  if ((_la.y > 0.25 && _lb.y > 0.25) || (_la.y < -0.3 && _lb.y < -0.3)) return null;

  _ld.copy(stickDir).transformDirection(inv);

  if (piece.surface === 'drum') return sweepDrum(piece, dt, probe, cfg);
  if (piece.surface === 'cymbal') return sweepCymbal(piece, dt, probe, cfg);
  return null;
}

function lerpAt(ya, yb, h) { return (ya - h) / (ya - yb); }

function sweepDrum(piece, dt, probe, cfg) {
  const R = piece.radius;
  const ya = _la.y, yb = _lb.y;
  const vn = (ya - yb) / dt;
  if (vn <= 0) return null;
  const rh = cfg.rimHeight, rw = cfg.rimWidth;
  // rim plane first: the rim stands proud of the head
  if (ya > rh && yb <= rh) {
    const s = lerpAt(ya, yb, rh);
    _p.lerpVectors(_la, _lb, s);
    const r = Math.hypot(_p.x, _p.z);
    if (Math.abs(r - R) <= rw * (probe === 'shoulder' ? 1.2 : 1)) {
      return { zone: 'rim', s, r: r / R, vn, local: _p.clone() };
    }
  }
  if (probe !== 'tip') return null;
  if (ya > 0 && yb <= 0) {
    const s = lerpAt(ya, yb, 0);
    _p.lerpVectors(_la, _lb, s);
    const r = Math.hypot(_p.x, _p.z);
    if (r > R + rw * 0.5) return null;
    if (r > R - rw * 0.5) return { zone: 'rim', s, r: r / R, vn, local: _p.clone() };
    // rimshot: the shaft crosses the rim line at the moment the tip lands on the head
    let zone = r / R < cfg.centerFrac ? 'center' : 'edge';
    if (_ld.y > 0.005) {
      const t = rh / _ld.y;
      if (t < STICK.tipFromGrip + 0.05) {
        const x = _p.x + _ld.x * t, z = _p.z + _ld.z * t;
        if (Math.abs(Math.hypot(x, z) - R) <= cfg.rimshotTol) zone = 'rimshot';
      }
    }
    return { zone, s, r: r / R, vn, local: _p.clone() };
  }
  return null;
}

function sweepCymbal(piece, dt, probe, cfg) {
  const R = piece.radius;
  const ra = Math.hypot(_la.x, _la.z), rb = Math.hypot(_lb.x, _lb.z);
  const fa = _la.y - cymbalSurface(piece, ra);
  const fb = _lb.y - cymbalSurface(piece, rb);
  // top surface crossing
  if (fa > 0 && fb <= 0) {
    let lo = 0, hi = 1;
    for (let k = 0; k < 8; k++) {
      const m = (lo + hi) / 2;
      _p.lerpVectors(_la, _lb, m);
      const f = _p.y - cymbalSurface(piece, Math.hypot(_p.x, _p.z));
      if (f > 0) lo = m; else hi = m;
    }
    const s = hi;
    _p.lerpVectors(_la, _lb, s);
    const r = Math.hypot(_p.x, _p.z);
    if (r <= R) {
      const vn = (fa - fb) / dt;
      if (vn <= 0) return null;
      let zone;
      if (r < piece.bellFrac * R * 1.1) zone = 'bell';
      else if (r > 0.8 * R) zone = 'edge';
      else zone = 'bow';
      // shallow angle near the outside: the shoulder of the stick meets the edge
      const shallow = Math.abs(_ld.y) < Math.sin(20 * Math.PI / 180);
      if (zone === 'bow' && r > 0.62 * R && shallow) zone = 'edge';
      if (probe === 'shoulder' && zone !== 'edge') return null;
      return { zone, s, r: r / R, vn, local: _p.clone() };
    }
  }
  // edge entered side-on (crash strokes that slice into the edge)
  if (ra > R && rb <= R) {
    const s = (ra - R) / (ra - rb);
    _p.lerpVectors(_la, _lb, s);
    const h = _p.y - cymbalSurface(piece, R);
    if (Math.abs(h) < 0.02) {
      const vr = (ra - rb) / dt;
      if (vr > 0) return { zone: 'edge', s, r: 1, vn: vr * 0.8, local: _p.clone() };
    }
  }
  return null;
}

// Height of a world point above a piece's striking surface (for re-arming and rebound).
export function heightAbove(piece, w) {
  _v.copy(w).applyMatrix4(piece.invMatrix);
  const r = Math.hypot(_v.x, _v.z);
  if (piece.surface === 'cymbal') return { h: _v.y - cymbalSurface(piece, r), r: r / piece.radius };
  return { h: _v.y, r: r / piece.radius };
}

// One drumstick, owned by a hand.
export class Stick {
  constructor(hand) {
    this.hand = hand; // 'L' | 'R'
    this.pos = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.prevPos = new THREE.Vector3();
    this.prevQuat = new THREE.Quaternion();
    this.prevPrevPos = new THREE.Vector3();
    this.has = false;
    this.gripOffset = new THREE.Quaternion(); // stick relative to controller grip
    this.tip = new THREE.Vector3();
    this.shoulder = new THREE.Vector3();
    this.tipVel = new THREE.Vector3();
    this.armed = new Map(); // piece.id -> { armed, t }
    // spring-dampers (radians): rebound is visual only; fulcrum whip also bends the hit
    this.rebound = { a: 0, v: 0 };
    this.whip = { a: 0, v: 0 };
    this.prevAngVel = 0;
    this.contact = null; // piece the rendered tip is currently resting against
  }

  setGrip({ pitchDeg = 0, yawDeg = 0, rollDeg = 0 }) {
    const e = new THREE.Euler(pitchDeg * Math.PI / 180, yawDeg * Math.PI / 180, rollDeg * Math.PI / 180, 'YXZ');
    this.gripOffset.setFromEuler(e);
  }

  // Local stick axis is -Z from the grip point. whipAngle tilts the stick about its local X.
  probeAt(pos, quat, dist, whipAngle, out) {
    _q.copy(quat).multiply(this.gripOffset);
    if (whipAngle) _q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), whipAngle));
    return out.set(0, 0, -dist).applyQuaternion(_q).add(pos);
  }

  stickDir(quat, out) {
    _q.copy(quat).multiply(this.gripOffset);
    return out.set(0, 0, 1).applyQuaternion(_q); // tip -> butt
  }

  // Update the whip spring from wrist angular acceleration about the stick's lateral axis.
  updateWhip(dt, angVelX, gain) {
    // When the wrist decelerates, the stick keeps rotating about the fulcrum for a moment.
    const dOmega = angVelX - this.prevAngVel;
    this.prevAngVel = angVelX;
    const k = 650, c = 2 * 0.55 * Math.sqrt(k);
    const w = this.whip;
    w.v -= Math.max(-3, Math.min(3, dOmega * 0.05 * gain));
    w.v += (-k * w.a - c * w.v) * dt;
    w.a += w.v * dt;
    w.a = Math.max(-0.12, Math.min(0.12, w.a));
  }

  // Visual rebound spring: target = angle that lifts the rendered tip out of the surface.
  updateRebound(dt, targetAngle) {
    const r = this.rebound;
    const k = 1400, c = 2 * 0.35 * Math.sqrt(k);
    r.v += (k * (targetAngle - r.a) - c * r.v) * dt;
    r.a += r.v * dt;
    r.a = Math.max(-0.15, Math.min(0.6, r.a));
  }

  kick(impulse) { this.rebound.v += impulse; }
}

// Sub-stepped sweep of one stick over one frame. Calls onHit(hit) for each new strike.
// newPos/newQuat: controller grip pose at the end of the frame. frameDt: seconds since last frame.
export function stepStick(stick, newPos, newQuat, frameDt, pieces, cfg, onHit, opts = {}) {
  if (!stick.has) {
    stick.prevPrevPos.copy(newPos); stick.prevPos.copy(newPos); stick.pos.copy(newPos);
    stick.prevQuat.copy(newQuat); stick.quat.copy(newQuat);
    stick.has = true;
    stick.probeAt(newPos, newQuat, STICK.tipFromGrip, 0, stick.tip);
    stick.probeAt(newPos, newQuat, STICK.tipFromGrip - STICK.shoulderFromTip, 0, stick.shoulder);
    return [];
  }
  frameDt = Math.max(1e-4, Math.min(frameDt, 0.05));
  const n = Math.max(1, Math.min(24, Math.ceil(frameDt * cfg.hz)));
  const p0 = stick.pos, p1 = newPos, pm = stick.prevPrevPos;
  // Catmull-Rom style tangents (one-sided at the new end)
  const m0 = _w.copy(p1).sub(pm).multiplyScalar(0.5);
  const m1 = new THREE.Vector3().copy(p1).sub(p0);
  const q0 = stick.quat.clone();

  // angular velocity about the stick's lateral axis (for the fulcrum whip)
  const dq = q0.clone().invert().multiply(newQuat);
  const ang = 2 * Math.acos(Math.min(1, Math.abs(dq.w)));
  const axis = new THREE.Vector3(dq.x, dq.y, dq.z);
  const sign = dq.w < 0 ? -1 : 1;
  const angVelX = axis.lengthSq() > 1e-12 ? axis.normalize().x * ang * sign / frameDt : 0;

  const hits = [];
  const subDt = frameDt / n;
  const prevTip = stick.tip.clone(), prevSh = stick.shoulder.clone();
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
  const tip = new THREE.Vector3(), sh = new THREE.Vector3(), dir = new THREE.Vector3();
  const now = opts.time ?? 0;
  for (let i = 1; i <= n; i++) {
    const s = i / n;
    const s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    pos.set(
      h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
      h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
      h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
    );
    quat.slerpQuaternions(q0, newQuat, s);
    stick.updateWhip(subDt, angVelX, opts.whipGain ?? 1);
    stick.probeAt(pos, quat, STICK.tipFromGrip, stick.whip.a, tip);
    stick.probeAt(pos, quat, STICK.tipFromGrip - STICK.shoulderFromTip, stick.whip.a, sh);
    stick.stickDir(quat, dir);
    const tSub = now - frameDt + s * frameDt;
    for (const piece of pieces) {
      if (!piece.strikeable) continue;
      const st = stick.armed.get(piece.id) || { armed: true, t: -1 };
      if (!st.armed) {
        // re-arm once the tip is back above the surface and moving away
        const { h } = heightAbove(piece, tip);
        const prevH = heightAbove(piece, prevTip).h;
        if ((h > cfg.rearmHeight && h > prevH) || h > 0.05) { st.armed = true; stick.armed.set(piece.id, st); }
        continue;
      }
      if (tSub - st.t < cfg.minRetrigger) continue;
      let hit = sweepPiece(piece, prevTip, tip, subDt, 'tip', dir, cfg);
      let probe = 'tip';
      if (!hit) { hit = sweepPiece(piece, prevSh, sh, subDt, 'shoulder', dir, cfg); probe = 'shoulder'; }
      if (hit) {
        st.armed = false; st.t = tSub;
        stick.armed.set(piece.id, st);
        hit.piece = piece; hit.stick = stick; hit.probe = probe; hit.time = tSub;
        hit.vel = velocityFromSpeed(hit.vn, cfg);
        hits.push(hit);
        onHit?.(hit);
      }
    }
    prevTip.copy(tip); prevSh.copy(sh);
  }

  // velocity of the tip (for prediction and telemetry)
  stick.tipVel.copy(tip).sub(stick.tip).divideScalar(frameDt);

  // predictive ray: if the tip will cross a surface within the lookahead window, strike now
  if (cfg.lookaheadMs > 0) {
    const look = cfg.lookaheadMs / 1000;
    const ahead = new THREE.Vector3().copy(tip).addScaledVector(stick.tipVel, look);
    for (const piece of pieces) {
      if (!piece.strikeable) continue;
      const st = stick.armed.get(piece.id) || { armed: true, t: -1 };
      if (!st.armed || now - st.t < cfg.minRetrigger) continue;
      const hit = sweepPiece(piece, tip, ahead, look, 'tip', dir, cfg);
      if (hit && hit.vn > 0.6) {
        st.armed = false; st.t = now;
        stick.armed.set(piece.id, st);
        hit.piece = piece; hit.stick = stick; hit.probe = 'tip'; hit.time = now; hit.predicted = true;
        hit.vel = velocityFromSpeed(hit.vn, cfg);
        hits.push(hit);
        onHit?.(hit);
      }
    }
  }

  stick.prevPrevPos.copy(stick.pos);
  stick.prevPos.copy(stick.pos);
  stick.pos.copy(newPos);
  stick.prevQuat.copy(stick.quat);
  stick.quat.copy(newQuat);
  stick.tip.copy(tip);
  stick.shoulder.copy(sh);
  return hits;
}

// Visual rebound: find how far the rendered tip would sink into the nearest surface and spring the
// stick up by the angle that clears it.
export function updateStickVisual(stick, pieces, dt) {
  let pen = 0, contact = null;
  for (const piece of pieces) {
    if (!piece.strikeable) continue;
    const { h, r } = heightAbove(piece, stick.tip);
    if (r > 1.05) continue;
    if (h < 0 && h > -0.25 && -h > pen) { pen = -h; contact = piece; }
  }
  stick.contact = contact;
  const target = pen > 0 ? Math.asin(Math.min(0.95, pen / STICK.tipFromGrip)) : 0;
  const steps = Math.max(1, Math.ceil(dt / 0.002));
  for (let i = 0; i < steps; i++) stick.updateRebound(dt / steps, target);
}
