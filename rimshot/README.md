# Rimshot

*A VR drum kit you can actually play.*

An original drum simulator for PC VR headsets such as the **Steam Frame**, built with **WebXR + Three.js + Web Audio**.
Swing tracked sticks at a full acoustic kit: centre, edge, rim and rimshot on the drums, and bell, bow and edge on
the cymbals. The kick and hi-hat are on the triggers, and you can choke a cymbal with your other hand. Play freely
and record loops over the backing band, drill rudiments against a timing bar, or play charts on a note highway.
You can import your own `.mid` and `.chart` files.

Every sound is synthesised offline when the game starts and rendered into a multi-sampled bank. The kit, the
hardware and the rooms are modelled and textured in code. There are no audio or image files.

## Play

```bash
npm install
```

```bash
npm run dev
```

Open the printed URL and press **Start**. `npm run build` produces a single self-contained `dist/index.html`.

### On a Steam Frame (or any SteamVR / OpenXR headset)

1. Start SteamVR with the headset connected, and make sure SteamVR is the active OpenXR runtime.
2. Open the page in a desktop browser that supports WebXR: Chrome or Edge.
   `npm run dev` listens on your LAN, so the page works from `localhost` on the PC itself. Browsers only allow
   WebXR on `localhost` or HTTPS.
3. Press **Start**, wait for the sample bank, then press **Enter VR**. If the headset can see the room, **Enter MR**
   lets you play over the real room.

The game also runs in a standalone headset browser that supports `immersive-vr`. Without a headset it can be played
with the mouse, the keyboard or a MIDI kit.

## Controls

| Action | VR | Desktop |
| --- | --- | --- |
| Hit | Swing the stick tips. Where you hit sets the zone | Click a drum where you want to hit it, or use the keys below |
| Kick | Right trigger (press faster = harder) | `Space` |
| Hi-hat pedal | Left trigger: released = closed, pressed = open (can be inverted) | Hold `Shift` to open |
| Choke a cymbal | Grip with a hand or stick tip on the cymbal | `X` chokes everything |
| Mute a drum | Grip with your hand on the head, or leave a stick resting in it (dead stroke) | — |
| Metronome / menu | `X` / `Y` (tap menu buttons with a stick) | `M` / `Tab` |
| Start-stop mode / loop record | `A` / `B` | `Enter` / `R` |
| Kit height / distance | Left / right thumbstick ↕ | Kit tab |
| Edit kit | Grip a piece to move and tilt it. While holding it, the thumbstick changes its size and tuning | Kit tab → Edit |

Keyboard pads: `F` `J` snare · `G` `C` `V` edge, cross-stick, rimshot · `D` `K` hi-hat · `T` `Y` `U` toms ·
`E` `I` crashes · `O` `P` `L` ride bow, bell, edge · `1`–`4` velocity. **?** in the game shows the full list.

**MIDI:** Library & MIDI → Enable MIDI input. The game reads General MIDI drum notes, a CC4 hi-hat controller and
poly-aftertouch cymbal chokes. MIDI learn can remap any pad.

## What's in it

### Strike physics (`src/physics.js`)
- **Sub-stepped, swept collision.** Each frame, the stick pose is interpolated (Hermite for position, slerp for
  rotation) at a fixed **480 Hz**, which can be set from 240 to 500 Hz. The segment each probe travels in each
  sub-step is tested against every piece in that piece's local frame. Fast flicks can't pass through a head
  between frames; a unit test fails if sub-stepping is turned off.
- **Two probes per stick, tip and shoulder,** give rimshots (tip on the head and shaft across the rim in the same
  stroke), cross-stick and rim-only hits, and shoulder crashes on cymbal edges.
- **Zones:** drums have centre, edge, rim and rimshot; cymbals have bell, bow and edge, found by bisecting onto the
  real bell/bow surface. Side-on strikes on cymbals are edge hits.
