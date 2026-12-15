// Drum hardware and surface materials, built procedurally to real-world proportions:
// triple-flange hoops, tube lugs and tension rods, wooden kick hoops with claws, snare wires and
// throw-off, floor-tom legs, boom cymbal stands, basket snare stand, hi-hat stand with clutch and
// footboard. Materials are physically based; heads, cymbals, shells and sticks get generated
// colour / normal maps (coating texture, lathing grooves and hammer marks, wood grain).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- utilities

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; };
}

function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

function tex(c, { srgb = true, repeat, wrap = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (wrap || repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(...repeat);
  return t;
}

// Height field (Float32Array w*h, wraps in x) -> tangent-space normal map canvas.
function normalCanvas(hf, w, h, strength) {
  return makeCanvas(w, h, (g) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xl = hf[y * w + ((x - 1 + w) % w)], xr = hf[y * w + ((x + 1) % w)];
      const yu = hf[Math.max(0, y - 1) * w + x], yd = hf[Math.min(h - 1, y + 1) * w + x];
      let nx = (xl - xr) * strength, ny = (yu - yd) * strength, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}

// ---------------------------------------------------------------- textures

let T = null;
export function textures() {
  if (T) return T;
  const r = seeded(7);
  T = {};

  // Coated batter head: fine sprayed texture, faint collar shading, a playing patch with stick marks.
  T.head = tex(makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#eee8da'; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * 16 + (r() < 0.02 ? -12 : 0);
      img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n * 0.9;
    }
    g.putImageData(img, 0, 0);
    const cx = w / 2, cy = h / 2;
    const collar = g.createRadialGradient(cx, cy, w * 0.4, cx, cy, w * 0.5);
    collar.addColorStop(0, 'rgba(120,110,90,0)'); collar.addColorStop(0.8, 'rgba(120,110,90,0.12)'); collar.addColorStop(1, 'rgba(60,55,45,0.35)');
    g.fillStyle = collar; g.fillRect(0, 0, w, h);
    // play patch slightly toward the player (canvas +y) with grey stick marks
    const px = cx, py = cy + 28;
    const patch = g.createRadialGradient(px, py, 4, px, py, 90);
    patch.addColorStop(0, 'rgba(110,100,85,0.18)'); patch.addColorStop(1, 'rgba(110,100,85,0)');
    g.fillStyle = patch; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 1.6) * 70;
      g.fillStyle = `rgba(70,65,60,${0.05 + r() * 0.12})`;
      g.beginPath(); g.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d, 1 + r() * 2.2, 0.8 + r() * 1.4, r() * 3, 0, Math.PI * 2); g.fill();
    }
  }));

  // Kick front (resonant) head: black with a printed ring and a 5" port hole (alpha).
  T.reso = tex(makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#121213'; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#d8d2c4'; g.lineWidth = 5;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.36, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#d8d2c4';
    g.font = 'bold 64px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('RIMSHOT', w / 2, h / 2 - 8);
    g.font = 'italic 22px Georgia, serif';
    g.fillText('hand-tuned maple', w / 2, h / 2 + 44);
    // port hole lower right, with a grommet
    const hx = w * 0.7, hy = h * 0.7, hr = w * 0.115;
    g.fillStyle = '#555'; g.beginPath(); g.arc(hx, hy, hr + 7, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(hx, hy, hr, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
  }));

  // Shell: clear lacquer over maple, so the kit colour shows the ply grain running around the drum.
  T.shellGrain = tex(makeCanvas(1024, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = r() * h, a = 0.03 + r() * 0.08;
      g.strokeStyle = `rgba(60,35,20,${a})`; g.lineWidth = 0.6 + r() * 1.8;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 3 + (r() - 0.5) * 2);
      g.stroke();
    }
    for (let i = 0; i < 18; i++) { // figure / flame
      const x = r() * w;
      const grd = g.createLinearGradient(x - 20, 0, x + 20, 0);
      grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, 'rgba(40,20,10,0.06)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(x - 20, 0, 40, h);
    }
  }), { wrap: true });

  // Hickory stick: grain along the length (texture v).
  T.hickory = tex(makeCanvas(64, 1024, (g, w, h) => {
    g.fillStyle = '#d9b483'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = r() * w;
      g.strokeStyle = `rgba(${120 + r() * 40},${80 + r() * 30},40,${0.15 + r() * 0.3})`; g.lineWidth = 0.5 + r() * 1.5;
      g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= h; y += 64) g.lineTo(x + Math.sin(y * 0.004 + i) * 4, y);
      g.stroke();
    }
    // worn grip area near the butt and dings near the tip
    const grd = g.createLinearGradient(0, h * 0.55, 0, h);
    grd.addColorStop(0, 'rgba(90,60,30,0)'); grd.addColorStop(1, 'rgba(90,60,30,0.22)');
    g.fillStyle = grd; g.fillRect(0, h * 0.55, w, h * 0.45);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(80,50,25,${0.2 + r() * 0.3})`; g.fillRect(r() * w, r() * h * 0.22, 2 + r() * 5, 1 + r() * 2); }
  }));

  // Snare wires: parallel steel strands with an alpha gap between them.
  T.wires = tex(makeCanvas(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 20; i++) {
      const y = 3 + i * ((h - 6) / 19);
      g.strokeStyle = '#cfd4da'; g.lineWidth = 1.4;
      g.beginPath();
      for (let x = 0; x <= w; x += 2) g.lineTo(x, y + Math.sin(x * 0.9) * 0.6);
      g.stroke();
    }
    g.fillStyle = '#bfc4cc'; g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
  }));

  T.cymbal = {};
  return T;
}

// Cymbal surface maps for a lathe whose v runs 0..0.5 over the top (centre -> edge).
// Lathe grooves are concentric (stripes in v); hammer dimples are scattered in (u, v).
export function cymbalMaps(kind, bellFrac) {
  const t = textures();
  if (t.cymbal[kind]) return t.cymbal[kind];
  const W = 256, H = 1024;
  const r = seeded(kind.length * 977 + 13);
  const hf = new Float32Array(W * H);
  const brilliant = kind === 'crash';
  const bellV = bellFrac * 0.5;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const vt = v <= 0.5 ? v : 1 - v; // mirror the underside
    const lathe = vt > bellV * 0.9 ? Math.sin(vt * 2 * Math.PI * 150) * 0.5 + Math.sin(vt * 2 * Math.PI * 61 + 1) * 0.25 : Math.sin(vt * 2 * Math.PI * 40) * 0.1;
    for (let x = 0; x < W; x++) hf[y * W + x] = lathe;
  }
  // hammer marks: shallow dimples, fewer on brilliant-finish crashes
  const marks = brilliant ? 500 : 1200;
  for (let k = 0; k < marks; k++) {
    const cx = r() * W, cy = (bellV + r() * (0.5 - bellV)) * H;
    const rad = 4 + r() * 7, depth = 0.8 + r() * 1.0;
    for (let y = Math.max(0, cy - rad | 0); y < Math.min(H, cy + rad + 1); y++) for (let dx = -rad | 0; dx <= rad; dx++) {
      const x = ((cx + dx) | 0 + W) % W, d = Math.hypot(dx, y - cy) / rad;
      if (d < 1) { const val = -depth * (1 - d * d); hf[y * W + x] += val; hf[(H - 1 - y) * W + x] += val * 0.7; }
    }
  }
  const normal = tex(normalCanvas(hf, W, H, brilliant ? 0.35 : 0.5), { srgb: false });
  // colour: bronze with lathe tone bands, a polished bell, darker patina on traditional finishes
  const base = { crash: [214, 172, 92], ride: [190, 150, 78], hihat: [200, 158, 82] }[kind] || [205, 165, 88];
  const map = tex(makeCanvas(W, H, (g) => {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / H, vt = v <= 0.5 ? v : 1 - v;
      const band = 1 + Math.sin(vt * 2 * Math.PI * 41) * 0.035 + Math.sin(vt * 2 * Math.PI * 9.3) * 0.05;
      const bell = vt < bellV ? 1.08 : 1;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const n = 1 + (r() - 0.5) * (brilliant ? 0.03 : 0.08) + hf[y * W + x] * 0.012;
        const patina = brilliant ? 1 : 0.94 + 0.06 * Math.sin(x * 0.05 + y * 0.013);
        img.data[i] = Math.min(255, base[0] * band * bell * n * patina);
        img.data[i + 1] = Math.min(255, base[1] * band * bell * n * patina);
        img.data[i + 2] = Math.min(255, base[2] * band * bell * n * (patina * 0.98));
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }));
  return (t.cymbal[kind] = { map, normal });
}

// ---------------------------------------------------------------- materials

let M = null;
export function mats() {
  if (M) return M;
  M = {
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6e9ee, metalness: 1, roughness: 0.14 }),
    satin: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.32 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.85, roughness: 0.42 }),
    footboard: new THREE.MeshStandardMaterial({ color: 0x1d1e21, metalness: 0.7, roughness: 0.55 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 }),
    felt: new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 1 }),
    feltRed: new THREE.MeshStandardMaterial({ color: 0x7a1c1c, roughness: 1 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a75a, metalness: 1, roughness: 0.3 }),
    nylon: new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.45 }),
    beater: new THREE.MeshStandardMaterial({ color: 0xe9e6dd, roughness: 0.95 }),
    bottomHead: new THREE.MeshStandardMaterial({ color: 0xe9e5d8, roughness: 0.35, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }),
    wires: new THREE.MeshStandardMaterial({ map: textures().wires, metalness: 0.9, roughness: 0.35, alphaTest: 0.4, side: THREE.DoubleSide }),
  };
  return M;
}

export function shellMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color, map: textures().shellGrain, roughness: 0.35, metalness: 0.05,
    clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.2, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide,
  });
}

export function cymbalMaterial(kind, bellFrac) {
  const { map, normal } = cymbalMaps(kind, bellFrac);
  return new THREE.MeshStandardMaterial({
    map, normalMap: normal, normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 0.92, roughness: kind === 'crash' ? 0.26 : kind === 'ride' ? 0.4 : 0.34,
    side: THREE.DoubleSide, emissive: new THREE.Color(0xffd27a), emissiveIntensity: 0,
  });
}

// ---------------------------------------------------------------- vibrating heads

// A polar grid (so the head can bend anywhere) in the XY plane; +Z is out of the drum.
export function headGeometry(R, rings = 14, seg = 72) {
  const pos = [0, 0, 0], uv = [0.5, 0.5], idx = [];
  for (let i = 1; i <= rings; i++) {
    const rr = (i / rings) * R;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * rr, Math.sin(a) * rr, 0);
      uv.push(0.5 + Math.cos(a) * 0.5 * (i / rings), 0.5 + Math.sin(a) * 0.5 * (i / rings));
    }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + j, 1 + ((j + 1) % seg));
  for (let i = 1; i < rings; i++) {
    const a0 = 1 + (i - 1) * seg, a1 = 1 + i * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      idx.push(a0 + j, a1 + j, a1 + j1, a0 + j, a1 + j1, a0 + j1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// The head's displacement after a strike: a stick dent at the contact point, a ripple travelling
// out from it and the slow fundamental flexing of the whole head, all decaying. Amplitudes are a few
// millimetres like a real head; frequencies are slowed to what a 90-120 Hz display can show.
const HEAD_GLSL = /* glsl */`
uniform vec2 uHitPos; uniform float uHitAmp; uniform float uHitAge; uniform float uR; uniform float uPress;
float headDisp(vec2 p) {
  float rr = clamp(length(p) / uR, 0.0, 1.0);
  float edge = 1.0 - rr * rr;
  vec2 dv = p - uHitPos;
  float d2 = dot(dv, dv);
  float age = uHitAge;
  float dent = exp(-d2 / (0.0009 + 0.004 * age)) * exp(-age * 38.0) * 1.4;
  float d = sqrt(d2);
  float ripple = sin(d * 170.0 - age * 210.0) * exp(-age * 10.0) * exp(-d * 9.0) * step(d, age * 1.3 + 0.02) * 0.35;
  float flex = cos(age * 6.2831 * 9.0) * exp(-age * 7.0) * 0.55;
  float press = exp(-d2 / 0.0012) * uPress;
  return -(uHitAmp * (dent + (ripple + flex) * edge) + press) * edge;
}
`;

export function headMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.72, metalness: 0, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, side: THREE.DoubleSide });
  const u = { uHitPos: { value: new THREE.Vector2() }, uHitAmp: { value: 0 }, uHitAge: { value: 10 }, uR: { value: 0.18 }, uPress: { value: 0 } };
  mat.userData.head = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEAD_GLSL)
      .replace('#include <beginnormal_vertex>', `
        float e_ = 0.002;
        float h0_ = headDisp(position.xy);
        vec3 objectNormal = normalize(vec3(-(headDisp(position.xy + vec2(e_, 0.0)) - h0_) / e_, -(headDisp(position.xy + vec2(0.0, e_)) - h0_) / e_, 1.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += h0_;');
  };
  mat.customProgramCacheKey = () => 'rimshot-head';
  return mat;
}

// ---------------------------------------------------------------- drum shells

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Triple-flange hoop cross-section around a head of radius R, top edge ~13 mm above the head.
function hoopGeometry(R, seg = 72) {
  const p = [
    [R + 0.0008, -0.019], [R + 0.0008, 0.006], [R + 0.0022, 0.0115], [R + 0.0045, 0.013], [R + 0.0068, 0.0105],
    [R + 0.0072, 0.006], [R + 0.0072, -0.0035], [R + 0.0125, -0.005], [R + 0.0135, -0.0075], [R + 0.0045, -0.008],
    [R + 0.0035, -0.019], [R + 0.0008, -0.019],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(p, seg);
  g.computeVertexNormals();
  return g;
}

function placed(geo, m) { geo.applyMatrix4(m); return geo; }
const rotY = (a) => new THREE.Matrix4().makeRotationY(a);
const trans = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

// Chrome hardware for a drum with its batter head at y=0 and bottom head at y=-depth:
// tension rods (with ears on the flanged hoops) and tube lugs.
function drumChrome(R, depth, lugs, bottomHoop) {
  const geos = [];
  if (bottomHoop) geos.push(placed(hoopGeometry(R, 56), new THREE.Matrix4().makeRotationX(Math.PI).premultiply(trans(0, -depth, 0))));
  for (let i = 0; i < lugs; i++) {
    const a = ((i + 0.5) / lugs) * Math.PI * 2;
    const m = rotY(-a);
    const at = (x, y, z) => trans(x, y, z).premultiply(m);
    for (const s of bottomHoop ? [1, -1] : [1]) {
      const y0 = s > 0 ? 0 : -depth;
      // ear on the flange + square rod head + threaded rod into the lug
      geos.push(placed(new THREE.BoxGeometry(0.013, 0.0035, 0.012), at(0, y0 - s * 0.0068, R + 0.0115)));
      geos.push(placed(new THREE.BoxGeometry(0.0062, 0.006, 0.0062), at(0, y0 - s * 0.003, R + 0.0115)));
      const rod = new THREE.CylinderGeometry(0.0022, 0.0022, 0.03, 6);
      geos.push(placed(rod, at(0, y0 - s * 0.022, R + 0.0115)));
      geos.push(placed(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0025, 10), at(0, y0 - s * 0.0095, R + 0.0115))); // washer
    }
    // tube lug spanning the shell, with mounting posts
    const top = -0.034, bot = bottomHoop ? -depth + 0.034 : -depth * 0.6;
    const len = Math.max(0.012, top - bot);
    geos.push(placed(new THREE.CapsuleGeometry(0.0052, len, 4, 10), at(0, (top + bot) / 2, R + 0.0115)));
    for (const y of [top + 0.006, bot - 0.006]) geos.push(placed(new THREE.CylinderGeometry(0.004, 0.005, 0.012, 8).rotateX(Math.PI / 2), at(0, y, R + 0.005)));
  }
  return mergeGeometries(geos.map((g) => g.toNonIndexed()));
}

// Snare, rack tom or floor tom. Returns meshes for the piece's swing group.
export function buildDrum({ R, depth, color, snare, floor }) {
  const m = mats();
  const parts = {};
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.995, R * 0.995, depth, 64, 1, true), shellMaterial(color));
  shell.position.y = -depth / 2 - 0.001;
  const inside = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.99, R * 0.99, depth, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0xc89a6a, map: textures().shellGrain, roughness: 0.8, side: THREE.BackSide }));
  inside.position.y = shell.position.y;
  const headMat = headMaterial(textures().head);
  headMat.userData.head.uR.value = R;
  const head = new THREE.Mesh(headGeometry(R * 0.99), headMat);
  head.rotation.x = -Math.PI / 2; head.position.y = 0.0006;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(R * 0.99, 48), m.bottomHead);
  bottom.rotation.x = Math.PI / 2; bottom.position.y = -depth - 0.001;
  const rimMat = m.chrome.clone();
  rimMat.emissive = new THREE.Color(0x66ccff); rimMat.emissiveIntensity = 0;
  const rim = new THREE.Mesh(hoopGeometry(R), rimMat);
  const chrome = new THREE.Mesh(drumChrome(R, depth, snare ? 10 : R > 0.17 ? 8 : 6, true), m.chrome);
  const list = [shell, inside, head, bottom, rim, chrome];
  // badge with breather vent, facing the player
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.014, 20), m.brass);
  badge.scale.set(1, 1.4, 1);
  badge.position.set(0, -depth * 0.5, R + 0.0015);
  const vent = new THREE.Mesh(new THREE.TorusGeometry(0.004, 0.0016, 6, 14), m.chrome);
  vent.position.set(0, -depth * 0.5 - 0.03, R + 0.001);
  list.push(badge, vent);
  if (snare) {
    // throw-off (strainer + lever) and butt plate, snare wires under the bottom head
    const strainer = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.03), m.chrome);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.045, 0.01), m.darkMetal);
    lever.position.set(0.012, 0.01, 0); lever.rotation.z = -0.25;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 10), m.darkMetal);
    knob.position.y = 0.032;
    strainer.add(body, lever, knob);
    strainer.position.set(R + 0.014, -depth * 0.55, 0);
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.035, 0.026), m.chrome);
    butt.position.set(-R - 0.01, -depth * 0.75, 0);
    const wires = new THREE.Mesh(new THREE.PlaneGeometry(R * 1.55, 0.085), m.wires);
    wires.rotation.x = Math.PI / 2; wires.position.y = -depth - 0.004;
    list.push(strainer, butt, wires);
  }
  if (!floor) {
    // tom holder bracket on the back of the shell
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, 0.02), m.chrome);
    bracket.position.set(0, -depth * 0.38, -R - 0.012);
    list.push(bracket);
  } else {
    for (let i = 0; i < 3; i++) {
      const a = floorLegAngle(i);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.045, 0.024), m.chrome);
      b.position.set(Math.cos(a) * (R + 0.012), -depth * 0.3, Math.sin(a) * (R + 0.012));
      b.rotation.y = -a + Math.PI / 2;
      list.push(b);
    }
  }
  for (const o of list) { o.castShadow = true; o.receiveShadow = true; }
  bottom.castShadow = false;
  Object.assign(parts, { list, head, headMat, rimMat });
  return parts;
}

