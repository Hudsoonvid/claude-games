// Rudiment trainer: sticking patterns on a virtual music stand with live telemetry — a timing
// accuracy bar (ms early/late), hand accuracy, and a velocity graph showing how even your
// strokes are and whether accents and ghost notes land where they should.
import { Panel, THEME } from '../panel.js';

// Notation: R/L = stroke, lowercase = ghost-ish (tap), ">" before a stroke = accent,
// "f" before a stroke = flam (grace note from the other hand).
export const RUDIMENTS = [
  { id: 'singles', name: 'Single Stroke Roll', sub: 4, pattern: 'R L R L R L R L' },
  { id: 'doubles', name: 'Double Stroke Roll', sub: 4, pattern: 'R R L L R R L L' },
  { id: 'paradiddle', name: 'Single Paradiddle', sub: 4, pattern: '>R L R R >L R L L' },
  { id: 'dbl-paradiddle', name: 'Double Paradiddle', sub: 3, pattern: '>R L R L R R >L R L R L L' },
  { id: 'pdd', name: 'Paradiddle-diddle', sub: 3, pattern: '>R L R R L L >R L R R L L' },
  { id: 'accents', name: 'Accent Tap Singles', sub: 4, pattern: '>R l r l >L r l r >R l r l >L r l r' },
  { id: 'six', name: 'Six Stroke Roll', sub: 4, pattern: '>R l l r r >L >R l l r r >L R L R L' },
  { id: 'five', name: 'Five Stroke Roll', sub: 4, pattern: 'R R L L >R . . . L L R R >L . . .' },
  { id: 'flams', name: 'Alternating Flams', sub: 2, pattern: 'fR fL fR fL' },
  { id: 'flam-tap', name: 'Flam Taps', sub: 4, pattern: 'fR R fL L fR R fL L' },
];

export function parsePattern(str) {
  const notes = [];
  for (const tok of str.split(/\s+/)) {
    if (tok === '.') { notes.push(null); continue; }
    const accent = tok.includes('>');
    const flam = tok.includes('f');
    const ch = tok.replace(/[>f]/g, '');
    const hand = ch.toUpperCase();
    const ghost = ch === ch.toLowerCase();
    notes.push({ hand, accent, ghost, flam, level: accent ? 1 : ghost ? 0.35 : 0.65 });
  }
  return notes;
}

const GRACE = { min: 0.008, max: 0.08 };

export class RudimentTrainer {
  constructor(app) {
    this.app = app;
    this.idx = 2;
    this.active = false;
    this.ladder = false;
    this.ladderStep = 4;
    this.stand = new Panel('stand', 0.62, 0.42, 1024, 694);
    this.stand.draw = (g, p) => this.draw(g, p);
    this.stand.interactive = true;
    this.reset();
  }

  get rud() { return RUDIMENTS[this.idx]; }
  get t() { return this.app.transport; }

  reset() {
    this.hits = [];
    this.notes = [];
    this.lastErr = null;
    this.handOk = 0; this.handTotal = 0;
    this.cleanBars = 0;
    this.barErrors = 0;
    this.flamOk = 0; this.flamTotal = 0;
  }

  select(i) {
    this.idx = (i + RUDIMENTS.length) % RUDIMENTS.length;
    if (this.active) this.start();
    this.stand.markDirty();
  }

  start() {
    this.reset();
    this.pattern = parsePattern(this.rud.pattern);
    const t = this.t;
    t.stop();
    t.beatsPerBar = 4;
    this.app.metronome.enabled = true;
    this.app.metronome.countInOnly = false;
    t.start(0.15, 4);
    this.active = true;
    this.genFrom = 0;
    this.stand.markDirty();
  }

  stop() {
    this.active = false;
    this.t.stop();
    this.stand.markDirty();
  }

  // expected note grid, generated lazily as time advances
  ensureNotes(uptoBeat) {
    const sub = this.rud.sub;
    const pat = this.pattern;
    while (this.genFrom < uptoBeat) {
      const i = Math.round(this.genFrom * sub);
      const n = pat[i % pat.length];
      if (n) this.notes.push({ ...n, beat: i / sub, time: this.t.timeOfBeat(i / sub), idx: i % pat.length, played: null, err: null });
      this.genFrom = (i + 1) / sub;
    }
    // drop old notes
    if (this.notes.length > 400) this.notes.splice(0, this.notes.length - 400);
  }

  schedule() { /* metronome does the clicking */ }

