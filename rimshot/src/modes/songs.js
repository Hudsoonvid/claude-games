// Original backing tracks, written as chord charts plus groove patterns. Each song produces a
// drum chart (for the highway and the "drums" stem) and synth stems (bass, keys, guitar) that
// are synthesised live, so any stem can be muted.

// Groove patterns: one string per lane, one char per grid step. X accent, x normal, g ghost,
// o open hi-hat, . rest. 16 steps = 16ths in 4/4, 12 steps = triplet 8ths (shuffle).
export const GROOVES = {
  intro: { hihat: 'x.x.x.x.x.x.x.x.', kick: 'x.......x.......' },
  rock8: { hihat: 'x.x.x.x.x.x.x.x.', snare: '....X.......X...', kick: 'X.......X.X.....' },
  rock8open: { hihat: 'x.x.x.x.x.x.x.o.', snare: '....X.......X...', kick: 'X.......X.X.....' },
  chorus: { ride: 'x.x.x.x.x.x.x.x.', snare: '....X.......X...', kick: 'X.....X.X.X.....' },
  half: { hihat: 'x.x.x.x.x.x.x.x.', snare: '........X.......', kick: 'X.....X.....X...' },
  funk16: {
    hihat: 'xxxxxxoxxxxxxxox', snare: '..g.X..g.g..X..g', kick: 'X..X..X...X..X..',
  },
  funk16b: {
    hihat: 'xxxxxxxxxxoxxxxx', snare: '.g..X.g..g.gX...', kick: 'X.X...X.X.....X.',
  },
  punk: { hihat: 'X.X.X.X.X.X.X.X.', snare: '..X...X...X...X.', kick: 'X...X...X...X...' },
  drive: { ride: 'X.x.X.x.X.x.X.x.', snare: '....X.......X...', kick: 'X.X.....X.X.....' },
  shuffle: { ride: 'x.xx.xx.xx.x', snare: '...X.g...X.g', kick: 'X.....X.....' },
  shuffleHat: { hihat: 'x.xx.xx.xx.x', snare: '...X.....X..', kick: 'X.....X..X..' },
};

export const FILLS = {
  snare4: { snare: '....x.x.xxxxXXXX', kick: 'X...............' },
  tomRun: { snare: 'xxxx', tom1: '....xxxx', tom2: '........xxxx', tom3: '............XXXX', kick: 'X...............' },
  tomRun2: { snare: 'X.x.', tom1: '....X.x.', tom2: '........X.x.', tom3: '............X.X.', kick: 'X.......X.......' },
  funkFill: { snare: '..g.X..g.gxxXxXx', hihat: 'xxxxxxxx........', kick: 'X..X..X.........' },
  flams: { snare: 'X...X...XxXxXXXX', tom3: '..........X...X.', kick: 'X.......X.......' },
  shuffleFill: { snare: '...X.xX.xXxX', tom3: '........X..X', kick: 'X.....X.....' },
  stop: { crash1: 'X...............', kick: 'X...............' },
};

