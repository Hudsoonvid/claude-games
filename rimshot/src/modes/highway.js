// Rhythm mode: a 3D note highway floating just above the snare and/or glowing target rings
// that close in on the drumheads themselves (keeps your eyes on the kit, natural posture).
import * as THREE from 'three';
import { LANES, resolveLane, lanesFor } from './charts.js';
import { colorFor } from '../kit.js';
import { Panel, THEME } from '../panel.js';

export const WINDOWS = { perfect: 0.035, great: 0.07, good: 0.11 };
const SCORE = { perfect: 100, great: 70, good: 40 };
const JUDGE_COLOR = { perfect: THEME.good, great: THEME.accent2, good: THEME.warn, miss: THEME.bad };

export class Highway {
  constructor(app) {
    this.app = app;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.active = false;
    this.chart = null;
    this.style = 'both'; // 'highway' | 'rings' | 'both'
    this.speed = 1;
    this.lookahead = 2.0;
    this.autoKick = false;
    this.inputOffset = 0; // ms, positive = player tends to hit late
    this.length = 1.25;
    this.width = 0.62;
    this.lanes = [];
    this.buildTrack();
    this.buildRings();
    this.board = new Panel('score', 0.5, 0.3, 800, 480);
    this.board.draw = (g, p) => this.drawBoard(g, p);
    this.board.visible = false;
    this.reset();
  }

  reset() {
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.offsets = [];
    this.laneStats = {};
    this.last = null;
    this.finished = false;
    this.results = null;
  }

  get audio() { return this.app.audio; }
  get kit() { return this.app.kit; }