  onHit(piece, zone, vel, time, hand) {
    if (!this.active || !hand || hand === 'P') return;
    if (piece.kind === 'kick') return;
    const t = this.t;
    if (t.beatAt(time) < -0.25) return;
    this.ensureNotes(t.beatAt(time) + 2);
    const win = (t.spb / this.rud.sub) * 0.5;
    // flam grace note: opposite hand shortly before a flam note
    for (const n of this.notes) {
      if (!n.flam || n.played || n.grace) continue;
      const d = n.time - time;
      if (d > GRACE.min && d < GRACE.max + 0.04 && hand !== n.hand) { n.grace = { time, vel, hand }; this.stand.markDirty(); return; }
    }
    let best = null, bestErr = Infinity;
    for (const n of this.notes) {
      if (n.played) continue;
      const err = time - n.time;
      if (Math.abs(err) <= win && Math.abs(err) < Math.abs(bestErr)) { best = n; bestErr = err; }
    }
    const rec = { time, vel, hand, err: best ? bestErr * 1000 : null, expected: best?.level ?? null, ok: best ? best.hand === hand : false, accent: best?.accent, ghost: best?.ghost };
    this.hits.push(rec);
    if (this.hits.length > 64) this.hits.shift();
    if (best) {
      best.played = rec;
      best.err = rec.err;
      this.lastErr = rec.err;
      this.handTotal++;
      if (rec.ok) this.handOk++;
      if (Math.abs(rec.err) > 30 || !rec.ok) this.barErrors++;
      if (best.flam) {
        this.flamTotal++;
        if (best.grace && time - best.grace.time > GRACE.min && time - best.grace.time < GRACE.max) this.flamOk++;
      }
    }
    this.stand.markDirty();
  }

  update(dt) {
    if (this.active) {
      const t = this.t;
      const beat = t.beat;
      this.ensureNotes(beat + 8);
      // missed notes
      const win = (t.spb / this.rud.sub) * 0.5;
      const now = this.app.audio.now;
      for (const n of this.notes) if (!n.played && !n.missed && now - n.time > win) { n.missed = true; this.barErrors++; }
      // tempo ladder: +N bpm after two clean bars
      const bar = Math.floor(beat / 4);
      if (bar !== this.lastBar) {
        if (this.lastBar !== undefined && this.lastBar >= 0) {
          if (this.barErrors === 0) this.cleanBars++; else this.cleanBars = 0;
          if (this.ladder && this.cleanBars >= 2) { this.cleanBars = 0; t.setBpm(t.bpm + this.ladderStep); this.app.ui?.refresh(); }
        }
        this.barErrors = 0;
        this.lastBar = bar;
      }
      this.stand.markDirty();
    }
    this.stand.refresh(dt);
  }

