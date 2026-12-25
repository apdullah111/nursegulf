#!/usr/bin/env node
// textcheck.js - classify every tile on /interview/ by the image path in its frame.
//
// WHY THIS EXISTS: a qualifying logo is rendered inside the same photo frame as a photograph, so a
// count of "photo" tiles that does not read the image path counts marks as photographs. This
// classifies by path, not by class name and not by the presence of an <img>.
//
// WHAT IT PROVES: how many tiles carry a photograph (photos/*.webp), how many carry a mark
// (logos/*), how many carry no image at all, and how many images failed to load, on the served
// build, at 390x844 DPR2, cold.
//
// DOES NOT COVER: whether a photograph is suitable. It says nothing about faces, number plates,
// children, whether the hospital is what the picture is about, or whether a ledger row exists for a
// photograph. Those are read from the pixels and the ledger, not from here. A zero here is not a
// clean photo wall.
//
// USAGE: node textcheck.js [base]   (default https://nursegulf.pages.dev)

const { open, sleep } = require('./cdp');

const BASE = (process.argv[2] || 'https://nursegulf.pages.dev').replace(/\/$/, '');

function classify(src) {
  if (!src) return 'none';
  const s = src.split('?')[0].toLowerCase();
  if (s.includes('/photos/') || s.endsWith('.webp')) return 'photograph';
  if (s.includes('/logos/') || /\.(png|svg|jpe?g|gif)$/.test(s)) return 'mark';
  return 'other';
}

(async () => {
  const page = await open({ profile: '/tmp/ng/prof-textcheck' });
  try {
    const url = `${BASE}/interview/?cb=${Date.now()}`;
    await page.splash(url, 9000);

    // bring lazy images in: bottom, then top, then let them settle
    await page.ev('window.scrollTo(0, document.body.scrollHeight)');
    await sleep(1200);
    await page.ev('window.scrollTo(0, 0)');
    await sleep(1200);

    const entry = await page.ev('(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||"").split("/").pop()})()');
    const rows = JSON.parse(await page.ev(`JSON.stringify([...document.querySelectorAll('.ph-tile')].map(function(e){
      const img = e.querySelector('img');
      const frame = e.querySelector('.ph-shot') || e;
      return {
        src: img ? (img.getAttribute('src') || img.currentSrc || '') : '',
        alt: img ? (img.getAttribute('alt') || '') : '',
        w: img ? img.naturalWidth : 0,
        text: (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
        frameCls: frame.className
      };
    }))`));

    const byClass = { photograph: [], mark: [], other: [], none: [] };
    let broken = 0;
    for (const t of rows) {
      byClass[classify(t.src)].push(t);
      if (t.src && t.w === 0) broken++;
    }

    const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
    console.log(`entry ${entry}  read ${stamp}  ${BASE}/interview/  390x844 DPR2 cold`);
    console.log(`tiles ${rows.length}  photographs ${byClass.photograph.length}  marks ${byClass.mark.length}  other ${byClass.other.length}  no image ${byClass.none.length}  images broken ${broken}`);
    if (byClass.mark.length) {
      console.log('MARKS IN A PHOTO FRAME (a mark shot, not a photograph):');
      for (const t of byClass.mark) console.log(`  ${t.src}  :: ${t.text}`);
    }
    if (byClass.none.length) {
      console.log('TILES WITH NO IMAGE:');
      for (const t of byClass.none) console.log(`  ${t.text}  (frame ${t.frameCls})`);
    }
    if (byClass.other.length) {
      console.log('IMAGES THAT ARE NEITHER photos/ NOR logos/:');
      for (const t of byClass.other) console.log(`  ${t.src}  :: ${t.text}`);
    }
  } finally {
    await page.close();
  }
  console.log('DOES NOT COVER: whether a photograph is suitable (faces, plates, children, subject), copy, or ledger rows. Read those from the pixels and the ledger.');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
