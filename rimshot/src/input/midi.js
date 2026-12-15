// WebMIDI input: electronic kits, pad controllers, kick triggers and hi-hat controllers.
// Notes follow the General MIDI drum map (with the common Roland/Alesis rim and edge extras),
// CC4 is the hi-hat pedal (127 = closed), and polyphonic aftertouch chokes cymbals.
// Any note can be re-mapped with "MIDI learn".
import { GM } from '../modes/charts.js';

export class MidiInput {
  constructor(onNote, onPedal, onChoke) {
    this.onNote = onNote;
    this.onPedal = onPedal;
    this.onChoke = onChoke;
    this.access = null;
    this.devices = [];
    this.learn = null; // { lane, zone } waiting for a note
    this.custom = JSON.parse(localStorage.getItem('rimshot.midimap') || '{}');
    this.last = null;
    this.status = 'off';
    this.pedalInvert = false;
    this.listeners = new Set();
  }

  get supported() { return !!navigator.requestMIDIAccess; }

  async enable() {
    if (!this.supported) { this.status = 'unsupported'; return false; }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (e) {
      this.status = 'denied';
      return false;
    }
    this.access.onstatechange = () => this.bind();
    this.bind();
    this.status = 'on';
    return true;
  }

  bind() {
    this.devices = [];
    for (const input of this.access.inputs.values()) {
      input.onmidimessage = (m) => this.message(m.data, m.timeStamp);
      this.devices.push(input.name || 'MIDI input');
    }
    for (const fn of this.listeners) fn();
  }

  map(note) {
    return this.custom[note] || GM[note] || null;
  }

  startLearn(lane, zone) { this.learn = { lane, zone }; }

  message(d, ts) {
    const type = d[0] & 0xf0;
    if (type === 0x90 && d[2] > 0) {
      const note = d[1], vel = d[2] / 127;
      if (this.learn) {
        this.custom[note] = { ...this.learn };
        localStorage.setItem('rimshot.midimap', JSON.stringify(this.custom));
        this.learn = null;
      }
      const m = this.map(note);
      this.last = { note, vel: d[2], lane: m?.lane || '?' };
      if (m) this.onNote(m, vel, ts);
      for (const fn of this.listeners) fn();
    } else if (type === 0xb0 && d[1] === 4) {
      const v = d[2] / 127;
      this.onPedal(this.pedalInvert ? v : 1 - v, ts);
    } else if (type === 0xa0 && d[2] > 64) {
      const m = this.map(d[1]);
      if (m) this.onChoke(m);
    }
  }

  clearCustom() { this.custom = {}; localStorage.removeItem('rimshot.midimap'); }
}
