#!/usr/bin/env node
// nojs.js - what a crawler sees when it does not run JavaScript.
//
// WHY THIS EXISTS: the site is client-rendered, so the served HTML and the rendered page can say
// very different amounts. A page that renders 2,000 characters for a visitor but serves 1,200 to a
// crawler is a real crawlability gap, and it is invisible from a browser.
//
// WHAT IT PROVES: for each route, the characters of visible text in the served HTML with script,
// style, comment and tag markup removed.
//
// DOES NOT COVER: whether the page renders correctly, what the rendered page says (that is
// measure.js), or whether a search engine will index the content. Byte counts are a different
// quantity from these character counts and are never subtracted from them.
//
// USAGE: node nojs.js [base] [route ...]
//   default routes: /exam/ /sim/ /learn/adult/ /interview/

const BASE = (process.argv[2] || 'https://nursegulf.pages.dev').replace(/\/$/, '');
const ROUTES = process.argv.length > 3 ? process.argv.slice(3) : ['/exam/', '/sim/', '/learn/adult/', '/interview/'];

function visibleText(html) {
  let s = html;
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<script\b[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style\b[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
  return s.replace(/\s+/g, ' ').trim();
}

(async () => {
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
  console.log(`served visible text, no JavaScript   ${BASE}   read ${stamp}`);
  for (const route of ROUTES) {
    try {
      const r = await fetch(`${BASE}${route}?cb=${Date.now()}`, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/157' } });
      const html = await r.text();
      const text = visibleText(html);
      console.log(`${route.padEnd(16)} http ${r.status}  served visible chars ${text.length}  bytes ${html.length}`);
      if (process.env.SHOW_TEXT && text.length < 400) console.log(`   text: ${text.slice(0, 300)}`);
    } catch (e) {
      console.log(`${route.padEnd(16)} FAIL ${e.message}`);
    }
  }
  console.log('DOES NOT COVER: rendering, correctness of copy, or what a crawler will index. Character counts only, never subtracted from byte counts.');
})();
