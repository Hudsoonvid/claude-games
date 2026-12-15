// Loop recorder: records hits against the transport and layers overdubs.
// While armed, each pass through the loop adds to the current layer; recorded layers play back
// on later passes through the same engine (so they stay spatialised at the drums).

export class Looper {
  constructor(audio, transport, kit) {
    this.audio = audio;
    this.t = transport;
    this.kit = kit;
    this.bars = 2;
    this.layers = [];
    this.recording = false;
    this.playing = false;
    this.quantize = 0; // 0 = off, else steps per beat (2 = 8ths, 4 = 16ths)
    this.current = null;
    this.onChange = null;
  }

  get loopBeats() { return this.bars * this.t.beatsPerBar; }
  get loopLen() { return this.loopBeats * this.t.spb; }

  // beat position inside the loop for an audio time
  pos(time) {
    const b = this.t.beatAt(time);
    const lb = this.loopBeats;
    return ((b % lb) + lb) % lb;
  }

  toggleRecord() {
    if (this.recording) { this.stopRecording(); return; }
    if (!this.t.running) this.t.start(0.1, this.t.beatsPerBar); // one bar count-in
    this.current = { events: [] };
    this.layers.push(this.current);
    this.recording = true;
    this.playing = true;
    this.onChange?.();
  }

  stopRecording() {
    this.recording = false;
    if (this.current && !this.current.events.length) this.layers.pop();
    this.current = null;
    this.onChange?.();
  }

  togglePlay() {
    this.playing = !this.playing;
    if (this.playing && !this.t.running) this.t.start(0.1);
    if (!this.playing) this.stopRecording();
    this.onChange?.();
  }

  undo() { if (this.recording) this.stopRecording(); this.layers.pop(); this.onChange?.(); }
  clear() { this.recording = false; this.current = null; this.layers = []; this.onChange?.(); }

  get eventCount() { return this.layers.reduce((s, l) => s + l.events.length, 0); }

  record(piece, zone, vel, time, openness) {
    if (!this.recording || !this.current) return;
    if (this.t.beatAt(time) < 0) return; // count-in
    let beat = this.pos(time);
    if (this.quantize) beat = (Math.round(beat * this.quantize) / this.quantize) % this.loopBeats;
    this.current.events.push({ beat, pieceId: piece.id, zone, vel, openness, pass: Math.floor(this.t.beatAt(time) / this.loopBeats) });
    this.onChange?.();
  }

  schedule(from, to, t) {
    if (!this.playing || !this.layers.length) return;
    const lb = this.loopBeats;
    const b0 = t.beatAt(from), b1 = t.beatAt(to);
    if (b1 < 0) return;
    const passStart = Math.floor(Math.max(0, b0) / lb), passEnd = Math.floor(b1 / lb);
    for (let pass = passStart; pass <= passEnd; pass++) {
      for (const layer of this.layers) {
        for (const e of layer.events) {
          if (layer === this.current && e.pass >= pass) continue; // not yet a full pass old
          const time = t.timeOfBeat(pass * lb + e.beat);
          if (time < from || time >= to) continue;
          const piece = this.kit.get(e.pieceId);
          if (!piece) continue;
          this.audio.hit(piece, e.zone, e.vel, { when: time, openness: e.openness });
          t.at(time, () => piece.react(e.vel * 0.6));
        }
      }
    }
  }

  // Export the recorded loop as a chart (for the editor / highway).
  toChart(laneOfPiece) {
    const notes = [];
    for (const l of this.layers) for (const e of l.events) {
      const piece = this.kit.get(e.pieceId);
      const lane = piece && laneOfPiece(piece);
      if (lane) notes.push({ beat: e.beat, lane, vel: e.vel });
    }
    notes.sort((a, b) => a.beat - b.beat);
    const spb = this.t.spb;
    for (const n of notes) n.t = n.beat * spb;
    return { title: 'Loop recording', bpm: this.t.bpm, beatsPerBar: this.t.beatsPerBar, notes, lengthBeats: this.loopBeats, bars: this.bars, source: 'loop' };
  }
}