- **Predictive hits.** A ray cast a few milliseconds ahead along the tip's velocity fires the hit just *before*
  contact when the stroke is fast enough, which hides part of the tracking and audio latency.
- **Rebound and fulcrum.** A spring-damper bounces the drawn stick off the head (visual only) and a 15–30 ms haptic
  pulse scales with velocity. A second spring, driven by wrist angular acceleration, adds fulcrum whip to the
  stick. Matched and traditional grip set the stick angle in each hand.

### Looks (`src/hardware.js`, `src/kit.js`)
- **Real hardware at real sizes.** Drums have triple-flange hoops with ears, tension rods and washers, tube lugs,
  badges and breather vents. The snare has a throw-off, a butt plate and wires under a translucent snare-side head.
  The kick has wooden hoops with an inlay, claws and T-rods, spurs, a port in the front head, raw wood inside, and a
  pedal with a cam, chain, footboard and felt beater. Rack toms hang on L-arms; floor toms stand on three legs.
  Cymbals sit on boom stands with tilters, felts, sleeves and wing nuts. The hi-hat has a clutch, a pull rod, a
  tripod and a footboard that moves with the pedal. The snare sits in a basket stand. Every stand is re-posed
  when you move a piece in the kit builder.
- **Physically based materials.** Shells are clear lacquer over maple grain. Heads are coated, with a worn playing
  area and stick marks. Cymbals are bronze with concentric lathing grooves and hammer marks, using normal maps.
  Sticks are lathe-turned hickory with a taper and an acorn tip.
- **Room reflections and shadows.** Each room is captured into an environment map, so chrome and cymbals reflect
  the space you're in. A key light casts soft shadows from the kit, sticks and stands onto the floor and the rug.
- **Heads that move.** A strike dents the head at the contact point, sends a ripple out from it and flexes the
  whole membrane for a moment. A stick pressed into a head leaves a visible dent. Amplitudes are a few
  millimetres, like a real head.
- Nothing glows on a hit unless you turn on *Glow on hits* in the Room tab. *Shadows* can be turned off there for
  slower PCs.
- **Mixed reality.** In passthrough, the kit's shadows fall on your real floor through a shadow-catcher plane. If
  the headset supports WebXR light estimation, the kit is lit and reflected by the real room's light.

### Audio (`src/audio/`)
- **Multi-sampled bank, rendered at start-up** from physically inspired models: modal drum shells, noise snares
  and inharmonic cymbal partials. The standard quality has **8 velocity layers × 4 round-robins** per zone
  (614 buffers). Studio quality has 12 × 5, and Light has 4 × 2 for slower machines. Each layer is a separately
  synthesised timbre, not the same sample at a different volume, and round-robins never repeat back-to-back.
- **Hi-hat state machine.** The pedal is continuous from 0 to 1. Hits crossfade between **5 rendered openness
  states**. Closing the hat chokes ringing open notes and plays a foot **chick** if you close it fast. A quick
  tap-and-release gives a pedal **splash**.
- **Strike position is continuous.** Between the centre and the edge of a drum, or the bow and the edge of a
  cymbal, the two zone samples are blended by the exact distance from the centre. The sound gets brighter and
  rings more gradually as you move out, with no sudden switch at one radius.
- **Re-strikes and muting.** A new hit damps what the head was already doing, as the stick does on a real head.
  A stick left resting in the head after a stroke (a dead stroke) or a hand laid on it mutes the drum quickly.
- **Sympathetic resonance.** Kick and tom hits excite the snare wires. Loud kick, snare and tom hits make the
  other toms ring quietly at their own pitch, louder for toms nearer the hit.
- **Cymbal choking** with a short exponential release. Re-striking a crash ducks the older voices, so swells build
  without clipping. A limiter sits on the master bus.
