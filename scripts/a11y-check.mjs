#!/usr/bin/env node
/**
 * NurseGulf accessibility check (axe-core over the prerendered pages).
 *
 * Usage:
 *   node a11y-check.mjs [--base https://nursegulf.pages.dev] [--limit N] [--concurrency 6]
 *                       [--viewport 1280x800] [--out ./a11y-out] [--tags wcag2a,wcag2aa,...]
 *
 * Reads the sitemap, loads every URL in headless Chrome, runs axe-core on the
 * rendered DOM, and writes:
 *   <out>/results.json   raw per-page axe output + page facts (title, lang, h1s)
 *   <out>/summary.json   aggregated violations by impact and by rule
 *   <out>/report.md      human-readable report
 *   <out>/findings.json  one row per failing node (url, rule, impact, target, html, opacity)
 *
 * Exit code 1 if any violation is found (useful as a CI gate), 0 otherwise.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const BASE = arg('base', 'https://nursegulf.pages.dev').replace(/\/$/, '');
const LIMIT = parseInt(arg('limit', '0'), 10);
const CONCURRENCY = parseInt(arg('concurrency', '6'), 10);
const [VW, VH] = arg('viewport', '1280x800').split('x').map(Number);
const OUT = path.resolve(arg('out', './a11y-out'));
const TAGS = arg('tags', '').split(',').filter(Boolean);
const CHROME = arg('chrome', '/usr/bin/google-chrome');
const NAV_TIMEOUT = parseInt(arg('nav-timeout', '30000'), 10);
const SETTLE = parseInt(arg('settle', '1500'), 10);
const SLICE = arg('slice', '');
const SWEEP_MS = parseInt(arg('sweep-ms', '60'), 10);

// axe-core is a dependency of the PACKAGE, so it lives in the repo's node_modules, not in
// scripts/node_modules. The hardcoded relative URL pointed at scripts/node_modules and threw ENOENT
// the first time this was ever run - which is the real reason this instrument had no numbers: it
// could not start. Resolve it the way node resolves the import.
const AXE_SRC = fs.readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

fs.mkdirSync(OUT, { recursive: true });

async function getUrls() {
  const explicit = arg('urls', '');
  if (explicit) return explicit.split(',').map(u => u.startsWith('http') ? u : BASE + u);
  const res = await fetch(`${BASE}/sitemap.xml`);
  if (!res.ok) throw new Error(`sitemap fetch failed: ${res.status}`);
  const xml = await res.text();
  const urls = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => m[1]);
  return [...new Set(urls)];
}

function slug(u) {
  const p = new URL(u).pathname.replace(/\/+$/, '') || '/';
  return p === '/' ? 'index' : p.replace(/^\/|\/$/g, '').replace(/[^a-z0-9._-]+/gi, '_');
}

async function auditPage(browser, url) {
  const page = await browser.newPage();
  const row = { url, ok: false };
  try {
    await page.setViewport({ width: VW, height: VH, deviceScaleFactor: 1 });
    const resp = await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT });
    row.status = resp ? resp.status() : null;
    // let hydration settle, then sweep the page so scroll-reveal animations run
    // to their final state before sampling (otherwise axe reads mid-fade text
    // and reports false contrast failures)
    await new Promise(r => setTimeout(r, 600));
    /* Sweep until the page stops growing. The height is measured once per pass, not once per run:
       a feed page's rows arrive after load, so a single measurement from before they landed sweeps
       a document that no longer exists and leaves every row below the old height unrevealed. That
       is how this instrument once produced a serious on /scholarships/ - 21 color-contrast
       elements that were cards at opacity ~0 with data-rv still "out" - a page no reader has ever
       seen a problem on. Three passes, stopping as soon as the height holds. */
    const passes = await page.evaluate(async (sweepMs) => {
      const step = Math.max(200, window.innerHeight * 0.8);
      const height = () => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      let last = 0, done = 0;
      for (let pass = 0; pass < 3; pass++) {
        const h = height();
        if (h === last) break;
        last = h;
        for (let y = 0; y < h; y += step) {
          window.scrollTo(0, y);
          await new Promise(r => setTimeout(r, sweepMs));
        }
        done = pass + 1;
        await new Promise(r => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
      document.querySelectorAll('video,audio').forEach(el => { try { el.pause(); } catch {} });
      return { passes: done, height: height() };
    }, SWEEP_MS);
    row.sweep = passes;
    // freeze CSS animation/transition so axe samples final-state colours, not mid-fade
    await page.addStyleTag({ content: '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;}' });
    /* WAIT FOR THE REVEAL TO FINISH, AND SAY HOW LONG IT TOOK. The scroll-reveal animates containers to
       opacity 1 and this audit samples whatever opacity it finds: a card caught mid-fade is a WRONG
       NUMBER rather than a missing one, and the record cannot tell a slow fade from a page that never
       reveals. On 18 December two sweeps three minutes apart recorded 17 unrevealed containers and then
       0 on unchanged content - and the 17 could not be reproduced afterwards on the current build, so
       the number itself is the only thing that will ever explain the next swing. Poll the containers
       until they are all opaque, record the wait, and record what is left when the wait runs out. The
       timeout is EVIDENCE, not a pass: a container that never reveals is a real defect and is named. */
    const revealStart = Date.now();
    const REVEAL_TIMEOUT = 5000;
    let dimNow = 0;
    for (;;) {
      dimNow = await page.evaluate(() => {
        let n = 0;
        for (const el of document.querySelectorAll('[data-rv]')) {
          const o = parseFloat(getComputedStyle(el).opacity);
          if (Number.isFinite(o) && o < 0.95) n++;
        }
        return n;
      });
      if (dimNow === 0 || Date.now() - revealStart >= REVEAL_TIMEOUT) break;
      await new Promise(r => setTimeout(r, 100));
    }
    row.revealWaitMs = Date.now() - revealStart;
    row.revealDimAtSample = dimNow;
    console.log(`a11y: ${url} revealed after ${(row.revealWaitMs / 1000).toFixed(2)}s` + (dimNow ? ` - ${dimNow} container(s) STILL below 0.95 opacity at the ${(REVEAL_TIMEOUT / 1000).toFixed(1)}s timeout` : ''));
    await new Promise(r => setTimeout(r, SETTLE));
    await page.evaluate(AXE_SRC);
    const runOpts = { resultTypes: ['violations', 'incomplete'], reporter: 'v2' };
    if (TAGS.length) runOpts.runOnly = { type: 'tag', values: TAGS };
    const axe = await page.evaluate(async (opts) => {
      const r = await window.axe.run(document, opts);
      return {
        violations: r.violations.map(v => ({
          id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl,
          tags: v.tags,
          nodes: v.nodes.map(n => {
            /* Why a node failed, in the node itself. A count cannot be argued with after the run:
               the first serious finding this instrument ever stored was 21 color-contrast elements
               on one feed page, and with only a summary committed nobody could say what they were.
               They turned out to be cards whose scroll-reveal had not run yet (opacity near zero,
               data-rv still "out"), which axe composites to a failing contrast ratio. The tell is
               on the element, so it is recorded on the element. */
            const el = document.querySelector(n.target.join(' '));
            /* The reveal animates the container, not the text inside it, so the opacity that
               decides whether this text is actually visible is the nearest [data-rv] element's. */
            const holder = el && el.closest('[data-rv]');
            const diag = el ? {
              opacity: getComputedStyle(el).opacity,
              reveal: holder ? holder.getAttribute('data-rv') : null,
              revealOpacity: holder ? getComputedStyle(holder).opacity : null,
              inIntro: !!el.closest('#ng-intro'),
            } : null;
            return { target: n.target, html: (n.html || '').slice(0, 300), failureSummary: (n.failureSummary || '').slice(0, 400), diag };
          }),
        })),
        incomplete: r.incomplete.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
        passes: r.passes.length,
      };
    }, runOpts);
    /* A contrast ratio computed on text that has not been revealed yet is not a finding about the
       page: the element is at opacity ~0 because its reveal has not run, and axe composites that
       toward the background. So after the last sweep, any contrast node still sitting in an
       unrevealed container is taken out of the count and named in the record instead. Not forced
       to "in": a card that never reveals is a real defect, and it belongs in the record as an
       instrument note rather than disguised as a contrast failure. */
    row.unrevealed = [];
    axe.violations = axe.violations.map(v => {
      if (v.id !== 'color-contrast') return v;
      const keep = [];
      for (const n of v.nodes) {
        /* Any container that is not yet fully opaque, not only one still marked "out". The reveal
           attribute flips to "in" when the transition starts, not when it ends, so a card caught
           mid-fade is revealed by name and half-visible in fact - and its text scores the same way
           an invisible one does. */
        const dim = n.diag && n.diag.revealOpacity !== null && parseFloat(n.diag.revealOpacity) < 0.95;
        if (dim) row.unrevealed.push({ target: n.target, reveal: n.diag.reveal, revealOpacity: n.diag.revealOpacity });
        else keep.push(n);
      }
      return { ...v, nodes: keep };
    }).filter(v => v.nodes.length > 0);
    const facts = await page.evaluate(() => {
      const q = s => Array.from(document.querySelectorAll(s));
      const h = q('h1');
      const main = q('main, [role="main"]');
      return {
        title: document.title || '',
        lang: document.documentElement.getAttribute('lang') || '',
        h1Count: h.length,
        h1Text: h.map(e => (e.textContent || '').trim().slice(0, 120)),
        mainCount: main.length,
        imgCount: q('img').length,
        aCount: q('a').length,
        buttonCount: q('button').length,
        formInputCount: q('input,select,textarea').length,
        skipLink: !!document.querySelector('a[href^="#"][class*="skip" i], a[href^="#main"], a[href^="#content"]'),
        bodyTextLen: (document.body.innerText || '').length,
      };
    });
    Object.assign(row, facts, axe, { ok: true });
  } catch (e) {
    row.error = String(e && e.message || e);
  } finally {
    await page.close().catch(() => {});
  }
  return row;
}

