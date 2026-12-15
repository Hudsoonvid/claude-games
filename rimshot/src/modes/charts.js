// Chart formats: Standard MIDI Files (General MIDI drums, or Rock Band / Clone Hero "PART DRUMS"
// tracks) and Clone Hero / Phase Shift .chart files, plus an exporter so editor charts can be
// played in other games. Internally a chart is { title, bpm, notes: [{t, beat, lane, vel}] }.

export const LANES = ['hihat', 'crash1', 'snare', 'tom1', 'tom2', 'crash2', 'ride', 'tom3', 'kick'];
export const LANE_LABEL = { kick: 'Kick', snare: 'Snare', hihat: 'Hi-hat', tom1: 'Tom 1', tom2: 'Tom 2', tom3: 'Floor', crash1: 'Crash L', crash2: 'Crash R', ride: 'Ride' };

// General MIDI percussion (plus common e-kit extras) -> lane/zone
export const GM = {
  35: { lane: 'kick' }, 36: { lane: 'kick' },
  37: { lane: 'snare', zone: 'rim' }, 38: { lane: 'snare', zone: 'center' }, 40: { lane: 'snare', zone: 'rimshot' }, 39: { lane: 'snare', zone: 'edge' },
  42: { lane: 'hihat' }, 22: { lane: 'hihat', zone: 'edge' }, 44: { lane: 'hihat', pedal: true }, 46: { lane: 'hihat', open: true }, 26: { lane: 'hihat', open: true, zone: 'edge' },
  48: { lane: 'tom1' }, 50: { lane: 'tom1', zone: 'rimshot' }, 47: { lane: 'tom2', zone: 'rimshot' }, 45: { lane: 'tom2' },
  43: { lane: 'tom3' }, 41: { lane: 'tom3' }, 58: { lane: 'tom3', zone: 'rimshot' },
  49: { lane: 'crash1', zone: 'edge' }, 55: { lane: 'crash1', zone: 'bow' }, 57: { lane: 'crash2', zone: 'edge' }, 52: { lane: 'crash2', zone: 'edge' },
  51: { lane: 'ride', zone: 'bow' }, 53: { lane: 'ride', zone: 'bell' }, 59: { lane: 'ride', zone: 'edge' },
};

// lane -> GM note for export / MIDI out
export const LANE_TO_GM = { kick: 36, snare: 38, hihat: 42, tom1: 48, tom2: 45, tom3: 43, crash1: 49, crash2: 57, ride: 51 };

// ---------------------------------------------------------------- tempo maps

function tempoMapper(tempos, division) {
  // tempos: [{tick, uspq}] sorted; returns tick -> seconds
  const segs = [];
  let sec = 0, lastTick = 0, uspq = 500000;
  const ts = [...tempos].sort((a, b) => a.tick - b.tick);
  if (!ts.length || ts[0].tick > 0) ts.unshift({ tick: 0, uspq: 500000 });
  for (const t of ts) {
    sec += ((t.tick - lastTick) * uspq) / 1e6 / division;
    segs.push({ tick: t.tick, sec, uspq: t.uspq });
    lastTick = t.tick; uspq = t.uspq;
  }
  return (tick) => {
    let s = segs[0];
    for (const g of segs) { if (g.tick <= tick) s = g; else break; }
    return s.sec + ((tick - s.tick) * s.uspq) / 1e6 / division;
  };
}

function finish(chart) {
  chart.notes.sort((a, b) => a.t - b.t || LANES.indexOf(a.lane) - LANES.indexOf(b.lane));
  // drop exact duplicates
  const out = [];
  for (const n of chart.notes) {
    const p = out[out.length - 1];
    if (p && p.lane === n.lane && Math.abs(p.t - n.t) < 0.003) continue;
    out.push(n);
  }
  chart.notes = out;
  const last = out.length ? out[out.length - 1].beat : 0;
  chart.lengthBeats = Math.ceil((last + 1) / 4) * 4 + 4;
  chart.bars = chart.lengthBeats / 4;
  chart.beatsPerBar ||= 4;
  return chart;
}

// ---------------------------------------------------------------- MIDI

