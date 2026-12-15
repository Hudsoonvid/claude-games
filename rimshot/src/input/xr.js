// WebXR controllers (Steam Frame, Index, Quest, any xr-standard gamepad):
//   right trigger  -> kick drum (press speed = velocity)
//   left trigger   -> hi-hat pedal, continuous 0 (closed) .. 1 (open); invertible in settings
//   grip           -> choke a cymbal you're touching / grab a piece in kit-edit mode
//   left stick Y   -> kit height,  right stick Y -> kit distance
//   X / A          -> metronome / start-stop,  Y / B -> menu / loop record
// Hand tracking: pinch (select) acts as grip for chokes.
import * as THREE from 'three';

export class XRInput {
  constructor(renderer) {
    this.renderer = renderer;
    this.hands = { left: this.blank('left'), right: this.blank('right') };
    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      const ctrl = renderer.xr.getController(i);
      const slot = { grip, ctrl, source: null };
      grip.addEventListener('connected', (e) => this.connect(slot, e.data));
      grip.addEventListener('disconnected', () => this.disconnect(slot));
      ctrl.addEventListener('selectstart', () => { if (slot.source?.hand) this.handFor(slot).pinch = true; });
      ctrl.addEventListener('selectend', () => { if (slot.source?.hand) this.handFor(slot).pinch = false; });
      this[`slot${i}`] = slot;
    }
  }

  blank(side) {
    return {
      side, connected: false, grip: null, source: null, pos: new THREE.Vector3(), quat: new THREE.Quaternion(),
      trigger: 0, prevTrigger: 0, trigVel: 0, squeeze: false, prevSqueeze: false, pinch: false,
      stick: { x: 0, y: 0 }, buttons: [], prevButtons: [], kickArmed: true, pressStart: 0, pressT: 0,
    };
  }

  handFor(slot) { return this.hands[slot.source?.handedness === 'left' ? 'left' : 'right']; }

  connect(slot, source) {
    slot.source = source;
    const h = this.handFor(slot);
    h.connected = true; h.grip = slot.grip; h.source = source;
  }

  disconnect(slot) {
    const h = this.handFor(slot);
    h.connected = false; h.grip = null; h.source = null;
    slot.source = null;
  }

  // Read poses and buttons; returns events for the frame.
  poll(dt, time) {
    const ev = { kick: null, pedal: null, pressed: { left: [], right: [] }, grip: { left: null, right: null } };
    for (const side of ['left', 'right']) {
      const h = this.hands[side];
      if (!h.connected || !h.grip) continue;
      h.grip.updateMatrixWorld(true);
      h.grip.matrixWorld.decompose(h.pos, h.quat, new THREE.Vector3());
      const gp = h.source?.gamepad;
      h.prevSqueeze = h.squeeze;
      if (gp) {
        h.prevTrigger = h.trigger;
        h.trigger = gp.buttons[0]?.value ?? 0;
        h.trigVel = (h.trigger - h.prevTrigger) / Math.max(dt, 1e-3);
        h.squeeze = !!gp.buttons[1]?.pressed;
        h.stick.x = gp.axes[2] ?? 0; h.stick.y = gp.axes[3] ?? 0;
        h.prevButtons = h.buttons;
        h.buttons = gp.buttons.map((b) => b.pressed);
        for (let i = 3; i < h.buttons.length; i++) if (h.buttons[i] && !h.prevButtons[i]) ev.pressed[side].push(i);
      } else h.squeeze = h.pinch;
      if (h.squeeze !== h.prevSqueeze) ev.grip[side] = h.squeeze ? 'down' : 'up';
    }
    // kick from the right trigger: velocity from how fast it was pressed
    const r = this.hands.right;
    if (r.connected) {
      if (r.trigger > r.prevTrigger && r.prevTrigger < 0.15) { r.pressStart = time; r.pressFrom = r.prevTrigger; }
      if (r.kickArmed && r.trigger >= 0.55) {
        const dur = Math.max(0.008, time - (r.pressStart || time - 0.05));
        const speed = Math.max(r.trigVel, (r.trigger - (r.pressFrom ?? 0)) / dur);
        ev.kick = Math.max(0.12, Math.min(1, speed / 11));
        r.kickArmed = false;
      } else if (!r.kickArmed && r.trigger < 0.3) r.kickArmed = true;
    }
    const l = this.hands.left;
    if (l.connected) ev.pedal = l.trigger;
    return ev;
  }

  // Short, sharp pulse: tricks the hand into feeling a rebound off the head.
  haptic(side, intensity, ms) {
    const h = this.hands[side];
    const gp = h?.source?.gamepad;
    if (!gp) return;
    const a = gp.hapticActuators?.[0];
    try {
      if (a?.pulse) a.pulse(Math.min(1, intensity), ms);
      else gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: intensity * 0.6, weakMagnitude: intensity });
    } catch { /* some runtimes throw while a pulse is already playing */ }
  }
}