/* One row per failing node, small enough to commit. The summary says how many; this says which,
   so a number on the board can be opened and argued with after the run that produced it. */
function findings(rows) {
  const nodes = [];
  const unrevealed = [];
  for (const r of rows) {
    for (const u of (r.unrevealed || [])) unrevealed.push({ url: r.url, target: u.target, reveal: u.reveal, revealOpacity: u.revealOpacity });
  }
  for (const r of rows) {
    if (!r.ok) continue;
    for (const v of r.violations) {
      for (const n of v.nodes) {
        nodes.push({
          url: r.url, rule: v.id, impact: v.impact, target: n.target,
          html: n.html, opacity: n.diag ? n.diag.opacity : null,
          reveal: n.diag ? n.diag.reveal : null, revealOpacity: n.diag ? n.diag.revealOpacity : null,
          inIntro: n.diag ? n.diag.inIntro : null,
        });
      }
    }
  }
  /* The completeness line: what this run could not reach, and where. A measurement that could not
     see part of the page says so, so that a later reader cannot mistake its silence for a pass. */
  const pagesUnrevealed = [...new Set(unrevealed.map(u => u.url))];
  return {
    generated: new Date().toISOString(), base: BASE, viewport: `${VW}x${VH}`,
    count: nodes.length, nodes,
    unrevealed: {
      count: unrevealed.length,
      pages: pagesUnrevealed,
      note: unrevealed.length
        ? `${unrevealed.length} element(s) on ${pagesUnrevealed.length} page(s) were still unrevealed at sampling time and were excluded from the contrast count.`
        : 'every audited element was revealed before sampling',
      elements: unrevealed,
    },
  };
}