  buildTrack() {
    const g = new THREE.Group();
    this.track = g;
    // track surface
    const surf = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x0a0d14, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    );
    surf.rotation.x = -Math.PI / 2;
    this.surf = surf;
    g.add(surf);
    // beat lines
    this.beatLines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.002, 0.004), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false }), 24);
    this.beatLines.frustumCulled = false;
    g.add(this.beatLines);
    // gems
    const gemMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.gems = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), gemMat, 320);
    this.cymGems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 20), gemMat, 320);
    this.kickGems = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), gemMat, 160);
    for (const m of [this.gems, this.cymGems, this.kickGems]) { m.frustumCulled = false; m.count = 0; g.add(m); }
    // hit line pads
    this.pads = new THREE.Group();
    g.add(this.pads);
    this.hitLine = new THREE.Mesh(new THREE.BoxGeometry(1, 0.004, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    g.add(this.hitLine);
    this.group.add(g);
  }

  buildRings() {
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.93, 1, 56);
    for (let i = 0; i < 56; i++) {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.visible = false;
      m.renderOrder = 4;
      m.userData.keep = true;
      this.rings.push(m);
    }
  }

  // Lay the highway out for the current kit (lanes only for pieces the kit has).
  layout() {
    const kit = this.kit;
    this.lanes = LANES.filter((l) => l !== 'kick').filter((l) => {
      const p = resolveLane(kit, l);
      return p && LANES.filter((o) => o !== 'kick').find((o) => resolveLane(kit, o) === p) === l;
    });
    const W = this.width, L = this.length;
    this.surf.scale.set(W, L, 1);
    this.surf.position.set(0, -0.003, -L / 2);
    this.hitLine.scale.set(W, 1, 1);
    this.pads.clear();
    this.laneX = {};
    const n = this.lanes.length;
    this.lanes.forEach((l, i) => {
      const x = -W / 2 + (i + 0.5) * (W / n);
      this.laneX[l] = x;
      const c = new THREE.Color(colorFor(l));
      const pad = new THREE.Mesh(new THREE.BoxGeometry(W / n - 0.012, 0.006, 0.04), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, toneMapped: false }));
      pad.position.set(x, 0, 0.0);
      pad.userData.lane = l;
      this.pads.add(pad);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.002, L), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.25, depthWrite: false }));
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(x - W / n / 2, 0, -L / 2);
      this.pads.add(stripe);
    });
    // place: hit line just over the snare, rising away
    const sn = kit.get('snare') || kit.pieces[0];
    const s = sn ? sn.spec : { x: 0, y: 0.66, z: -0.3 };
    this.track.position.set(Math.max(-0.05, Math.min(0.1, s.x + 0.15)), s.y + 0.3, s.z - 0.16);
    this.track.rotation.set(0.42, 0, 0);
    this.board.mesh.position.set(-0.62, 1.32, -0.95);
    this.board.mesh.rotation.set(-0.1, 0.45, 0);
  }

  attach(parent) {
    parent.add(this.group);
    parent.add(this.board.mesh);
  }

  load(chart) {
    this.chart = chart;
    this.layout();
    this.prepareNotes();
    this.reset();
    this.board.markDirty();
  }

  prepareNotes() {
    const c = this.chart;
    this.notes = c.notes.map((n) => ({ ...n, piece: resolveLane(this.kit, n.lane), judged: null, time: 0 }));
    this.notes = this.notes.filter((n) => n.piece);
    this.total = this.notes.length;
    this.endT = this.notes.length ? this.notes[this.notes.length - 1].t : 0;
  }

  start() {
    if (!this.chart || !this.audio.ctx) return;
    const app = this.app;
    this.prepareNotes();
    this.reset();
    const tr = app.transport;
    tr.stop();
    tr.beatsPerBar = this.chart.beatsPerBar || 4;
    tr.setBpm((this.chart.bpm || 120) * this.speed);
    app.metronome.countInOnly = true;
    tr.start(0.15, tr.beatsPerBar);
    this.startTime = tr.startTime;
    for (const n of this.notes) n.time = this.startTime + n.t / this.speed;
    app.stems.begin(this.chart, this.startTime, { speed: this.speed });
    this.active = true;
    this.group.visible = this.style !== 'rings';
    this.board.visible = true;
    this.board.markDirty();
    this.autoIdx = 0;
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.app.stems.stopAll();
    this.app.transport.stop();
    this.app.metronome.countInOnly = false;
    for (const r of this.rings) r.visible = false;
    this.gems.count = this.cymGems.count = this.kickGems.count = 0;
    this.board.markDirty();
  }

  // transport client: auto-kick
  schedule(from, to) {
    if (!this.active || !this.autoKick) return;
    for (const n of this.notes) {
      if (n.lane !== 'kick' || n.judged || n.auto) continue;
      if (n.time >= from && n.time < to) {
        n.auto = true;
        this.audio.hit(n.piece, 'center', n.vel, { when: n.time });
        this.app.transport.at(n.time, () => { n.piece.react(n.vel); this.judge(n, 0, true); });
      }
    }
  }

  judge(n, err, auto = false) {
    const a = Math.abs(err);
    const j = a <= WINDOWS.perfect ? 'perfect' : a <= WINDOWS.great ? 'great' : 'good';
    n.judged = j;
    this.counts[j]++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += SCORE[j] * this.multiplier;
    if (!auto) this.offsets.push(err * 1000);
    const ls = (this.laneStats[n.lane] ||= { hit: 0, total: 0 });
    ls.hit++; ls.total++;
    this.last = { j, err: err * 1000, lane: n.lane, t: performance.now(), auto };
    this.flashLane(n.lane);
    this.board.markDirty();
  }

  miss(n) {
    n.judged = 'miss';
    this.counts.miss++;
    this.combo = 0;
    const ls = (this.laneStats[n.lane] ||= { hit: 0, total: 0 });
    ls.total++;
    this.last = { j: 'miss', lane: n.lane, t: performance.now() };
    this.board.markDirty();
  }

  get multiplier() { return Math.min(4, 1 + Math.floor(this.combo / 10)); }
  get accuracy() {
    const j = this.counts.perfect + this.counts.great + this.counts.good + this.counts.miss;
    if (!j) return 1;
    return (this.counts.perfect + this.counts.great * 0.8 + this.counts.good * 0.5) / j;
  }

  flashLane(lane) {
    for (const p of this.pads.children) if (p.userData.lane === lane) p.userData.flash = 1;
  }

  // A live strike from the player.
  onHit(piece, zone, vel, time) {
    if (!this.active) return;
    if (this.autoKick && piece.kind === 'kick') return;
    const lanes = lanesFor(this.kit, piece);
    if (!lanes.length) return;
    const t = time - this.inputOffset / 1000;
    let best = null, bestErr = Infinity;
    for (const n of this.notes) {
      if (n.judged || !lanes.includes(n.lane)) continue;
      if (n.time - t > WINDOWS.good) break;
      const err = t - n.time;
      if (Math.abs(err) <= WINDOWS.good && Math.abs(err) < Math.abs(bestErr)) { best = n; bestErr = err; }
    }
    if (best) this.judge(best, bestErr);
  }

  update(dt) {
    this.updatePads(dt);
    if (this.board.visible) this.board.refresh(dt);
    if (!this.active) return;
    const ctx = this.audio.ctx;
    const lat = (ctx.outputLatency || ctx.baseLatency || 0);
    const now = ctx.currentTime - lat; // what the player is hearing right now
    // misses
    for (const n of this.notes) {
      if (n.time > ctx.currentTime) break;
      if (!n.judged && ctx.currentTime - n.time > WINDOWS.good) this.miss(n);
    }
    this.drawGems(now);
    this.drawRings(now);
    if (now - this.startTime > this.endT / this.speed + 2.5) this.finish();
  }

  finish() {
    this.stop();
    this.finished = true;
    const offs = this.offsets;
    const mean = offs.length ? offs.reduce((a, b) => a + b, 0) / offs.length : 0;
    const acc = this.accuracy;
    this.results = { score: this.score, acc, maxCombo: this.maxCombo, mean, stars: acc >= 0.97 ? 5 : acc >= 0.9 ? 4 : acc >= 0.8 ? 3 : acc >= 0.65 ? 2 : acc >= 0.4 ? 1 : 0, counts: { ...this.counts } };
    this.app.onHighwayFinished?.(this.results);
    this.board.markDirty();
  }

  updatePads(dt) {
    for (const p of this.pads.children) {
      if (p.userData.flash === undefined) continue;
      p.userData.flash = Math.max(0, p.userData.flash - dt * 6);
      p.material.opacity = 0.45 + p.userData.flash * 0.55;
      p.scale.y = 1 + p.userData.flash * 2;
    }
  }

  drawGems(now) {
    const show = this.style !== 'rings';
    this.group.visible = show;
    if (!show) return;
    const L = this.length, la = this.lookahead, W = this.width;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    let gi = 0, ci = 0, ki = 0;
    const laneW = W / Math.max(1, this.lanes.length);
    for (const n of this.notes) {
      const dtn = n.time - now;
      if (dtn > la) break;
      if (dtn < -0.15 || n.judged && n.judged !== 'miss') continue;
      const z = -(dtn / la) * L;
      const fade = n.judged === 'miss' ? 0.25 : 1;
      col.set(colorFor(n.lane)).multiplyScalar(fade * (0.6 + 0.4 * n.vel));
      const size = n.vel >= 0.95 ? 1.2 : n.vel <= 0.35 ? 0.7 : 1;
      if (n.lane === 'kick') {
        if (ki >= this.kickGems.instanceMatrix.count) continue;
        p.set(0, 0.006, z); s.set(W * 0.98, 0.008, 0.016);
        m.compose(p, q.identity(), s);
        this.kickGems.setMatrixAt(ki, m); this.kickGems.setColorAt(ki, col); ki++;
        continue;
      }
      const x = this.laneX[this.laneFor(n)];
      if (x === undefined) continue;
      const cym = n.lane === 'hihat' || n.lane.startsWith('crash') || n.lane === 'ride';
      if (cym) {
        p.set(x, 0.012, z); s.set(laneW * 0.62 * size, 0.008, laneW * 0.62 * size * 0.55);
        m.compose(p, q.identity(), s);
        this.cymGems.setMatrixAt(ci, m); this.cymGems.setColorAt(ci, col); ci++;
      } else {
        p.set(x, 0.016, z); s.set(laneW * 0.8 * size, 0.022 * size, 0.032);
        m.compose(p, q.identity(), s);
        this.gems.setMatrixAt(gi, m); this.gems.setColorAt(gi, col); gi++;
      }
    }
    for (const [mesh, c] of [[this.gems, gi], [this.cymGems, ci], [this.kickGems, ki]]) {
      mesh.count = c;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // beat lines
    const spb = 60 / (this.chart.bpm || 120) / this.speed;
    const b0 = Math.ceil((now - this.startTime) / spb);
    let bi = 0;
    for (let b = b0; bi < 24; b++) {
      const t = this.startTime + b * spb;
      const dtn = t - now;
      if (dtn > la) break;
      const z = -(dtn / la) * L;
      const bar = ((b % 4) + 4) % 4 === 0;
      m.compose(p.set(0, 0.001, z), q.identity(), s.set(W, bar ? 2 : 1, bar ? 1.6 : 1));
      this.beatLines.setMatrixAt(bi++, m);
    }
    this.beatLines.count = bi;
    this.beatLines.instanceMatrix.needsUpdate = true;
  }

  laneFor(n) {
    if (this.laneX[n.lane] !== undefined) return n.lane;
    // lanes merged onto the same piece share one column
    for (const l of this.lanes) if (resolveLane(this.kit, l) === n.piece) return l;
    return n.lane;
  }

  drawRings(now) {
    const show = this.style !== 'highway';
    let ri = 0;
    if (show) {
      const la = Math.min(1.3, this.lookahead);
      for (const n of this.notes) {
        const dtn = n.time - now;
        if (dtn > la) break;
        if (dtn < -0.08 || (n.judged && n.judged !== 'miss')) continue;
        if (ri >= this.rings.length) break;
        const r = this.rings[ri++];
        const piece = n.piece;
        if (r.parent !== piece.swing) piece.swing.add(r);
        const k = Math.max(0, dtn) / la;
        const R = piece.radius * (1 + 1.4 * k);
        r.scale.set(R, R, R);
        if (piece.kind === 'kick') { r.rotation.set(0, 0, 0); r.position.set(0, 0, 0.012); }
        else { r.rotation.set(-Math.PI / 2, 0, 0); r.position.set(0, piece.surface === 'cymbal' ? 0.006 : 0.012, 0); }
        r.material.color.set(colorFor(n.lane));
        r.material.opacity = n.judged === 'miss' ? 0.15 : 0.25 + 0.75 * (1 - k);
        r.visible = true;
      }
    }
    for (; ri < this.rings.length; ri++) this.rings[ri].visible = false;
  }

  drawBoard(g, p) {
    p.bg(24);
    const W = p.w;
    const c = this.chart;
    p.text(c ? c.title : 'No song', 30, 44, { size: 34, max: W - 220 });
    if (c) p.text(`${Math.round((c.bpm || 120) * this.speed)} BPM`, W - 30, 44, { size: 26, align: 'right', color: THEME.dim });
    if (this.results) {
      const r = this.results;
      p.text('★'.repeat(r.stars) + '☆'.repeat(5 - r.stars), W / 2, 120, { size: 64, align: 'center', color: THEME.warn });
      p.text(`Score ${r.score.toLocaleString()}   ·   ${(r.acc * 100).toFixed(1)}%   ·   max combo ${r.maxCombo}`, W / 2, 200, { size: 30, align: 'center' });
      const cc = r.counts;
      p.text(`Perfect ${cc.perfect}   Great ${cc.great}   Good ${cc.good}   Miss ${cc.miss}`, W / 2, 252, { size: 26, align: 'center', color: THEME.dim });
      const late = r.mean > 0;
      const adv = Math.abs(r.mean) < 8 ? 'Timing is centred.' : `On average you hit ${Math.abs(r.mean).toFixed(0)} ms ${late ? 'late' : 'early'}.`;
      p.text(adv, W / 2, 310, { size: 26, align: 'center', color: Math.abs(r.mean) < 15 ? THEME.good : THEME.warn });
      if (Math.abs(r.mean) >= 15) p.text('Settings → Input offset can compensate for your setup.', W / 2, 350, { size: 22, align: 'center', color: THEME.dim });
      p.button('again', W / 2 - 150, 390, 300, 64, 'Play again', () => this.start(), { color: THEME.accent });
      return;
    }
    p.text(this.score.toLocaleString(), 30, 130, { size: 72, weight: 800 });
    p.text(`x${this.multiplier}`, W - 30, 120, { size: 56, align: 'right', color: THEME.accent, weight: 800 });
    p.text(`combo ${this.combo}`, W - 30, 170, { size: 26, align: 'right', color: THEME.dim });
    p.text(`${(this.accuracy * 100).toFixed(1)}%`, 30, 190, { size: 30, color: THEME.dim });
    if (this.last && performance.now() - this.last.t < 900) {
      const j = this.last;
      const label = j.j.toUpperCase() + (j.err !== undefined && !j.auto ? `  ${j.err > 0 ? '+' : ''}${j.err.toFixed(0)} ms` : '');
      p.text(label, W / 2, 270, { size: 46, align: 'center', color: JUDGE_COLOR[j.j], weight: 800 });
      setTimeout(() => p.markDirty(), 950);
    }
    // progress
    if (this.active) {
      const ctx = this.audio.ctx;
      const prog = Math.max(0, Math.min(1, (ctx.currentTime - this.startTime) / (this.endT / this.speed + 0.01)));
      p.rr(30, 330, W - 60, 14, 7); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fill();
      p.rr(30, 330, (W - 60) * prog, 14, 7); g.fillStyle = THEME.accent2; g.fill();
      setTimeout(() => p.markDirty(), 250);
    }
    // timing bar: recent offsets
    const cx = W / 2, y = 400, span = 300;
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(cx - span, y - 18, span * 2, 36);
    g.fillStyle = 'rgba(70,224,138,0.25)'; g.fillRect(cx - span * WINDOWS.perfect / WINDOWS.good, y - 18, span * 2 * WINDOWS.perfect / WINDOWS.good, 36);
    g.fillStyle = '#fff'; g.fillRect(cx - 1, y - 24, 2, 48);
    const recent = this.offsets.slice(-24);
    recent.forEach((o, i) => {
      const x = cx + Math.max(-1, Math.min(1, o / (WINDOWS.good * 1000))) * span;
      g.fillStyle = `rgba(58,198,255,${0.2 + 0.8 * (i + 1) / recent.length})`;
      g.fillRect(x - 3, y - 14, 6, 28);
    });
    p.text('early', cx - span, y + 40, { size: 20, color: THEME.dim });
    p.text('late', cx + span, y + 40, { size: 20, color: THEME.dim, align: 'right' });
  }
}
