// Keyboard and mouse play for testing and practice without a headset.
import * as THREE from 'three';

// key code -> [piece id, zone, hand]
export const KEYMAP = {
  Space: ['kick', 'center', 'P'],
  KeyF: ['snare', 'center', 'L'], KeyJ: ['snare', 'center', 'R'],
  KeyC: ['snare', 'rim', 'L'], KeyV: ['snare', 'rimshot', 'R'], KeyG: ['snare', 'edge', 'L'],
  KeyD: ['hihat', 'bow', 'L'], KeyK: ['hihat', 'bow', 'R'],
  KeyT: ['tom1', 'center', 'L'], KeyY: ['tom2', 'center', 'R'], KeyU: ['tom3', 'center', 'R'],
  KeyE: ['crash1', 'edge', 'L'], KeyI: ['crash2', 'edge', 'R'],
  KeyO: ['ride', 'bow', 'R'], KeyP: ['ride', 'bell', 'R'], KeyL: ['ride', 'edge', 'R'],
};
const VEL_KEYS = { Digit1: 0.25, Digit2: 0.5, Digit3: 0.8, Digit4: 1 };

export class DesktopInput {
  constructor(app, canvas, camera) {
    this.app = app;
    this.canvas = canvas;
    this.camera = camera;
    this.vel = 0.8;
    this.yaw = 0; this.pitch = -0.5;
    this.ray = new THREE.Raycaster();
    this.hand = 'R';
    this.hatOpenHeld = false;
    this.drag = null;
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', () => { this.drag = null; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.applyLook();
  }

  applyLook() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  key(e, down) {
    if (e.target.closest?.('input, select, textarea')) return;
    const app = this.app;
    if (down && e.repeat) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      // hold shift = hi-hat foot lifted (open); release quickly for a chick
      this.hatOpenHeld = down;
      app.setPedal(down ? 1 : 0);
      return;
    }
    if (!down) return;
    if (VEL_KEYS[e.code]) { this.vel = VEL_KEYS[e.code]; app.toast(`Keyboard velocity ${Math.round(this.vel * 100)}%`); return; }
    if (e.code === 'KeyM') { app.setMetronome(!app.metronome.enabled); app.ui.refresh(); return; }
    if (e.code === 'KeyR') { app.looper.toggleRecord(); app.ui.refresh(); return; }
    if (e.code === 'Enter') { app.toggleCurrent(); app.ui.refresh(); return; }
    if (e.code === 'KeyX') { app.chokeAll(); return; }
    if (e.code === 'Tab') { e.preventDefault(); app.toggleVRMenu(); return; }
    const m = KEYMAP[e.code];
    if (!m) return;
    e.preventDefault();
    const [id, zone, hand] = m;
    const piece = id === 'kick' ? app.kit.byKind('kick')[0] : app.pieceForLane(id) || app.kit.get(id);
    if (!piece) return;
    app.strike(piece, zone, this.vel, { hand, source: 'key' });
  }

  pointer(e) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  down(e) {
    const app = this.app;
    if (app.renderer.xr.isPresenting) return;
    const p = this.pointer(e);
    this.ray.setFromCamera(p, this.camera);
    // panels first
    const panels = app.panels().filter((x) => x.visible);
    const ph = this.ray.intersectObjects(panels.map((x) => x.mesh), false)[0];
    if (ph && e.button === 0) {
      const panel = ph.object.userData.panel;
      const l = panel.local(ph.point);
      if (panel.press(l.px, l.py)) { app.ui.refresh(); return; }
    }
    const targets = app.kit.pieces.map((pc) => pc.group);
    const hit = this.ray.intersectObjects(targets, true)[0];
    if (hit && e.button === 0) {
      let o = hit.object;
      while (o && !o.userData.piece) o = o.parent;
      const piece = o?.userData.piece;
      if (piece) {
        if (app.editMode) { app.selectPiece(piece.id); app.ui.refresh(); return; }
        const local = hit.point.clone().applyMatrix4(piece.invMatrix);
        const r = Math.hypot(local.x, local.z) / piece.radius;
        let zone = 'center';
        if (piece.surface === 'drum') zone = r > 0.97 ? 'rim' : r > 0.58 ? 'edge' : 'center';
        else if (piece.surface === 'cymbal') zone = r < piece.bellFrac * 1.1 ? 'bell' : r > 0.8 ? 'edge' : 'bow';
        this.hand = this.hand === 'R' ? 'L' : 'R';
        const vel = e.shiftKey ? 1 : e.altKey ? 0.25 : this.vel;
        app.strike(piece, zone, vel, { hand: piece.kind === 'kick' ? 'P' : this.hand, point: local, source: 'mouse' });
        return;
      }
    }
    this.drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch };
  }

  move(e) {
    if (!this.drag) return;
    this.yaw = this.drag.yaw - (e.clientX - this.drag.x) * 0.004;
    this.pitch = Math.max(-1.2, Math.min(0.5, this.drag.pitch - (e.clientY - this.drag.y) * 0.004));
    this.applyLook();
  }
}