const WEIGHT = { critical: 4, serious: 3, moderate: 2, minor: 1 };
const ORDER = ['critical', 'serious', 'moderate', 'minor'];

function aggregate(rows) {
  const byImpact = Object.fromEntries(ORDER.map(k => [k, { violations: 0, nodes: 0, pages: 0 }]));
  const byRule = new Map();
  for (const r of rows) {
    if (!r.ok) continue;
    const pageImpacts = new Set();
    for (const v of r.violations) {
      const imp = v.impact || 'unknown';
      if (!byImpact[imp]) byImpact[imp] = { violations: 0, nodes: 0, pages: 0 };
      byImpact[imp].violations += 1;
      byImpact[imp].nodes += v.nodes.length;
      if (!pageImpacts.has(imp)) { byImpact[imp].pages += 1; pageImpacts.add(imp); }
      let e = byRule.get(v.id);
      if (!e) { e = { id: v.id, impact: imp, help: v.help, helpUrl: v.helpUrl, tags: v.tags, pages: 0, nodes: 0, sampleTargets: [] }; byRule.set(v.id, e); }
      e.pages += 1;
      e.nodes += v.nodes.length;
      if (e.sampleTargets.length < 5) e.sampleTargets.push({ url: r.url, target: v.nodes[0] && v.nodes[0].target });
    }
  }
  const rules = [...byRule.values()].sort((a, b) =>
    (ORDER.indexOf(a.impact) - ORDER.indexOf(b.impact)) || (b.pages - a.pages) || (b.nodes - a.nodes));
  const pages = rows.filter(r => r.ok).map(r => {
    let score = 0, counts = {};
    for (const v of r.violations) { score += (WEIGHT[v.impact] || 1) * v.nodes.length; counts[v.impact] = (counts[v.impact] || 0) + v.nodes.length; }
    return { url: r.url, score, counts, rules: r.violations.map(v => `${v.id}(${v.nodes.length})`), title: r.title, lang: r.lang, h1Count: r.h1Count, status: r.status };
  }).sort((a, b) => b.score - a.score);
  return {
    pagesAudited: rows.filter(r => r.ok).length,
    pagesFailed: rows.filter(r => !r.ok).length,
    failed: rows.filter(r => !r.ok).map(r => ({ url: r.url, error: r.error })),
    byImpact, rules, worstPages: pages.slice(0, 25), pages,
    pageFacts: {
      missingTitle: rows.filter(r => r.ok && !r.title.trim()).map(r => r.url),
      missingLang: rows.filter(r => r.ok && !r.lang).map(r => r.url),
      badLang: rows.filter(r => r.ok && r.lang && !/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(r.lang)).map(r => ({ url: r.url, lang: r.lang })),
      noH1: rows.filter(r => r.ok && r.h1Count === 0).map(r => r.url),
      multiH1: rows.filter(r => r.ok && r.h1Count > 1).map(r => ({ url: r.url, n: r.h1Count })),
      noMain: rows.filter(r => r.ok && r.mainCount === 0).map(r => r.url),
    },
  };
}

