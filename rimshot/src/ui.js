// Desktop UI: side panel rendered from the shared control model, plus things that only make
// sense with a mouse and keyboard — importing charts and audio stems, the chart editor, MIDI.
import { optionsOf, val } from './ui-model.js';
import { LANES, LANE_LABEL, parseMidi, parseChartText, exportChartText } from './modes/charts.js';
import { colorFor } from './kit.js';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};

export class DesktopUI {
  constructor(app, tabs) {
    this.app = app;
    this.tabs = tabs;
    this.tab = 'play';
    this.side = $('#side');
    this.body = $('#side-body');
    this.tabbar = $('#side-tabs');
    this.buildTabs();
    this.refresh();
    this.editor = new ChartEditor(app);
    $('#btn-menu').addEventListener('click', () => document.body.classList.toggle('side-open'));
    $('#btn-help').addEventListener('click', () => $('#help').classList.toggle('hidden'));
    $('#help').addEventListener('click', (e) => { if (e.target.id === 'help' || e.target.dataset.close) $('#help').classList.add('hidden'); });
    setInterval(() => this.refreshInfo(), 500);
  }

  buildTabs() {
    this.tabbar.innerHTML = '';
    const all = [...this.tabs, { id: 'library', label: 'Library & MIDI' }];
    for (const t of all) {
      this.tabbar.append(el('button', { class: 'tab' + (t.id === this.tab ? ' on' : ''), onclick: () => { this.tab = t.id; this.buildTabs(); this.refresh(); } }, t.label));
    }
  }

  refresh() {
    this.app.menu?.refresh();
    if (this.tab === 'library') { this.renderLibrary(); return; }
    const tab = this.tabs.find((t) => t.id === this.tab);
    this.body.innerHTML = '';
    for (const c of tab.controls) {
      if (c.show && !c.show()) continue;
      this.body.append(this.control(c));
    }
  }

  refreshInfo() {
    for (const n of this.body.querySelectorAll('[data-info]')) {
      const c = n._control;
      if (c) n.textContent = String(c.get());
    }
  }

  control(c) {
    const after = () => this.refresh();
    const row = el('div', { class: 'row' });
    if (c.type !== 'button') row.append(el('label', {}, c.label));
    const w = el('div', { class: 'w' });
    row.append(w);
    switch (c.type) {
      case 'choice': {
        const cur = c.get();
        const seg = el('div', { class: 'seg' });
        for (const [v, label] of optionsOf(c)) seg.append(el('button', { class: cur === v ? 'on' : '', onclick: () => { c.set(v); after(); } }, label));
        w.append(seg);
        break;
      }
      case 'toggle': {
        const on = !!c.get();
        w.append(el('button', { class: 'tog' + (on ? ' on' : ''), onclick: () => { c.set(!on); after(); } }, on ? 'On' : 'Off'));
        if (c.hint) w.append(el('small', {}, c.hint));
        break;
      }
      case 'stepper': {
        const v = c.get();
        w.append(el('div', { class: 'step' },
          el('button', { onclick: () => { c.set(v - c.step); after(); } }, '−'),
          el('span', {}, c.fmt ? c.fmt(v) : String(v)),
          el('button', { onclick: () => { c.set(v + c.step); after(); } }, '+')));
        break;
      }
      case 'cycle': {
        const sel = el('select', { onchange: (e) => { const o = optionsOf(c)[+e.target.value]; c.set(o[0]); after(); } });
        const cur = c.get();
        optionsOf(c).forEach(([v, label], i) => sel.append(el('option', { value: i, selected: v === cur }, label)));
        w.append(sel);
        break;
      }
      case 'button':
        w.append(el('button', { class: 'wide', onclick: () => { c.press(); after(); } }, val(c.label)));
        if (c.hint) w.append(el('small', {}, c.hint));
        break;
      case 'buttons': {
        const seg = el('div', { class: 'seg' });
        for (const it of c.items) seg.append(el('button', { class: it.active && it.active() ? 'on' : '', onclick: () => { it.press(); after(); } }, val(it.label)));
        w.append(seg);
        break;
      }
      case 'info': {
        const s = el('span', { class: 'info', 'data-info': '1' }, String(c.get()));
        s._control = c;
        w.append(s);
        break;
      }
      default:
    }
    return row;
  }

