// Audio model tests (no AudioContext needed): run with `node tests/audio.test.js`.
import { positionBlend } from '../src/audio/engine.js';
import { _render, planBank } from '../src/audio/synth.js';
import { rng } from '../src/audio/dsp.js';

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails++; console.error('FAIL:', msg); } };

// strike position moves the timbre continuously from centre to edge
const mix = (inst, zone, pos) => positionBlend(inst, zone, pos)?.[2];
ok(mix('snare', 'center', 0) === 0, 'dead centre is all centre sample');
ok(mix('snare', 'edge', 1) === 1, 'at the edge it is all edge sample');
let prev = -1, mono = true;
for (let p = 0; p <= 1.0001; p += 0.05) { const m = mix('tom', 'center', p); if (m < prev - 1e-9) mono = false; prev = m; }
ok(mono, 'drum blend rises monotonically with radius');
ok(mix('snare', 'center', 0.55) > 0.3 && mix('snare', 'center', 0.55) < 0.7, 'halfway out is a mix');
ok(positionBlend('snare', 'rim', 0.9) === null, 'rim clicks are not blended');
ok(positionBlend('snare', 'rimshot', 0.9) === null, 'rimshots are not blended');
ok(positionBlend('ride', 'bell', 0.1) === null, 'the bell is its own sound');
ok(mix('crash', 'bow', 0.5) === 0 && mix('crash', 'edge', 1) === 1, 'cymbal bow to edge');
ok(positionBlend('snare', 'center', undefined) === null, 'no position (keyboard) plays the zone as is');

// sympathetic tom resonance: pure head modes that swell in rather than click
const reso = _render.renderTomReso(0.8, rng(3));
ok(reso.every(Number.isFinite), 'tom resonance renders finite samples');
const peak = reso.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
ok(Math.abs(reso[0]) < 0.01 * peak && Math.abs(reso[40]) < 0.2 * peak, 'resonance has a soft attack (no stick click)');
const tomHit = _render.renderTom('center', 0.8, rng(3));
ok(tomHit.slice(0, 40).some((x) => Math.abs(x) > 0.2), 'a real tom hit starts with a sharp attack');
const jobs = planBank('light').jobs;
ok(jobs.some((j) => j.inst === 'tom' && j.zone === 'reso'), 'the bank includes tom resonance samples');

console.log(`audio: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
