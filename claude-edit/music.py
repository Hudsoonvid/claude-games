#!/usr/bin/env python3
"""music.py - an original 122 BPM track with the drop at 8.0s, synthesized from scratch."""
import sys, wave
import numpy as np

SR, LEN, BEAT, DROP = 44100, 21.2, 60 / 122, 8.0
rng = np.random.default_rng(7)
mix = np.zeros(int(SR * LEN) + SR)


def put(t, sig, gain=1.0):
    i = int(t * SR)
    if 0 <= i < len(mix):
        n = min(len(sig), len(mix) - i)
        mix[i:i + n] += sig[:n] * gain


def tt(d):
    return np.arange(int(d * SR)) / SR


def note(m):
    return 440 * 2 ** ((m - 69) / 12)


def saw(f, t):
    return 2 * ((f * t) % 1) - 1


def lowpass(x, hz):
    n = max(1, int(SR / hz / 2))
    return np.convolve(x, np.ones(n) / n, "same")


def kick():
    t = tt(.35)
    return np.sin(2 * np.pi * (48 * t + 110 * (1 - np.exp(-t * 35)) / 35)) * np.exp(-t * 9)


def hat(d=.05):
    x = np.diff(rng.standard_normal(int(d * SR) + 1))
    return x * np.exp(-tt(d) * 90)


def clap():
    x = np.diff(rng.standard_normal(int(.18 * SR) + 1))
    t = tt(.18)
    return lowpass(x, 5000) * (np.exp(-t * 28) + .7 * np.exp(-np.abs(t - .012) * 300))


def pluck(m, d=.4):
    t = tt(d)
    return lowpass(saw(note(m), t) + saw(note(m) * 1.006, t), 3200) * np.exp(-t * 9)


def pad(ms, d):
    t = tt(d)
    x = sum(saw(note(m) * k, t) for m in ms for k in (.996, 1.004))
    return lowpass(x, 900) * np.minimum(t / .4, 1) * np.minimum((d - t) / .3, 1) / len(ms)


CHORDS = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]  # Am F C G

# typing clicks while the prompt goes in, then a tick for every tool call
for i in range(22):
    put(.35 + i * .066, hat(.03), .35)
for k, t in enumerate((2.3, 2.75, 3.25, 3.75, 4.3, 4.85, 7.1)):
    put(t, pluck(69 + (0, 3, 7, 10, 12, 15, 19)[k], .3), .22)

# build: pad, arpeggio getting louder, riser, snare roll
for i in range(4):
    put(i * 2.0, pad(CHORDS[i], 2.0), .10 + .03 * i)
step, t, i = BEAT / 2, 2.0, 0
while t < DROP - BEAT:
    put(t, pluck(CHORDS[int(t // 2) % 4][i % 3] + 12, .25), .05 + .14 * (t - 2) / 6)
    t += step
    i += 1
r = tt(3.0)
put(DROP - 3.0, np.diff(np.append(rng.standard_normal(len(r)), 0)) * (r / 3) ** 3, .22)
t, gap = 6.0, BEAT / 2
while t < DROP - .12:
    put(t, clap(), .12 + .25 * (t - 6) / 2)
    t += gap
    gap = max(BEAT / 8, gap * .88)

# drop: every beat lines up with the cuts
b = 0
while DROP + b * BEAT < 19.3:
    t = DROP + b * BEAT
    chord = CHORDS[(b // 4) % 4]
    put(t, kick(), .95)
    put(t + BEAT / 2, hat(), .30)
    put(t + BEAT / 4, hat(.02), .12)
    put(t + 3 * BEAT / 4, hat(.02), .12)
    if b % 2:
        put(t, clap(), .40)
    n = tt(BEAT / 2 - .02)
    f = note(chord[0] - 24)
    put(t + BEAT / 2, lowpass(saw(f, n), 500) + np.sin(2 * np.pi * f * n), .28)
    for j, m in enumerate((0, 2, 1, 2)):
        put(t + j * BEAT / 4, pluck(chord[m] + 12, .2), .13)
    if b % 4 == 0:
        put(t, pad(chord, 4 * BEAT), .14)
    b += 1

# tail: one last chord under the question, plus its typing
put(19.33, kick(), 1.0)
put(19.33, pad((45, 57, 60, 64, 71), 1.87), .30)
for i in range(22):
    put(19.45 + i * .045, hat(.03), .25)

out = np.tanh(mix[: int(SR * LEN)] * 1.3)
out *= np.minimum((LEN - tt(LEN)) / .4, 1)
out = (out / np.abs(out).max() * .93 * 32767).astype(np.int16)
with wave.open(sys.argv[1] if len(sys.argv) > 1 else "song.wav", "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(out.tobytes())