  renderLibrary() {
    const app = this.app;
    const b = this.body;
    b.innerHTML = '';
    b.append(el('h3', {}, 'Charts'));
    b.append(el('p', { class: 'note' }, 'Import a MIDI drum file (.mid, General MIDI or Rock Band / Clone Hero PART DRUMS) or a Clone Hero / Phase Shift .chart. Add audio files from the same song folder (song.ogg, guitar.ogg, drums.ogg…) to play along with the real stems; files named drums* can be muted.'));
    const input = el('input', { type: 'file', multiple: true, accept: '.mid,.midi,.chart,.ogg,.opus,.mp3,.wav,.m4a,.flac' });
    input.addEventListener('change', () => app.importFiles([...input.files]));
    b.append(el('div', { class: 'row' }, el('label', {}, 'Import'), el('div', { class: 'w' }, input)));
    const list = el('div', { class: 'lib' });
    app.library.forEach((c, i) => {
      list.append(el('div', { class: 'libitem' + (i === app.songIdx ? ' on' : '') },
        el('span', {}, `${c.title}`, el('small', {}, ` ${c.bpm} BPM · ${c.notes.length} notes${c.audio ? ' · audio' : ''}${c.difficulty ? ' · ' + c.difficulty : ''}`)),
        el('button', { onclick: () => { app.selectSong(i); app.setMode('highway'); this.tab = 'play'; this.buildTabs(); this.refresh(); } }, 'Play'),
        el('button', { onclick: () => this.editor.open(c) }, 'Edit'),
        el('button', { onclick: () => download(`${c.title}.chart`, exportChartText(c)) }, '.chart'),
        c.source === 'custom' ? el('button', { onclick: () => { app.deleteCustom(c); this.refresh(); } }, '✕') : null));
    });
    b.append(list);
    b.append(el('div', { class: 'row' },
      el('button', { class: 'wide', onclick: () => this.editor.open(null) }, 'New chart in editor'),
      el('button', { class: 'wide', onclick: () => { if (!app.looper.eventCount) { app.toast('Record a loop first (Play → Free Play → Looper)'); return; } this.editor.open(app.loopChart()); } }, 'Open loop recording in editor')));

    b.append(el('h3', {}, 'MIDI kit / pedals'));
    const m = app.midi;
    b.append(el('p', { class: 'note' }, 'Plug in an electronic kit, kick trigger or hi-hat controller over USB or Bluetooth MIDI. Notes use the General MIDI drum map; CC4 drives the hi-hat pedal; aftertouch chokes cymbals.'));
    b.append(el('div', { class: 'row' }, el('label', {}, 'MIDI'), el('div', { class: 'w' },
      m.status === 'on' ? el('span', { class: 'info' }, m.devices.length ? m.devices.join(', ') : 'enabled — no devices yet') :
        el('button', { class: 'wide', onclick: async () => { await m.enable(); this.refresh(); } }, m.supported ? 'Enable MIDI input' : 'Web MIDI not supported in this browser'))));
    if (m.status === 'on') {
      b.append(el('div', { class: 'row' }, el('label', {}, 'Last note'), el('div', { class: 'w' }, el('span', { class: 'info' }, m.last ? `#${m.last.note} vel ${m.last.vel} → ${m.last.lane}` : '—'))));
      const laneSel = el('select', {}, ...LANES.map((l) => el('option', { value: l }, LANE_LABEL[l])));
      const zoneSel = el('select', {}, ...['center', 'edge', 'rim', 'rimshot', 'bow', 'bell'].map((z) => el('option', { value: z }, z)));
      b.append(el('div', { class: 'row' }, el('label', {}, 'MIDI learn'), el('div', { class: 'w' }, laneSel, zoneSel,
        el('button', { onclick: () => { m.startLearn(laneSel.value, zoneSel.value); app.toast('Hit the pad you want to assign…'); } }, 'Learn'),
        el('button', { onclick: () => { m.clearCustom(); app.toast('Custom MIDI map cleared'); } }, 'Reset'))));
      b.append(el('div', { class: 'row' }, el('label', {}, 'CC4 pedal'), el('div', { class: 'w' },
        el('button', { class: 'tog' + (m.pedalInvert ? ' on' : ''), onclick: () => { m.pedalInvert = !m.pedalInvert; this.refresh(); } }, m.pedalInvert ? '0 = closed' : '127 = closed'))));
      m.listeners.clear();
      m.listeners.add(() => { if (this.tab === 'library') this.refresh(); });
    }
  }
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name.replace(/[^\w.\- ]+/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function readImports(files) {
  const charts = [];
  const audio = {};
  for (const f of files) {
    const name = f.name.toLowerCase();
    if (name.endsWith('.mid') || name.endsWith('.midi')) charts.push(parseMidi(await f.arrayBuffer(), f.name.replace(/\.midi?$/i, '')));
    else if (name.endsWith('.chart')) charts.push(parseChartText(await f.text()));
    else audio[f.name] = f;
  }
  return { charts, audio };
}

// ---------------------------------------------------------------- chart editor

class ChartEditor {
  constructor(app) {
    this.app = app;
    this.root = $('#editor');
    this.canvas = $('#ed-grid');
    this.g = this.canvas.getContext('2d');
    this.cell = 22;
    this.laneH = 34;
    this.root.addEventListener('click', (e) => { if (e.target === this.root) this.close(); });
    $('#ed-close').onclick = () => this.close();
    $('#ed-play').onclick = () => this.togglePlay();
    $('#ed-save').onclick = () => this.save();
    $('#ed-export').onclick = () => download(`${this.title()}.chart`, exportChartText(this.toChart()));
    $('#ed-bars').onchange = () => { this.bars = Math.max(1, Math.min(64, +$('#ed-bars').value)); this.resize(); };
    $('#ed-bpm').onchange = () => { this.bpm = Math.max(40, Math.min(260, +$('#ed-bpm').value)); };
    $('#ed-clear').onclick = () => { this.notes.clear(); this.draw(); };
    this.canvas.addEventListener('mousedown', (e) => this.click(e));
  }

  title() { return $('#ed-title').value || 'Untitled'; }

  open(chart) {
    this.notes = new Map(); // key "lane:step" -> vel
    this.bpm = chart?.bpm || 100;
    this.bars = chart ? Math.max(1, Math.ceil((chart.lengthBeats || 16) / 4)) : 4;
    if (chart) for (const n of chart.notes) {
      const step = Math.round(n.beat * 4);
      this.notes.set(`${n.lane}:${step}`, n.vel);
    }
    this.source = chart;
    $('#ed-title').value = chart ? (chart.source === 'custom' ? chart.title : `${chart.title} (edit)`) : 'My groove';
    $('#ed-bpm').value = this.bpm;
    $('#ed-bars').value = this.bars;
    this.root.classList.remove('hidden');
    this.resize();
    if (chart && [...chart.notes].some((n) => Math.abs(n.beat * 4 - Math.round(n.beat * 4)) > 0.05)) this.app.toast('Notes off the 16th grid were snapped to it in the editor');
  }

  close() { this.stop(); this.root.classList.add('hidden'); }

  resize() {
    this.canvas.width = 70 + this.bars * 16 * this.cell;
    this.canvas.height = LANES.length * this.laneH + 24;
    this.draw();
  }

  draw(playStep = -1) {
    const g = this.g, c = this.cell, lh = this.laneH;
    g.fillStyle = '#10131a'; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    LANES.forEach((lane, li) => {
      const y = 24 + li * lh;
      g.fillStyle = li % 2 ? '#151924' : '#121620'; g.fillRect(0, y, this.canvas.width, lh);
      g.fillStyle = colorFor(lane); g.font = '600 12px system-ui'; g.textBaseline = 'middle';
      g.fillText(LANE_LABEL[lane], 6, y + lh / 2);
    });
    for (let s = 0; s <= this.bars * 16; s++) {
      const x = 70 + s * c;
      g.fillStyle = s % 16 === 0 ? 'rgba(255,255,255,0.45)' : s % 4 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
      g.fillRect(x, 24, 1, this.canvas.height - 24);
      if (s % 16 === 0 && s < this.bars * 16) { g.fillStyle = '#8b93a7'; g.font = '11px system-ui'; g.fillText(`bar ${s / 16 + 1}`, x + 3, 12); }
    }
    for (const [k, vel] of this.notes) {
      const [lane, step] = k.split(':');
      const li = LANES.indexOf(lane);
      if (li < 0 || +step >= this.bars * 16) continue;
      const x = 70 + +step * c, y = 24 + li * lh;
      g.globalAlpha = 0.35 + 0.65 * vel;
      g.fillStyle = colorFor(lane);
      const pad = vel >= 0.95 ? 2 : vel <= 0.35 ? 8 : 4;
      g.fillRect(x + 2, y + pad, c - 4, lh - pad * 2);
      g.globalAlpha = 1;
    }
    if (playStep >= 0) { g.fillStyle = 'rgba(255,90,60,0.35)'; g.fillRect(70 + playStep * c, 24, c, this.canvas.height); }
  }

  click(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (this.canvas.width / r.width), y = (e.clientY - r.top) * (this.canvas.height / r.height);
    const step = Math.floor((x - 70) / this.cell), li = Math.floor((y - 24) / this.laneH);
    if (step < 0 || li < 0 || li >= LANES.length) return;
    const k = `${LANES[li]}:${step}`;
    const vel = e.shiftKey ? 1 : e.altKey ? 0.3 : 0.75;
    if (this.notes.has(k) && this.notes.get(k) === vel) this.notes.delete(k); else this.notes.set(k, vel);
    this.draw();
    // audition
    const piece = this.app.pieceForLane(LANES[li]);
    if (piece) this.app.audio.hit(piece, piece.surface === 'cymbal' ? 'bow' : 'center', vel);
  }

  toChart() {
    const spb = 60 / this.bpm;
    const notes = [...this.notes].map(([k, vel]) => { const [lane, step] = k.split(':'); return { beat: +step / 4, lane, vel }; })
      .filter((n) => n.beat < this.bars * 4)
      .sort((a, b) => a.beat - b.beat);
    for (const n of notes) n.t = n.beat * spb;
    return { title: this.title(), bpm: this.bpm, beatsPerBar: 4, notes, lengthBeats: this.bars * 4, bars: this.bars, source: 'custom' };
  }

  save() {
    const c = this.toChart();
    if (!c.notes.length) { this.app.toast('Add some notes first'); return; }
    this.app.saveCustom(c);
    this.app.toast(`Saved "${c.title}" to your library`);
  }

  togglePlay() {
    if (this.playing) { this.stop(); return; }
    const app = this.app;
    const chart = this.toChart();
    app.previewChart(chart);
    this.playing = true;
    $('#ed-play').textContent = 'Stop';
    const tick = () => {
      if (!this.playing) return;
      const b = app.transport.beat;
      this.draw(b >= 0 ? Math.floor((b % (this.bars * 4)) * 4) : -1);
      requestAnimationFrame(tick);
    };
    tick();
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    $('#ed-play').textContent = 'Play';
    this.app.stopPreview();
    this.draw();
  }
}
