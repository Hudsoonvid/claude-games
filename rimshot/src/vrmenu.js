// Draws the shared control model onto a 3D panel for VR (tap buttons with a stick tip).
import { Panel, THEME } from './panel.js';
import { optionsOf, val } from './ui-model.js';

export class VRMenu {
  constructor(app, tabs) {
    this.app = app;
    this.tabs = tabs;
    this.tab = 'play';
    this.page = 0;
    this.panel = new Panel('menu', 0.66, 0.5, 1100, 834);
    this.panel.draw = (g, p) => this.draw(g, p);
  }

  get mesh() { return this.panel.mesh; }
  refresh() { this.panel.markDirty(); }

  draw(g, p) {
    p.bg(30);
    const W = p.w, H = p.h;
    // tabs
    const tw = (W - 40) / this.tabs.length;
    this.tabs.forEach((t, i) => {
      p.button('tab-' + t.id, 20 + i * tw + 4, 18, tw - 8, 64, t.label, () => { this.tab = t.id; this.page = 0; }, { active: this.tab === t.id, color: THEME.accent2, size: 30 });
    });
    const tab = this.tabs.find((t) => t.id === this.tab);
    const controls = tab.controls.filter((c) => !c.show || c.show());
    const rowH = 72, top = 100, perPage = Math.floor((H - top - 80) / rowH);
    const pages = Math.max(1, Math.ceil(controls.length / perPage));
    this.page = Math.min(this.page, pages - 1);
    const shown = controls.slice(this.page * perPage, (this.page + 1) * perPage);
    shown.forEach((c, i) => this.row(p, c, top + i * rowH, rowH - 10, `${tab.id}-${this.page}-${i}`));
    if (pages > 1) {
      p.button('pgup', W - 260, H - 74, 110, 56, '▲', () => { this.page = Math.max(0, this.page - 1); }, { size: 28, disabled: this.page === 0 });
      p.button('pgdn', W - 140, H - 74, 110, 56, '▼', () => { this.page = Math.min(pages - 1, this.page + 1); }, { size: 28, disabled: this.page === pages - 1 });
      p.text(`${this.page + 1}/${pages}`, W - 290, H - 46, { size: 24, color: THEME.dim, align: 'right' });
    }
    p.text('Tap buttons with a stick tip  ·  Y: hide menu', 30, H - 46, { size: 22, color: THEME.dim });
  }

  row(p, c, y, h, key) {
    const W = p.w;
    const lx = 30, wx = 360, ww = W - wx - 30;
    if (c.type !== 'button') p.text(c.label, lx, y + h / 2, { size: 28, color: THEME.text, max: wx - lx - 16 });
    const after = () => this.app.ui?.refresh();
    const wrap = (fn) => () => { fn(); after(); };
    switch (c.type) {
      case 'choice': {
        const opts = optionsOf(c);
        const bw = ww / opts.length;
        const cur = c.get();
        opts.forEach(([v, label], i) => p.button(`${key}-${i}`, wx + i * bw + 3, y, bw - 6, h, label, wrap(() => c.set(v)), { active: cur === v, size: opts.length > 3 ? 22 : 26 }));
        break;
      }
      case 'toggle': {
        const on = !!c.get();
        p.button(key, wx, y, 180, h, on ? 'On' : 'Off', wrap(() => c.set(!on)), { active: on, color: THEME.good });
        if (c.hint) p.text(c.hint, wx + 200, y + h / 2, { size: 20, color: THEME.dim, max: ww - 200 });
        break;
      }
      case 'stepper': {
        const v = c.get();
        p.button(key + '-', wx, y, 90, h, '−', wrap(() => c.set(v - c.step)), { size: 36 });
        p.text(c.fmt ? c.fmt(v) : String(v), wx + 90 + (ww - 180) / 2, y + h / 2, { size: 30, align: 'center' });
        p.button(key + '+', wx + ww - 90, y, 90, h, '+', wrap(() => c.set(v + c.step)), { size: 36 });
        break;
      }
      case 'cycle': {
        const opts = optionsOf(c);
        const idx = Math.max(0, opts.findIndex(([v]) => v === c.get()));
        const go = (d) => wrap(() => c.set(opts[(idx + d + opts.length) % opts.length][0]));
        p.button(key + '<', wx, y, 80, h, '◀', go(-1), { size: 28 });
        p.text(opts[idx]?.[1] ?? '—', wx + ww / 2, y + h / 2, { size: 26, align: 'center', max: ww - 180 });
        p.button(key + '>', wx + ww - 80, y, 80, h, '▶', go(1), { size: 28 });
        break;
      }
      case 'button':
        p.button(key, lx, y, W - lx - 30, h, val(c.label), wrap(c.press), { size: 26 });
        break;
      case 'buttons': {
        const bw = ww / c.items.length;
        c.items.forEach((it, i) => p.button(`${key}-${i}`, wx + i * bw + 3, y, bw - 6, h, val(it.label), wrap(it.press), { active: it.active ? it.active() : false, color: it.color || THEME.accent, size: 22 }));
        break;
      }
      case 'info':
        p.text(String(c.get()), wx, y + h / 2, { size: 24, color: THEME.dim, max: ww });
        break;
      default:
    }
  }
}