export const floorLegAngle = (i) => [Math.PI * 0.2, Math.PI * 0.8, Math.PI * 1.5][i];

// Bass drum lying on its side, batter head facing the player (+Z) at z=0, floor at y=-R.
export function buildKick({ R, depth, color }) {
  const m = mats();
  const list = [];
  const body = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(R, R, depth, 72, 1, true), shellMaterial(color));
  shell.rotation.x = Math.PI / 2; shell.position.z = -depth / 2;
  const inside = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.993, R * 0.993, depth, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0xc89a6a, map: textures().shellGrain, roughness: 0.8, side: THREE.BackSide }));
  inside.rotation.x = Math.PI / 2; inside.position.z = -depth / 2;
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(R * 1.2, R * 0.35, depth * 0.7), new THREE.MeshStandardMaterial({ color: 0x8c8f96, roughness: 1 }));
  pillow.position.set(0, -R + R * 0.2, -depth / 2);
  const headMat = headMaterial(textures().head);
  headMat.userData.head.uR.value = R;
  const batter = new THREE.Mesh(headGeometry(R * 0.985, 14, 80), headMat);
  batter.position.z = 0.002;
  const resoMat = new THREE.MeshStandardMaterial({ map: textures().reso, roughness: 0.5, alphaTest: 0.5, side: THREE.DoubleSide });
  const reso = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 64), resoMat);
  reso.position.z = -depth - 0.002; reso.rotation.y = Math.PI;
  // wooden hoops in the shell finish with a pinstripe inlay
  const hoopMat = shellMaterial(color);
  const hoopGeo = new THREE.CylinderGeometry(R + 0.016, R + 0.016, 0.026, 72, 1, true);
  const hoopIn = new THREE.CylinderGeometry(R + 0.001, R + 0.001, 0.026, 72, 1, true);
  const hoops = [];
  for (const z of [0.005, -depth - 0.005]) {
    const h = new THREE.Mesh(hoopGeo, hoopMat); h.rotation.x = Math.PI / 2; h.position.z = z;
    const hi = new THREE.Mesh(hoopIn, new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.6, side: THREE.BackSide })); hi.rotation.x = Math.PI / 2; hi.position.z = z;
    const inlay = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0165, 0.0018, 4, 72), m.nylon); inlay.position.z = z;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0085, 0.0085, 8, 72), hoopMat); lip.position.z = z + (z > 0 ? 0.013 : -0.013);
    hoops.push(h, hi, inlay, lip);
  }
  // claws and T-rods on both heads, 10 per side, plus long lugs
  const geos = [];
  const lugs = 10;
  for (let i = 0; i < lugs; i++) {
    const a = ((i + 0.5) / lugs) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const rot = new THREE.Matrix4().makeRotationZ(a - Math.PI / 2);
    const at = (rad, z) => new THREE.Matrix4().makeTranslation(c * rad, s * rad, z).multiply(rot);
    for (const side of [1, -1]) {
      const z0 = side > 0 ? 0.005 : -depth - 0.005;
      geos.push(placed(new THREE.BoxGeometry(0.012, 0.014, 0.03), at(R + 0.019, z0)));
      geos.push(placed(new THREE.CylinderGeometry(0.0028, 0.0028, 0.075, 6).rotateX(Math.PI / 2), at(R + 0.024, z0 - side * 0.05)));
      if (side > 0) geos.push(placed(new THREE.CylinderGeometry(0.0035, 0.0035, 0.05, 6).rotateZ(Math.PI / 2), at(R + 0.024, z0 + 0.02)));
      else geos.push(placed(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 8).rotateX(Math.PI / 2), at(R + 0.024, z0 - 0.012)));
    }
    geos.push(placed(new THREE.CapsuleGeometry(0.0065, Math.max(0.02, depth - 0.2), 4, 10).rotateX(Math.PI / 2), at(R + 0.012, -depth / 2)));
  }
  const chrome = new THREE.Mesh(mergeGeometries(geos.map((g) => g.toNonIndexed())), m.chrome);
  // spurs down to the floor
  for (const sx of [-1, 1]) {
    const from = V(sx * R * 0.82, -R * 0.5, -depth * 0.62), to = V(sx * (R * 0.82 + 0.16), -R + 0.012, -depth * 0.62 + 0.1);
    const spur = tubeMesh(0.0075, m.chrome); orient(spur, from, to);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.025, 10), m.rubber); foot.position.copy(to).setY(-R + 0.0125);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.05), m.chrome); mount.position.copy(from);
    list.push(spur, foot, mount);
  }
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), m.brass);
  badge.scale.set(1, 1.4, 1);
  badge.rotation.y = Math.PI / 2; badge.position.set(R + 0.002, R * 0.25, -depth * 0.5);
  body.add(shell, inside, pillow, batter, reso, ...hoops, chrome, badge);
  list.push(body);
  // pedal: frame, posts, axle, cam with chain, footboard, heel plate, beater
  const pedal = new THREE.Group();
  const yF = -R; // floor
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.06), m.footboard); base.position.set(0, yF + 0.004, 0.06);
  const posts = [-1, 1].map((sx) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.21, 10), m.satin); p.position.set(sx * 0.07, yF + 0.11, 0.06); return p; });
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.15, 8).rotateZ(Math.PI / 2), m.chrome); axle.position.set(0, yF + 0.205, 0.06);
  const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 16).rotateZ(Math.PI / 2), m.darkMetal); cam.position.set(0.02, yF + 0.205, 0.06);
  const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 8), m.chrome); spring.position.set(0.085, yF + 0.13, 0.06);
  const board = new THREE.Group(); // hinged at the heel
  board.position.set(0, yF + 0.028, 0.33);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.008, 0.25), m.footboard); plate.position.z = -0.125;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.002, 0.2), new THREE.MeshStandardMaterial({ color: 0x2c2e32, roughness: 0.9 })); grip.position.set(0, 0.005, -0.12);
  board.add(plate, grip);
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.06), m.footboard); heel.position.set(0, yF + 0.012, 0.36);
  const chain = new THREE.Mesh(new THREE.BoxGeometry(0.008, 1, 0.004), m.satin);
  const beater = new THREE.Group(); beater.position.set(0, yF + 0.205, 0.06);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.19, 8), m.chrome); shaft.position.y = 0.095;
  const headB = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.045, 18).rotateX(Math.PI / 2), m.beater); headB.position.y = 0.19;
  beater.add(shaft, headB);
  pedal.add(base, ...posts, axle, cam, spring, board, heel, chain, beater);
  list.push(pedal);
  for (const o of list) o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return { list, head: batter, headMat, beater, board, chain, camY: yF + 0.205 };
}

