/**
 * Google Sites embed for smudge that auto-updates from GitHub.
 *
 * Serves only the smudge page from your GitHub Pages site through Apps Script,
 * so the Google Site always shows the latest version you pushed.
 *
 * Setup:
 * 1. Go to script.google.com > New project, paste this whole file, save.
 * 2. Deploy > New deployment > type "Web app".
 *    Execute as: Me. Who has access: Anyone (or Anyone in your school).
 * 3. Copy the web app URL.
 * 4. In Google Sites: Insert > Embed > By URL, paste the web app URL.
 *
 * You only deploy once. When you push to GitHub, Pages rebuilds, and
 * the embed picks up the new version within CACHE_SECONDS.
 */

const URL_SMUDGE = 'https://hudsoonvid.github.io/claude-games/smudge/';
const CACHE_SECONDS = 120;      // how long to keep a copy before checking GitHub again

function doGet() {
  let html;
  try {
    html = fetchPage();
  } catch (err) {
    html = '<p style="font:16px sans-serif;padding:20px">Could not load smudge<br>' +
           String(err).replace(/</g, '&lt;') + '</p>';
  }

  // Load smudge's own files from GitHub Pages, and keep every link inside the embed.
  const base = '<base href="' + URL_SMUDGE + '" target="_self">';
  html = /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (m) => m + base)
    : base + html;

  return HtmlService.createHtmlOutput(html)
    .setTitle('smudge')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function fetchPage() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('smudge');
  if (hit) return hit;

  // The t= part skips GitHub's own cache so new pushes show up fast.
  const res = UrlFetchApp.fetch(URL_SMUDGE + '?t=' + Date.now(),
    { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() !== 200) throw new Error('GitHub answered ' + res.getResponseCode());

  const html = res.getContentText();
  if (html.length < 90000) cache.put('smudge', html, CACHE_SECONDS);   // cache max is about 100 KB
  return html;
}

// Run this from the editor once if you want to clear the cache right away.
function clearCache() {
  CacheService.getScriptCache().remove('smudge');
}