export function parseMidi(buffer, title = 'Imported MIDI') {
  const dv = new DataView(buffer);
  let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(p + i)); p += n; return s; };
  const u32 = () => { const v = dv.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = dv.getUint16(p); p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = dv.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hl = u32();
  u16(); // format
  const ntrks = u16();
  let division = u16();
  p = 8 + hl;
  if (division & 0x8000) division = 480; // SMPTE timing: approximate
  const tempos = [];
  const tracks = [];
  for (let t = 0; t < ntrks && p < dv.byteLength - 8; t++) {
    const id = str(4); const len = u32();
    const end = p + len;
    if (id !== 'MTrk') { p = end; continue; }
    const tr = { name: '', notes: [], offs: [] };
    let tick = 0, running = 0;
    while (p < end) {
      tick += vlq();
      let status = dv.getUint8(p);
      if (status < 0x80) status = running; else p++;
      if (status === 0xff) {
        const type = dv.getUint8(p++); const l = vlq();
        if (type === 0x51 && l === 3) tempos.push({ tick, uspq: (dv.getUint8(p) << 16) | (dv.getUint8(p + 1) << 8) | dv.getUint8(p + 2) });
        if (type === 0x03) { const s0 = p; tr.name = str(l); p = s0; }
        p += l;
        if (type === 0x2f) break;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq();
      } else {
        running = status;
        const type = status & 0xf0, ch = status & 0x0f;
        const d1 = dv.getUint8(p++);
        const d2 = type === 0xc0 || type === 0xd0 ? 0 : dv.getUint8(p++);
        if (type === 0x90 && d2 > 0) tr.notes.push({ tick, note: d1, vel: d2, ch });
        else if (type === 0x80 || (type === 0x90 && d2 === 0)) tr.offs.push({ tick, note: d1, ch });
      }
    }
    p = end;
    tracks.push(tr);
  }
  const toSec = tempoMapper(tempos, division);
  const bpm = Math.round(60e6 / (tempos[0]?.uspq || 500000));
  const chart = { title, bpm, notes: [], source: 'midi' };
  const rb = tracks.find((t) => /PART DRUMS/i.test(t.name));
  if (rb) {
    // Rock Band / Clone Hero: expert gems 96-100, tom markers 110-112
    const spans = { 110: [], 111: [], 112: [] };
    const open = {};
    const evs = [...rb.notes.map((n) => ({ ...n, on: true })), ...rb.offs.map((n) => ({ ...n, on: false }))].sort((a, b) => a.tick - b.tick || (a.on ? 1 : -1));
    for (const e of evs) {
      if (!(e.note in spans)) continue;
      if (e.on) open[e.note] = e.tick;
      else if (open[e.note] !== undefined) { spans[e.note].push([open[e.note], e.tick]); delete open[e.note]; }
    }
    const inSpan = (m, tick) => spans[m].some(([a, b]) => tick >= a && tick < b);
    for (const n of rb.notes) {
      let lane = null;
      if (n.note === 96 || n.note === 95) lane = 'kick';
      else if (n.note === 97) lane = 'snare';
      else if (n.note === 98) lane = inSpan(110, n.tick) ? 'tom1' : 'hihat';
      else if (n.note === 99) lane = inSpan(111, n.tick) ? 'tom2' : 'ride';
      else if (n.note === 100) lane = inSpan(112, n.tick) ? 'tom3' : 'crash1';
      if (!lane) continue;
      const vel = n.vel >= 127 ? 1 : n.vel <= 1 ? 0.3 : 0.75;
      chart.notes.push({ t: toSec(n.tick), beat: n.tick / division, lane, vel });
    }
    chart.source = 'rb-midi';
  } else {
    let all = tracks.flatMap((t) => t.notes.filter((n) => n.ch === 9));
    if (!all.length) all = tracks.flatMap((t) => t.notes);
    for (const n of all) {
      const m = GM[n.note];
      if (!m || m.pedal) continue;
      chart.notes.push({ t: toSec(n.tick), beat: n.tick / division, lane: m.lane, zone: m.zone, open: m.open, vel: Math.max(0.1, n.vel / 127) });
    }
  }
  return finish(chart);
}

// ---------------------------------------------------------------- .chart

