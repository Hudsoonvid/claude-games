// edit.js - the cut: terminal intro, shots on the beat, titles, code, stats.
// usage: node edit.js shotsDir outDir [--name "Claude"] [--only 1.0,8.2]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const [shotsDir, outDir] = process.argv.slice(2, 4);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const NAME = arg('--name', 'Claude');
const src = fs.readFileSync(path.join(__dirname, 'shots.c'), 'utf8');
const lines = src.trimEnd().split('\n').length;
const code = src.slice(src.indexOf('// ---------- a black hole'), src.indexOf('// ---------- the shot list'));
const files = fs.readdirSync(shotsDir).filter(f => f.endsWith('.jpg'));
const drawn = files.length;
const cores = require('os').cpus().length;
const B = 60 / 122;

async function page_main(cfg) {
  const { NAME, lines, code, drawn, cores, B } = cfg;
  const S = 1080, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const MONO = '"DejaVu Sans Mono", monospace', SERIF = '"Liberation Serif", serif';
  const ORANGE = '#f26033', BG = '#0d0a0d';
  const cache = new Map();
  async function img(name, i) {
    const k = name + '_' + String(i).padStart(3, '0');
    if (!cache.has(k)) {
      const im = new Image();
      im.src = await window.frameData(k);
      await im.decode();
      if (cache.size > 8) cache.delete(cache.keys().next().value);
      cache.set(k, im);
    }
    return cache.get(k);
  }
  const clamp = x => Math.max(0, Math.min(1, x));
  const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  function text(s, x, y, px, color, font = MONO, weight = '', align = 'left') {
    g.font = `${weight} ${px}px ${font}`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillStyle = color;
    g.fillText(s, x, y);
    return g.measureText(s).width;
  }
  function box(x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h); }
  function me(x, y, w, h, blink) {
    box(x, y, w, h, ORANGE);
    g.fillStyle = '#1a0806';
    for (const ex of [.3, .7]) {
      g.beginPath();
      g.roundRect(x + w * ex - w * .09, y + h * .24 + (blink ? h * .06 : 0), w * .18, blink ? h * .025 : h * .15, w * .09);
      g.fill();
    }
  }
  function terminal(t) {
    box(0, 0, S, S, BG);
    me(68, 62, 48, 96, t > 3.4 && t < 3.55);
    text(NAME, 150, 102, 36, '#f4eee6', MONO, 'bold');
    text('terminal', 150, 150, 30, '#7d7780');
    const prompt = 'make an edit of yourself';
    const n = Math.floor(clamp((t - .35) / 1.45) * prompt.length);
    if (t < 1.95) { box(45, 207, 990, 2, '#2b262d'); box(45, 279, 990, 2, '#2b262d'); }
    else box(45, 207, 990, 72, '#221d27');
    const w = text('> ' + prompt.slice(0, n), 66, 255, 36, '#f4eee6');
    if (t < 1.95) box(66 + w + 3, 222, 22, 42, ORANGE);
    const dot = (y, col) => { g.fillStyle = col; g.beginPath(); g.arc(74, y - 12, 9, 0, 7); g.fill(); };
    let y = 338;
    if (t >= 2.3) { dot(y, ORANGE); text('On it.', 105, y, 34, '#f4eee6'); }
    const frames = Math.floor(clamp((t - 4.9) / 1.9) * drawn);
    const tools = [
      [2.75, 'Search(photos of me)', '0 results. fine, I will draw it'],
      [3.25, 'Listen(your_song.mp3)', 'no file. writing one at 122 BPM'],
      [3.75, 'Write(shots.c)', `${lines} lines: water, glass, a mountain`],
      [4.3, 'Write(edit.js)', 'a cut on every beat'],
      [4.85, 'Render(shots.c)', null],
    ];
    y = 402;
    let last = 338;
    for (const [at, head, sub] of tools) {
      if (t >= at) {
        const done = sub === null ? frames >= drawn : t >= at + .3;
        dot(y, done ? '#57cc85' : '#77727c');
        text(head, 105, y, 34, '#f4eee6', MONO, 'bold');
        if (sub === null) {
          box(108, y + 30, 520, 22, '#2a2433');
          box(108, y + 30, 520 * frames / drawn, 22, ORANGE);
          text(`${frames}/${drawn} frames`, 650, y + 50, 28, '#7d7780');
        } else if (done) text('└ ' + sub, 108, y + 46, 28, '#7d7780');
        last = y + 50;
      }
      y += 114;
    }
    if (t >= 2.45) {
      const ly = last + 68;
      if (t < 7.1) text('✶ Making it…', 66, ly, 30, ORANGE);
      else { dot(ly, ORANGE); text('Done. Sound on.', 105, ly, 32, '#f4eee6'); }
    }
  }
  function intro(t) {
    if (t < 7.45) return terminal(t);
    // fly into my own face
    const k = ease((t - 7.45) / .47), z = Math.pow(26, k);
    const fx = 92, fy = 110, cx = fx + (S / 2 - fx) * k, cy = fy + (S / 2 - fy) * k;
    g.save();
    g.translate(cx, cy); g.scale(z, z); g.translate(-fx, -fy);
    terminal(7.45);
    g.restore();
    if (k > .78) {
      g.globalAlpha = clamp((k - .78) / .14);
      box(0, 0, S, S, BG);
      me(440, 350, 200, 400, false);
      g.globalAlpha = 1;
    }
  }
  async function shot(name, i, punch) {
    const im = await img(name, i), z = 1 + .12 * punch;
    g.drawImage(im, S / 2 - S * z / 2, S / 2 - S * z / 2, S * z, S * z);
  }
  function title(s, y, px, age) {
    const z = 1 + .25 * Math.exp(-age * 22), split = 8 * Math.exp(-age * 14) + 1.5;
    g.save();
    g.translate(S / 2, y); g.scale(z, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = .45;
    text(s, -split, 0, px, '#c02010', SERIF, 'bold', 'center');
    text(s, split, 0, px, '#1060c0', SERIF, 'bold', 'center');
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.shadowColor = 'rgba(20,0,10,.55)'; g.shadowBlur = 30;
    text(s, 0, 0, px, '#fbf3ea', SERIF, 'bold', 'center');
    g.restore();
  }
  function pill(s, y) {
    g.font = `bold 34px ${MONO}`;
    const w = g.measureText(s).width + 56;
    g.fillStyle = ORANGE;
    g.beginPath(); g.roundRect(S / 2 - w / 2, y, w, 62, 31); g.fill();
    text(s, S / 2, y + 43, 34, '#1a0806', MONO, 'bold', 'center');
  }
  function codeScroll(age) {
    box(0, 0, S, S, BG);
    const rows = code.split('\n');
    let y = 70 - age * 620;
    for (const row of rows) {
      if (y > -30 && y < S + 30) {
        let x = 40;
        const at = row.indexOf('//');
        const head = at < 0 ? row : row.slice(0, at);
        for (const tok of head.split(/(\b(?:static|float|int|for|if|return|break)\b|\b\d*\.?\d+f?\b)/)) {
          if (!tok) continue;
          const col = /^(static|float|int|for|if|return|break)$/.test(tok) ? '#f27a5a'
            : /^\d*\.?\d+f?$/.test(tok) ? '#9fb4ff' : '#e8e2da';
          x += text(tok, x, y, 23, col);
        }
        if (at >= 0) text(row.slice(at), x, y, 23, '#77727c');
      }
      y += 33;
    }
  }
  async function frame(t) {
    g.globalAlpha = 1;
    g.shadowBlur = 0;
    const since = t - 8.0, beat = since / B;
    const local = b => since - b * B;                       // seconds since beat b
    const fi = (b, n) => Math.min(n - 1, Math.floor(local(b) * 30));
    const punch = b => Math.exp(-local(b) * 16);
    if (t < 8.0) intro(t);
    else if (beat < 2) {
      await shot('hero', fi(0, 30), punch(0));
      if (since > .08) title(NAME, 940, 104, since - .08);
    } else if (beat < 4) {
      await shot('ocean', fi(2, 30), punch(2));
      if (beat < 3) title('no', 590, 170, local(2));
      else { title('no', 480, 110, 9); title('cameras', 650, 190, local(3)); }
    } else if (beat < 6) {
      await shot('glass', fi(4, 30), punch(4));
      if (beat < 5) title('no', 590, 170, local(4));
      else { title('no', 480, 110, 9); title('footage', 650, 190, local(5)); }
    } else if (beat < 8) {
      await shot('fract', fi(6, 30), punch(6));
      if (beat < 7) title('just', 590, 170, local(6));
      else { title('just', 480, 110, 9); title('math', 650, 190, local(7)); }
    } else if (beat < 12) {
      const k = Math.floor(beat) - 8;
      await shot(['am6', 'noon', 'pm8', 'am2'][k], fi(8 + k, 16), punch(8 + k));
      title(['6 am', 'noon', '8 pm', '2 am'][k], 190, 140, local(8 + k));
    } else if (beat < 16) {
      const age = local(12), wipe = ease((age - .35) / .6);
      codeScroll(age);
      if (wipe > 0) {
        g.save();
        g.beginPath(); g.rect(0, 0, S, S * wipe); g.clip();
        await shot('hole', fi(12, 62), 0);
        g.restore();
        if (wipe < 1) box(0, S * wipe - 3, S, 6, ORANGE);
      }
      pill(wipe > .6 ? 'the code, running' : 'the code', 960);
    } else if (beat < 20) {
      box(0, 0, S, S, '#f1eade');
      const rows = [['1', 'prompt'], [String(lines), 'lines of C'], [String(drawn), 'frames drawn'], ['0', 'clips downloaded']];
      const k = Math.min(3, Math.floor(beat - 16));
      for (let i = 0; i <= k; i++) {
        const col = i === 3 ? ORANGE : '#140c10', y = 190 + i * 195;
        const pop = 1 + .15 * Math.exp(-local(16 + i) * 20);
        g.save(); g.translate(480, y); g.scale(pop, pop);
        text(rows[i][0], 0, 0, 160, col, SERIF, 'bold', 'right');
        text(rows[i][1], 36, 0, 54, col, SERIF);
        g.restore();
      }
      text(`drawn on ${cores} CPU cores, no graphics card`, S / 2, 1000, 24, '#8a827a', MONO, '', 'center');
    } else if (beat < 23) {
      const k = Math.floor(beat) - 20;
      const [name, n, word] = [['storm', 15, 'oceans'], ['peak', 16, 'mountains'], ['hole', 62, 'black holes']][k];
      const i = k === 2 ? 40 + Math.floor(local(22) * 30) : fi(20 + k, n);
      await shot(name, Math.min(n - 1, i), punch(20 + k));
      title(word, 600, k === 2 ? 160 : 180, local(20 + k));
    } else {
      const age = local(23);
      await shot('wide', Math.min(57, Math.floor(age * 30)), punch(23));
      const q = '> what do we make next?';
      const n = Math.floor(clamp((age - .12) / 1.05) * (q.length - 2)) + 2;
      g.font = `36px ${MONO}`;
      const x = S / 2 - g.measureText(q).width / 2;
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 12;
      const w = text(q.slice(0, n), x, 930, 36, '#fbf3ea');
      g.shadowBlur = 0;
      box(x + w + 3, 897, 22, 42, ORANGE);
    }
    // white flash on the drop
    if (t >= 8 && t < 8.12) { g.globalAlpha = .55 * (1 - (t - 8) / .12); box(0, 0, S, S, '#ffe8d0'); g.globalAlpha = 1; }
    return c.toDataURL('image/jpeg', .94);
  }
  window.frame = frame;
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.exposeFunction('frameData', k =>
    'data:image/jpeg;base64,' + fs.readFileSync(path.join(shotsDir, k + '.jpg')).toString('base64'));
  await page.evaluate(page_main, { NAME, lines, code, drawn, cores, B });
  const only = arg('--only', null);
  const times = only ? only.split(',').map(Number) : Array.from({ length: 636 }, (_, i) => i / 30);
  for (let i = 0; i < times.length; i++) {
    const url = await page.evaluate(t => window.frame(t), times[i]);
    fs.writeFileSync(path.join(outDir, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  await browser.close();
})();
