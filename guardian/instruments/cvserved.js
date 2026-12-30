// cvserved.js - run the pinned CV cases through the SERVED page on each host, in the page's own
// textarea, and read back what the page says. Not a bundle check: the evaluator that runs is the
// one the reader's browser runs.
const { open } = require('/workspace/ng/inst/cdp.js');
const fs = require('fs');
const HOSTS = [['pages.dev','https://nursegulf.pages.dev'],['github.io','https://apdullah111.github.io/nursegulf']];
const CASES = [['00-base','/tmp/abw/tests/cv-cases/cases/00-base.txt'],['fn30-cert-undated','/tmp/abw/tests/cv-cases/cases/fn30-cert-undated.txt']];
(async () => {
  for (const [name, base] of HOSTS) {
    const page = await open({ profile: '/tmp/ng/cvserved-' + Date.now(), w: 390, h: 844, dpr: 2, port: 9600 });
    await page.send('Network.enable', {});
    await page.nav(base + '/cv/', 45000);
    await new Promise((r) => setTimeout(r, 2000));
    const entry = await page.ev(`(function(){var s=[].slice.call(document.querySelectorAll('script[src]')).map(function(x){return x.src}).filter(function(u){return /assets\\/index-[\\w-]+\\.js$/.test(u)});return s[0]||'(none)';})()`);
    for (const [cname, cpath] of CASES) {
      const text = fs.readFileSync(cpath, 'utf8');
      const set = await page.ev(`(function(){
        var ta=document.querySelector('textarea'); if(!ta) return 'NO-TEXTAREA';
        var setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
        setter.call(ta, ${JSON.stringify(text)});
        ta.dispatchEvent(new Event('input',{bubbles:true}));
        var b=document.querySelector('button.cv-run'); if(!b) return 'NO-RUN-BUTTON';
        b.click(); return 'clicked';
      })()`);
      await new Promise((r) => setTimeout(r, 1500));
      const body = await page.ev(`(function(){var m=document.querySelector('main')||document.body;return m.innerText.replace(/\\n{2,}/g,'\\n').slice(0,4000);})()`);
      fs.writeFileSync('/tmp/cv-' + name + '-' + cname + '.txt', body);
      console.log('== ' + name + ' ' + cname + ' entry=' + entry.replace(base, '') + ' set=' + set + ' chars=' + body.length);
    }
    await page.close();
  }
})().catch((e) => { console.error('failed:', e.message); process.exit(1); });
