import http from 'http'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const root=path.resolve(process.env.ROOT||'/tmp/live');
const types={'.html':'text/html; charset=utf-8','.json':'application/json','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.png':'image/png','.xml':'application/xml','.txt':'text/plain'};
http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]);
  if(!p.startsWith('/nursegulf/')){res.writeHead(404);return res.end('nope');}
  let rel=p.slice('/nursegulf/'.length), f=path.join(root,rel);
  /* The suites test the exam shells, not the account gate. With NO_GATE=1 the two gate scripts
     are served empty, so a click reaches the page as it did before the gate was armed for every
     visitor. The app guards window.NurseGulfAuth, so it runs without them. */
  if(process.env.NO_GATE && /(^|\/)auth\/(ng-auth|ng-redeem)\.js$/.test(rel)){
    res.writeHead(200,{'content-type':'text/javascript'});return res.end(';');
  }
  if(rel===''||rel.endsWith('/')){for(const d of ['index.html','index.json']){const c=path.join(f,d);if(fs.existsSync(c)){f=c;break;}}}
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ // GitHub Pages: the app shell, served as 404.html
    res.writeHead(404,{'content-type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(root,'404.html')));}
  res.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');
  const body=fs.readFileSync(f);
  // GitHub Pages compresses text; without this the measurement is three times too pessimistic
  if(/\.(js|css|html|json|svg|xml)$/.test(f) && String(req.headers['accept-encoding']||'').includes('gzip')){
    const gz=zlib.gzipSync(body);
    res.setHeader('content-encoding','gzip'); res.setHeader('vary','accept-encoding');
    return res.end(gz);
  }
  res.end(body);
}).listen(4180,()=>console.log('serving',root));
