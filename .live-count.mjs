import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};

const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto(`https://apdullah111.github.io/nursegulf/`,{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2500));
console.log('HOME', JSON.stringify(await pg.evaluate(()=>({label:document.querySelector('.hs-label')?.textContent,num:document.querySelector('.hs-num span')?.textContent,cap:document.querySelector('.hs-cap')?.textContent}))));
await pg.goto(`https://apdullah111.github.io/nursegulf/practice/`,{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2500));
console.log('PRACTICE', JSON.stringify(await pg.evaluate(()=>({note:document.querySelector('.practice-bar .note')?.textContent,sect:document.querySelector('.practice-bar select')?.value}))));
await pg.goto(`https://apdullah111.github.io/nursegulf/mock/`,{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2000));
console.log('MOCK', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('.sub')).map(e=>e.textContent).filter(t=>/bank holds/.test(t)))));