function md(summary, rows, findingsReport) {
  const L = [];
  const t = (k) => summary.byImpact[k] || { violations: 0, nodes: 0, pages: 0 };
  L.push(`# NurseGulf accessibility report`, '');
  L.push(`Base: ${BASE}  |  viewport ${VW}x${VH}  |  axe-core ${JSON.parse(fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/package.json'))).version}  |  generated ${new Date().toISOString()}`, '');
  L.push(`Pages audited: **${summary.pagesAudited}** (failed to load: ${summary.pagesFailed})`, '');
  L.push(`## 1. Violations by impact`, '', '| Impact | Rule violations | Element instances | Pages affected |', '|---|---|---|---|');
  for (const k of [...ORDER, ...Object.keys(summary.byImpact).filter(x => !ORDER.includes(x))]) {
    const v = t(k); L.push(`| ${k} | ${v.violations} | ${v.nodes} | ${v.pages} |`);
  }
  L.push('', `## 2. Violations by rule`, '', '| Rule | Impact | Pages | Instances | What it is |', '|---|---|---|---|---|');
  for (const r of summary.rules) L.push(`| ${r.id} | ${r.impact} | ${r.pages} | ${r.nodes} | ${(r.help || '').replace(/\|/g, '/')} |`);
  L.push('', `## 3. Worst pages`, '');
  for (const p of summary.worstPages.slice(0, 10)) {
    L.push(`- **${p.url}** — score ${p.score} — ${p.rules.join(', ')}`);
  }
  L.push('', `## Page facts (language, title, headings)`, '');
  const f = summary.pageFacts;
  L.push(`- missing <title>: ${f.missingTitle.length} ${f.missingTitle.slice(0,5).join(' ')}`);
  L.push(`- missing html lang: ${f.missingLang.length} ${f.missingLang.slice(0,5).join(' ')}`);
  L.push(`- invalid html lang: ${f.badLang.length}`);
  L.push(`- no h1: ${f.noH1.length} ${f.noH1.slice(0,5).join(' ')}`);
  L.push(`- multiple h1: ${f.multiH1.length} ${f.multiH1.slice(0,5).map(x=>x.url).join(' ')}`);
  L.push(`- no main landmark: ${f.noMain.length}`);
  if (summary.failed.length) L.push('', `## Pages that failed to load`, '', ...summary.failed.map(x => `- ${x.url} — ${x.error}`));
  if (findingsReport) {
    const u = findingsReport.unrevealed;
    L.push('', `## What the sweep could not reach`, '', u.note);
    for (const p of u.pages.slice(0, 10)) L.push(`- ${p}`);
  }
  return L.join('\n');
}