- **HRTF spatial audio.** Every piece and the metronome has its own `PannerNode` at its real position.
- **Convolution reverb** per room, using procedural impulse responses for foam booth, studio, club and arena.
- **Pitch from size.** Changing a drum's diameter in the kit builder shifts its pitch and decay.

### Modes
- **Free Play.** Kit builder with four presets and your own saved kits. Pieces can be moved, tilted, resized and
  retuned. The metronome is spatial, can play subdivisions and pulses on the kit rims. There is a quantised loop
  recorder with overdub and undo. Original backing tracks come with separate bass, keys and guitar stems and an
  optional guide drum stem.
- **Rudiments.** Ten rudiments, including singles, doubles, paradiddles, five- and six-stroke rolls, flams and flam
  taps, scroll on a
  music stand with the sticking. The stand shows a live early/late bar in milliseconds and a velocity-consistency
  graph for each hand. It also scores accents, flams and evenness, and a tempo ladder raises the BPM after clean
  bars.
- **Rhythm.** A 3D note highway above the kit, glowing target rings on the heads, or both. There are four original
  songs, plus import of `.mid` files (GM drums, and Rock Band / Clone Hero `PART DRUMS` with tom markers) and
  `.chart` files (Clone Hero / Phase Shift, with pro-drum cymbal, accent and ghost markers). Imported audio stems
  are supported, and a file named `drums*` can be muted. There is also auto-kick, speed control, timing advice and
  a built-in **chart editor** that exports `.chart`.

## Why WebXR, not Unity/Unreal + FMOD/Wwise

Every game in this repository is a self-contained browser build, so Rimshot follows that: one HTML file, with no
engine install or store upload. Chrome and Edge on Windows reach the Steam Frame through SteamVR's OpenXR runtime.
The design maps directly onto an engine port: physics runs at a fixed rate independent of the frame rate, the
audio bank is keyed by velocity layer and round-robin, and the hi-hat is a separate state machine.

What a browser costs:
- **Audio latency.** Browsers can't open WASAPI exclusive mode or ASIO, so output latency is whatever the OS mixer
  gives (typically 10–30 ms on Windows). Rimshot requests the `interactive` latency hint, plays hits immediately and offsets
  part of the delay with predictive hits. The Audio tab shows the measured base and output
  latency. A native build with exclusive-mode output would get lower and more consistent latency.
- **Haptics** are simple pulses (`hapticActuators.pulse`); there are no waveform haptics.
- **Stems.** There is no built-in source separation, so the songs ship as separate synthesised stems. For your own
  songs, import pre-separated stems.

## Tests

```bash
npm test
```

- `tests/physics.test.js`: centre, edge, rim, rimshot and cymbal-zone detection, velocity mapping, a fast flick that
  only sub-stepping catches, a 12-stroke roll, upstroke rejection and predictive firing.
- `tests/charts.test.js`: `.chart` parsing and round-trip export, tempo maps, GM and `PART DRUMS` MIDI parsing,
  and checks on the built-in songs and rudiments.
- `tests/audio.test.js`: the centre-to-edge and bow-to-edge position blend, and checks that sympathetic tom
  resonance swells in without a stick attack.

## Layout

```
src/
  main.js          app, XR session, frame loop, strike pipeline
  physics.js       stick model, sub-stepped sweeps, rebound and whip springs
  kit.js           pieces, presets, kit builder data, head/cymbal reactions, stand layout
  hardware.js      hoops, lugs, rods, stands, pedals, PBR materials and generated textures, vibrating heads
  audio/           DSP helpers, offline synthesis bank, engine (HRTF, reverb, hi-hat), rooms
  input/           WebXR controllers, WebMIDI, desktop keyboard/mouse
  modes/           highway, rudiment trainer, looper, built-in songs and stems, chart/MIDI parsers
  panel.js         canvas-texture panels the sticks can press
  vrmenu.js ui.js  in-world menu and desktop side panel/chart editor
  env.js           booth, studio, club and arena rooms
```
