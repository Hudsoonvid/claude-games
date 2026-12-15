// Sample-accurate musical clock. A look-ahead scheduler (setInterval) hands each client the
// window of audio time to schedule; visuals are queued and fired from the render loop when
// their audio time arrives, so rim pulses land exactly on the click.

export class Transport {
  constructor(audio) {
    this.audio = audio;
    this.bpm = 100;
    this.beatsPerBar = 4;
    this.running = false;
    this.startTime = 0;
    this.scheduledTo = 0;
    this.clients = new Set();
    this.visual = []; // {time, fn}
    this.lookahead = 0.12;
    this.timer = null;
  }

  get ctx() { return this.audio.ctx; }
  get spb() { return 60 / this.bpm; }

  add(client) { this.clients.add(client); return client; }
  remove(client) { this.clients.delete(client); }

  // preBeats: count-in beats before beat 0 (they are negative beats).
  start(delay = 0.1, preBeats = 0) {
    if (!this.ctx) return;
    this.scheduledTo = this.ctx.currentTime + delay;
    this.startTime = this.scheduledTo + preBeats * this.spb;
    this.running = true;
    for (const c of this.clients) c.onStart?.(this.startTime);
    if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }

  stop() {
    this.running = false;
    for (const c of this.clients) c.onStop?.();
    this.visual.length = 0;
  }

  beatAt(time) { return (time - this.startTime) / this.spb; }
  timeOfBeat(b) { return this.startTime + b * this.spb; }
  get beat() { return this.running && this.ctx ? this.beatAt(this.ctx.currentTime) : 0; }
  get barLength() { return this.beatsPerBar * this.spb; }

  setBpm(bpm) {
    bpm = Math.max(30, Math.min(300, Math.round(bpm)));
    if (this.running && this.ctx) {
      // keep the current beat position continuous across the change
      const now = this.ctx.currentTime;
      const b = this.beatAt(Math.max(now, this.scheduledTo));
      this.bpm = bpm;
      this.startTime = Math.max(now, this.scheduledTo) - b * this.spb;
    } else this.bpm = bpm;
    for (const c of this.clients) c.onTempo?.(this.bpm);
  }

  tick() {
    if (!this.running || !this.ctx) return;
    const end = this.ctx.currentTime + this.lookahead;
    if (end <= this.scheduledTo) return;
    const from = this.scheduledTo;
    for (const c of this.clients) c.schedule?.(from, end, this);
    this.scheduledTo = end;
  }

  // Queue a visual callback for an audio time.
  at(time, fn) { this.visual.push({ time, fn }); }

  // Fire due visuals; call once per rendered frame.
  flush() {
    if (!this.ctx || !this.visual.length) return;
    const now = this.ctx.currentTime;
    let keep = 0;
    for (const v of this.visual) {
      if (v.time <= now) v.fn();
      else this.visual[keep++] = v;
    }
    this.visual.length = keep;
  }
}

// Spatial metronome: clicks come from the little metronome on the music stand, and every beat
// pulses the drum rims (downbeats brighter).
export class Metronome {
  constructor(audio, transport, { onBeat } = {}) {
    this.audio = audio;
    this.t = transport;
    this.enabled = false;
    this.volume = 0.8;
    this.subdiv = 1;
    this.onBeat = onBeat;
    this.countInOnly = false;
  }

  schedule(from, to, t) {
    if (!this.enabled && !this.countInOnly) return;
    const step = t.spb / this.subdiv;
    let i = Math.ceil((from - t.startTime) / step - 1e-6);
    for (;;) {
      const time = t.startTime + i * step;
      if (time >= to) break;
      if (time >= from) {
        const beatIdx = i / this.subdiv;
        const onBeat = Number.isInteger(beatIdx);
        const bar = Math.floor(beatIdx / t.beatsPerBar);
        if (!this.countInOnly || bar < 0) {
          const accent = onBeat && ((beatIdx % t.beatsPerBar) + t.beatsPerBar) % t.beatsPerBar === 0;
          this.audio.click(time, accent, this.volume * (onBeat ? 1 : 0.5));
          if (onBeat) t.at(time, () => this.onBeat?.(accent, beatIdx));
        }
      }
      i++;
    }
  }
}