export function parseChartText(text) {
  const sections = {};
  const re = /\[([^\]]+)\]\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(text))) sections[m[1].trim()] = m[2].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const song = {};
  for (const l of sections.Song || []) {
    const mm = /^(\w+)\s*=\s*"?([^"]*)"?$/.exec(l);
    if (mm) song[mm[1]] = mm[2];
  }
  const res = parseFloat(song.Resolution) || 192;
  const tempos = [];
  for (const l of sections.SyncTrack || []) {
    const mm = /^(\d+)\s*=\s*B\s+(\d+)/.exec(l);
    if (mm) tempos.push({ tick: +mm[1], uspq: 60e6 / (+mm[2] / 1000) });
  }
  const toSec = tempoMapper(tempos, res);
  const name = ['ExpertDrums', 'HardDrums', 'MediumDrums', 'EasyDrums'].find((n) => sections[n]);
  if (!name) throw new Error('No drum track in this .chart');
  const raw = [];
  for (const l of sections[name]) {
    const mm = /^(\d+)\s*=\s*N\s+(\d+)\s+(\d+)/.exec(l);
    if (mm) raw.push({ tick: +mm[1], n: +mm[2] });
  }
  const byTick = new Map();
  for (const r of raw) { if (!byTick.has(r.tick)) byTick.set(r.tick, new Set()); byTick.get(r.tick).add(r.n); }
  const fiveLane = raw.some((r) => r.n === 5);
  const pro = raw.some((r) => r.n >= 66 && r.n <= 68);
  const chart = { title: song.Name || 'Imported chart', artist: song.Artist, bpm: Math.round(60e6 / (tempos[0]?.uspq || 500000)), notes: [], source: 'chart', audioOffset: -(parseFloat(song.Offset) || 0) };
  for (const [tick, set] of byTick) {
    for (const n of set) {
      let lane = null;
      if (n === 0 || n === 32) lane = 'kick';
      else if (n === 1) lane = 'snare';
      else if (fiveLane) lane = { 2: 'hihat', 3: 'tom2', 4: 'crash1', 5: 'tom3' }[n];
      else if (pro) lane = { 2: set.has(66) ? 'hihat' : 'tom1', 3: set.has(67) ? 'ride' : 'tom2', 4: set.has(68) ? 'crash1' : 'tom3' }[n];
      else lane = { 2: 'hihat', 3: 'tom2', 4: 'crash1' }[n];
      if (!lane) continue;
      const accent = set.has(34 + n - 1) && n >= 1, ghost = set.has(40 + n - 1) && n >= 1;
      chart.notes.push({ t: toSec(tick), beat: tick / res, lane, vel: accent ? 1 : ghost ? 0.3 : 0.75 });
    }
  }
  return finish(chart);
}

export function exportChartText(chart) {
  const res = 192;
  const lines = [];
  lines.push('[Song]', '{', `  Name = "${(chart.title || 'Rimshot chart').replace(/"/g, "'")}"`, '  Artist = "Rimshot"', '  Charter = "Rimshot editor"', `  Resolution = ${res}`, '  Offset = 0', '}');
  lines.push('[SyncTrack]', '{', `  0 = TS ${chart.beatsPerBar || 4}`, `  0 = B ${Math.round((chart.bpm || 120) * 1000)}`, '}');
  lines.push('[Events]', '{', '}');
  lines.push('[ExpertDrums]', '{');
  const map = { kick: [0], snare: [1], hihat: [2, 66], tom1: [2], tom2: [3], ride: [3, 67], tom3: [4], crash1: [4, 68], crash2: [4, 68] };
  const rows = [];
  for (const n of chart.notes) {
    const tick = Math.round(n.beat * res);
    const ns = map[n.lane];
    if (!ns) continue;
    rows.push([tick, ns[0]]);
    if (ns[1]) rows.push([tick, ns[1]]);
    if (ns[0] >= 1 && n.vel >= 0.95) rows.push([tick, 33 + ns[0]]);
    if (ns[0] >= 1 && n.vel <= 0.35) rows.push([tick, 39 + ns[0]]);
  }
  rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const seen = new Set();
  for (const [t, n] of rows) { const k = t + ':' + n; if (seen.has(k)) continue; seen.add(k); lines.push(`  ${t} = N ${n} 0`); }
  lines.push('}');
  return lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- lanes to pieces

const FALLBACK = {
  kick: ['kick'], snare: ['snare'], hihat: ['hihat'],
  tom1: ['tom1', 'tom2', 'tom3'], tom2: ['tom2', 'tom1', 'tom3'], tom3: ['tom3', 'tom2', 'tom1'],
  crash1: ['crash1', 'crash2', 'ride'], crash2: ['crash2', 'crash1', 'ride'], ride: ['ride', 'crash2', 'crash1'],
};

export function resolveLane(kit, lane) {
  for (const id of FALLBACK[lane] || [lane]) { const p = kit.get(id); if (p) return p; }
  const kind = lane.startsWith('tom') ? 'tom' : lane.startsWith('crash') ? 'crash' : lane;
  const list = kit.byKind(kind).sort((a, b) => a.diameter - b.diameter);
  if (!list.length) return kind === 'ride' ? kit.byKind('crash')[0] || null : kind === 'crash' ? kit.byKind('ride')[0] || null : null;
  const idx = { tom1: 0, tom2: 1, tom3: 2, crash1: 0, crash2: 1 }[lane] ?? 0;
  return list[Math.min(idx, list.length - 1)];
}

// The lane a hit on a given piece counts as.
export function laneOf(kit, piece) {
  for (const lane of LANES) if (resolveLane(kit, lane) === piece) return lane;
  return null;
}

export function lanesFor(kit, piece) {
  return LANES.filter((l) => resolveLane(kit, l) === piece);
}
