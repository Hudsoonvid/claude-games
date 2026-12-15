// Canvas-textured panels that live in 3D: the VR menu, the music stand and the scoreboard.
// In VR you press buttons by tapping them with a stick tip (no laser pointer needed, and the
// triggers stay free for kick and hi-hat); on desktop the mouse works too.
import * as THREE from 'three';

const _l = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

export const THEME = {
  bg: 'rgba(14,16,22,0.92)', panel: '#1b1f2a', line: 'rgba(255,255,255,0.08)',
  text: '#eef1f6', dim: '#8b93a7', accent: '#ff5a3c', accent2: '#3ac6ff', good: '#46e08a', warn: '#ffc23a', bad: '#ff4a5a',
  font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};

export class Panel {
  constructor(name, wM, hM, pxW = 1024, pxH = Math.round(1024 * hM / wM)) {
    this.name = name;
    this.canvas = document.createElement('canvas');
    this.canvas.width = pxW; this.canvas.height = pxH;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(wM, hM),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    this.mesh.renderOrder = 5;
    this.mesh.userData.panel = this;
    this.w = pxW; this.h = pxH; this.wM = wM; this.hM = hM;
    this.buttons = [];
    this.draw = null;
    this.dirty = true;
    this.hoverId = null;
    this.pressFlash = null;
    this.last = new Map();
    this.minInterval = 1 / 30;
    this._t = 0;
    this.interactive = true;
  }

  get visible() { return this.mesh.visible; }
  set visible(v) { this.mesh.visible = v; }

  markDirty() { this.dirty = true; }

  refresh(dt = 0) {
    this._t += dt;
    if (!this.dirty || !this.mesh.visible || this._t < this.minInterval) return;
    this._t = 0;
    this.dirty = false;
    const g = this.g;
    g.clearRect(0, 0, this.w, this.h);
    this.buttons = [];
    this.draw?.(g, this);
    this.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- drawing helpers

  rr(x, y, w, h, r) {
    const g = this.g;
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  bg(radius = 28) {
    const g = this.g;
    this.rr(2, 2, this.w - 4, this.h - 4, radius);
    g.fillStyle = THEME.bg; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 3; g.stroke();
  }

  text(str, x, y, { size = 30, color = THEME.text, align = 'left', weight = 600, base = 'middle', max } = {}) {
    const g = this.g;
    g.font = `${weight} ${size}px ${THEME.font}`;
    g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
    g.fillText(str, x, y, max);
  }

  button(id, x, y, w, h, label, onPress, { active = false, color = THEME.accent, size = 28, disabled = false, sub } = {}) {
    const g = this.g;
    const hover = this.hoverId === id;
    const flash = this.pressFlash === id;
    this.rr(x, y, w, h, Math.min(16, h / 3));
    g.fillStyle = flash ? '#ffffff' : active ? color : hover ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    g.fill();
    if (hover && !active) { g.strokeStyle = color; g.lineWidth = 3; g.stroke(); }
    this.text(label, x + w / 2, y + h / 2 - (sub ? 9 : 0), { size, align: 'center', color: disabled ? THEME.dim : active || flash ? '#0c0d10' : THEME.text, max: w - 12 });
    if (sub) this.text(sub, x + w / 2, y + h / 2 + 18, { size: size * 0.6, align: 'center', color: active ? '#1a1a1a' : THEME.dim, weight: 500, max: w - 12 });
    if (!disabled) this.buttons.push({ id, x, y, w, h, onPress });
  }

  // ---------------------------------------------------------------- interaction

  find(px, py) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
    }
    return null;
  }

  // world point -> {px, py, z}
  local(world, out = {}) {
    this.mesh.updateWorldMatrix(true, false);
    _l.copy(world);
    this.mesh.worldToLocal(_l);
    out.px = (_l.x / this.wM + 0.5) * this.w;
    out.py = (0.5 - _l.y / this.hM) * this.h;
    out.z = _l.z;
    out.inside = out.px >= 0 && out.px <= this.w && out.py >= 0 && out.py <= this.h;
    return out;
  }

  press(px, py, now = performance.now() / 1000, key = 'mouse') {
    const b = this.find(px, py);
    if (!b) return false;
    if (now - (this.last.get(key) || 0) < 0.25) return true;
    this.last.set(key, now);
    this.pressFlash = b.id;
    setTimeout(() => { if (this.pressFlash === b.id) { this.pressFlash = null; this.markDirty(); } }, 120);
    b.onPress?.();
    this.markDirty();
    return true;
  }

  setHover(id) { if (id !== this.hoverId) { this.hoverId = id; this.markDirty(); } }

  // Stick tip moving from a to b (world): tap = crossing the panel surface front-to-back.
  sweep(key, a, b, now) {
    if (!this.mesh.visible || !this.interactive) return false;
    const la = this.local(a, {}), lb = this.local(b, {});
    if (lb.inside && lb.z > 0 && lb.z < 0.07) {
      const bt = this.find(lb.px, lb.py);
      this.hoverKey = key;
      this.setHover(bt?.id ?? null);
    } else if (this.hoverKey === key) this.setHover(null);
    if (la.z > 0 && lb.z <= 0 && la.z - lb.z < 0.25) {
      const s = la.z / (la.z - lb.z);
      _a.copy(a).lerp(b, s);
      const hit = this.local(_a, {});
      if (hit.inside) return this.press(hit.px, hit.py, now, key);
    }
    return false;
  }
}
