#!/usr/bin/env node
/*
 * Can a reader's browser render the page it was given?
 *
 * The fault this exists for, measured on 12 Dec 2026: at 15:58:27 the served /interview/ HTML on
 * github.io named /nursegulf/assets/index-raGXlV7O.css, and that URL answered 404 with a 27,457-byte
 * body - the SPA fallback page, served as the stylesheet. The page rendered unstyled, and the served
 * probe called the publish good, because it asks whether published paths answer 200 and the
 * stylesheet is not one of them. Twenty seconds later the same URL answered 200 text/css at 346,682
 * bytes, so the HTML had gone live before its own stylesheet.
 *
 * What it checks: for each page given, every stylesheet and module script the HTML names in its head
 * must answer 200 with a content type that matches what the tag asked for. A 404 that returns HTML
 * is a distinct failure from a 404 that returns nothing, because the fallback page is what makes
 * this so quiet: the request succeeded and the bytes were wrong.
 *
 *   node check-head-assets.mjs --base https://apdullah111.github.io/nursegulf --paths / /interview/ /cv/
 *
 * Exit codes: 0 every asset a page needs is the asset it asked for, 1 something is not, 2 could not run.
 */
const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(`--${n}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const BASE = (opt('base') || '').replace(/\/+$/, '');
if (!BASE) { console.error('check-head-assets: --base is required'); process.exit(2); }
const PATHS = (opt('paths') || '/').split(/\s+/).filter(Boolean);
// --from-file reads the page HTML from disk instead of fetching it, so the check itself can be
// exercised against a page that names an asset which does not exist. Test-only.
const FROM_FILE = opt('from-file', null);
// --html-files reads the pages the build just made, before they are live, and checks that every
// asset their heads name already answers on the host. That is the ordering fix: the HTML may only
// become reachable once the files it needs are already served, so no reader can cache a 404 for a
// stylesheet that is a few seconds behind its page.
const HTML_FILES = (opt('html-files') || '').split(/\s+/).filter(Boolean);
const HTML_LIST = opt('html-list', null);
const WAIT_S = Number(opt('wait', '0'));
const ROUTE_CHUNKS = !args.includes('--no-route-chunks');
// Relative hrefs resolve against the page's own public URL, not the site root: about/index.html
// names ../fonts/x.woff2 and drugs/clopidogrel.html names drugs.css.
const DIST_ROOT = (opt('dist-root', '') || '').replace(/\/+$/, '');
// A page that names no stylesheet is a hard stop on every page the publish is responsible for. The
// only way past it is a page listed by name in the repo allowlist, which has to be edited
// deliberately. A page that is in the sitemap has no way past it at all: a page a reader can reach
// from the site's own index must be renderable, and an exception list is how that stops being true.
const ALLOWLIST = opt('allowlist', '');
const SITEMAP = opt('sitemap', '');
const publicUrl = (file) => {
  if (!DIST_ROOT || !file.startsWith(DIST_ROOT + '/')) return `${BASE}/`;
  let rel = file.slice(DIST_ROOT.length + 1);
  if (rel === 'index.html') rel = '';
  else if (rel.endsWith('/index.html')) rel = rel.slice(0, -'index.html'.length);
  return `${BASE}/${rel}`;
};
const TIMEOUT = Number(opt('timeout-ms', '20000'));

const want = (href) => {
  const p = href.split('?')[0].toLowerCase();
  if (p.endsWith('.css')) return { kind: 'text/css', ext: '.css' };
  if (p.endsWith('.js') || p.endsWith('.mjs')) return { kind: 'javascript', ext: '.js' };
  if (/\.(woff2?|ttf|otf)$/.test(p)) return { kind: 'font', ext: 'font' };
  return null;
};

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'cache-control': 'no-cache' } });
    const buf = Buffer.from(await r.arrayBuffer());
    const isText = /text\/html|text\/css|javascript/.test((r.headers.get('content-type') || '').toLowerCase());
    return { status: r.status, type: (r.headers.get('content-type') || '').toLowerCase(), bytes: buf.length, head: buf.subarray(0, 200).toString('utf8'), text: isText ? buf.toString('utf8') : '' };
  } catch (e) {
    return { status: 0, type: '', bytes: 0, head: '', error: String(e.message || e) };
  } finally { clearTimeout(t); }
}

const ORIGIN = new URL(BASE).origin;
// hrefs are resolved against the page that named them: github.io writes /nursegulf/assets/x.css,
// pages.dev writes /assets/x.css, and prefixing either with the base a second time invents a 404.
const resolve = (href, pageUrl) => { try { const u = new URL(href, pageUrl); return u.origin === ORIGIN ? u : null; } catch { return null; } };

if (HTML_FILES.length || HTML_LIST) {
  const fs = await import('node:fs');
  let allowed = new Set();
  if (ALLOWLIST && fs.existsSync(ALLOWLIST)) {
    try { allowed = new Set((JSON.parse(fs.readFileSync(ALLOWLIST, 'utf8')).pages || []).map((x) => String(x))); }
    catch (e) { console.error(`check-head-assets: the allowlist at ${ALLOWLIST} is not readable JSON, so no page is allowed to be bare`); process.exit(2); }
  }
  let inSitemap = new Set();
  if (SITEMAP && fs.existsSync(SITEMAP)) {
    const xml = fs.readFileSync(SITEMAP, 'utf8');
    // The sitemap writes absolute URLs that include the site's own base path (/nursegulf/ on
    // github.io, / on pages.dev), so the base path is stripped before comparing with a page's path.
    const basePath = new URL(BASE).pathname.replace(/\/$/, '');
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      try {
        let pth = new URL(m[1]).pathname;
        if (basePath && pth.startsWith(basePath)) pth = pth.slice(basePath.length) || '/';
        inSitemap.add(pth.replace(/\/index\.html$/, '/').replace(/\.html$/, ''));
      } catch {}
    }
  }
  const files = HTML_LIST ? fs.readFileSync(HTML_LIST, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean) : HTML_FILES;
  const seen = new Map(); // url -> the first page that named it, so a failure names a page a reader can open
  let bareFails = 0, bareAllowed = 0;
  for (const f of files) {
    const html = fs.readFileSync(f, 'utf8');
    const cut = html.search(/<\/head>/i);
    const head = cut > 0 ? html.slice(0, cut) : html;
    const named = [...head.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)="([^"]+)"[^>]*>/gi)].filter((m) => want(m[1]));
    // A page carrying its own <style> is renderable without asking for another file, so it is not a
    // bare page: privacy, the pay page and the redirect stubs are written that way on purpose.
    const selfStyled = /<style\b[^>]*>[\s\S]{20,}?<\/style>/i.test(html);
    if (!named.length && !selfStyled) {
      const page = publicUrl(f);
      let rel = page.startsWith(BASE) ? page.slice(BASE.length) || '/' : page;
      const key = rel.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
      const inMap = [...inSitemap].some((p) => p === key || p === key + '/' || p + '/' === key);
      if (inMap) { console.error(`FAIL ${page} is in the sitemap and names no stylesheet or module script at all`); bareFails += 1; }
      else if (allowed.has(key) || allowed.has(rel) || allowed.has(page)) { bareAllowed += 1; }
      else { console.error(`FAIL ${page} names no stylesheet or module script and is not in the allowlist (${ALLOWLIST || 'no allowlist given'})`); bareFails += 1; }
      continue;
    }
    for (const m of named) {
      const w = want(m[1]);
      const u = resolve(m[1], publicUrl(f));
      if (w && u && !seen.has(u.href)) seen.set(u.href, { from: f, w, h: m[1], page: publicUrl(f) });
    }
  }
  if (bareFails) { console.error(`check-head-assets: ${bareFails} page(s) name no stylesheet at all; stopping before the HTML is published`); process.exit(1); }
  // A route that fails on navigation, not on load, is the fault that survives a reload: the entry
  // mounts, the reader taps a section, the lazy chunk it needs is not there, and the boundary shows
  // its card. So every chunk the entry names is fetched too, not only what the head asks for.
  if (ROUTE_CHUNKS) {
    const entries = [...seen.keys()].filter((u) => /\.m?js($|\?)/.test(u));
    for (const entry of entries) {
      const r = await get(`${entry}${entry.includes('?') ? '&' : '?'}ngcachebust=${Date.now()}`);
      if (r.status !== 200 || !r.text) continue;
      const dir = entry.slice(0, entry.lastIndexOf('/') + 1);
      for (const m of r.text.matchAll(/["'`](?:\.\/)?([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.m?js)["'`]/g)) {
        const url = dir + m[1];
        if (!seen.has(url)) seen.set(url, { from: 'a lazy route chunk named by ' + entry.split('/').pop(), w: want(m[1]), h: m[1], page: url });
      }
    }
  }
  if (!seen.size) {
    if (bareAllowed) { console.log(`check-head-assets: ok, ${bareAllowed} page(s) bare by allowlist and no page names an asset to check on ${BASE}`); process.exit(0); }
    console.error(`check-head-assets: none of ${files.length} page(s) names a stylesheet or module script, so nothing could be checked`); process.exit(1);
  }
  const deadline = Date.now() + WAIT_S * 1000;
  let bad;
  for (;;) {
    bad = [];
    for (const [url, meta] of seen) {
      const r = await get(`${url}${url.includes('?') ? '&' : '?'}ngcachebust=${Date.now()}`);
      if (r.status !== 200) {
        const fallback = /<html|<!doctype/i.test(r.head);
        bad.push(`${meta.page} names ${meta.h} which answers ${r.status}${fallback ? ' WITH AN HTML BODY (the fallback page, served as ' + meta.w.ext + ')' : ''} (${r.bytes} B)`);
      } else if (!r.type.includes(meta.w.kind)) {
        bad.push(`${meta.page} names ${meta.h} which answers 200 as ${r.type || 'no content type'}, not ${meta.w.kind} (${r.bytes} B)`);
      }
    }
    if (!bad.length) {
      console.log(`check-head-assets: ok, ${seen.size} distinct head asset(s) named by ${files.length} page(s) all answer on ${BASE}${bareAllowed ? `, ${bareAllowed} page(s) bare by allowlist` : ''}`);
      process.exit(0);
    }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
  for (const b of bad) console.error(`FAIL ${b}`);
  console.error(`check-head-assets: ${bad.length} of ${seen.size} head asset(s) still missing after ${WAIT_S}s on ${BASE}`);
  process.exit(1);
}

