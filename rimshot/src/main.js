import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AudioEngine } from './audio/engine.js';
import { Kit, PRESETS, KINDS } from './kit.js';
import { Environment } from './env.js';
import { Stick, stepStick, updateStickVisual, STICK, DEFAULT_PHYSICS } from './physics.js';
import { Transport, Metronome } from './transport.js';
import { Looper } from './modes/looper.js';
import { SONGS, buildSong, StemPlayer } from './modes/songs.js';
import { Highway } from './modes/highway.js';
import { RudimentTrainer } from './modes/rudiments.js';
import { resolveLane, laneOf } from './modes/charts.js';
import { XRInput } from './input/xr.js';
import { DesktopInput } from './input/desktop.js';
import { MidiInput } from './input/midi.js';
import { buildTabs } from './ui-model.js';
import { VRMenu } from './vrmenu.js';
import { DesktopUI, readImports } from './ui.js';
import { Panel, THEME } from './panel.js';

const DEFAULTS = {
  room: 'studio', reverb: 1, volume: 1, clickVol: 0.8,
  grip: 'matched', stickPitch: 0, sensitivity: 1, physicsHz: 480, lookaheadMs: 6, whip: true,
  haptics: true, pedalInvert: false, spatial: true, snareBuzz: true, inputOffset: 0,
  quality: (navigator.deviceMemory && navigator.deviceMemory < 4) ? 'light' : 'standard',
  noteStyle: 'both', autoKick: false, showRoom: false, ghostKit: false, kit: 'classic',
  kitOffset: { height: 0, forward: 0, yaw: 0 },
};

const HEAD = new THREE.Vector3(0, 1.2, 0.05); // seated head position in kit space, for facing panels