// Cymbal on its felts; hats also get the clutch and pull rod.
export function buildCymbalHardware(kind, bellHeight) {
  const m = mats();
  const list = [];
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.03, 10), m.nylon); sleeve.position.y = bellHeight - 0.004;
  const topFelt = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.009, 16), kind === 'hihat' ? m.felt : m.feltRed); topFelt.position.y = bellHeight + 0.006;
  const nut = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.014, 10), m.darkMetal);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.004), m.darkMetal); wings.position.y = 0.004;
  nut.add(hub, wings); nut.position.y = bellHeight + 0.018;
  list.push(sleeve, topFelt, nut);
  if (kind === 'hihat') {
    const clutchLow = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 12), m.satin); clutchLow.position.y = bellHeight - 0.012;
    const lowFelt = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.008, 16), m.felt); lowFelt.position.y = bellHeight - 0.004;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 8), m.chrome); rod.position.y = bellHeight - 0.03;
    list.push(clutchLow, lowFelt, rod);
  } else {
    const lowFelt = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.008, 16), kind === 'hihat' ? m.felt : m.feltRed); lowFelt.position.y = bellHeight - 0.008;
    list.push(lowFelt);
  }
  for (const o of list) o.traverse((c) => { if (c.isMesh) c.castShadow = true; });
  return list;
}

