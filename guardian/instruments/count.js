const { open } = require('./cdp');
const url = process.argv[2];
(async () => {
  const page = await open({ profile: '/tmp/ng/count-' + Date.now(), w: 390, h: 844, dpr: 2, port: 9590 });
  await page.send('Network.enable', {});
  await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.nav(url, 45000);
  await new Promise((r) => setTimeout(r, 2500));
  const out = await page.ev(`(function(){
    var all=document.getElementsByTagName('*').length;
    var svg=document.getElementsByTagName('svg').length;
    var path=document.getElementsByTagName('path').length;
    var main=document.querySelector('main');
    var rows=[];
    if(main){ for(var i=0;i<main.children.length;i++){ var c=main.children[i]; rows.push({tag:c.tagName.toLowerCase(), cls:(c.className||'').toString().slice(0,40), n:c.getElementsByTagName('*').length+1, svg:c.getElementsByTagName('svg').length}); } }
    var shell=0; ['header','nav','.tabbar','footer'].forEach(function(s){ var e=document.querySelector(s); if(e) shell+=e.getElementsByTagName('*').length+1; });
    return JSON.stringify({all:all, svg:svg, path:path, shell:shell, mainChildren:main?main.children.length:0, rows:rows});
  })()`);
  console.log(out);
  await page.close();
})().catch((e) => { console.error('count failed:', e.message); process.exit(1); });