class App {
  constructor() {
    this.settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('rimshot.settings') || '{}') };
    const s = this.settings;
    this.mode = 'free';
    this.editMode = false;
    this.selectedId = null;
    this.isAR = false;
    this.backingIdx = 0;
    this.songIdx = 0;
    this.backingOn = false;
    this.grabs = { left: null, right: null };
    this.chokes = { left: [], right: [] };
    this.lastHit = null;
    this.frameMs = 16.7;
    this.midiPedalAt = -10;

    // renderer / scene
    const canvas = document.getElementById('c');
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }));
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    const scene = (this.scene = new THREE.Scene());
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.03, 120);
    this.camera.position.set(0.05, 1.42, 0.62);
    scene.add(this.camera);
    window.addEventListener('resize', () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });

    this.env = new Environment(scene);
    this.env.set(s.room);

    // audio + kit
    this.audio = new AudioEngine();
    this.audio.spatial = s.spatial;
    this.audio.snareWires = s.snareBuzz;
    this.kit = new Kit();
    scene.add(this.kit.root);
    this.kit.on('add', (p) => { this.audio.attachPiece(p); this.placeAudio(p); });
    this.kit.on('remove', (p) => this.audio.detachPiece(p));
    this.kit.offset = { ...DEFAULTS.kitOffset, ...s.kitOffset };
    this.kitKey = s.kit;
    this.loadKit(s.kit, true);

    // timing and modes
    this.transport = new Transport(this.audio);
    this.metronome = this.transport.add(new Metronome(this.audio, this.transport, { onBeat: (accent) => this.onBeat(accent) }));
    this.metronome.volume = s.clickVol;
    this.looper = this.transport.add(new Looper(this.audio, this.transport, this.kit));
    this.looper.onChange = () => this.refreshSoon();
    this.stems = this.transport.add(new StemPlayer(this.audio));
    this.stems.onDrum = (n, when) => this.guideDrum(n, when);
    this.highway = new Highway(this);
    this.transport.add(this.highway);
    this.highway.attach(this.kit.root);
    this.highway.style = s.noteStyle;
    this.highway.autoKick = s.autoKick;
    this.highway.inputOffset = s.inputOffset;
    this.rudiments = new RudimentTrainer(this);
    this.kit.root.add(this.rudiments.stand.mesh);
    this.rudiments.stand.visible = false;
    this.buildLibrary();

    // sticks
    this.sticks = { left: new Stick('L'), right: new Stick('R') };
    this.stickMeshes = { left: this.makeStickMesh(), right: this.makeStickMesh() };
    scene.add(this.stickMeshes.left, this.stickMeshes.right);
    this.physics = { ...DEFAULT_PHYSICS };
    this.setPhysics({});
    this.setGrip({});
    this.desk = { left: { t: 0, target: new THREE.Vector3() }, right: { t: 0, target: new THREE.Vector3() } };

    // metronome device
    this.metroDevice = this.makeMetronome();
    this.kit.root.add(this.metroDevice);

    // inputs
    this.xr = new XRInput(renderer);
    for (let i = 0; i < 2; i++) scene.add(renderer.xr.getControllerGrip(i), renderer.xr.getController(i));
    this.desktop = new DesktopInput(this, canvas, this.camera);
    this.midi = new MidiInput(
      (m, vel) => this.midiNote(m, vel),
      (open) => { this.midiPedalAt = performance.now(); this.setPedal(open); },
      (m) => { const p = this.pieceForLane(m.lane); if (p) this.audio.choke(p, 0.03); },
    );

    // UI
    this.tabs = buildTabs(this);
    this.menu = new VRMenu(this, this.tabs);
    this.kit.root.add(this.menu.mesh);
    this.menu.mesh.visible = false;
    this.toastPanel = new Panel('toast', 0.6, 0.075, 1024, 128);
    this.toastPanel.interactive = false;
    this.toastPanel.visible = false;
    this.toastPanel.draw = (g, p) => { p.bg(40); p.text(this.toastMsg || '', p.w / 2, p.h / 2, { size: 46, align: 'center', max: p.w - 40 }); };
    this.kit.root.add(this.toastPanel.mesh);
    this.layoutPanels();
    this.ui = new DesktopUI(this, this.tabs);
    this.setMode('free');

    this.last = performance.now() / 1000;
    renderer.setAnimationLoop((t, frame) => this.frame(t, frame));
    this.setupStart();
  }

  // ---------------------------------------------------------------- persistence

  save() {
    this.settings.kitOffset = { ...this.kit.offset };
    localStorage.setItem('rimshot.settings', JSON.stringify(this.settings));
  }

  saveKitState() {
    localStorage.setItem('rimshot.kit.current', JSON.stringify(this.kit.serialize('Current')));
  }

  savedKits() {
    const all = JSON.parse(localStorage.getItem('rimshot.kits') || '{}');
    return Object.entries(all).map(([slot, preset]) => ({ slot, preset }));
  }

  saveKitSlot(n) {
    const all = JSON.parse(localStorage.getItem('rimshot.kits') || '{}');
    all[n] = this.kit.serialize(`My kit ${n}`);
    localStorage.setItem('rimshot.kits', JSON.stringify(all));
    this.kitKey = 'slot:' + n;
    this.settings.kit = this.kitKey;
    this.save();
    this.toast(`Kit saved to slot ${n}`);
  }

  loadKit(key, initial = false) {
    let preset = PRESETS[key];
    if (key.startsWith('slot:')) preset = JSON.parse(localStorage.getItem('rimshot.kits') || '{}')[key.slice(5)];
    if (initial) {
      const cur = localStorage.getItem('rimshot.kit.current');
      if (cur) try { preset = JSON.parse(cur); } catch { /* ignore */ }
    }
    if (!preset) { preset = PRESETS.classic; key = 'classic'; }
    this.kitKey = key;
    this.settings.kit = key;
    this.kit.load(preset);
    if (preset.offset && !initial) { /* keep the player's own offset */ }
    this.kit.applyOffset();
    for (const p of this.kit.pieces) this.placeAudio(p);
    this.selectedId = null;
    if (this.highway) { this.highway.layout(); if (this.mode === 'highway') this.highway.load(this.library[this.songIdx]); }
    this.setGhost(this.settings.ghostKit);
    if (!initial) { this.save(); this.saveKitState(); }
  }

  // ---------------------------------------------------------------- start / XR

  setupStart() {
    const btn = document.getElementById('btn-start');
    const bar = document.getElementById('load-bar');
    const label = document.getElementById('load-label');
    const vrBtn = document.getElementById('btn-vr');
    const arBtn = document.getElementById('btn-ar');
    btn.addEventListener('click', () => this.start());
    if (navigator.xr) {
      navigator.xr.isSessionSupported('immersive-vr').then((ok) => { if (ok) { vrBtn.hidden = false; document.getElementById('start-vr').hidden = false; } }).catch(() => {});
      navigator.xr.isSessionSupported('immersive-ar').then((ok) => { if (ok) arBtn.hidden = false; }).catch(() => {});
    }
    document.getElementById('start-vr').addEventListener('click', async () => { await this.start(); this.enterXR('immersive-vr'); });
    vrBtn.addEventListener('click', () => this.enterXR('immersive-vr'));
    arBtn.addEventListener('click', () => this.enterXR('immersive-ar'));
    this.loadUI = { bar, label };
  }

  async start() {
    if (this.starting) return this.starting;
    this.starting = (async () => {
      const { bar, label } = this.loadUI;
      document.getElementById('start').classList.add('loading');
      await this.audio.init({
        quality: this.settings.quality, room: this.settings.room,
        onContext: () => {
          for (const p of this.kit.pieces) { this.audio.attachPiece(p); this.placeAudio(p); }
          this.audio.setSpatial(this.settings.spatial);
          this.setVolume(this.settings.volume);
          this.setReverb(this.settings.reverb);
        },
        onProgress: (p) => {
          bar.style.width = `${Math.round(p * 100)}%`;
          label.textContent = p < 1 ? `Rendering drum samples… ${Math.round(p * 100)}%` : 'Ready';
          if (p > 0.3) document.body.classList.add('started');
        },
      });
      document.body.classList.add('started');
      this.audio.ctx.resume();
      this.ui.refresh();
    })();
    return this.starting;
  }

  async enterXR(mode) {
    await this.start();
    if (this.renderer.xr.isPresenting) return;
    try {
      const session = await navigator.xr.requestSession(mode, {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['bounded-floor', 'hand-tracking', 'layers'],
      });
      this.isAR = mode === 'immersive-ar';
      await this.renderer.xr.setSession(session);
      // ask for the headset's highest refresh rate (Steam Frame and Index go well past 90 Hz)
      if (session.supportedFrameRates?.length && session.updateTargetFrameRate) {
        session.updateTargetFrameRate(Math.max(...session.supportedFrameRates)).catch(() => {});
      }
      this.renderer.xr.setFoveation?.(0.25);
      if (this.isAR) this.env.setVisible(this.settings.showRoom);
      this.menu.mesh.visible = true;
      this.audio.ctx.resume();
      session.addEventListener('end', () => {
        this.isAR = false;
        this.env.setVisible(true);
        this.menu.mesh.visible = false;
        for (const k of ['left', 'right']) { this.sticks[k].has = false; }
        this.ui.refresh();
      });
      this.ui.refresh();
    } catch (e) {
      this.toast(`Could not start ${mode === 'immersive-ar' ? 'mixed reality' : 'VR'}: ${e.message}`);
    }
  }

  // ---------------------------------------------------------------- scene helpers

  makeStickMesh() {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0xd8b07a, roughness: 0.55 });
    const geo = new THREE.CylinderGeometry(0.0045, 0.0072, STICK.length, 12);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -(STICK.tipFromGrip - STICK.length / 2));
    const shaft = new THREE.Mesh(geo, wood);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 12, 8), wood);
    tip.scale.set(1, 1, 1.4);
    tip.position.z = -STICK.tipFromGrip;
    const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0078, 0.09, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 }));
    tape.position.z = 0.04;
    g.add(shaft, tip, tape);
    return g;
  }

  makeMetronome() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), new THREE.MeshStandardMaterial({ color: 0x5a341c, roughness: 0.8, metalness: 0, flatShading: true }));
    body.rotation.y = Math.PI / 4;
    const arm = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.13, 0.004), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.2 }));
    rod.position.y = 0.065;
    const weight = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.01), new THREE.MeshStandardMaterial({ color: 0xc9a04a, metalness: 1, roughness: 0.3 }));
    weight.position.y = 0.09;
    arm.add(rod, weight);
    arm.position.set(0, -0.06, 0.03);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: 0x331111 }));
    lamp.position.set(0, -0.04, 0.045);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 6), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 1, roughness: 0.3 }));
    pole.position.y = -0.58;
    g.add(body, arm, lamp, pole);
    g.position.set(-0.74, 0.98, -0.5);
    this.metroArm = arm;
    this.metroLamp = lamp;
    return g;
  }

  layoutPanels() {
    const root = this.kit.root;
    root.updateMatrixWorld(true);
    const face = (mesh, pos) => {
      mesh.position.copy(pos);
      const target = root.localToWorld(HEAD.clone());
      mesh.updateMatrixWorld(true);
      mesh.lookAt(target);
    };
    face(this.menu.mesh, new THREE.Vector3(-0.84, 1.1, -0.18));
    face(this.rudiments.stand.mesh, new THREE.Vector3(0.02, 1.13, -0.62));
    face(this.toastPanel.mesh, new THREE.Vector3(0, 1.42, -0.7));
  }

  panels() { return [this.menu.panel, this.rudiments.stand, this.highway.board]; }

  placeAudio(p) {
    if (!p.audio) return;
    p.updateFrame();
    this.audio.placePiece(p, p.center);
  }

  // ---------------------------------------------------------------- the hit pipeline

  // Every strike — stick, pedal, keyboard, mouse or MIDI — goes through here.
  strike(piece, zone, vel, opts = {}) {
    if (!this.audio.ctx || !piece) return;
    const time = this.audio.now;
    const res = this.audio.hit(piece, zone, vel, { openness: opts.openness });
    piece.react(vel, opts.point);
    this.env.hit(vel);
    const open = piece.kind === 'hihat' ? (opts.openness ?? this.audio.hat.openness) : undefined;
    this.looper.record(piece, zone, vel, time, open);
    this.highway.onHit(piece, zone, vel, time);
    this.rudiments.onHit(piece, zone, vel, time, opts.hand);
    const z = this.audio.bank?.[{ kick: 'kick', snare: 'snare', tom: 'tom', crash: 'crash', ride: 'ride', hihat: 'hihat' }[piece.kind]];
    this.lastHit = { piece, zone: res?.zone?.startsWith('o') ? `${zone} · open ${Math.round(open * 100)}%` : zone, vel, layer: res?.layer, take: res?.take, L: z ? Object.values(z)[0].L : 0, hand: opts.hand, predicted: opts.predicted };
    if (this.editMode && piece.id !== this.selectedId) { this.selectedId = piece.id; this.refreshSoon(); }
    if (!this.renderer.xr.isPresenting && opts.hand && (opts.hand === 'L' || opts.hand === 'R')) this.deskStrike(opts.hand === 'L' ? 'left' : 'right', piece, opts.point);
  }

  guideDrum(n, when) {
    const piece = this.pieceForLane(n.lane);
    if (!piece) return;
    const zone = n.zone || (piece.surface === 'cymbal' ? (piece.kind === 'crash' ? 'edge' : 'bow') : 'center');
    this.audio.hit(piece, zone, n.vel * 0.9, { when, openness: piece.kind === 'hihat' ? (n.open ? 0.75 : 0.04) : undefined });
    this.transport.at(when, () => piece.react(n.vel * 0.5));
  }

  midiNote(m, vel) {
    const piece = m.lane === 'kick' ? this.kit.byKind('kick')[0] : this.pieceForLane(m.lane);
    if (!piece) return;
    let openness;
    if (piece.kind === 'hihat' && performance.now() - this.midiPedalAt > 10000) openness = m.open ? 0.75 : 0.03; // no CC4 pedal: use the note
    const zone = m.zone || (piece.surface === 'cymbal' ? (piece.kind === 'crash' ? 'edge' : 'bow') : 'center');
    this.strike(piece, zone, vel, { hand: piece.kind === 'kick' ? 'P' : 'M', openness, source: 'midi' });
  }

  setPedal(v) { this.audio.setHatPedal(v); }

  pieceForLane(lane) { return resolveLane(this.kit, lane); }
  loopChart() { return this.looper.toChart((p) => laneOf(this.kit, p)); }

  onBeat(accent) {
    for (const p of this.kit.pieces) if (p.rimMat) p.pulse = accent ? 1 : 0.45;
    this.metroFlash = 1;
    this.metroAccent = accent;
  }

  chokeAll() { for (const p of this.kit.pieces) if (p.surface === 'cymbal') { this.audio.choke(p, 0.03); p.sw.vx *= 0.1; p.sw.vz *= 0.1; } }

  // ---------------------------------------------------------------- modes

  setMode(m) {
    if (this.mode === 'highway' && m !== 'highway') this.highway.stop();
    if (this.mode === 'rudiment' && m !== 'rudiment') this.rudiments.stop();
    if (m !== 'free' && this.backingOn) this.toggleBacking();
    this.mode = m;
    this.highway.group.visible = false;
    this.highway.board.visible = m === 'highway';
    this.rudiments.stand.visible = m === 'rudiment';
    if (m === 'highway') {
      this.metronome.enabled = false;
      this.transport.stop();
      this.highway.load(this.library[this.songIdx]);
      this.highway.group.visible = this.highway.style !== 'rings';
    }
    if (m === 'rudiment') this.rudiments.stand.markDirty();
    this.refreshSoon();
  }

  toggleCurrent() {
    if (this.mode === 'highway') return this.highway.active ? this.highway.stop() : this.highway.start();
    if (this.mode === 'rudiment') return this.rudiments.active ? this.rudiments.stop() : this.rudiments.start();
    return this.looper.togglePlay();
  }

  setMetronome(v) {
    this.metronome.enabled = v;
    if (v && !this.transport.running) this.transport.start(0.1);
    this.maybeStopTransport();
  }

  maybeStopTransport() {
    if (this.transport.running && !this.metronome.enabled && !this.looper.playing && !this.backingOn && !this.rudiments.active && !this.highway.active && !this.previewing) this.transport.stop();
  }

  setTempo(v) {
    if (this.backingOn) { this.toast('Tempo follows the backing track'); return; }
    this.transport.setBpm(v);
  }

  setBacking(i) {
    this.backingIdx = (i + this.library.length) % this.library.length;
    if (this.backingOn) { this.backingOn = false; this.toggleBacking(); }
  }

  toggleBacking() {
    if (this.backingOn) {
      this.backingOn = false;
      this.stems.stopAll();
      this.maybeStopTransport();
      return;
    }
    const chart = this.library[this.backingIdx];
    if (!chart) return;
    const t = this.transport;
    t.stop();
    t.beatsPerBar = chart.beatsPerBar || 4;
    t.setBpm(chart.bpm);
    t.start(0.15, t.beatsPerBar);
    this.stems.begin(chart, t.startTime, { loop: true });
    this.backingOn = true;
  }

  previewChart(chart) {
    this.stopPreview();
    this.previewing = true;
    this.prevMute = this.stems.mute.drums;
    this.stems.mute.drums = false;
    const t = this.transport;
    t.stop();
    t.setBpm(chart.bpm);
    t.start(0.1);
    this.stems.begin(chart, t.startTime, { loop: true });
  }

  stopPreview() {
    if (!this.previewing) return;
    this.previewing = false;
    this.stems.stopAll();
    this.stems.mute.drums = this.prevMute;
    this.maybeStopTransport();
  }

  selectSong(i) {
    this.songIdx = (i + this.library.length) % this.library.length;
    if (this.mode === 'highway') { this.highway.stop(); this.highway.load(this.library[this.songIdx]); }
  }

  onHighwayFinished(r) {
    this.toast(`${'★'.repeat(r.stars)} ${(r.acc * 100).toFixed(1)}% — score ${r.score.toLocaleString()}`);
    this.refreshSoon();
  }

  // ---------------------------------------------------------------- library

  buildLibrary() {
    const builtin = SONGS.map((s) => ({ ...buildSong(s), difficulty: s.difficulty }));
    const custom = JSON.parse(localStorage.getItem('rimshot.charts') || '[]').map((c) => ({ ...c, source: 'custom' }));
    this.library = [...builtin, ...custom, ...(this.imported || [])];
  }

  saveCustom(chart) {
    const list = JSON.parse(localStorage.getItem('rimshot.charts') || '[]').filter((c) => c.title !== chart.title);
    list.push({ ...chart, stems: undefined, audio: undefined });
    localStorage.setItem('rimshot.charts', JSON.stringify(list));
    this.buildLibrary();
    this.ui.refresh();
  }

  deleteCustom(chart) {
    const list = JSON.parse(localStorage.getItem('rimshot.charts') || '[]').filter((c) => c.title !== chart.title);
    localStorage.setItem('rimshot.charts', JSON.stringify(list));
    this.buildLibrary();
  }

  async importFiles(files) {
    await this.start();
    try {
      const { charts, audio } = await readImports(files);
      if (!charts.length) { this.toast('No .mid or .chart file in that selection'); return; }
      const decoded = {};
      for (const [name, f] of Object.entries(audio)) {
        try { decoded[name] = await this.audio.ctx.decodeAudioData(await f.arrayBuffer()); } catch { this.toast(`Could not decode ${name}`); }
      }
      if (Object.keys(decoded).length) charts[0].audio = decoded;
      this.imported = [...(this.imported || []), ...charts];
      this.buildLibrary();
      this.songIdx = this.library.indexOf(charts[0]);
      this.toast(`Imported ${charts.map((c) => `"${c.title}" (${c.notes.length} notes)`).join(', ')}`);
      this.ui.refresh();
    } catch (e) {
      this.toast(`Import failed: ${e.message}`);
    }
  }

  // ---------------------------------------------------------------- kit builder

  setEditMode(v) {
    this.editMode = v;
    if (v && !this.selectedId) this.selectedId = this.kit.get('snare')?.id || this.kit.pieces[0]?.id;
    if (!v) this.saveKitState();
  }

  selected() { return this.kit.get(this.selectedId); }
  selectPiece(id) { this.selectedId = id; }

  setPieceProp(prop, v) {
    const p = this.selected();
    if (!p) return;
    p.spec[prop] = v;
    p.applyTransform(this.kit.floorY());
    this.placeAudio(p);
    this.saveKitState();
  }

  setPieceDiameter(d) {
    const p = this.selected();
    if (!p) return;
    const k = KINDS[p.kind];
    p.spec.diameter = Math.max(k.dMin, Math.min(k.dMax, d));
    p.buildMesh();
    p.applyTransform(this.kit.floorY());
    this.placeAudio(p);
    if (this.settings.ghostKit) this.setGhost(true);
    this.saveKitState();
  }

  setKitOffset(prop, v) {
    const lim = { height: [-0.4, 0.5], forward: [-0.4, 0.4], yaw: [-1, 1] }[prop];
    this.kit.offset[prop] = Math.max(lim[0], Math.min(lim[1], v));
    this.kit.applyOffset();
    for (const p of this.kit.pieces) this.placeAudio(p);
    this.save();
  }

  setKitColor(c) {
    this.kit.setColor(c);
    if (this.settings.ghostKit) this.setGhost(true);
    this.saveKitState();
  }

  calibrate() {
    if (!this.renderer.xr.isPresenting) { this.toast('Calibration uses your sticks — try it in VR'); return; }
    let n = 3;
    const tick = () => {
      if (n > 0) { this.toast(`Hold both stick tips at snare height… ${n}`); n--; setTimeout(tick, 1000); return; }
      const tips = ['left', 'right'].filter((k) => this.sticks[k].has).map((k) => this.sticks[k].tip.y);
      const sn = this.kit.get('snare');
      if (!tips.length || !sn) { this.toast('Could not see the sticks'); return; }
      const y = tips.reduce((a, b) => a + b, 0) / tips.length;
      this.setKitOffset('height', this.kit.offset.height + (y - sn.center.y) + 0.01);
      this.toast('Kit height set');
      this.refreshSoon();
    };
    tick();
  }

  // ---------------------------------------------------------------- settings

  setRoom(k) { this.settings.room = k; this.env.set(k); if (this.isAR) this.env.setVisible(this.settings.showRoom); this.audio.setRoom(k); this.setReverb(this.settings.reverb); this.save(); }
  setReverb(v) {
    this.settings.reverb = v;
    if (this.audio.ctx) {
      const base = { booth: 0.06, studio: 0.16, club: 0.22, arena: 0.3 }[this.settings.room] || 0.15;
      this.audio.wet.gain.setTargetAtTime(base * v, this.audio.now, 0.05);
    }
    this.save();
  }
  setVolume(v) { this.settings.volume = v; if (this.audio.ctx) this.audio.master.gain.setTargetAtTime(0.9 * v, this.audio.now, 0.03); this.save(); }
  setSpatial(v) { this.settings.spatial = v; this.audio.setSpatial(v); this.save(); }
  setShowRoom(v) { this.settings.showRoom = v; this.env.setVisible(v || !this.isAR); this.save(); }

  setGhost(v) {
    this.settings.ghostKit = v;
    this.kit.root.traverse((o) => {
      if (!o.isMesh || o.userData.panel || o.userData.keep) return;
      if (o.material.userData.origOpacity === undefined) o.material.userData.origOpacity = o.material.opacity;
      o.material.transparent = v || o.material.userData.origOpacity < 1;
      o.material.opacity = v ? 0.35 : o.material.userData.origOpacity;
    });
    this.save();
  }

  setGrip({ grip = this.settings.grip, stickPitch = this.settings.stickPitch }) {
    this.settings.grip = grip;
    this.settings.stickPitch = stickPitch;
    if (grip === 'traditional') this.sticks.left.setGrip({ pitchDeg: stickPitch + 6, yawDeg: -28, rollDeg: 0 });
    else this.sticks.left.setGrip({ pitchDeg: stickPitch, yawDeg: -4 });
    this.sticks.right.setGrip({ pitchDeg: stickPitch, yawDeg: 4 });
    this.save();
  }

  setPhysics(o) {
    Object.assign(this.settings, o);
    const s = this.settings;
    this.physics.hz = s.physicsHz;
    this.physics.lookaheadMs = s.lookaheadMs;
    this.physics.vMax = DEFAULT_PHYSICS.vMax / s.sensitivity;
    this.physics.vMin = DEFAULT_PHYSICS.vMin / Math.sqrt(s.sensitivity);
    this.save();
  }

  latencyText() {
    const l = this.audio.latencyInfo();
    if (!l) return 'audio not started';
    const frame = this.frameMs;
    const total = frame / 2 + l.total + 1000 / this.physics.hz / 2 - this.physics.lookaheadMs;
    return `≈${Math.max(0, total).toFixed(0)} ms input→ear (buffer ${l.base.toFixed(1)} + output ${l.out.toFixed(1)} ms, frame ${frame.toFixed(1)} ms, lookahead −${this.physics.lookaheadMs} ms)`;
  }

  lastHitText() {
    const h = this.lastHit;
    if (!h) return '—';
    return `${h.piece.name} · ${h.zone} · vel ${Math.round(h.vel * 127)}${h.layer !== undefined ? ` · layer ${h.layer + 1}/${h.L} take ${h.take + 1}` : ''}${h.predicted ? ' · predicted' : ''}`;
  }

  // ---------------------------------------------------------------- UI glue

  toggleVRMenu() { this.menu.mesh.visible = !this.menu.mesh.visible; this.menu.refresh(); }

  refreshSoon() {
    if (this._rs) return;
    this._rs = setTimeout(() => { this._rs = null; this.ui.refresh(); }, 60);
  }

  toast(msg) {
    this.toastMsg = msg;
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this.toastPanel.visible = this.renderer.xr.isPresenting;
    this.toastPanel.markDirty();
    this._toastT = setTimeout(() => { t.classList.remove('show'); this.toastPanel.visible = false; }, 2600);
  }

  // ---------------------------------------------------------------- frame loop

  frame() {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(1e-4, now - this.last));
    this.last = now;
    this.frameMs = this.frameMs * 0.95 + dt * 1000 * 0.05;
    const presenting = this.renderer.xr.isPresenting;
    if (presenting) this.xrFrame(dt);
    else this.deskFrame(dt);

    this.kit.update(dt, this.audio.hat.openness);
    this.transport.flush();
    this.highway.update(dt);
    this.rudiments.update(dt);
    this.updateMetronome(dt);
    const beat = this.transport.running ? this.transport.beat : now * 1.6;
    this.env.update(dt, beat % 1);
    this.menu.panel.refresh(dt);
    this.toastPanel.refresh(dt);

    // listener follows the head
    const cam = presenting ? this.renderer.xr.getCamera() : this.camera;
    if (this.audio.ctx) {
      cam.updateMatrixWorld(true);
      const p = new THREE.Vector3(), q = new THREE.Quaternion();
      cam.matrixWorld.decompose(p, q, new THREE.Vector3());
      this.audio.setListener(p, new THREE.Vector3(0, 0, -1).applyQuaternion(q), new THREE.Vector3(0, 1, 0).applyQuaternion(q));
      this.audio.placeClick(this.metroDevice.getWorldPosition(new THREE.Vector3()));
    }
    this.renderer.render(this.scene, this.camera);
  }

  updateMetronome(dt) {
    const on = this.transport.running && (this.metronome.enabled || this.metronome.countInOnly);
    const b = this.transport.beat;
    this.metroArm.rotation.z = on ? Math.sin(b * Math.PI) * 0.45 : this.metroArm.rotation.z * 0.9;
    this.metroFlash = Math.max(0, (this.metroFlash || 0) - dt * 6);
    this.metroLamp.material.color.setRGB(0.2 + this.metroFlash * (this.metroAccent ? 1 : 0.4), 0.07 + this.metroFlash * (this.metroAccent ? 0.3 : 0.9), 0.07 + this.metroFlash * 0.2);
  }

  xrFrame(dt) {
    const s = this.settings;
    const aNow = this.audio.now;
    const ev = this.xr.poll(dt, aNow);
    const hands = this.xr.hands;
    if (ev.pedal !== null && performance.now() - this.midiPedalAt > 3000) this.setPedal(s.pedalInvert ? 1 - ev.pedal : ev.pedal);
    if (ev.kick) {
      const k = this.kit.byKind('kick')[0];
      if (k && !(this.mode === 'highway' && this.highway.autoKick && this.highway.active)) {
        this.strike(k, 'center', ev.kick, { hand: 'P' });
        if (s.haptics) this.xr.haptic('right', 0.25 + ev.kick * 0.3, 12);
      }
    }
    for (const side of ['left', 'right']) {
      if (ev.grip[side] === 'down') this.gripDown(side);
      if (ev.grip[side] === 'up') this.gripUp(side);
      for (const b of ev.pressed[side]) this.xrButton(side, b);
    }
    // thumbsticks: kit height / distance (or size and tuning while holding a piece)
    for (const side of ['left', 'right']) {
      const h = hands[side];
      if (!h.connected) continue;
      const g = this.grabs[side];
      if (g) this.grabStick(side, g, h, dt);
      else if (Math.abs(h.stick.y) > 0.5) {
        const prop = side === 'left' ? 'height' : 'forward';
        this.setKitOffsetLive(prop, this.kit.offset[prop] - Math.sign(h.stick.y) * (Math.abs(h.stick.y) - 0.5) * 0.3 * dt);
      }
    }
    // sticks
    const strikeable = this.kit.pieces.filter((p) => p.strikeable);
    for (const side of ['left', 'right']) {
      const h = hands[side];
      const st = this.sticks[side];
      const mesh = this.stickMeshes[side];
      if (!h.connected) { mesh.visible = false; st.has = false; continue; }
      const prevTip = st.tip.clone();
      const hadPose = st.has;
      stepStick(st, h.pos, h.quat, dt, strikeable, this.physics, (hit) => this.stickHit(side, hit), { time: aNow, whipGain: s.whip ? 1 : 0 });
      if (hadPose) for (const p of this.panels()) if (p.visible && p.sweep(side, prevTip, st.tip, performance.now() / 1000)) this.ui.refresh();
      updateStickVisual(st, strikeable, dt);
      this.poseStick(mesh, st, h.pos, h.quat);
      mesh.visible = true;
    }
    for (const g of Object.values(this.grabs)) if (g) this.updateGrab(g);
  }

  stickHit(side, hit) {
    const s = this.settings;
    this.strike(hit.piece, hit.zone, hit.vel, { hand: side === 'left' ? 'L' : 'R', point: hit.local, predicted: hit.predicted });
    const st = this.sticks[side];
    st.kick(Math.min(7, (hit.vn / STICK.tipFromGrip) * 0.22));
    if (s.haptics) {
      const rim = hit.zone === 'rim' || hit.zone === 'rimshot';
      const ms = rim ? 15 : hit.piece.surface === 'cymbal' ? 24 : 18 + 12 * hit.vel;
      this.xr.haptic(side, rim ? 0.95 : 0.3 + 0.7 * hit.vel, ms);
    }
  }

  poseStick(mesh, st, pos, quat) {
    mesh.position.copy(pos);
    mesh.quaternion.copy(quat).multiply(st.gripOffset);
    const bend = st.whip.a + st.rebound.a;
    if (bend) mesh.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), bend));
  }

  xrButton(side, b) {
    if (side === 'left' && b === 4) { this.setMetronome(!this.metronome.enabled); this.toast(`Metronome ${this.metronome.enabled ? 'on' : 'off'}`); }
    else if (side === 'left' && b === 5) this.toggleVRMenu();
    else if (side === 'right' && b === 4) this.toggleCurrent();
    else if (side === 'right' && b === 5) { this.looper.toggleRecord(); this.toast(this.looper.recording ? 'Loop recording' : 'Loop recording stopped'); }
    this.refreshSoon();
  }

  setKitOffsetLive(prop, v) {
    const lim = { height: [-0.4, 0.5], forward: [-0.4, 0.4] }[prop];
    this.kit.offset[prop] = Math.max(lim[0], Math.min(lim[1], v));
    this.kit.applyOffset();
    for (const p of this.kit.pieces) this.placeAudio(p);
    clearTimeout(this._offT);
    this._offT = setTimeout(() => { this.save(); this.refreshSoon(); }, 400);
  }

  gripDown(side) {
    const h = this.xr.hands[side];
    const st = this.sticks[side];
    if (this.editMode) {
      // grab the piece the stick tip (or hand) is touching
      let best = null, bd = Infinity;
      for (const p of this.kit.pieces) {
        const lt = st.tip.clone().applyMatrix4(p.invMatrix);
        const dTip = Math.hypot(Math.max(0, Math.hypot(lt.x, lt.z) - p.radius), lt.y);
        const dHand = h.pos.distanceTo(p.center) - p.radius * 0.5;
        const d = Math.min(dTip, dHand + 0.05);
        if (d < bd) { bd = d; best = p; }
      }
      if (best && bd < 0.2) {
        const hm = new THREE.Matrix4().compose(h.pos, h.quat, new THREE.Vector3(1, 1, 1));
        best.group.updateWorldMatrix(true, false);
        this.grabs[side] = { piece: best, side, offset: hm.invert().multiply(best.group.matrixWorld), lastBuild: 0, flick: 0 };
        this.selectedId = best.id;
        if (this.settings.haptics) this.xr.haptic(side, 0.5, 20);
        this.toast(`Holding ${best.name} — stick: size / tuning`);
        this.refreshSoon();
      }
      return;
    }
    // choke: grab a cymbal edge
    for (const p of this.kit.pieces) {
      if (p.surface !== 'cymbal' || p.kind === 'hihat') continue;
      const l = h.pos.clone().applyMatrix4(p.invMatrix);
      const lt = st.tip.clone().applyMatrix4(p.invMatrix);
      const dEdge = Math.hypot(Math.hypot(l.x, l.z) - p.radius, l.y);
      const dTip = Math.hypot(Math.max(0, Math.hypot(lt.x, lt.z) - p.radius), lt.y);
      if (dEdge < 0.16 || dTip < 0.03) {
        this.audio.choke(p, 0.035);
        p.chokeHeld = true;
        this.chokes[side].push(p);
        if (this.settings.haptics) this.xr.haptic(side, 0.4, 14);
      }
    }
  }

  gripUp(side) {
    for (const p of this.chokes[side]) p.chokeHeld = false;
    this.chokes[side] = [];
    if (this.grabs[side]) {
      this.grabs[side] = null;
      this.saveKitState();
      this.highway.layout();
      this.refreshSoon();
    }
  }

  updateGrab(g) {
    const h = this.xr.hands[g.side];
    const hm = new THREE.Matrix4().compose(h.pos, h.quat, new THREE.Vector3(1, 1, 1));
    const world = hm.multiply(g.offset);
    this.kit.root.updateMatrixWorld(true);
    const local = new THREE.Matrix4().copy(this.kit.root.matrixWorld).invert().multiply(world);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion();
    local.decompose(pos, q, new THREE.Vector3());
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    const sp = g.piece.spec;
    const r2d = 180 / Math.PI;
    sp.x = pos.x; sp.y = pos.y; sp.z = pos.z;
    if (g.piece.kind === 'kick') sp.yaw = e.y * r2d;
    else { sp.pitch = e.x * r2d; sp.yaw = e.y * r2d; sp.roll = e.z * r2d; }
    g.piece.applyTransform(this.kit.floorY());
    this.placeAudio(g.piece);
  }

  grabStick(side, g, h, dt) {
    const p = g.piece;
    if (Math.abs(h.stick.y) > 0.4) {
      const k = KINDS[p.kind];
      const d = Math.max(k.dMin, Math.min(k.dMax, p.spec.diameter - Math.sign(h.stick.y) * 0.08 * dt));
      p.spec.diameter = d;
      g.lastBuild += dt;
      if (g.lastBuild > 0.1) { g.lastBuild = 0; p.buildMesh(); p.applyTransform(this.kit.floorY()); this.toast(`${p.name}: ${(d / 0.0254).toFixed(1)}"`); }
    }
    if (Math.abs(h.stick.x) > 0.7 && !g.flick) {
      g.flick = 1;
      p.spec.tune = Math.max(-12, Math.min(12, (p.spec.tune || 0) + Math.sign(h.stick.x)));
      this.audio.hit(p, p.surface === 'cymbal' ? 'bow' : 'center', 0.6);
      this.toast(`${p.name}: tuning ${p.spec.tune > 0 ? '+' : ''}${p.spec.tune}`);
    } else if (Math.abs(h.stick.x) < 0.3) g.flick = 0;
  }

  // ---------------------------------------------------------------- desktop sticks

  deskStrike(side, piece, localPoint) {
    const d = this.desk[side];
    const pt = localPoint ? localPoint.clone() : new THREE.Vector3(piece.kind === 'kick' ? 0 : (side === 'left' ? -0.3 : 0.3) * piece.radius, 0, 0.25 * piece.radius);
    if (piece.surface === 'cymbal' && !localPoint) pt.set(0, 0, piece.radius * 0.6);
    d.target.copy(pt).applyMatrix4(piece.swing.matrixWorld);
    d.t = 1;
  }

  deskFrame(dt) {
    const sn = this.kit.get('snare');
    const base = sn ? sn.center : new THREE.Vector3(0, 0.66, -0.3);
    for (const side of ['left', 'right']) {
      const mesh = this.stickMeshes[side];
      const d = this.desk[side];
      const sx = side === 'left' ? -1 : 1;
      const rest = new THREE.Vector3(base.x + sx * 0.14, base.y + 0.17, base.z + 0.3);
      const restAim = new THREE.Vector3(base.x + sx * 0.04, base.y + 0.04, base.z - 0.02);
      d.t = Math.max(0, d.t - dt * 7);
      const a = d.t * d.t;
      const aim = restAim.clone().lerp(d.target, a);
      const dir = aim.clone().sub(rest).normalize();
      const grip = aim.clone().addScaledVector(dir, -STICK.tipFromGrip);
      const pos = rest.clone().lerp(grip, a);
      const m = new THREE.Matrix4().lookAt(pos, aim, new THREE.Vector3(0, 1, 0));
      mesh.position.copy(pos);
      mesh.quaternion.setFromRotationMatrix(m);
      mesh.visible = true;
    }
  }
}

window.rimshot = new App();