let failures = 0;
let checked = 0;
for (const p of PATHS) {
  const pageUrl = `${BASE}${p.startsWith('/') ? p : '/' + p}?ngcachebust=${Date.now()}`;
  const page = FROM_FILE ? { status: 200, text: (await import('node:fs')).readFileSync(FROM_FILE, 'utf8') } : await get(pageUrl);
  if (page.status !== 200) { console.error(`FAIL ${p} page answered ${page.status}`); failures += 1; continue; }
  const html = page.text || '';
  const head = html.slice(0, html.search(/<\/head>/i) > 0 ? html.search(/<\/head>/i) : html.length);
  const hrefs = [...head.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)="([^"]+)"[^>]*>/gi)].map((m) => m[1]);
  const wanted = hrefs.map((h) => ({ h, u: resolve(h, pageUrl), w: want(h) })).filter((x) => x.u && x.w);
  if (!wanted.length) { console.error(`FAIL ${p} names no stylesheet or module script in its head, so nothing here could be checked`); failures += 1; continue; }
  for (const { h, u, w } of wanted) {
    const url = u.href;
    const r = await get(`${url}${url.includes('?') ? '&' : '?'}ngcachebust=${Date.now()}`);
    checked += 1;
    if (r.status !== 200) {
      const looksFallback = /<html|<!doctype/i.test(r.head);
      console.error(`FAIL ${p} ${h} answered ${r.status}${looksFallback ? ' WITH AN HTML BODY (the fallback page, served as ' + w.ext + ')' : ''} (${r.bytes} B)`);
      failures += 1;
    } else if (!r.type.includes(w.kind)) {
      console.error(`FAIL ${p} ${h} answered 200 but as ${r.type || 'no content type'}, not ${w.kind} (${r.bytes} B)`);
      failures += 1;
    }
  }
}
if (failures) { console.error(`check-head-assets: ${failures} failure(s) across ${PATHS.length} page(s), ${checked} asset(s) checked`); process.exit(1); }
console.log(`check-head-assets: ok, ${checked} head asset(s) across ${PATHS.length} page(s) are the files their pages asked for`);
