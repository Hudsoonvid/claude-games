// One description of every control, rendered twice: as the DOM side panel on desktop and as the
// stick-tappable canvas menu in VR. Each control reads and writes app state through closures.
import { PRESETS } from './kit.js';
import { ROOMS } from './audio/rooms.js';
import { RUDIMENTS } from './modes/rudiments.js';
import { QUALITY } from './audio/synth.js';

export function buildTabs(app) {
  const s = app.settings;
  const free = () => app.mode === 'free';
  const rud = () => app.mode === 'rudiment';
  const hw = () => app.mode === 'highway';
  const presetKeys = () => [...Object.keys(PRESETS), ...app.savedKits().map((k) => 'slot:' + k.slot)];
  const presetLabel = (k) => (k.startsWith('slot:') ? `My kit ${k.slice(5)}` : PRESETS[k].name);

  return [
    {
      id: 'play', label: 'Play', controls: [
        { type: 'choice', label: 'Mode', options: [['free', 'Free Play'], ['rudiment', 'Rudiments'], ['highway', 'Rhythm']], get: () => app.mode, set: (v) => app.setMode(v) },
        // free play
        { type: 'toggle', label: 'Metronome', get: () => app.metronome.enabled, set: (v) => app.setMetronome(v), show: () => !hw() },
        { type: 'stepper', label: 'Tempo', get: () => app.transport.bpm, set: (v) => app.setTempo(v), step: 5, fmt: (v) => `${v} BPM`, show: () => !hw() },
        { type: 'choice', label: 'Click', options: [[1, 'Quarter'], [2, '8ths'], [4, '16ths']], get: () => app.metronome.subdiv, set: (v) => { app.metronome.subdiv = v; }, show: () => !hw() },
        {
          type: 'buttons', label: 'Looper', show: free, items: [
            { label: () => (app.looper.recording ? '● Recording' : 'Record'), press: () => app.looper.toggleRecord(), active: () => app.looper.recording, color: '#ff4a5a' },
            { label: () => (app.looper.playing ? 'Pause' : 'Play'), press: () => app.looper.togglePlay(), active: () => app.looper.playing },
            { label: 'Undo layer', press: () => app.looper.undo() },
            { label: 'Clear', press: () => app.looper.clear() },
          ],
        },
        { type: 'choice', label: 'Loop length', options: [[1, '1 bar'], [2, '2 bars'], [4, '4 bars']], get: () => app.looper.bars, set: (v) => { app.looper.bars = v; }, show: free },
        { type: 'choice', label: 'Quantize', options: [[0, 'Off'], [2, '8ths'], [4, '16ths']], get: () => app.looper.quantize, set: (v) => { app.looper.quantize = v; }, show: free },
        { type: 'cycle', label: 'Backing track', options: () => app.library.map((_, i) => i), fmt: (i) => app.library[i]?.title || '—', get: () => app.backingIdx, set: (v) => app.setBacking(v), show: free },
        {
          type: 'buttons', label: 'Backing', show: free, items: [
            { label: () => (app.backingOn ? 'Stop track' : 'Play track'), press: () => app.toggleBacking(), active: () => app.backingOn },
            { label: () => (app.stems.mute.drums ? 'Drums stem: muted' : 'Drums stem: on'), press: () => app.stems.setMute('drums', !app.stems.mute.drums), active: () => !app.stems.mute.drums },
          ],
        },
        // rudiments
        { type: 'cycle', label: 'Rudiment', options: () => RUDIMENTS.map((_, i) => i), fmt: (i) => RUDIMENTS[i].name, get: () => app.rudiments.idx, set: (v) => app.rudiments.select(v), show: rud },
        {
          type: 'buttons', label: 'Practice', show: rud, items: [
            { label: () => (app.rudiments.active ? 'Stop' : 'Start'), press: () => (app.rudiments.active ? app.rudiments.stop() : app.rudiments.start()), active: () => app.rudiments.active },
            { label: () => (app.rudiments.ladder ? 'Tempo ladder: on' : 'Tempo ladder: off'), press: () => { app.rudiments.ladder = !app.rudiments.ladder; }, active: () => app.rudiments.ladder },
          ],
        },
        // highway
        { type: 'cycle', label: 'Song', options: () => app.library.map((_, i) => i), fmt: (i) => { const c = app.library[i]; return c ? `${c.title}${c.difficulty ? ' · ' + c.difficulty : ''}` : '—'; }, get: () => app.songIdx, set: (v) => app.selectSong(v), show: hw },
        {
          type: 'buttons', label: 'Playback', show: hw, items: [
            { label: () => (app.highway.active ? 'Stop' : 'Start'), press: () => (app.highway.active ? app.highway.stop() : app.highway.start()), active: () => app.highway.active },
            { label: () => (app.stems.mute.drums ? 'Drum stem: muted' : 'Drum stem: on'), press: () => app.stems.setMute('drums', !app.stems.mute.drums), active: () => !app.stems.mute.drums },
          ],
        },
        { type: 'stepper', label: 'Speed', get: () => Math.round(app.highway.speed * 100), set: (v) => { app.highway.speed = Math.max(0.5, Math.min(1.25, v / 100)); }, step: 5, fmt: (v) => `${v}%`, show: hw },
        { type: 'choice', label: 'Show notes', options: [['highway', 'Highway'], ['rings', 'Rings'], ['both', 'Both']], get: () => app.highway.style, set: (v) => { app.highway.style = v; s.noteStyle = v; app.save(); }, show: hw },
        { type: 'toggle', label: 'Auto-kick', get: () => app.highway.autoKick, set: (v) => { app.highway.autoKick = v; s.autoKick = v; app.save(); }, show: hw },
      ],
    },
    {
      id: 'kit', label: 'Kit', controls: [
        { type: 'cycle', label: 'Kit', options: presetKeys, fmt: presetLabel, get: () => app.kitKey, set: (v) => app.loadKit(v) },
        { type: 'toggle', label: 'Edit kit', hint: 'grip a piece to move/tilt it; stick = size & tuning', get: () => app.editMode, set: (v) => app.setEditMode(v) },
        { type: 'cycle', label: 'Edit piece', options: () => app.kit.pieces.map((p) => p.id), fmt: (id) => app.kit.get(id)?.name || id, get: () => app.selectedId, set: (v) => app.selectPiece(v), show: () => app.editMode },
        { type: 'stepper', label: 'Diameter', get: () => Math.round((app.selected()?.diameter || 0) / 0.0254), set: (v) => app.setPieceDiameter(v * 0.0254), step: 1, fmt: (v) => `${v}"`, show: () => app.editMode && app.selected() },
        { type: 'stepper', label: 'Tuning', get: () => app.selected()?.tune || 0, set: (v) => app.setPieceProp('tune', Math.max(-12, Math.min(12, v))), step: 1, fmt: (v) => `${v > 0 ? '+' : ''}${v} st`, show: () => app.editMode && app.selected() },
        { type: 'stepper', label: 'Tilt', get: () => Math.round(app.selected()?.spec.pitch || 0), set: (v) => app.setPieceProp('pitch', Math.max(-30, Math.min(60, v))), step: 2, fmt: (v) => `${v}°`, show: () => app.editMode && app.selected() && app.selected().kind !== 'kick' },
        { type: 'stepper', label: 'Height', get: () => Math.round((app.selected()?.spec.y || 0) * 100), set: (v) => app.setPieceProp('y', v / 100), step: 2, fmt: (v) => `${v} cm`, show: () => app.editMode && app.selected() && app.selected().kind !== 'kick' },
        {
          type: 'buttons', label: 'Save', items: [1, 2, 3].map((n) => ({ label: `Save to ${n}`, press: () => app.saveKitSlot(n) })),
        },
        { type: 'stepper', label: 'Kit height', get: () => Math.round(app.kit.offset.height * 100), set: (v) => app.setKitOffset('height', v / 100), step: 1, fmt: (v) => `${v > 0 ? '+' : ''}${v} cm` },
        { type: 'stepper', label: 'Kit distance', get: () => Math.round(app.kit.offset.forward * 100), set: (v) => app.setKitOffset('forward', v / 100), step: 1, fmt: (v) => `${v > 0 ? '+' : ''}${v} cm` },
        { type: 'button', label: 'Calibrate height to my sticks', press: () => app.calibrate(), hint: 'hold both stick tips where the snare should be' },
        { type: 'choice', label: 'Finish', options: [['#8c1c22', 'Wine'], ['#151515', 'Black'], ['#2b4a6b', 'Blue'], ['#c9c2b4', 'Pearl'], ['#5a6b2a', 'Olive'], ['#c99a62', 'Maple']], get: () => app.kit.color, set: (v) => app.setKitColor(v) },
      ],
    },
    {
      id: 'room', label: 'Room', controls: [
        { type: 'choice', label: 'Room', options: Object.entries(ROOMS).map(([k, r]) => [k, r.label.replace('Studio Live Room', 'Studio').replace('Concert Arena', 'Arena').replace('Club Stage', 'Club')]), get: () => s.room, set: (v) => app.setRoom(v) },
        { type: 'stepper', label: 'Reverb', get: () => Math.round(s.reverb * 100), set: (v) => app.setReverb(Math.max(0, Math.min(200, v)) / 100), step: 10, fmt: (v) => `${v}%` },
        { type: 'stepper', label: 'Volume', get: () => Math.round(s.volume * 100), set: (v) => app.setVolume(Math.max(0, Math.min(150, v)) / 100), step: 10, fmt: (v) => `${v}%` },
        { type: 'stepper', label: 'Click volume', get: () => Math.round(app.metronome.volume * 100), set: (v) => { app.metronome.volume = Math.max(0, Math.min(150, v)) / 100; s.clickVol = app.metronome.volume; app.save(); }, step: 10, fmt: (v) => `${v}%` },
        { type: 'toggle', label: 'Show room (passthrough)', get: () => s.showRoom, set: (v) => app.setShowRoom(v), show: () => app.isAR },
        { type: 'toggle', label: 'Ghost kit (align to e-kit)', get: () => s.ghostKit, set: (v) => app.setGhost(v) },
        { type: 'toggle', label: 'Shadows', get: () => s.shadows, set: (v) => app.setShadows(v) },
        { type: 'toggle', label: 'Glow on hits', hint: 'off = heads and cymbals look like real ones', get: () => s.hitGlow, set: (v) => app.setHitGlow(v) },
      ],
    },
    {
      id: 'feel', label: 'Feel', controls: [
        { type: 'choice', label: 'Grip', options: [['matched', 'Matched'], ['traditional', 'Traditional']], get: () => s.grip, set: (v) => app.setGrip({ grip: v }) },
        { type: 'stepper', label: 'Stick angle', get: () => s.stickPitch, set: (v) => app.setGrip({ stickPitch: Math.max(-60, Math.min(45, v)) }), step: 3, fmt: (v) => `${v}°` },
        { type: 'stepper', label: 'Sensitivity', get: () => Math.round(s.sensitivity * 100), set: (v) => app.setPhysics({ sensitivity: Math.max(40, Math.min(200, v)) / 100 }), step: 10, fmt: (v) => `${v}%` },
        { type: 'choice', label: 'Physics rate', options: [[240, '240 Hz'], [360, '360'], [480, '480'], [500, '500']], get: () => s.physicsHz, set: (v) => app.setPhysics({ physicsHz: v }) },
        { type: 'stepper', label: 'Strike lookahead', get: () => s.lookaheadMs, set: (v) => app.setPhysics({ lookaheadMs: Math.max(0, Math.min(25, v)) }), step: 1, fmt: (v) => `${v} ms` },
        { type: 'toggle', label: 'Fulcrum whip', get: () => s.whip, set: (v) => app.setPhysics({ whip: v }) },
        { type: 'toggle', label: 'Haptics', get: () => s.haptics, set: (v) => { s.haptics = v; app.save(); } },
        { type: 'toggle', label: 'Hi-hat: trigger pressed = closed', get: () => s.pedalInvert, set: (v) => { s.pedalInvert = v; app.save(); } },
      ],
    },
    {
      id: 'audio', label: 'Audio', controls: [
        { type: 'toggle', label: '3D audio (HRTF)', get: () => s.spatial, set: (v) => app.setSpatial(v) },
        { type: 'toggle', label: 'Snare buzz from kick/toms', get: () => s.snareBuzz, set: (v) => { s.snareBuzz = v; app.audio.snareWires = v; app.save(); } },
        { type: 'toggle', label: 'Toms ring in sympathy', get: () => s.tomResonance, set: (v) => { s.tomResonance = v; app.audio.tomResonance = v; app.save(); } },
        { type: 'stepper', label: 'Input offset', get: () => s.inputOffset, set: (v) => { s.inputOffset = Math.max(-80, Math.min(80, v)); app.highway.inputOffset = s.inputOffset; app.save(); }, step: 2, fmt: (v) => `${v > 0 ? '+' : ''}${v} ms` },
        { type: 'choice', label: 'Sample bank', options: Object.entries(QUALITY).map(([k, q]) => [k, q.label.split(' ')[0]]), get: () => s.quality, set: (v) => { s.quality = v; app.save(); app.toast('Sample bank changes apply on next launch'); } },
        { type: 'info', label: 'Latency', get: () => app.latencyText() },
        { type: 'info', label: 'Last hit', get: () => app.lastHitText() },
      ],
    },
  ];
}

// Resolve options (may be a function) to [value, label] pairs.
export function optionsOf(c) {
  const o = typeof c.options === 'function' ? c.options() : c.options;
  return o.map((x) => (Array.isArray(x) ? x : [x, c.fmt ? c.fmt(x) : String(x)]));
}

export const val = (x) => (typeof x === 'function' ? x() : x);
