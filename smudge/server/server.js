// smudge local server
//
// Serves smudge and keeps its photos on your own computer. The first time a
// subject is asked for, the server downloads free photos (CC0 / public domain
// only, from Openverse or Wikimedia Commons) into ./photos. After that they
// come straight from disk, so players never need to reach those sites:
// this server is the proxy, and it works even where a network blocks them.
//
// Needs Node 18 or newer. No packages to install.
//   node server.js                 start on port 8080
//   PORT=3000 node server.js       pick another port
//   node server.js --download      download every subject now, then exit
//
// Players open http://<this computer's address>:8080/

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = path.join(__dirname, '..');          // the smudge folder
const PHOTOS = path.join(__dirname, 'photos');    // downloaded photos live here
const PER_SUBJECT = 6;
const UA = { 'User-Agent': 'smudge-local-server/1.0' };

fs.mkdirSync(PHOTOS, { recursive: true });

const slug = (s) => String(s).toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '-').slice(0, 40);

// --- finding free photos ---
async function fromOpenverse(q) {
  const u = 'https://api.openverse.org/v1/images/?' + new URLSearchParams({ q, license: 'cc0,pdm', category: 'photograph', page_size: 20, mature: 'false' });
  const d = await (await fetch(u, { headers: UA })).json();
  return (d.results || []).filter((x) => x.thumbnail).map((x) => ({
    url: x.thumbnail, lic: x.license === 'cc0' ? 'CC0' : 'Public domain',
    by: (x.creator || '').slice(0, 60), src: x.foreign_landing_url || x.url, site: x.source || 'Openverse' }));
}
async function fromCommons(q) {
  const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json',
    generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: 6, gsrlimit: 50, prop: 'imageinfo',
    iiprop: 'url|extmetadata|size', iiurlwidth: 640 });
  const d = await (await fetch(u, { headers: UA })).json();
  return Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index).flatMap((pg) => {
    const ii = pg.imageinfo?.[0], m = ii?.extmetadata || {}, lic = m.LicenseShortName?.value || '';
    if (!ii || !/public domain|^pd|cc0/i.test(lic) || ii.width < 400 || !/\.(jpe?g|png)$/i.test(ii.url)) return [];
    return [{ url: ii.thumburl, lic, by: (m.Artist?.value || '').replace(/<[^>]+>/g, '').trim().slice(0, 60), src: ii.descriptionurl, site: 'Wikimedia Commons' }];
  });
}

const pending = {};
async function photosFor(subject) {
  const s = slug(subject);
  if (!s) return [];
  const listFile = path.join(PHOTOS, s + '.json');
  if (fs.existsSync(listFile)) return JSON.parse(fs.readFileSync(listFile, 'utf8'));
  if (pending[s]) return pending[s];
  return pending[s] = (async () => {
    let found = [];
    for (const source of [fromOpenverse, fromCommons]) {
      try { found = await source(subject); } catch (e) { console.log(`  ${source.name} failed for ${s}: ${e.message}`); }
      if (found.length) break;
    }
    const saved = [];
    for (const p of found) {
      if (saved.length >= PER_SUBJECT) break;
      try {
        const res = await fetch(p.url, { headers: UA });
        if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) continue;
        const name = `${s}-${saved.length + 1}.jpg`;
        fs.writeFileSync(path.join(PHOTOS, name), Buffer.from(await res.arrayBuffer()));
        saved.push({ file: 'server/photos/' + name, lic: p.lic, by: p.by, src: p.src, site: p.site });
      } catch {}
    }
    if (saved.length) fs.writeFileSync(listFile, JSON.stringify(saved, null, 1));
    console.log(`  ${s}: ${saved.length} photos saved`);
    delete pending[s];
    return saved;
  })();
}

// --- serving ---
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    // The game asks here for a subject's photos: /api/photos?q=giraffe
    if (url.pathname === '/api/photos') {
      const list = await photosFor(url.searchParams.get('q') || '');
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(list));
    }
    // Static files from the smudge folder, never outside it.
    let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file) || file.endsWith('server.js')) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(500); res.end(String(e.message));
  }
});

// --download fills ./photos for every subject in the game, then exits.
if (process.argv.includes('--download')) {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const subjects = [...html.matchAll(/\{ a:'([^']+)'/g)].map((m) => m[1]);
  (async () => {
    for (const s of subjects) await photosFor(s);
    console.log('done');
  })();
} else {
  server.listen(PORT, () => console.log(`smudge running at http://localhost:${PORT}/  (photos in ${PHOTOS})`));
}
