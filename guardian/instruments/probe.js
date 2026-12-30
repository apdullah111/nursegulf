// probe.js - how much a forced style+layout costs on a settled route, measured, at the board profile.
// Two operations, each timed in the page: (A) the nav-height write+read that App.tsx:314 performs on
// mount, (B) the reveal scan's read/write-per-node loop, and (C) the same scan with all reads done
// before any write. Same document, same throttle, so the three numbers are comparable to each other.
const { open } = require('./cdp');
const url = process.argv[2];
const REVEAL = ['.ui-head','.ui-sec','.ui-card','.ui-group','.ui-empty','.books-card','.iv-card','.ph-wall-item','.ph-tile','.doc-card','.job','.sch-card','.stats > *','.score-hero','.ring-block'].join(',');
(async () => {
  const page = await open({ profile: '/tmp/ng/probe-' + Date.now(), w: 390, h: 844, dpr: 2, port: 9580 });
  await page.send('Network.enable', {});
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 0.75 * 1024 * 1024 / 8 });
  await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.nav(url, 45000);
  await new Promise((r) => setTimeout(r, 2500));
  const out = JSON.parse(await page.ev(`(function(){
    var REVEAL=${JSON.stringify(REVEAL)};
    var res={nodes:document.querySelectorAll(REVEAL).length, all:document.getElementsByTagName('*').length};
    // A: what App.tsx:314 does on mount - write the custom property, then read the bar's height.
    var t0=performance.now();
    document.documentElement.style.setProperty('--nav-h','71px');
    var h=document.querySelector('.tabbar'); h = h?h.getBoundingClientRect().height:0;
    var t1=performance.now();
    res.navWriteRead=Math.round(t1-t0);
    // B: the reveal scan as written - one rect read and one attribute write per node, interleaved.
    var t2=performance.now(), n=0;
    document.querySelectorAll(REVEAL).forEach(function(el){ if(n++>400)return; var top=el.getBoundingClientRect().top; el.setAttribute('data-probe', top<0?'a':'b'); });
    var t3=performance.now();
    res.scanInterleaved=Math.round(t3-t2); res.scanNodes=n;
    // C: the same scan with every read taken before any write.
    var t4=performance.now(), tops=[];
    var list=document.querySelectorAll(REVEAL);
    for(var i=0;i<list.length&&i<400;i++) tops.push(list[i].getBoundingClientRect().top);
    for(var j=0;j<list.length&&j<400;j++) list[j].setAttribute('data-probe', tops[j]<0?'a':'b');
    var t5=performance.now();
    res.scanBatched=Math.round(t5-t4);
    // D: one clean rect read with nothing dirty - the floor for a single read.
    var t6=performance.now(); document.querySelector('.tabbar').getBoundingClientRect().height; var t7=performance.now();
    res.cleanRead=Math.round(t7-t6);
    return JSON.stringify(res);
  })()`));
  console.log(JSON.stringify(out, null, 1));
  await page.close();
})().catch((e) => { console.error('probe failed:', e.message); process.exit(1); });
