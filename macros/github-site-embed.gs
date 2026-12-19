/**
 * Google Sites embed that auto-updates from GitHub.
 *
 * Serves a page from your GitHub Pages site through Apps Script, so the
 * Google Site always shows the latest version you pushed.
 *
 * Setup:
 * 1. Go to script.google.com > New project, paste this whole file, save.
 * 2. Deploy > New deployment > type "Web app".
 *    Execute as: Me. Who has access: Anyone (or Anyone in your school).
 * 3. Copy the web app URL.
 * 4. In Google Sites: Insert > Embed > By URL, paste the web app URL.
 *    Add ?page=smudge/ to the end to show one game, e.g.  .../exec?page=smudge/
 *
 * You only deploy once. When you push to GitHub, Pages rebuilds, and
 * the embed picks up the new version within CACHE_SECONDS.
 */

const SITE = 'https://hudsoonvid.github.io/claude-games/';
const DEFAULT_PAGE = '';        // '' = the arcade home page, or e.g. 'smudge/'
const CACHE_SECONDS = 120;      // how long to keep a copy before checking GitHub again

function doGet(e) {
  const page = cleanPage((e && e.parameter.page) || DEFAULT_PAGE);
  const url = SITE + page;

  let html;
  try {
    html = fetchPage(url);
  } catch (err) {
    html = '<p style="font:16px sans-serif;padding:20px">Could not load ' + url +
           '<br>' + String(err).replace(/</g, '&lt;') + '</p>';
  }

  // Make the page's own links, scripts and images load from GitHub Pages.
  const base = '<base href="' + url.replace(/[^/]*$/, '') + '" target="_self">';
  html = /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (m) => m + base)
    : base + html;

  return HtmlService.createHtmlOutput(html)
    .setTitle('claude-games')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function fetchPage(url) {
  const cache = CacheService.getScriptCache();
  const key = 'p:' + url;
  const hit = cache.get(key);
  if (hit) return hit;

  // The t= part skips GitHub's own cache so new pushes show up fast.
  const res = UrlFetchApp.fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(),
    { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() !== 200) throw new Error('GitHub answered ' + res.getResponseCode());

  const html = res.getContentText();
  if (html.length < 90000) cache.put(key, html, CACHE_SECONDS);   // cache max is about 100 KB
  return html;
}

// Only allow simple paths inside the site, like "smudge/" or "brimful/lite.html".
function cleanPage(p) {
  p = String(p).replace(/^\/+/, '');
  return /^[\w\-\/\.]*$/.test(p) && !p.includes('..') ? p : '';
}

// Run this from the editor once if you want to clear the cache right away.
function clearCache() {
  CacheService.getScriptCache().removeAll(['p:' + SITE + DEFAULT_PAGE]);
}