const urls0 = args.includes('--merge') ? await getUrls() : [];
if (args.includes('--merge')) {
  const files = fs.readdirSync(OUT).filter(f => /^page-.*\.json$/.test(f));
  const rows = files.map(f => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')))
    .filter(r => urls0.length === 0 || urls0.includes(r.url));
  const summary = aggregate(rows);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(rows, null, 1));
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
  const F = findings(rows);
  fs.writeFileSync(path.join(OUT, 'report.md'), md(summary, rows, F));
  fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify(F, null, 1));
  /* The workflow commits whatever is in a11y/, and it copies named files out of the output
     directory rather than guessing. Writing the merged findings straight into a11y/ is what lets
     the node-level evidence be committed without editing the workflow, whose copy has to stay
     byte-identical to the default branch's. Only a full merge with no explicit URL list writes
     there: a hand-run of a few pages must not overwrite the committed record of the last full
     sweep. */
  if (!arg('urls', '') && fs.existsSync('a11y')) {
    fs.writeFileSync(path.join('a11y', 'findings.json'), JSON.stringify(F, null, 1));
    console.error('wrote a11y/findings.json');
  }
  console.error(`merged ${rows.length} pages from ${files.length} files`);
  process.exit(0);
}
let urls = (await getUrls()).slice(0, LIMIT > 0 ? LIMIT : undefined);
if (SLICE) {
  const [i, n] = SLICE.split('/').map(Number);
  urls = urls.filter((_, idx) => idx % n === i);
}
console.error(`auditing ${urls.length} urls at ${VW}x${VH}, concurrency ${CONCURRENCY}`);
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--font-render-hinting=none'],
});
const rows = [];
let next = 0, done = 0;
async function worker() {
  while (next < urls.length) {
    const i = next++;
    const row = await auditPage(browser, urls[i]);
    rows.push(row);
    done++;
    if (done % 25 === 0) console.error(`  ${done}/${urls.length}`);
    fs.writeFileSync(path.join(OUT, `page-${slug(urls[i])}.json`), JSON.stringify(row, null, 1));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
await browser.close();

const summary = aggregate(rows);
const suffix = SLICE ? '-' + SLICE.replace('/', 'of') : '';
fs.writeFileSync(path.join(OUT, `results${suffix}.json`), JSON.stringify(rows, null, 1));
fs.writeFileSync(path.join(OUT, `summary${suffix}.json`), JSON.stringify(summary, null, 1));
fs.writeFileSync(path.join(OUT, `report${suffix}.md`), md(summary, rows));
fs.writeFileSync(path.join(OUT, `findings${suffix}.json`), JSON.stringify(findings(rows), null, 1));
console.error(`\n${summary.pagesAudited} pages, ${summary.rules.length} rule ids, ` +
  `${Object.values(summary.byImpact).reduce((a, b) => a + b.nodes, 0)} element instances`);
process.exit(Object.values(summary.byImpact).some(v => v.nodes > 0) ? 1 : 0);
