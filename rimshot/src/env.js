// Visual rooms. Each one matches a convolution reverb in audio/rooms.js.
import * as THREE from 'three';

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}

const TEX = {};
function tex(name) {
  if (TEX[name]) return TEX[name];
  const make = {
    foam: () => canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#2a2d33'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const cx = x * 32 + 16, cy = y * 32 + 16;
        const grd = g.createRadialGradient(cx - 5, cy - 5, 1, cx, cy, 20);
        grd.addColorStop(0, '#4a4f58'); grd.addColorStop(1, '#1c1e22');
        g.fillStyle = grd; g.fillRect(x * 32, y * 32, 32, 32);
      }
    }, [6, 4]),
    carpet: () => canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#3b3430'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? 255 : 0},${Math.random() * 255 | 0},0,0.04)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }, [4, 4]),
    wood: () => canvasTex(256, 256, (g, w, h) => {
      for (let i = 0; i < 8; i++) {
        const v = 110 + Math.random() * 40;
        g.fillStyle = `rgb(${v + 40},${v},${v * 0.6})`;
        g.fillRect(0, i * 32, w, 31);
        for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(60,30,10,${Math.random() * 0.15})`; g.fillRect(Math.random() * w, i * 32 + Math.random() * 30, 40 + Math.random() * 80, 1); }
        g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect((i * 97) % w, i * 32, 2, 31);
      }
    }, [6, 6]),
    brick: () => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#2b1d18'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
        const v = 70 + Math.random() * 40;
        g.fillStyle = `rgb(${v + 30},${v * 0.55},${v * 0.4})`;
        g.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14);
      }
    }, [8, 3]),
    // a worn wool rug: wine field, navy and sand borders, small repeating motifs, woven grain
    rug: () => canvasTex(1024, 768, (g, w, h) => {
      g.fillStyle = '#4e1d1f'; g.fillRect(0, 0, w, h);
      const band = (inset, width, col) => { g.strokeStyle = col; g.lineWidth = width; g.strokeRect(inset, inset, w - inset * 2, h - inset * 2); };
      band(26, 40, '#1f2838'); band(56, 8, '#b89766'); band(74, 22, '#3a2a22'); band(92, 5, '#b89766');
      for (let y = 140; y < h - 120; y += 56) for (let x = 140; x < w - 120; x += 56) {
        const cx = x + ((y / 56) % 2) * 28, cy = y;
        g.fillStyle = (x + y) % 112 === 0 ? '#6a2a24' : '#3c1518';
        g.beginPath(); g.moveTo(cx, cy - 16); g.lineTo(cx + 12, cy); g.lineTo(cx, cy + 16); g.lineTo(cx - 12, cy); g.closePath(); g.fill();
        g.fillStyle = '#9a7a52'; g.fillRect(cx - 2, cy - 2, 4, 4);
      }
      g.fillStyle = '#2b3446'; g.beginPath(); g.ellipse(w / 2, h / 2, 120, 80, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#b89766'; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, h / 2, 104, 66, 0, 0, Math.PI * 2); g.stroke();
      const img = g.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const n = (Math.random() - 0.5) * 22 + ((x + y) % 3 === 0 ? -6 : 0) + (y % 4 === 0 ? -5 : 0);
        const wear = Math.exp(-(((x - w / 2) / 260) ** 2 + ((y - h * 0.58) / 180) ** 2)) * 26; // scuffed where the throne sits
        for (let c = 0; c < 3; c++) img.data[i + c] = Math.max(0, Math.min(255, img.data[i + c] + n + wear * (c === 2 ? 0.6 : 0.8)));
      }
      g.putImageData(img, 0, 0);
    }),
    stage: () => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#151518'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#26262c'; g.lineWidth = 2;
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
    }, [8, 6]),
  };
  return (TEX[name] = make[name]());
}

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function roomShell(g, { w, d, h, wall, floor, ceil = 0x1a1a1a, back = 0 }) {
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floor);
  fl.rotation.x = -Math.PI / 2; fl.position.z = back;
  fl.receiveShadow = true;
  g.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(w, d), std({ color: ceil }));
  ce.rotation.x = Math.PI / 2; ce.position.set(0, h, back);
  g.add(ce);
  const walls = [[0, -d / 2, 0, w], [0, d / 2, Math.PI, w], [-w / 2, 0, Math.PI / 2, d], [w / 2, 0, -Math.PI / 2, d]];
  for (const [x, z, ry, len] of walls) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), wall);
    m.position.set(x, h / 2, z + back); m.rotation.y = ry;
    g.add(m);
  }
}

function rug(g) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.008, 1.75), std({ map: tex('rug'), roughness: 1 }));
  m.position.set(0, 0.004, -0.3);
  m.receiveShadow = true;
  g.add(m);
}

function throne(g) {
  const prof = [[0, 0], [0.15, 0], [0.168, 0.012], [0.176, 0.04], [0.172, 0.068], [0.158, 0.084], [0.12, 0.092], [0, 0.094]].map(([x, y]) => new THREE.Vector2(x, y));
  const fabric = std({ color: 0x18181a, roughness: 0.85, map: tex('carpet') });
  const seat = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), fabric);
  seat.position.set(0, 0.5, 0.08);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dce2, metalness: 1, roughness: 0.18 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.46, 12), chrome);
  post.position.set(0, 0.27, 0.08);
  const parts = [seat, post];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.36, 8), chrome);
    leg.position.set(Math.cos(a) * 0.13, 0.11, 0.08 + Math.sin(a) * 0.13);
    leg.lookAt(Math.cos(a) * 0.29, 0, 0.08 + Math.sin(a) * 0.29);
    leg.rotateX(Math.PI / 2);
    parts.push(leg);
  }
  for (const p of parts) { p.castShadow = true; p.receiveShadow = true; }
  g.add(...parts);
}

function spotCone(color, len = 6, radius = 1.2) {
  const geo = new THREE.ConeGeometry(radius, len, 24, 1, true);
  geo.translate(0, -len / 2, 0);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}

export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.key = null;
    this.beams = [];
    this.crowd = null;
    this.energy = 0;
    this.t = 0;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x333344, 0.6);
    this.key1 = new THREE.DirectionalLight(0xfff2e0, 1.4);
    this.key1.position.set(1.5, 3, 1.5);
    scene.add(this.hemi, this.key1);
  }

  clear() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.group.clear();
    this.beams = [];
    this.crowd = null;
    this.lights = [];
  }

  set(key) {
    if (key === this.key) return;
    this.clear();
    this.key = key;
    const g = this.group;
    this.lights = [];
    const bg = { booth: 0x1b1d21, studio: 0x2a2420, club: 0x0b0a10, arena: 0x030308 }[key] || 0x111111;
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = key === 'arena' ? new THREE.Fog(0x05050c, 8, 40) : key === 'club' ? new THREE.Fog(0x0b0a10, 6, 18) : null;
    if (key === 'booth') {
      roomShell(g, { w: 2.8, d: 2.8, h: 2.3, back: -0.4, ceil: 0x3a3d44, wall: std({ map: tex('foam') }), floor: std({ map: tex('carpet') }) });
      const lamp = new THREE.PointLight(0xffd7a8, 1.6, 6, 1.2);
      lamp.position.set(0, 2.1, -0.4);
      g.add(lamp);
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.06, 20), new THREE.MeshBasicMaterial({ color: 0xffe2b8 }));
      fixture.position.set(0, 2.27, -0.4);
      g.add(fixture);
      this.hemi.intensity = 0.5; this.key1.intensity = 0.8;
    } else if (key === 'studio') {
      roomShell(g, { w: 7, d: 6, h: 3.2, back: -0.8, ceil: 0x8a8178, wall: std({ color: 0x8a7a68 }), floor: std({ map: tex('wood'), roughness: 0.55 }) });
      const panelMat = std({ map: tex('wood'), color: 0xcaa27a });
      for (let i = 0; i < 6; i++) {
        const p = box(0.9, 1.3, 0.12, panelMat, -2.6 + i * 1.05, 1.6, -3.7);
        g.add(p);
        for (let k = 0; k < 5; k++) g.add(box(0.12, 1.2, 0.06 + (k % 3) * 0.06, panelMat, -2.95 + i * 1.05 + k * 0.17, 1.6, -3.6));
      }
      // amps and a gobo
      const tolex = std({ color: 0x1a1a1a, roughness: 0.8 });
      const grill = std({ color: 0x3a3226, roughness: 1 });
      const amp = box(0.7, 0.8, 0.35, tolex, -1.6, 0.4, -2.2); amp.rotation.y = 0.5; g.add(amp);
      const ampG = box(0.6, 0.5, 0.02, grill, -1.52, 0.45, -2.03); ampG.rotation.y = 0.5; g.add(ampG);
      const bass = box(0.6, 1.1, 0.45, tolex, 1.8, 0.55, -2.4); bass.rotation.y = -0.4; g.add(bass);
      const gobo = box(1.2, 1.5, 0.08, std({ color: 0x4b4f5a }), 1.9, 0.75, 0.6); gobo.rotation.y = -1.1; g.add(gobo);
      for (const x of [-2, 0, 2]) {
        const l = new THREE.PointLight(0xffe6c8, 0.9, 7, 1.5);
        l.position.set(x, 3.0, -1);
        g.add(l);
      }
      rug(g);
      this.hemi.intensity = 0.7; this.key1.intensity = 1.2;
    } else if (key === 'club') {
      roomShell(g, { w: 10, d: 9, h: 4.2, back: 2.5, wall: std({ map: tex('brick') }), floor: std({ color: 0x141214, roughness: 0.4, metalness: 0.2 }) });
      const stage = box(5, 0.02, 3.4, std({ map: tex('stage') }), 0, 0.001, -0.4);
      g.add(stage);
      const colors = [0xff2a6d, 0x2ad4ff, 0xffb52a, 0x8a2aff];
      for (let i = 0; i < 4; i++) {
        const cone = spotCone(colors[i], 4, 0.9);
        cone.position.set(-1.8 + i * 1.2, 4.1, -1.2);
        cone.rotation.z = (i - 1.5) * 0.15;
        g.add(cone);
        this.beams.push({ mesh: cone, base: (i - 1.5) * 0.15, phase: i * 1.3, color: colors[i] });
        const l = new THREE.SpotLight(colors[i], 6, 8, 0.5, 0.6, 1);
        l.position.copy(cone.position);
        l.target.position.set(cone.position.x * 0.3, 0, -0.3);
        g.add(l, l.target);
        this.lights.push(l);
      }
      // neon sign
      const neon = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 40, Math.PI * 1.6), new THREE.MeshBasicMaterial({ color: 0xff3a8a }));
      neon.position.set(0, 2.6, -1.95);
      g.add(neon);
      this.neon = neon;
      rug(g, 1.2);
      this.hemi.intensity = 0.25; this.key1.intensity = 0.35;
    } else {
      const stage = box(14, 0.02, 9, std({ map: tex('stage'), roughness: 0.6 }), 0, 0.001, -1.5);
      g.add(stage);
      const edge = box(14, 1.4, 0.1, std({ color: 0x111111 }), 0, -0.69, 3);
      g.add(edge);
      // trusses with beams
      const truss = std({ color: 0x777777, metalness: 0.9, roughness: 0.4 });
      g.add(box(14, 0.25, 0.25, truss, 0, 6, -3), box(14, 0.25, 0.25, truss, 0, 6.5, 2));
      const cols = [0x2a7bff, 0xff2a5a, 0xffffff, 0x2aff9a, 0xff9a2a, 0x9a2aff];
      for (let i = 0; i < 10; i++) {
        const c = cols[i % cols.length];
        const cone = spotCone(c, 9, 1.4);
        cone.position.set(-6 + i * 1.33, 6, i % 2 ? -3 : 2);
        g.add(cone);
        this.beams.push({ mesh: cone, base: 0, phase: i * 0.7, color: c, swing: 0.4 });
      }
      for (let i = 0; i < 3; i++) {
        const l = new THREE.SpotLight(cols[i], 30, 14, 0.45, 0.5, 1);
        l.position.set(-3 + i * 3, 6, 1);
        l.target.position.set(0, 0, -0.4);
        g.add(l, l.target);
        this.lights.push(l);
      }
      // the crowd, out past the stage lip
      const N = 700;
      const geo = new THREE.CapsuleGeometry(0.18, 0.7, 2, 6);
      const mat = new THREE.MeshStandardMaterial({ color: 0x2a2a38, roughness: 1 });
      const crowd = new THREE.InstancedMesh(geo, mat, N);
      const m = new THREE.Matrix4();
      this.crowdData = [];
      for (let i = 0; i < N; i++) {
        const x = (Math.random() - 0.5) * 22, z = 4 + Math.random() * 16;
        const y = -1.4 + 0.53 + (Math.random() * 0.15);
        this.crowdData.push({ x, y, z, ph: Math.random() * 6, amp: 0.05 + Math.random() * 0.12 });
        m.makeTranslation(x, y, z);
        crowd.setMatrixAt(i, m);
        crowd.setColorAt(i, new THREE.Color().setHSL(0.6 + Math.random() * 0.3, 0.3, 0.15 + Math.random() * 0.15));
      }
      g.add(crowd);
      this.crowd = crowd;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), std({ color: 0x050508 }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, -1.4, 12);
      g.add(floor);
      // backdrop screen
      this.screenMat = new THREE.MeshBasicMaterial({ color: 0x101830 });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), this.screenMat);
      screen.position.set(0, 4, -6);
      g.add(screen);
      this.hemi.intensity = 0.2; this.key1.intensity = 0.5;
    }
    throne(g);
  }

  setVisible(v) {
    this.group.visible = v;
    if (!v) { this.scene.background = null; this.scene.fog = null; }
    else { const k = this.key; this.key = null; this.set(k); }
  }

  hit(vel) { this.energy = Math.min(1.5, this.energy + vel * 0.25); }

  update(dt, beatPhase = 0) {
    this.t += dt;
    this.energy *= Math.exp(-dt * 2.2);
    const e = this.energy;
    for (const b of this.beams) {
      const sw = b.swing ?? 0.12;
      b.mesh.rotation.z = b.base + Math.sin(this.t * 0.6 + b.phase) * sw;
      b.mesh.rotation.x = Math.cos(this.t * 0.45 + b.phase) * sw * 0.6;
      b.mesh.material.opacity = 0.05 + e * 0.1;
    }
    for (const l of this.lights) l.intensity = (this.key === 'arena' ? 20 : 4) * (0.6 + e * 0.8);
    if (this.neon) this.neon.material.color.setHSL(0.92, 1, 0.45 + 0.15 * Math.sin(this.t * 3));
    if (this.screenMat) this.screenMat.color.setHSL(0.62 - e * 0.1, 0.7, 0.06 + e * 0.12 + 0.03 * Math.sin(beatPhase * Math.PI * 2));
    if (this.crowd) {
      const m = new THREE.Matrix4();
      const bounce = 0.3 + e;
      for (let i = 0; i < this.crowdData.length; i++) {
        const c = this.crowdData[i];
        const y = c.y + Math.abs(Math.sin(beatPhase * Math.PI + c.ph * 0.2)) * c.amp * bounce;
        m.makeTranslation(c.x, y, c.z);
        this.crowd.setMatrixAt(i, m);
      }
      this.crowd.instanceMatrix.needsUpdate = true;
    }
  }
}
