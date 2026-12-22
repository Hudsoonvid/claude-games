// shots.c - every picture in the edit, drawn with math. No assets.
// build: gcc -O3 -ffast-math -fopenmp shots.c -o shots -lm
// run:   ./shots outdir [shot]
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define W 720
#define H 720

typedef struct { float x, y, z; } v3;
static inline v3 v(float x, float y, float z) { return (v3){x, y, z}; }
static inline v3 add(v3 a, v3 b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline v3 sub(v3 a, v3 b) { return v(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline v3 mul(v3 a, float s) { return v(a.x * s, a.y * s, a.z * s); }
static inline v3 had(v3 a, v3 b) { return v(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline v3 mad(v3 a, v3 b, float s) { return add(a, mul(b, s)); }
static inline float dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float len(v3 a) { return sqrtf(dot(a, a)); }
static inline v3 norm(v3 a) { return mul(a, 1.0f / (len(a) + 1e-9f)); }
static inline v3 cross(v3 a, v3 b) { return v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline v3 mix(v3 a, v3 b, float k) { return mad(a, sub(b, a), k); }
static inline float cl(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float sat(float x) { return cl(x, 0, 1); }
static inline float ss(float a, float b, float x) { float k = sat((x - a) / (b - a)); return k * k * (3 - 2 * k); }
static inline v3 refl(v3 d, v3 n) { return mad(d, n, -2 * dot(d, n)); }

// ---------- noise ----------
static inline float hash(int x, int y) {
  unsigned h = (unsigned)x * 374761393u + (unsigned)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (h ^ (h >> 16)) / 4294967295.0f;
}
static float noise(float x, float y) {
  int i = (int)floorf(x), j = (int)floorf(y);
  float u = x - i, w = y - j;
  u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
  float a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
}
static float fbm(float x, float y, int n) {
  float s = 0, a = .5f;
  for (int i = 0; i < n; i++) { s += a * noise(x, y); float nx = 1.6f * x + 1.2f * y; y = -1.2f * x + 1.6f * y; x = nx; a *= .5f; }
  return s;
}
static v3 stars(v3 d, float amount) {
  float u = atan2f(d.x, d.z) * 260, w = asinf(cl(d.y, -1, 1)) * 260;
  int i = (int)floorf(u), j = (int)floorf(w);
  if (hash(i, j) < 1 - .012f * amount) return v(0, 0, 0);
  float dx = u - i - .5f, dy = w - j - .5f, k = sat(1 - 2.6f * sqrtf(dx * dx + dy * dy)) * (.4f + hash(j, i));
  return v(k, k, k);
}

// ---------- the sunset world with me in it ----------
static v3 duskSky(v3 d, float t) {
  float y = fabsf(d.y);
  v3 col = mix(v(.96f, .55f, .28f), v(.50f, .20f, .33f), ss(0, .13f, y));
  col = mix(col, v(.23f, .12f, .32f), ss(.10f, .32f, y));
  col = mix(col, v(.08f, .06f, .17f), ss(.30f, .75f, y));
  float c = fbm(d.x * 3 / (y + .25f) + t * .05f, y * 22, 5);
  col = mix(col, v(.72f, .24f, .30f), ss(.45f, .75f, c) * ss(.02f, .12f, y) * (1 - ss(.2f, .4f, y)) * .7f);
  col = add(col, mul(stars(d, 1), ss(.12f, .4f, y)));
  float a = atan2f(d.x, d.z);
  float hill = .012f + .05f * fbm(a * 4 + 7, .3f, 5) * ss(-.1f, .5f, a) + .025f * fbm(a * 7, 3, 4);
  if (y < hill) col = mix(v(.17f, .08f, .15f), v(.42f, .18f, .25f), 1 - sat(y / hill));
  return col;
}
// the block: half size (.5,1.1,.32), turned a little
static float hitMe(v3 o, v3 d, v3 *n, v3 *q) {
  float c = cosf(.28f), s = sinf(.28f);
  v3 p = v(c * o.x - s * o.z, o.y - .9f, s * o.x + c * o.z), r = v(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  float ix = 1 / r.x, iy = 1 / r.y, iz = 1 / r.z;
  float ax = (-.5f - p.x) * ix, bx = (.5f - p.x) * ix, ay = (-1.1f - p.y) * iy, by = (1.1f - p.y) * iy;
  float az = (-.32f - p.z) * iz, bz = (.32f - p.z) * iz;
  float x0 = fminf(ax, bx), y0 = fminf(ay, by), z0 = fminf(az, bz);
  float t0 = fmaxf(fmaxf(x0, y0), z0), t1 = fminf(fminf(fmaxf(ax, bx), fmaxf(ay, by)), fmaxf(az, bz));
  if (t0 > t1 || t0 < 0) return -1;
  *q = mad(p, r, t0);
  *n = t0 == x0 ? v(r.x > 0 ? -1 : 1, 0, 0) : t0 == y0 ? v(0, r.y > 0 ? -1 : 1, 0) : v(0, 0, r.z > 0 ? -1 : 1);
  return t0;
}
static v3 meColor(v3 n, v3 q, float blink) {
  v3 col = v(.93f, .40f, .14f);
  if (n.z < -.5f) {
    for (int k = -1; k <= 1; k += 2) {
      float dx = q.x - .19f * k, h = .10f * blink, dy = q.y - .55f;
      dy = fmaxf(fabsf(dy) - h, 0);
      if (dx * dx + dy * dy < .062f * .062f) return v(.16f, .04f, .03f);
    }
    return mul(col, .92f + .12f * sat(q.y));
  }
  return n.y > .5f ? mul(col, 1.15f) : v(1.0f, .62f, .30f);
}
static v3 duskTrace(v3 o, v3 d, float t, float blink) {
  v3 n, q;
  float hb = hitMe(o, d, &n, &q);
  v3 col = hb > 0 ? meColor(n, q, blink) : duskSky(d, t);
  if (hb < 0) {  // soft glow around the block
    v3 c = sub(v(0, .95f, 0), o);
    float k = fmaxf(dot(c, d), 0);
    v3 e = sub(mad(o, d, k), v(0, .95f, 0));
    e.y *= .5f; e.x *= 1.3f;
    col = add(col, mul(v(1, .38f, .15f), .42f * expf(-fmaxf(len(e) - .55f, 0) * 2.6f)));
  }
  return col;
}
static v3 heroShot(v3 o, v3 d, float t, float blink) {
  v3 n, q;
  float hb = hitMe(o, d, &n, &q);
  float tw = d.y < 0 ? -o.y / d.y : 1e9f;
  if (tw > 0 && tw < 1e9f && !(hb > 0 && hb < tw)) {
    v3 p = mad(o, d, tw);
    float fade = 1 / (1 + tw * .08f);
    float nx = fbm(p.x * 1.3f, p.z * 4 - t * 1.1f, 4) - .47f, nz = fbm(p.x * 2 + 9, p.z * 3.5f - t * .8f, 4) - .47f;
    v3 nn = norm(v(nx * .22f * fade, 1, nz * .28f * fade));
    v3 r = refl(d, nn);
    r.y = fabsf(r.y);
    float f = .35f + .65f * powf(1 - sat(-dot(d, nn)), 3);
    v3 col = mix(v(.10f, .03f, .09f), duskTrace(p, r, t, blink), f);
    return mix(col, v(.62f, .29f, .28f), sat((tw - 12) / 120));
  }
  return duskTrace(o, d, t, blink);
}

// ---------- open ocean ----------
static float sea(float x, float z, float t, int n) {
  float h = 0, a = .34f, f = .55f, ang = .3f;
  for (int i = 0; i < n; i++) {
    float c = cosf(ang), s = sinf(ang);
    float ph = (x * s + z * c) * f + t * sqrtf(9.8f * f) * .7f + 2.2f * noise(x * f * .4f, z * f * .4f);
    h += a * (2 * powf(.5f + .5f * sinf(ph), 2.2f) - .8f);
    a *= .66f; f *= 1.55f; ang += 2.4f;
  }
  return h;
}
static v3 oceanSky(v3 d, int storm) {
  float y = sat(d.y);
  v3 sun = norm(v(.05f, storm ? .34f : .09f, 1));
  v3 col = storm ? mix(v(.66f, .72f, .74f), v(.24f, .32f, .40f), ss(0, .55f, y))
                 : mix(v(.98f, .74f, .50f), v(.45f, .38f, .62f), ss(0, .45f, y));
  float c = fbm(d.x * 2.5f / (y + .2f), d.z * 1.2f / (y + .2f), 5);
  col = mix(col, storm ? v(.78f, .80f, .82f) : v(1, .66f, .50f), ss(.45f, .8f, c) * ss(0, .1f, y) * .6f);
  float s = sat(dot(d, sun));
  col = add(col, mul(storm ? v(.9f, .95f, 1) : v(1, .82f, .48f), powf(s, 900) * 1.4f + powf(s, 40) * .35f));
  return col;
}
static v3 oceanShot(v3 o, v3 d, float t, int storm) {
  if (d.y > .08f) return oceanSky(d, storm);
  float a = 0, b = 0, lasth = 0;
  float s = d.y < -.001f ? fmaxf(0, (o.y - .9f) / -d.y) : 0;
  int hit = 0;
  for (int i = 0; i < 110 && s < 220; i++) {
    v3 p = mad(o, d, s);
    float h = p.y - sea(p.x, p.z, t, 5);
    if (h < 0) { b = s; hit = 1; a = s - lasth; break; }
    lasth = fmaxf(h * .6f, .02f + s * .012f);
    s += lasth;
  }
  if (!hit) return oceanSky(norm(v(d.x, fabsf(d.y) + .002f, d.z)), storm);
  for (int i = 0; i < 7; i++) {
    float m = .5f * (a + b);
    v3 p = mad(o, d, m);
    if (p.y < sea(p.x, p.z, t, 5)) b = m; else a = m;
  }
  v3 p = mad(o, d, a);
  float e = .01f + a * .002f, h0 = sea(p.x, p.z, t, 9);
  v3 n = norm(v(h0 - sea(p.x + e, p.z, t, 9), e, h0 - sea(p.x, p.z + e, t, 9)));
  n = norm(mix(n, v(0, 1, 0), sat(a / 160)));
  v3 r = refl(d, n);
  r.y = fabsf(r.y);
  float f = .03f + .97f * powf(1 - sat(-dot(d, n)), 5);
  v3 deep = storm ? v(.02f, .14f, .16f) : v(.04f, .09f, .15f);
  v3 body = mad(deep, storm ? v(.03f, .28f, .24f) : v(.14f, .10f, .10f), sat(p.y * 1.2f + .2f));
  v3 col = mix(body, oceanSky(r, storm), f);
  if (storm) col = mix(col, v(.85f, .9f, .9f), ss(.32f, .62f, p.y + .25f * fbm(p.x * 3, p.z * 3, 3)) * .6f);
  return mix(col, oceanSky(norm(v(d.x, .002f, d.z)), storm), ss(40, 220, a));
}

// ---------- glass block and bubbles ----------
static float glassMap(v3 p, float t) {
  float a = .5f + t * .5f, c = cosf(a), s = sinf(a);
  p = v(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  c = cosf(.38f); s = sinf(.38f);
  p = v(c * p.x + s * p.y, -s * p.x + c * p.y, p.z);
  v3 q = v(fabsf(p.x) - .48f, fabsf(p.y) - .92f, fabsf(p.z) - .20f);
  float box = len(v(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - .12f;
  static const float B[5][4] = {{-.25f, .95f, .45f, .36f}, {.85f, -.8f, .2f, .28f}, {1.0f, .55f, -.1f, .15f}, {-.9f, -.6f, .3f, .19f}, {-.4f, -1.05f, .2f, .2f}};
  float m = box;
  for (int i = 0; i < 5; i++) {
    v3 b = v(B[i][0], B[i][1] + .07f * sinf(t * 3 + i * 2), B[i][2]);
    float sd = len(sub(p, b)) - B[i][3];
    float h = sat(.5f + .5f * (sd - m) / .12f);
    m = sd + (m - sd) * h - .12f * h * (1 - h);
  }
  return m;
}
static v3 glassN(v3 p, float t) {
  float e = .002f;
  return norm(v(glassMap(v(p.x + e, p.y, p.z), t) - glassMap(v(p.x - e, p.y, p.z), t),
                glassMap(v(p.x, p.y + e, p.z), t) - glassMap(v(p.x, p.y - e, p.z), t),
                glassMap(v(p.x, p.y, p.z + e), t) - glassMap(v(p.x, p.y, p.z - e), t)));
}
static v3 studio(v3 d) {
  v3 col = mix(v(.20f, .04f, .24f), v(.75f, .18f, .28f), sat(.6f - d.x * 1.4f + d.y * .5f));
  col = add(col, mul(v(1, .9f, .8f), 1.6f * powf(sat(dot(d, norm(v(-.5f, .8f, -.4f)))), 30)));
  col = add(col, mul(v(1, .55f, .25f), 1.2f * powf(sat(dot(d, norm(v(.8f, -.2f, -.3f)))), 12)));
  col = add(col, mul(v(.6f, .5f, 1), ss(.93f, .96f, sat(dot(d, norm(v(.6f, .5f, -.6f)))))));
  // strip lights: they are what makes glass read as glass
  col = add(col, mul(v(1, .80f, .55f), ss(.04f, 0, fabsf(d.x + .35f + .25f * d.y)) * .9f));
  col = add(col, mul(v(1, .55f, .70f), ss(.07f, 0, fabsf(d.y - .25f * d.x - .30f)) * .6f));
  return col;
}
static v3 glassShot(v3 o, v3 d, float t) {
  float s = 0, h = 1;
  for (int i = 0; i < 90 && s < 9; i++) { h = glassMap(mad(o, d, s), t); if (h < .001f) break; s += h * .9f; }
  if (h >= .001f) return studio(d);
  v3 p = mad(o, d, s), n = glassN(p, t);
  float f = .05f + .95f * powf(1 - sat(-dot(d, n)), 4);
  float eta = 1 / 1.45f, c = -dot(d, n), k = 1 - eta * eta * (1 - c * c);
  v3 in = norm(mad(mul(d, eta), n, eta * c - sqrtf(k)));
  v3 q = mad(p, n, -.01f);
  float dist = 0;
  for (int i = 0; i < 60; i++) { float g = -glassMap(q, t); if (g < .001f) break; q = mad(q, in, g + .002f); dist += g; }
  v3 m = mul(glassN(q, t), -1);
  c = -dot(in, m); k = 1 - 2.1f * (1 - c * c);
  v3 out = k < 0 ? refl(in, m) : norm(mad(mul(in, 1.45f), m, 1.45f * c - sqrtf(k)));
  v3 through = had(studio(out), v(1.35f, 1.05f, .80f));
  through = add(through, mul(v(.50f, .24f, .06f), sat(dist * .45f)));
  v3 col = mix(through, studio(refl(d, n)), f);
  return add(col, mul(v(1, .7f, .9f), powf(1 - sat(-dot(d, n)), 3) * .6f));
}

// ---------- fractal ----------
static float apo(v3 p, float *trap) {
  float sc = 1, tr = 10;
  for (int i = 0; i < 7; i++) {
    p = v(-1 + 2 * (p.x * .5f + .5f - floorf(p.x * .5f + .5f)), -1 + 2 * (p.y * .5f + .5f - floorf(p.y * .5f + .5f)),
          -1 + 2 * (p.z * .5f + .5f - floorf(p.z * .5f + .5f)));
    float r2 = dot(p, p), k = 1.22f / r2;
    tr = fminf(tr, r2);
    p = mul(p, k); sc *= k;
  }
  *trap = tr;
  return .25f * fabsf(p.y) / sc;
}
static v3 fractShot(v3 o, v3 d, float t) {
  float s = .01f, tr = 0;
  int i;
  for (i = 0; i < 140 && s < 12; i++) { float h = apo(mad(o, d, s), &tr); if (h < .0006f * s) break; s += h; }
  float ao = 1 - i / 150.0f;
  v3 base = mix(v(.20f, .07f, .10f), v(1.1f, .80f, .50f), sat(tr * 2.0f - .15f));
  v3 col = mul(base, ao * ao * 2.2f);
  return mix(col, v(1, .84f, .62f), sat(1 - expf(-.22f * s * s)));
}

// ---------- mountain lake ----------
#define G 1024
static float terr[G * G];
static void buildTerrain(void) {
#pragma omp parallel for
  for (int j = 0; j < G; j++)
    for (int i = 0; i < G; i++) {
      float x = (i - G / 2) * .05f, z = j * .05f;
      float h = 0, a = 1, f = .35f, prev = 1;
      for (int o = 0; o < 8; o++) {
        float r = 1 - fabsf(2 * noise(x * f + o * 17.3f, z * f + o * 5.1f) - 1);
        r *= r; h += a * r * prev; prev = cl(r * 1.6f, 0, 1); a *= .47f; f *= 2.1f;
      }
      float e = expf(-((x * x) / 30 + (z - 24) * (z - 24) / 22));
      float e2 = expf(-(((x + 12) * (x + 12)) / 14 + (z - 26) * (z - 26) / 18));
      float side = expf(-(z - 30) * (z - 30) / 14);
      terr[j * G + i] = h * (3.3f * e + 2.1f * e2 + .55f * side) - .25f;
    }
}
static float ground(float x, float z) {
  float u = x / .05f + G / 2, w = z / .05f;
  if (u < 0 || w < 0 || u >= G - 1 || w >= G - 1) return -.25f;
  int i = (int)u, j = (int)w;
  u -= i; w -= j;
  float *t = terr + j * G + i;
  return (t[0] * (1 - u) + t[1] * u) * (1 - w) + (t[G] * (1 - u) + t[G + 1] * u) * w;
}
static float march(v3 o, v3 d) {
  float s = 8, ls = 8;
  for (int i = 0; i < 260 && s < 55; i++) {
    v3 p = mad(o, d, s);
    if (p.y > 7 && d.y > 0) return -1;
    float h = p.y - ground(p.x, p.z);
    if (h < .004f) return h < 0 ? .5f * (s + ls) : s;
    ls = s; s += fmaxf(h * .35f, .012f);
  }
  return -1;
}
typedef struct { v3 sun, sunc, top, hor, amb; float night; } Tod;
static const Tod TODS[4] = {
  {{-.8f, .25f, .2f}, {.75f, .48f, .50f}, {.42f, .40f, .62f}, {.86f, .66f, .68f}, {.34f, .30f, .42f}, 0},
  {{-.4f, .8f, -.45f}, {1.15f, 1.1f, 1.0f}, {.27f, .48f, .76f}, {.72f, .82f, .92f}, {.36f, .44f, .56f}, 0},
  {{.8f, .2f, -.4f}, {1.5f, .78f, .28f}, {.36f, .26f, .52f}, {1.0f, .66f, .36f}, {.28f, .20f, .32f}, 0},
  {{-.3f, .5f, -.6f}, {.20f, .34f, .52f}, {.015f, .03f, .09f}, {.07f, .16f, .24f}, {.03f, .08f, .13f}, 1},
};
static v3 lakeSky(v3 d, const Tod *m, float t) {
  float y = sat(d.y);
  v3 col = mix(m->hor, m->top, ss(0, .42f, y));
  float c = fbm(d.x * 2 / (y + .15f) + t * .03f, d.z * 2 / (y + .15f), 5);
  if (m->night < .5f) col = mix(col, add(m->hor, v(.14f, .10f, .08f)), ss(.48f, .8f, c) * ss(.02f, .15f, y) * .55f);
  else {
    col = add(col, mul(stars(d, 1.4f), ss(.02f, .2f, y)));
    float a = atan2f(d.x, d.z);
    float base = .16f + .09f * sinf(a * 4 + t) + .07f * fbm(a * 5, t * .2f, 3);
    float k = y > base ? expf(-(y - base) * 9) : expf(-(base - y) * 60);
    k *= .35f + .9f * fbm(a * 38 + t, y * 3, 3);
    col = add(col, mul(mix(v(.10f, .95f, .55f), v(.35f, .30f, .9f), sat((y - base) * 5)), k * .85f));
  }
  return col;
}
static v3 land(v3 o, v3 d, float s, const Tod *m) {
  v3 p = mad(o, d, s);
  float e = .04f;
  v3 n = norm(v(ground(p.x - e, p.z) - ground(p.x + e, p.z), 2 * e, ground(p.x, p.z - e) - ground(p.x, p.z + e)));
  float grain = fbm(p.x * 9, p.z * 9, 4);
  v3 col = mix(v(.20f, .14f, .12f), v(.36f, .27f, .21f), grain);
  float snow = ss(.55f, .95f, p.y + grain * 1.1f - .5f) * ss(.45f, .75f, n.y + grain * .3f);
  col = mix(col, v(.90f, .91f, .96f), snow);
  if (p.y < .5f) col = mix(v(.08f, .14f, .09f), col, ss(.2f, .5f, p.y));
  v3 sun = norm(m->sun);
  float dif = sat(dot(n, sun));
  if (dif > 0) {
    v3 q = mad(p, n, .03f);
    float r = .08f;
    for (int i = 0; i < 40; i++) { v3 a = mad(q, sun, r); float h = a.y - ground(a.x, a.z); if (h < 0) { dif *= .15f; break; } r += fmaxf(h * .6f, .08f); }
  }
  v3 light = add(mul(m->sunc, dif), mul(m->amb, .55f + .45f * n.y));
  col = had(col, light);
  float fog = 1 - expf(-s * .012f - .5f * expf(-fmaxf(p.y, 0) * 3.5f) * ss(14, 34, s));
  return mix(col, m->hor, fog);
}
static v3 lakeShot(v3 o, v3 d, float t, int tod) {
  const Tod *m = &TODS[tod];
  if (d.y < 0) {
    float tw = -o.y / d.y, s = march(o, d);
    if (s > 0 && s < tw) return land(o, d, s, m);
    v3 p = mad(o, d, tw);
    float fade = 1 / (1 + tw * .05f);
    v3 n = norm(v((fbm(p.x * 1.5f, p.z * 5 + t * .8f, 3) - .44f) * .09f * fade, 1,
                  (fbm(p.x * 2 + 5, p.z * 4 - t * .6f, 3) - .44f) * .12f * fade));
    v3 r = refl(d, n);
    r.y = fabsf(r.y);
    float s2 = march(p, r);
    v3 col = s2 > 0 ? land(p, r, s2, m) : lakeSky(r, m, t);
    float f = .4f + .6f * powf(1 - sat(-dot(d, n)), 3);
    return mix(mul(m->amb, .35f), col, f);
  }
  float s = march(o, d);
  return s > 0 ? land(o, d, s, m) : lakeSky(d, m, t);
}

// ---------- a black hole ----------
// Light does not travel straight here, so
// neither do the rays. Bend, step, repeat.
static v3 holeShot(v3 p, v3 d, float t) {
  v3 L = cross(p, d), col = v(0, 0, 0);
  float h2 = dot(L, L), see = 1;
  for (int i = 0; i < 420; i++) {
    float r2 = dot(p, p), r = sqrtf(r2);
    if (r < 1.0f) return col;          // gone
    if (r > 30 && dot(p, d) > 0) break;
    float dt = cl(.045f * r, .02f, .9f);
    if (r < 13) dt = fminf(dt, .02f + fabsf(p.y) * .45f);
    v3 q = p;
    d = mad(d, p, -1.5f * h2 / (r2 * r2 * r) * dt);
    p = mad(p, d, dt);
    if (q.y * p.y < 0) {               // the disk
      float k = q.y / (q.y - p.y);
      v3 c = mix(q, p, k);
      float R = len(c);
      if (R > 2.5f && R < 11) {
        float w = 2.6f / (R * sqrtf(R));
        float a = atan2f(c.z, c.x) + t * w * 1.8f;
        float s = fbm(R * 3.1f, 4 + 2.2f * sinf(a), 5)
                * fbm(R * 9, 9 + 1.5f * cosf(a), 4) * 3.4f;
        v3 u = norm(v(-c.z, 0, c.x));
        float b = 1 + .55f * dot(u, norm(d)) * sqrtf(2.5f / R);
        float heat = powf(2.9f / R, 2.1f) * b * b * b;
        float al = ss(2.5f, 3.1f, R) * ss(11, 6, R);
        al *= sat(s * 1.15f);
        v3 hot = v(1.0f, .40f + .25f * sat(heat),
                   .12f + .42f * sat(heat - .25f));
        col = add(col, mul(hot, see * al * heat * 4.2f));
        see *= 1 - al * .75f;
      }
    }
  }
  return add(col, mul(stars(norm(d), .9f), see * 1.3f));
}

// ---------- the shot list ----------
typedef struct { const char *name; int frames; } Shot;
static const Shot SHOTS[] = {{"hero", 30}, {"ocean", 30}, {"glass", 30}, {"fract", 30}, {"am6", 16}, {"noon", 16},
                             {"pm8", 16}, {"am2", 16}, {"hole", 62}, {"storm", 15}, {"peak", 16}, {"wide", 58}};

static v3 pixel(int id, float u, float w, float k, float t) {
  v3 o, at; float fov = .5f, roll = 0;
  switch (id) {
    case 0: o = v(-.2f, .75f, -6.2f + .9f * k); at = v(0, 1.15f, 0); break;
    case 1: o = v(0, 1.7f + .15f * k, k * 3); at = v(0, 1.45f, 10 + k * 3); fov = .62f; break;
    case 2: o = v(0, 0, -5 + .5f * k); at = v(0, 0, 0); fov = .36f; break;
    case 3: o = v(0, 1.45f - .1f * k, k * .25f - .05f); at = v(0, .5f, k * .25f); fov = .75f; roll = k * .25f; break;
    case 4: case 5: case 6: case 7: o = v(0, .85f, 4 + k * .8f + (id - 4) * .8f); at = v(0, 2.0f, 24); fov = .48f; break;
    case 8: o = v(0, 2.1f - .25f * k, -17 + 2 * k); at = v(0, 0, 0); fov = .46f; roll = -.13f; break;
    case 9: o = v(0, 2.0f, k * 3); at = v(0, 1.7f, 10 + k * 3); fov = .62f; roll = .03f; break;
    case 10: o = v(-7 + k * 1.5f, 3.9f, 12 + k); at = v(0, 2.5f, 24); fov = .38f; break;
    default: o = v(-.3f, 1.5f, -14 + 1.2f * k); at = v(0, 1.45f, 0); fov = .5f; break;
  }
  v3 f = norm(sub(at, o)), r = norm(cross(v(0, 1, 0), f)), up = cross(f, r);
  float c = cosf(roll), s = sinf(roll), a = u * c - w * s, b = u * s + w * c;
  v3 d = norm(add(f, add(mul(r, a * fov), mul(up, b * fov))));
  float blink = (id == 0 && k > .55f && k < .75f) ? .15f : 1;
  switch (id) {
    case 0: case 11: return heroShot(o, d, t, blink);
    case 1: return oceanShot(o, d, t, 0);
    case 2: return glassShot(o, d, t);
    case 3: return fractShot(o, d, t);
    case 4: return lakeShot(o, d, t, 0);
    case 5: return lakeShot(o, d, t, 1);
    case 6: return lakeShot(o, d, t, 2);
    case 7: return lakeShot(o, d, t, 3);
    case 8: return holeShot(o, d, t);
    case 9: return oceanShot(o, d, t, 1);
    default: return lakeShot(o, d, t, 2);
  }
}

int main(int argc, char **argv) {
  if (argc < 2) { fprintf(stderr, "usage: shots outdir [shot]\n"); return 1; }
  buildTerrain();
  static unsigned char img[W * H * 3];
  for (int id = 0; id < (int)(sizeof SHOTS / sizeof *SHOTS); id++) {
    if (argc > 2 && strcmp(argv[2], SHOTS[id].name)) continue;
    int N = SHOTS[id].frames;
    for (int fr = 0; fr < N; fr++) {
      float t = fr / 30.0f, k = fr / (float)N;
      int ns = id == 8 ? 1 : 2;
#pragma omp parallel for schedule(dynamic, 2)
      for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) {
          v3 sum = v(0, 0, 0);
          for (int q = 0; q < ns; q++) {
            float u = (x + .25f + .5f * q - W * .5f) / (W * .5f), w = (H * .5f - y - .25f - .5f * q) / (H * .5f);
            v3 c = pixel(id, u, w, k, t + (id == 8 ? 2 : 0));
            if (id == 8) c = v(1 - expf(-c.x * 1.3f), 1 - expf(-c.y * 1.3f), 1 - expf(-c.z * 1.3f));
            sum = add(sum, v(sat(c.x), sat(c.y), sat(c.z)));
          }
          sum = mul(sum, 1.0f / ns);
          float vig = 1 - .22f * powf(((x - W / 2.f) * (x - W / 2.f) + (y - H / 2.f) * (y - H / 2.f)) / (W * W / 2.f), 1.5f);
          float dither = hash(x + fr * 131, y) - .5f;
          unsigned char *px = img + (y * W + x) * 3;
          px[0] = cl(sum.x * vig * 255 + dither, 0, 255);
          px[1] = cl(sum.y * vig * 255 + dither, 0, 255);
          px[2] = cl(sum.z * vig * 255 + dither, 0, 255);
        }
      char path[512];
      snprintf(path, sizeof path, "%s/%s_%03d.ppm", argv[1], SHOTS[id].name, fr);
      FILE *fp = fopen(path, "wb");
      if (!fp) { perror(path); return 1; }
      fprintf(fp, "P6\n%d %d\n255\n", W, H);
      fwrite(img, 1, sizeof img, fp);
      fclose(fp);
    }
    fprintf(stderr, "%s done\n", SHOTS[id].name);
  }
  return 0;
}
