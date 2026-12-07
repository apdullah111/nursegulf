import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=5041;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
await pg.evaluateOnNewDocument(()=>{
  window.__calls={};
  const wrap=(proto)=>{ if(!proto) return;
    ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'].forEach(fn=>{
      const orig=proto[fn]; if(!orig) return;
      proto[fn]=function(...a){ const c=this.canvas; const k=(c && (c.className||c.id))||'canvas'; window.__calls[k]=(window.__calls[k]||0)+1; return orig.apply(this,a); };
    });
  };
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);
});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'});
const snap=async()=>await pg.evaluate(()=>({...window.__calls}));
const t1=await (async()=>{await new Promise(r=>setTimeout(r,3000)); return snap();})();
await new Promise(r=>setTimeout(r,8000));
const t2=await snap();
await new Promise(r=>setTimeout(r,1000));
const t3=await snap();
const diff=(a,b)=>Object.fromEntries(Object.keys({...a,...b}).map(k=>[k,(b[k]||0)-(a[k]||0)]));
console.log(JSON.stringify({after3s:t1,after11s:t2,lateOneSecond:diff(t2,t3)}));
await b.close(); srv.close();