const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export function parseChord(name) {
  const m = /^([A-G][b#]?)(.*)$/.exec(name);
  const root = NOTE[m[1]];
  const q = m[2];
  let iv = [0, 4, 7];
  if (q.startsWith('m') && !q.startsWith('maj')) iv = [0, 3, 7];
  if (q === '5') iv = [0, 7, 12];
  if (q.includes('7')) iv = [...iv, q.includes('maj7') ? 11 : 10];
  if (q.includes('9')) iv = [0, 4, 10, 14];
  if (q.includes('sus')) iv = [0, 5, 7];
  return { root, iv };
}

export const SONGS = [
  {
    id: 'neon', title: 'Neon Commute', bpm: 100, difficulty: 'Easy', style: 'pop',
    sections: [
      { name: 'Intro', bars: 4, chords: ['Am', 'F', 'C', 'G'], groove: 'intro', crash: true },
      { name: 'Verse', bars: 8, chords: ['Am', 'F', 'C', 'G'], groove: 'rock8', fill: 'snare4', crash: true },
      { name: 'Pre', bars: 4, chords: ['Dm', 'F', 'Am', 'G'], groove: 'rock8open', fill: 'snare4' },
      { name: 'Chorus', bars: 8, chords: ['F', 'G', 'Am', 'C', 'F', 'G', 'C', 'C'], groove: 'chorus', fill: 'tomRun', crash: true, crashEvery: 2 },
      { name: 'Verse', bars: 8, chords: ['Am', 'F', 'C', 'G'], groove: 'rock8', fill: 'snare4', crash: true },
      { name: 'Chorus', bars: 8, chords: ['F', 'G', 'Am', 'C', 'F', 'G', 'C', 'C'], groove: 'chorus', fill: 'tomRun2', crash: true, crashEvery: 2 },
      { name: 'End', bars: 1, chords: ['Am'], groove: null, fill: 'stop' },
    ],
  },
  {
    id: 'funk', title: 'Basement Funk', bpm: 96, difficulty: 'Medium', style: 'funk',
    sections: [
      { name: 'Groove A', bars: 8, chords: ['E9', 'E9', 'A9', 'E9'], groove: 'funk16', fill: 'funkFill', crash: true },
      { name: 'Groove B', bars: 8, chords: ['A9', 'A9', 'E9', 'E9', 'B7', 'A9', 'E9', 'B7'], groove: 'funk16b', fill: 'funkFill', crash: true },
      { name: 'Breakdown', bars: 4, chords: ['E9'], groove: 'half', fill: 'flams' },
      { name: 'Groove A', bars: 8, chords: ['E9', 'E9', 'A9', 'E9'], groove: 'funk16', fill: 'funkFill', crash: true },
      { name: 'End', bars: 1, chords: ['E9'], groove: null, fill: 'stop' },
    ],
  },
  {
    id: 'overdrive', title: 'Overdrive Run', bpm: 158, difficulty: 'Hard', style: 'rock',
    sections: [
      { name: 'Intro', bars: 4, chords: ['D5', 'C5', 'G5', 'A5'], groove: 'rock8', fill: 'tomRun', crash: true },
      { name: 'Verse', bars: 8, chords: ['D5', 'D5', 'C5', 'G5'], groove: 'punk', fill: 'snare4', crash: true },
      { name: 'Chorus', bars: 8, chords: ['G5', 'A5', 'D5', 'D5', 'G5', 'A5', 'Bb5', 'A5'], groove: 'drive', fill: 'tomRun', crash: true, crashEvery: 2, crashLane: 'crash2' },
      { name: 'Verse', bars: 8, chords: ['D5', 'D5', 'C5', 'G5'], groove: 'punk', fill: 'flams', crash: true },
      { name: 'Chorus', bars: 8, chords: ['G5', 'A5', 'D5', 'D5', 'G5', 'A5', 'Bb5', 'A5'], groove: 'drive', fill: 'tomRun2', crash: true, crashEvery: 2, crashLane: 'crash2' },
      { name: 'End', bars: 1, chords: ['D5'], groove: null, fill: 'stop' },
    ],
  },
  {
    id: 'shuffle', title: 'Slow Burn Shuffle', bpm: 84, difficulty: 'Medium', style: 'blues', triplet: true,
    sections: [
      { name: 'Head', bars: 12, chords: ['A7', 'D7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'E7'], groove: 'shuffleHat', fill: 'shuffleFill', crash: true },
      { name: 'Solo', bars: 12, chords: ['A7', 'D7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'E7'], groove: 'shuffle', fill: 'shuffleFill', crash: true },
      { name: 'End', bars: 1, chords: ['A7'], groove: null, fill: 'stop' },
    ],
  },
];

const VEL = { X: 1, x: 0.72, g: 0.28, o: 0.75 };

function patternNotes(pat, barStart, notes, skipStep0Lanes = new Set()) {
  for (const [lane, str] of Object.entries(pat)) {
    if (!str) continue;
    // 12 characters = a bar of triplet 8ths; anything else is a 16th-note grid (short strings are a prefix)
    const stepBeats = str.length === 12 ? 4 / 12 : 4 / 16;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '.' || !VEL[ch]) continue;
      if (i === 0 && skipStep0Lanes.has(lane)) continue;
      notes.push({ beat: barStart + i * stepBeats, lane, vel: VEL[ch], open: ch === 'o' || undefined });
    }
  }
}

// Build the drum chart and the stems for a song.
export function buildSong(song) {
  const notes = [];
  const chords = [];
  let bar = 0;
  for (const sec of song.sections) {
    for (let b = 0; b < sec.bars; b++) {
      const start = bar * 4;
      const last = b === sec.bars - 1;
      const pat = last && sec.fill ? FILLS[sec.fill] : sec.groove ? GROOVES[sec.groove] : null;
      const crashHere = sec.crash && (b === 0 || (sec.crashEvery && b % sec.crashEvery === 0 && !last));
      const skip = new Set(crashHere ? ['hihat', 'ride'] : []);
      if (pat) patternNotes(pat, start, notes, skip);
      if (crashHere) notes.push({ beat: start, lane: sec.crashLane || 'crash1', vel: 1 });
      if (crashHere && !notes.some((n) => n.beat === start && n.lane === 'kick')) notes.push({ beat: start, lane: 'kick', vel: 1 });
      const ch = sec.chords[b % sec.chords.length];
      chords.push({ bar, chord: ch, section: sec.name });
      bar++;
    }
  }
  notes.sort((a, b) => a.beat - b.beat);
  const spb = 60 / song.bpm;
  for (const n of notes) n.t = n.beat * spb;
  const stems = buildStems(song, chords);
  return { title: song.title, bpm: song.bpm, bars: bar, beatsPerBar: 4, notes, stems, chords, lengthBeats: bar * 4, source: 'builtin', id: song.id };
}

function buildStems(song, chords) {
  const bass = [], keys = [], guitar = [];
  const sw = song.triplet ? (i) => (i % 2 ? 2 / 3 : 0) : () => 0;
  for (const { bar, chord } of chords) {
    const c = parseChord(chord);
    const s = bar * 4;
    const root = 36 + c.root + (c.root > 7 ? -12 : 0);
    if (song.style === 'funk') {
      const pat = [0, 0.75, 1.5, 2, 2.75, 3.25, 3.5];
      const offs = [0, 12, 0, 10, 12, 7, 0];
      pat.forEach((b, i) => bass.push({ beat: s + b, dur: 0.2, midi: root + offs[i], vel: i % 3 === 0 ? 1 : 0.7 }));
      [0.5, 1.75, 2.5, 3.75].forEach((b) => keys.push({ beat: s + b, dur: 0.12, chord: c, base: 60, vel: 0.6 }));
    } else if (song.style === 'rock') {
      for (let i = 0; i < 8; i++) bass.push({ beat: s + i * 0.5, dur: 0.4, midi: root, vel: i % 2 ? 0.7 : 0.9 });
      for (let i = 0; i < 8; i++) guitar.push({ beat: s + i * 0.5, dur: 0.35, chord: c, base: 40 + c.root, vel: i % 2 ? 0.7 : 1, mute: true });
    } else if (song.style === 'blues') {
      const walk = [0, 4, 7, 9, 10, 9, 7, 4];
      for (let i = 0; i < 8; i++) bass.push({ beat: s + Math.floor(i / 2) + (i % 2 ? 2 / 3 : 0), dur: 0.3, midi: root + walk[i], vel: i % 2 ? 0.6 : 0.85 });
      for (let i = 0; i < 4; i++) keys.push({ beat: s + i + 2 / 3, dur: 0.25, chord: c, base: 55, vel: 0.5 });
      for (let i = 0; i < 4; i++) guitar.push({ beat: s + i, dur: 0.5, chord: { root: c.root, iv: [0, 7, 9] }, base: 40 + c.root, vel: 0.6, mute: true }, { beat: s + i + 2 / 3, dur: 0.3, chord: { root: c.root, iv: [0, 7] }, base: 40 + c.root, vel: 0.5, mute: true });
    } else {
      for (let i = 0; i < 8; i++) bass.push({ beat: s + i * 0.5 + sw(i), dur: 0.42, midi: root + (i === 7 ? 7 : 0), vel: i % 4 === 0 ? 1 : 0.75 });
      keys.push({ beat: s, dur: 3.9, chord: c, base: 60, vel: 0.45, pad: true });
      [1.5, 3.5].forEach((b) => keys.push({ beat: s + b, dur: 0.25, chord: c, base: 72, vel: 0.35 }));
    }
  }
  return { bass, keys, guitar };
}

// ---------------------------------------------------------------- live synthesis of stems

export class StemPlayer {
  constructor(audio) {
    this.audio = audio;
    this.mute = { bass: false, keys: false, guitar: false, drums: true };
    this.chart = null;
    this.startTime = 0;
    this.speed = 1;
    this.active = false;
    this.buffers = null; // imported audio stems: { name: AudioBuffer }
    this.sources = [];
    this.loop = false;
    this.onDrum = null; // (note, when) for the drum stem
    this._dist = null;
  }

  get ctx() { return this.audio.ctx; }

  // Stems are scheduled relative to beat 0 at startTime; speed scales tempo.
  begin(chart, startTime, { speed = 1, loop = false } = {}) {
    this.stopAll();
    this.chart = chart;
    this.startTime = startTime;
    this.speed = speed;
    this.loop = loop;
    this.active = true;
    this.scheduledTo = startTime - 0.001;
    this.gains = {};
    for (const k of ['bass', 'keys', 'guitar', 'drums', 'song']) {
      const g = this.ctx.createGain();
      g.gain.value = this.mute[k] ? 0 : 1;
      g.connect(this.audio.musicBus);
      this.gains[k] = g;
    }
    if (chart.audio) this.startAudioStems(chart, startTime, speed);
  }

  startAudioStems(chart, startTime, speed) {
    const offset = chart.audioOffset || 0;
    for (const [name, buf] of Object.entries(chart.audio)) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = speed;
      const key = /drum/i.test(name) ? 'drums' : 'song';
      src.connect(this.gains[key]);
      const at = startTime + offset / speed;
      if (at >= this.ctx.currentTime) src.start(at);
      else src.start(this.ctx.currentTime, (this.ctx.currentTime - at) * speed);
      this.sources.push(src);
    }
  }

  setMute(stem, m) {
    this.mute[stem] = m;
    if (this.gains?.[stem]) this.gains[stem].gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  stopAll() {
    this.active = false;
    for (const s of this.sources) { try { s.stop(); } catch { /* not started */ } }
    this.sources = [];
    if (this.gains) for (const g of Object.values(this.gains)) { g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); setTimeout(() => g.disconnect(), 400); }
    this.gains = null;
  }

  beatTime(beat) { return this.startTime + (beat * 60 / this.chart.bpm) / this.speed; }
  timeOf(note) { return this.startTime + (note.t ?? note.beat * 60 / this.chart.bpm) / this.speed; }

  schedule(from, to) {
    if (!this.active || !this.chart) return;
    const c = this.chart;
    const loopLen = c.lengthBeats ? this.beatTime(c.lengthBeats) - this.startTime : Infinity;
    if (this.loop && to > this.startTime + loopLen) {
      // schedule up to loop end, then wrap
      this.scheduleRange(from, this.startTime + loopLen);
      this.startTime += loopLen;
      this.scheduleRange(this.startTime, to);
      return;
    }
    this.scheduleRange(from, to);
  }

  scheduleRange(from, to) {
    const c = this.chart;
    const inWin = (t) => t >= from && t < to;
    if (c.stems && !c.audio) {
      for (const n of c.stems.bass) { const t = this.beatTime(n.beat); if (inWin(t)) this.bass(n, t); }
      for (const n of c.stems.keys) { const t = this.beatTime(n.beat); if (inWin(t)) this.keys(n, t); }
      for (const n of c.stems.guitar) { const t = this.beatTime(n.beat); if (inWin(t)) this.guitar(n, t); }
    }
    if (!this.mute.drums && !(c.audio && Object.keys(c.audio).some((k) => /drum/i.test(k)))) {
      for (const n of c.notes) { const t = this.timeOf(n); if (inWin(t)) this.onDrum?.(n, t); }
    }
  }

  dur(beats) { return (beats * 60 / this.chart.bpm) / this.speed; }

  bass(n, t) {
    const ctx = this.ctx;
    const f = 440 * Math.pow(2, (n.midi - 69) / 12);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    o1.frequency.value = f; o2.frequency.value = f / 2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 6;
    lp.frequency.setValueAtTime(1400 * n.vel, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 0.18);
    const g = ctx.createGain();
    const d = this.dur(n.dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.28 * n.vel, t + 0.006);
    g.gain.setTargetAtTime(0.18 * n.vel, t + 0.01, 0.08);
    g.gain.setTargetAtTime(0, t + d, 0.03);
    const mix = ctx.createGain(); mix.gain.value = 0.5;
    o1.connect(lp); o2.connect(mix).connect(lp);
    lp.connect(g).connect(this.gains.bass);
    o1.start(t); o2.start(t); o1.stop(t + d + 0.2); o2.stop(t + d + 0.2);
  }

  keys(n, t) {
    const ctx = this.ctx;
    const d = this.dur(n.dur);
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = n.pad ? 1600 : 2600;
    g.gain.setValueAtTime(0, t);
    if (n.pad) { g.gain.linearRampToValueAtTime(0.07 * n.vel, t + 0.25); g.gain.setTargetAtTime(0, t + d, 0.2); }
    else { g.gain.linearRampToValueAtTime(0.11 * n.vel, t + 0.005); g.gain.setTargetAtTime(0, t + d, 0.04); }
    lp.connect(g).connect(this.gains.keys);
    for (const iv of n.chord.iv) {
      let m = n.base + ((n.chord.root + iv) % 12);
      if (m > n.base + 9) m -= 12;
      for (const det of n.pad ? [-6, 6] : [0]) {
        const o = ctx.createOscillator();
        o.type = n.pad ? 'sawtooth' : 'triangle';
        o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
        o.detune.value = det;
        o.connect(lp);
        o.start(t); o.stop(t + d + 1);
      }
    }
  }

  distortion() {
    if (this._dist) return this._dist;
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 6); }
    this._dist = curve;
    return curve;
  }

  guitar(n, t) {
    const ctx = this.ctx;
    const d = this.dur(n.dur);
    const sh = ctx.createWaveShaper();
    sh.curve = this.distortion();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = n.mute ? 1800 : 3200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06 * n.vel, t + 0.004);
    g.gain.setTargetAtTime(0, t + (n.mute ? d * 0.6 : d), n.mute ? 0.03 : 0.1);
    const pre = ctx.createGain(); pre.gain.value = 0.6;
    pre.connect(sh).connect(lp).connect(g).connect(this.gains.guitar);
    for (const iv of n.chord.iv) {
      for (const det of [-8, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 440 * Math.pow(2, (n.base + iv - 69) / 12);
        o.detune.value = det;
        o.connect(pre);
        o.start(t); o.stop(t + d + 0.5);
      }
    }
  }
}
