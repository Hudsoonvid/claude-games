// Chart parser / exporter tests: run with `node tests/charts.test.js`.
import { parseMidi, parseChartText, exportChartText, LANES } from '../src/modes/charts.js';
import { SONGS, buildSong } from '../src/modes/songs.js';
import { parsePattern, RUDIMENTS } from '../src/modes/rudiments.js';

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails++; console.error('FAIL:', msg); } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;

// ---- .chart (pro drums: cymbal markers, accents, ghosts, tempo change)
const chartText = `[Song]
{
  Name = "Test Song"
  Resolution = 192
  Offset = 0
}
[SyncTrack]
{
  0 = TS 4
  0 = B 120000
  768 = B 60000
}
[ExpertDrums]
{
  0 = N 0 0
  0 = N 2 0
  0 = N 66 0
  192 = N 1 0
  192 = N 34 0
  384 = N 2 0
  576 = N 3 0
  576 = N 67 0
  768 = N 4 0
  768 = N 68 0
  960 = N 4 0
  1152 = N 1 0
  1152 = N 40 0
}`;
{
  const c = parseChartText(chartText);
  const at = (beat) => c.notes.filter((n) => near(n.beat, beat)).map((n) => n.lane).sort();
  ok(c.title === 'Test Song', 'chart title');
  ok(c.bpm === 120, `chart bpm (got ${c.bpm})`);
  ok(JSON.stringify(at(0)) === JSON.stringify(['hihat', 'kick']), `beat 0 = kick + hi-hat cymbal (got ${at(0)})`);
  ok(at(2)[0] === 'tom1', `yellow without cymbal marker = tom (got ${at(2)})`);
  ok(at(3)[0] === 'ride', `blue + 67 = ride (got ${at(3)})`);
  ok(at(4)[0] === 'crash1', `green + 68 = crash (got ${at(4)})`);
  ok(at(5)[0] === 'tom3', `green alone = floor tom (got ${at(5)})`);
  const acc = c.notes.find((n) => near(n.beat, 1)), ghost = c.notes.find((n) => near(n.beat, 6));
  ok(acc.vel === 1 && ghost.vel === 0.3, 'accent and ghost markers set velocity');
  // tempo change at beat 4: 120 bpm for 4 beats = 2 s, then 60 bpm -> beat 5 at 3 s
  ok(near(c.notes.find((n) => near(n.beat, 5)).t, 3), 'tempo map converts ticks to seconds');
  // roundtrip through the exporter
  const back = parseChartText(exportChartText({ ...c, bpm: 120 }));
  ok(back.notes.length === c.notes.length, `export/import keeps note count (${back.notes.length} vs ${c.notes.length})`);
  const lanesA = c.notes.map((n) => n.lane + n.beat).sort().join(), lanesB = back.notes.map((n) => n.lane + n.beat).sort().join();
  ok(lanesA === lanesB, 'export/import keeps lanes and positions');
}

// ---- MIDI writer for tests
function vlq(n) { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; }
function smf(tracks, division = 480) {
  const bytes = [];
  const push32 = (v) => bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  bytes.push(...'MThd'.split('').map((c) => c.charCodeAt(0))); push32(6);
  bytes.push(0, 1, 0, tracks.length, division >> 8, division & 255);
  for (const evs of tracks) {
    const data = [];
    let last = 0;
    for (const e of evs.sort((a, b) => a.tick - b.tick)) { data.push(...vlq(e.tick - last), ...e.bytes); last = e.tick; }
    data.push(0, 0xff, 0x2f, 0);
    bytes.push(...'MTrk'.split('').map((c) => c.charCodeAt(0))); push32(data.length);
    bytes.push(...data);
  }
  return new Uint8Array(bytes).buffer;
}
const tempo = (tick, bpm) => { const us = Math.round(60e6 / bpm); return { tick, bytes: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] }; };
const on = (tick, note, vel = 100, ch = 9) => ({ tick, bytes: [0x90 | ch, note, vel] });
const off = (tick, note, ch = 9) => ({ tick, bytes: [0x80 | ch, note, 0] });
const name = (s) => ({ tick: 0, bytes: [0xff, 0x03, s.length, ...s.split('').map((c) => c.charCodeAt(0))] });

// ---- General MIDI drums on channel 10
{
  const buf = smf([[tempo(0, 100)], [on(0, 36), on(0, 42, 64), on(480, 38, 127), on(960, 46), on(1440, 49), on(1440, 37), off(10, 36)]]);
  const c = parseMidi(buf, 'gm');
  const lanes = c.notes.map((n) => `${n.beat}:${n.lane}${n.open ? '(open)' : ''}${n.zone ? '/' + n.zone : ''}`).join(' ');
  ok(c.bpm === 100, `MIDI tempo (got ${c.bpm})`);
  ok(lanes.includes('0:kick') && lanes.includes('0:hihat') && lanes.includes('1:snare/center') && lanes.includes('2:hihat(open)') && lanes.includes('3:crash1/edge') && lanes.includes('3:snare/rim'), `GM mapping (${lanes})`);
  ok(near(c.notes.find((n) => n.beat === 1).t, 0.6), 'beat 1 at 100 bpm = 0.6 s');
  ok(near(c.notes.find((n) => n.beat === 1).vel, 1), 'velocity 127 -> 1');
}

// ---- Rock Band / Clone Hero PART DRUMS with tom markers
{
  const t = [name('PART DRUMS'), on(0, 96, 100, 0), on(0, 98, 100, 0), on(480, 97, 127, 0), on(960, 110, 100, 0), on(960, 98, 100, 0), off(1000, 110, 0), on(1440, 100, 100, 0), on(1440, 99, 1, 0)];
  const c = parseMidi(smf([[tempo(0, 120)], t]), 'rb');
  const at = (b) => c.notes.filter((n) => n.beat === b).map((n) => n.lane).sort().join(',');
  ok(at(0) === 'hihat,kick', `RB beat 0 (got ${at(0)})`);
  ok(at(1) === 'snare' && c.notes.find((n) => n.beat === 1).vel === 1, 'RB snare accent');
  ok(at(2) === 'tom1', `tom marker turns yellow into a tom (got ${at(2)})`);
  ok(at(3) === 'crash1,ride', `cymbals outside markers (got ${at(3)})`);
  ok(c.notes.find((n) => n.lane === 'ride').vel === 0.3, 'velocity 1 = ghost');
}

// ---- built-in songs build and only use known lanes
for (const s of SONGS) {
  const c = buildSong(s);
  ok(c.notes.length > 50, `${s.title} has notes (${c.notes.length})`);
  ok(c.notes.every((n) => LANES.includes(n.lane) && n.t >= 0 && n.vel > 0), `${s.title} notes are valid`);
  ok(c.stems.bass.length > 0, `${s.title} has a bass stem`);
  ok(c.notes.every((n, i) => i === 0 || n.t >= c.notes[i - 1].t), `${s.title} notes are sorted`);
}

// ---- rudiment patterns fill whole beats
for (const r of RUDIMENTS) {
  const p = parsePattern(r.pattern);
  ok((p.length / r.sub) % 1 === 0, `${r.name}: pattern is a whole number of beats`);
  ok(p.every((n) => n === null || n.hand === 'R' || n.hand === 'L'), `${r.name}: hands parse`);
}

console.log(`charts: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