  stats() {
    const h = this.hits.filter((x) => x.err !== null);
    if (!h.length) return null;
    const errs = h.map((x) => x.err);
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    const absMean = errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length;
    const sd = Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / errs.length);
    // velocity consistency of plain (non-accent, non-ghost) strokes, per hand
    const cv = (arr) => { if (arr.length < 3) return null; const m = arr.reduce((a, b) => a + b, 0) / arr.length; const s = Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length); return { m, cv: s / (m || 1) }; };
    const plain = h.filter((x) => !x.accent && !x.ghost);
    const R = cv(plain.filter((x) => x.hand === 'R').map((x) => x.vel));
    const L = cv(plain.filter((x) => x.hand === 'L').map((x) => x.vel));
    const acc = h.filter((x) => x.accent).map((x) => x.vel), reg = plain.map((x) => x.vel);
    const accentGap = acc.length && reg.length ? acc.reduce((a, b) => a + b, 0) / acc.length - reg.reduce((a, b) => a + b, 0) / reg.length : null;
    return { mean, absMean, sd, R, L, accentGap, hand: this.handTotal ? this.handOk / this.handTotal : 1 };
  }

  draw(g, p) {
    p.bg(24);
    const W = p.w, H = p.h;
    const r = this.rud;
    p.text(r.name, 32, 46, { size: 38, weight: 800, max: W - 360 });
    p.text(`${this.t.bpm} BPM${this.ladder ? ' ↗' : ''}`, W - 32, 46, { size: 30, align: 'right', color: THEME.accent2 });
    // buttons on the stand itself (tap with a stick)
    p.button('prev', 32, 82, 70, 56, '◀', () => this.select(this.idx - 1), { size: 30 });
    p.button('go', 112, 82, 160, 56, this.active ? 'Stop' : 'Start', () => (this.active ? this.stop() : this.start()), { active: this.active, size: 28 });
    p.button('next', 282, 82, 70, 56, '▶', () => this.select(this.idx + 1), { size: 30 });
    p.button('slower', W - 312, 82, 80, 56, '−5', () => { this.t.setBpm(this.t.bpm - 5); p.markDirty(); }, { size: 26 });
    p.button('faster', W - 222, 82, 80, 56, '+5', () => { this.t.setBpm(this.t.bpm + 5); p.markDirty(); }, { size: 26 });
    p.button('ladder', W - 132, 82, 100, 56, 'Ladder', () => { this.ladder = !this.ladder; p.markDirty(); }, { size: 22, active: this.ladder, color: THEME.accent2 });

    // sticking line: two bars around the playhead
    const pat = parsePattern(r.pattern);
    const top = 170, rowH = 130;
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(24, top, W - 48, rowH);
    const beat = this.active ? this.t.beat : 0;
    const perBar = 4 * r.sub;
    const barStart = Math.floor(Math.max(0, beat) / 4) * 4;
    const span = 4; // beats shown
    const x0 = 60, x1 = W - 60;
    const bx = (b) => x0 + ((b - barStart) / span) * (x1 - x0);
    for (let i = 0; i < perBar; i++) {
      const b = barStart + i / r.sub;
      const n = pat[Math.round(b * r.sub) % pat.length];
      const x = bx(b);
      if (i % r.sub === 0) { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x - 1, top + 8, 2, rowH - 16); }
      if (!n) continue;
      const played = this.notes.find((q) => Math.abs(q.beat - b) < 1e-6);
      let col = THEME.text;
      if (played?.played) col = !played.played.ok ? THEME.bad : Math.abs(played.err) <= 15 ? THEME.good : Math.abs(played.err) <= 35 ? THEME.warn : THEME.bad;
      else if (played?.missed) col = THEME.bad;
      const size = n.accent ? 50 : n.ghost ? 30 : 40;
      p.text(n.hand, x + 12, top + 62, { size, align: 'center', color: col, weight: n.accent ? 900 : n.ghost ? 400 : 700 });
      if (n.accent) p.text('>', x + 12, top + 22, { size: 28, align: 'center', color: THEME.accent });
      if (n.flam) p.text((n.hand === 'R' ? 'l' : 'r'), x - 8, top + 50, { size: 20, align: 'center', color: THEME.dim });
      // notehead on a single line
      g.fillStyle = col; g.beginPath(); g.ellipse(x + 12, top + 108, n.ghost ? 7 : 10, n.ghost ? 5 : 7, -0.4, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(x0, top + 108, x1 - x0, 1);
    if (this.active && beat >= 0) {
      const x = bx(beat);
      g.fillStyle = THEME.accent; g.fillRect(x + 11, top, 3, rowH);
    }

    // timing bar
    const ty = 350, cx = W / 2, half = 340, range = 60;
    p.text('Timing', 32, ty - 20, { size: 24, color: THEME.dim });
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(cx - half, ty, half * 2, 40);
    g.fillStyle = 'rgba(70,224,138,0.22)'; g.fillRect(cx - half * 15 / range, ty, half * 2 * 15 / range, 40);
    g.fillStyle = '#fff'; g.fillRect(cx - 1, ty - 6, 2, 52);
    const recent = this.hits.filter((h) => h.err !== null).slice(-16);
    recent.forEach((h, i) => {
      const x = cx + Math.max(-1, Math.min(1, h.err / range)) * half;
      g.fillStyle = h.hand === 'R' ? `rgba(58,198,255,${0.25 + 0.75 * (i + 1) / recent.length})` : `rgba(255,90,60,${0.25 + 0.75 * (i + 1) / recent.length})`;
      g.fillRect(x - 3, ty + 4, 6, 32);
    });
    if (this.lastErr !== null) {
      const e = this.lastErr;
      const label = Math.abs(e) < 3 ? 'on time' : `${e < 0 ? '' : '+'}${e.toFixed(0)} ms ${e < 0 ? 'early' : 'late'}`;
      p.text(label, W - 32, ty - 20, { size: 26, align: 'right', color: Math.abs(e) <= 15 ? THEME.good : Math.abs(e) <= 35 ? THEME.warn : THEME.bad, weight: 800 });
    }

    // velocity graph
    const gy = 430, gh = 150;
    p.text('Velocity', 32, gy - 18, { size: 24, color: THEME.dim });
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(24, gy, W - 48, gh);
    const vh = this.hits.slice(-32);
    const bw = (W - 64) / 32;
    vh.forEach((h, i) => {
      const x = 32 + i * bw;
      const hgt = h.vel * (gh - 10);
      g.fillStyle = h.hand === 'R' ? '#3ac6ff' : '#ff5a3c';
      g.fillRect(x, gy + gh - hgt, bw - 4, hgt);
      if (h.expected !== null) { g.fillStyle = '#fff'; g.fillRect(x - 1, gy + gh - h.expected * (gh - 10) - 1, bw - 2, 3); }
    });

    // summary
    const s = this.stats();
    if (s) {
      const items = [
        `avg ${s.absMean.toFixed(0)} ms off`, `spread ±${s.sd.toFixed(0)} ms`, `hands ${(s.hand * 100).toFixed(0)}%`,
        s.R && s.L ? `evenness R ${(100 - s.R.cv * 100).toFixed(0)}% · L ${(100 - s.L.cv * 100).toFixed(0)}%` : null,
        s.accentGap !== null ? `accent lift ${(s.accentGap * 100).toFixed(0)}` : null,
        this.flamTotal ? `flams ${this.flamOk}/${this.flamTotal}` : null,
      ].filter(Boolean);
      p.text(items.join('   ·   '), W / 2, H - 40, { size: 24, align: 'center', color: THEME.dim, max: W - 40 });
    } else {
      p.text(this.active ? 'Play along on any drum — blue = right hand, red = left.' : 'Press Start, then play the sticking on any drum.', W / 2, H - 40, { size: 24, align: 'center', color: THEME.dim });
    }
  }
}