// ---------------------------------------------------------------- stands

const _up = new THREE.Vector3(0, 1, 0);
const _tubeGeo = new Map();
function tubeGeo(r) {
  const k = r.toFixed(4);
  if (!_tubeGeo.has(k)) { const g = new THREE.CylinderGeometry(r, r, 1, 14, 1, false); g.translate(0, 0.5, 0); _tubeGeo.set(k, g); }
  return _tubeGeo.get(k);
}
export function tubeMesh(r, mat) {
  const t = new THREE.Mesh(tubeGeo(r), mat);
  t.userData.keepGeo = true;
  return t;
}
export function orient(mesh, a, b) {
  const d = new THREE.Vector3().subVectors(b, a);
  const L = d.length();
  mesh.position.copy(a);
  if (L > 1e-6) mesh.quaternion.setFromUnitVectors(_up, d.divideScalar(L));
  mesh.scale.set(1, Math.max(1e-4, L), 1);
}

// A stand built from named parts, re-posed whenever its piece moves (no geometry is rebuilt).
export class StandRig {
  constructor(group) { this.group = group; this.parts = new Map(); this.used = new Set(); }
  begin() { this.used.clear(); }
  end() { for (const [k, o] of this.parts) o.visible = this.used.has(k); }
  get(key, make) {
    let o = this.parts.get(key);
    if (!o) { o = make(); o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); this.parts.set(key, o); this.group.add(o); }
    this.used.add(key);
    return o;
  }
  tube(key, r, a, b, mat = mats().chrome) { const t = this.get(key, () => tubeMesh(r, mat)); orient(t, a, b); return t; }
  node(key, make, pos, quat) { const o = this.get(key, make); o.position.copy(pos); if (quat) o.quaternion.copy(quat); return o; }
  clear() { for (const o of this.parts.values()) this.group.remove(o); this.parts.clear(); }

  // Telescoping vertical with a tripod base. Returns the top point.
  tripod(prefix, base, topY, legSpread = 0.27, yaw = 0.5) {
    const m = mats();
    const collar = V(base.x, base.y + 0.2, base.z);
    const brace = V(base.x, base.y + 0.07, base.z);
    const top = V(base.x, Math.max(base.y + 0.3, topY), base.z);
    const mid = V(base.x, collar.y + (top.y - collar.y) * 0.5, base.z);
    this.tube(prefix + 'low', 0.0125, V(base.x, base.y + 0.05, base.z), mid, m.chrome);
    this.tube(prefix + 'up', 0.0095, mid, top, m.chrome);
    this.node(prefix + 'midclamp', () => new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 14), m.darkMetal), mid);
    this.node(prefix + 'wing', () => new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.004), m.darkMetal), V(mid.x + 0.02, mid.y, mid.z));
    this.node(prefix + 'collar', () => new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.035, 14), m.darkMetal), collar);
    for (let i = 0; i < 3; i++) {
      const a = yaw + (i / 3) * Math.PI * 2;
      const foot = V(base.x + Math.cos(a) * legSpread, base.y + 0.012, base.z + Math.sin(a) * legSpread);
      this.tube(prefix + 'leg' + i, 0.0075, collar, foot, m.chrome);
      const legMid = collar.clone().lerp(foot, 0.55);
      this.tube(prefix + 'brace' + i, 0.005, brace, legMid, m.chrome);
      this.node(prefix + 'foot' + i, () => new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.024, 10), m.rubber), foot);
    }
    return top;
  }
}

export function footboardGroup() {
  const m = mats();
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.008, 0.26), m.footboard); plate.position.z = -0.13;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.002, 0.2), new THREE.MeshStandardMaterial({ color: 0x2c2e32, roughness: 0.9 })); grip.position.set(0, 0.005, -0.13);
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.06), m.footboard); heel.position.set(0, -0.012, 0.02);
  g.add(plate, grip, heel);
  return g;
}
