import{r as M,j as ge}from"./react-vendor-BriE5KIz.js";const oe="ng-bg-style",pe=`
[data-ng-bg]{
  position:fixed; inset:0; z-index:0; pointer-events:none;
  background:transparent; overflow:hidden; contain:strict;
}
[data-ng-bg] canvas{
  position:absolute; left:50%; top:50%;
  width:112%; height:112%;
  transform:translate(-50%,-50%);
  display:block;
  will-change:transform;
  backface-visibility:hidden;
  opacity:0;
  transition:opacity .55s ease;
}
[data-ng-bg].ng-bg-live canvas{ opacity:1; }
[data-ng-bg].ng-bg-paused.ng-bg-drift canvas{ animation-play-state:paused; }
[data-ng-bg].ng-bg-drift canvas{
  animation:ng-bg-drift 150s ease-in-out infinite alternate;
}
@keyframes ng-bg-drift{
  from{ transform:translate(-50%,-50%) translate3d(-2.1%,1.6%,0) scale(1.03); }
  to  { transform:translate(-50%,-50%) translate3d(2.1%,-1.6%,0) scale(1.10); }
}
[data-ng-bg].ng-bg-fallback{
  background:
    radial-gradient(120% 90% at 22% 88%, rgba(29,120,112,.28), rgba(8,30,30,.10) 45%, transparent 72%),
    radial-gradient(90% 70% at 82% 8%, rgba(24,86,96,.22), transparent 70%),
    #050d0e;
}
@media (prefers-reduced-motion: reduce){
  [data-ng-bg].ng-bg-drift canvas{ animation:none; }
  [data-ng-bg] canvas{ transition:none; }
}
`,re=`
void main(){
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`,ve=`attribute vec2 aPos;
varying vec2 vUv;
`+re,be=`#version 300 es
in vec2 aPos;
out vec2 vUv;
`+re,ie=`
uniform vec2  uRes;
uniform float uTime;
uniform float uIntro;
uniform float uMobile;
uniform float uLite;
uniform float uCalm;
uniform float uDensity;
uniform float uSpeed;
uniform float uThick;
uniform float uCeil;
uniform vec2  uSeed;
uniform vec3  uBase;
uniform vec3  uKeyCol;
uniform vec3  uNearCol;
uniform vec3  uMidCol;
uniform vec3  uFarCol;

float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p){
  return 0.66 * vnoise(p) + 0.34 * vnoise(p * 2.07 + 7.3);
}

float fbm3(vec2 p){
  float v = 0.0;
  float a = 0.58;
  for (int i = 0; i < 3; i++){
    v += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

void main(){
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime * uSpeed;
  float intro = uIntro;

  /* ---------------- 1. the place ---------------- */
  /* one key light, upper left, with a soft pool and a slow breath: this is what makes the page
     read as lit rather than filled */
  vec2 lp = (uv - vec2(0.14, 1.02)) * vec2(aspect, 1.0);
  float lamp = exp(-dot(lp, lp) * 0.62);
  lamp *= 0.93 + 0.07 * sin(t * 0.085);
  /* a broad rake across the whole frame: the light does not stop at the pool, it falls away to
     the lower right, which is what makes the frame read as one lit surface */
  float fall = 0.42 + 0.58 * smoothstep(1.25, -0.20, uv.x * 0.70 - uv.y * 0.60);
  float key = lamp * 0.50 + fall * 0.72;

  vec2 q1 = p * 0.82 + vec2(t * 0.0062, -t * 0.0044) + uSeed;
  float vol = fbm2(q1);

  vec3 col = uBase * (0.46 + 0.80 * vol) * (0.62 + 0.62 * key);
  col += uKeyCol * 0.032 * key * (0.26 + vol);
  /* a cool bounce low right so the far side of the frame is lit rather than dead */
  vec2 bp = (uv - vec2(0.88, 0.00)) * vec2(aspect, 1.0);
  col += vec3(0.045, 0.085, 0.120) * exp(-dot(bp, bp) * 1.9) * 0.55;

  /* ---------------- 2. the tissue ---------------- */
  /* the warp that bends the fibres doubles as a height field. Its screen-space gradient is the
     surface normal, so a broad specular sweeps across the sheet as the volume drifts. */
  float w1;
  vec2 q2 = p * 1.10 + vec2(0.0, t * 0.016) + uSeed * 1.7;
  if (uLite > 0.5) w1 = fbm2(q2); else w1 = fbm3(q2);
  float w2 = vnoise(p * 2.45 - vec2(t * 0.011, 5.2));

  #ifdef NG_DERIV
    float hgt = vol * 0.85 + (w1 - 0.48) * 1.35;
    vec2 g = vec2(dFdx(hgt), dFdy(hgt)) * uRes;
    vec3 nrm = normalize(vec3(-g * 0.34, 1.0));
    vec3 Ld = normalize(vec3(-0.42, 0.52, 0.74));
    float diff = max(0.0, dot(nrm, Ld));
    float sh = max(0.0, dot(nrm, normalize(Ld + vec3(0.0, 0.0, 1.0))));
    float sh2 = sh * sh;
    float sh4 = sh2 * sh2;
    float sh8 = sh4 * sh4;
    float sh16 = sh8 * sh8;
    float tspec = sh16 * sh8 * sh2;
    /* the folds themselves: a lit crest and an occluded valley, broad enough to read as material
       rather than as texture */
    float fold = smoothstep(0.34, 0.92, hgt);
    col += uKeyCol * (diff * 0.052 + tspec * 0.072 + fold * 0.046) * (0.40 + 0.60 * key);
  #endif

  /* ---------------- 3. the fibres ---------------- */
  /* the accepted hero grammar: an axis 25 degrees off vertical, two-scale warp so bundles bend
     and converge, three depth layers seeded by the bundle's own hash */
  vec2 dir = vec2(0.4226, 0.9063);
  vec2 perp = vec2(0.9063, -0.4226);
  vec2 q = p + perp * (t * 0.0135);

  float bend = (w1 - 0.5) * 2.55 + (w2 - 0.5) * 0.85;
  float s = dot(q, dir) * uDensity + bend * 1.75;
  float id = floor(s);
  float f = fract(s) - 0.5;

  float h = hash21(vec2(id, 3.7));
  float near = step(h, 0.24);
  float far = step(0.62, h);
  float mid = 1.0 - near - far;

  float tvar = hash21(vec2(id, 9.1));
  float thick = near * mix(0.058, 0.148, tvar) + mid * mix(0.036, 0.088, tvar) + far * mix(0.018, 0.046, tvar);
  thick *= uThick * mix(0.74, 1.0, intro);

  float d = abs(f) / max(0.001, thick);
  /* a soft-shouldered core with a wide halo: a bundle lit from one side has a diffuse falloff,
     not a wire edge */
  float core = 1.0 - smoothstep(0.02, 1.25, d);
  float halo = (1.0 - smoothstep(0.0, 2.8, d)) * 0.22;

  /* one raking direction, upper left: a lit flank and the shadow that gives the bundle a side */
  float flank = clamp(-f / max(0.001, thick), -1.0, 1.0);
  float shade = mix(0.07, 1.0, smoothstep(-1.0, 0.30, flank));
  float sp = max(0.0, 1.0 - abs(flank + 0.55));
  float sp2 = sp * sp;
  float sp4 = sp2 * sp2;
  float spec = sp4 * sp * mix(0.10, 0.46, near);

  /* the gap between bundles is occluded by the ones on either side: the depth the flat hero pass
     did not have */
  float gap = smoothstep(0.80, 1.55, d);
  float ao = mix(1.0, 0.40, gap);

  /* each bundle fades along its own length, so the field never reads as lines ruled edge to
     edge: a filament is bright where it catches the light and gone where it does not */
  float lenf = 0.18 + 0.82 * vnoise(vec2(s * 0.085, hash21(vec2(id, 7.7)) * 17.0) + vec2(t * 0.012, 0.0));
  lenf = lenf * lenf;

  float c2 = core * core;
  float sheen = c2 * core * lenf * mix(0.14, 0.40, near);

  float layerLum = near * 1.0 + mid * 0.62 + far * 0.32;
  float lum = (core * (shade + spec) * 0.85 + halo * 0.5) * layerLum * ao * lenf;
  lum += sheen * layerLum;

  vec3 fcol = uNearCol * near + uMidCol * mid + uFarCol * far;
  col += fcol * lum * (0.55 + 0.85 * key);

  /* connective tissue: a sparse cross weave that only shows between the main bundles, so the
     field reads as one material rather than a set of parallel lines */
  if (uLite < 0.5) {
    vec2 dir2 = vec2(-0.8910, 0.4540);
    float s2 = dot(q, dir2) * (uDensity * 0.52) + bend * 1.05;
    float f2 = fract(s2) - 0.5;
    float id2 = floor(s2);
    float thick2 = mix(0.020, 0.042, hash21(vec2(id2, 21.7)));
    float core2 = 1.0 - smoothstep(0.15, 1.0, abs(f2) / thick2);
    float gate = smoothstep(0.55, 0.95, hash21(vec2(id2, 13.1)));
    float weave = core2 * gate * smoothstep(0.35, 1.1, d) * mix(0.10, 0.26, hash21(vec2(id2, 31.3)));
    col += uMidCol * weave * (0.55 + 0.7 * lamp);
  }

  /* ---------------- framing: mask, vignette, dither ---------------- */
  float mask = 1.0;
  if (uMobile > 0.5) {
    /* on a phone the field lives around the content and never in it */
    float around = max(smoothstep(0.58, 0.76, uv.y), 1.0 - smoothstep(0.10, 0.24, uv.y));
    mask = mix(0.18, 1.0, around) * 1.30;
  } else if (uCalm > 0.5) {
    /* a content page: the reading column is a shadow, the margins are where the field lives */
    float incol = 1.0 - smoothstep(0.14, 0.52, abs(uv.x - 0.5));
    mask = mix(0.34, 1.0, 1.0 - incol) * 1.05;
    mask *= mix(0.70, 1.0, smoothstep(0.0, 0.34, uv.y));
  } else {
    /* the copy owns the left half, so the field lifts to the right and never sits at full
       strength behind the headline */
    mask = mix(0.20, 1.0, smoothstep(0.14, 0.62, uv.x)) * 1.05;
  }
  mask *= smoothstep(0.0, 0.10, uv.y) * (1.0 - smoothstep(0.92, 1.0, uv.y));

  float vig = smoothstep(1.28, 0.22, length((uv - 0.5) * vec2(aspect * 0.82, 1.0)));
  mask *= mix(0.72, 1.0, vig);

  col *= mask * intro;

  /* text safety: the field is a background and never a light source. Anything above the ceiling
     is pulled down with its hue kept, so a lit filament can still read as bright without ever
     out-brightening a word set on top of it. */
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  if (luma > uCeil) col *= uCeil / luma;

  /* filmic rolloff keeps a lit flank from clipping to white */
  col = col / (1.0 + max(col, vec3(0.0)) * 0.55);

  /* sub-LSB dither: kills banding in the deep gradient without reading as grain */
  col += (hash21(uv * uRes) - 0.5) * 0.0032;

  OUT_COLOR = vec4(max(col, 0.0), 1.0);
}
`,D={hero:{density:12,calm:0,thick:1,ceil:.3,palette:{base:[.02,.058,.058],key:[.16,.52,.5],near:[.14,.64,.6],mid:[.1,.46,.5],far:[.06,.24,.4]}},section:{density:10,calm:1,thick:1.05,ceil:.21,palette:{base:[.019,.052,.053],key:[.14,.44,.44],near:[.12,.56,.54],mid:[.09,.4,.44],far:[.05,.22,.36]}},sectionDeep:{density:10.5,calm:1,thick:1.05,ceil:.24,palette:{base:[.019,.052,.053],key:[.14,.44,.44],near:[.12,.56,.54],mid:[.09,.4,.44],far:[.05,.22,.36]}}};function ye(d){const a=d.replace("#",""),h=parseInt(a.length===3?a.split("").map(m=>m+m).join(""):a,16);return[(h>>16&255)/255,(h>>8&255)/255,(h&255)/255]}function we(){if(document.getElementById(oe))return;const d=document.createElement("style");d.id=oe,d.textContent=pe,document.head.appendChild(d)}const y={created:0,destroyed:0};function xe(d,a={}){const h=D[a.variant]?a.variant:"section",m=D[h],n={density:a.density??m.density,speed:a.speed??1,calm:a.calm??m.calm,thick:a.thick??m.thick,ceil:a.ceil??m.ceil,seed:a.seed??0,settleAfter:a.settleAfter??6.4,drift:a.drift!==!1,adapt:a.adapt!==!1,minScale:a.minScale??.34,respectReducedMotion:a.respectReducedMotion!==!1,internalScale:{desktop:.45,mobile:.4,...a.internalScale||{}},dprCap:{desktop:1.5,mobile:2,...a.dprCap||{}},palette:{...m.palette,...a.palette||{}},onReady:a.onReady||null,onStats:a.onStats||null};we();const i=d,t={mounted:!0,ready:!1,variant:h,frames:0,draws:0,settled:!1,running:!1,reduced:!1,internalW:0,internalH:0,dpr:0,time:0,renderer:"",contextLost:!1,fallback:!1};if(!i)return t.fallback=!0,F(null,t,n,null,null);i.classList.add("ng-bg"),i.hasAttribute("data-ng-bg")||i.setAttribute("data-ng-bg",h);const p=document.getElementById("ng-poster");let z=!1;const H=()=>{z||(z=!0,i.classList.add("ng-bg-live"),i.setAttribute("data-ng-bg-live",String(Math.round(performance.now()))),p&&(p.classList.add("ng-poster-out"),window.setTimeout(()=>{p.parentNode&&p.parentNode.removeChild(p)},800)))},c=document.createElement("canvas");c.setAttribute("aria-hidden","true"),c.style.cssText="position:absolute;left:50%;top:50%;width:112%;height:112%;transform:translate(-50%,-50%);display:block";const q={alpha:!1,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!1,preserveDrawingBuffer:!1,powerPreference:"low-power",desynchronized:!1};let e=c.getContext("webgl2",q);const O=!!e;if(e||(e=c.getContext("webgl",q)),!e)return i.classList.add("ng-bg-fallback"),i.style.background="transparent",t.fallback=!0,t.ready=!0,n.onReady&&n.onReady(t),F(null,t,n,null,null);y.created+=1,t.renderer=String(e.getParameter(e.RENDERER)||"");const se=O||!!e.getExtension("OES_standard_derivatives"),le=`precision highp float;
varying vec2 vUv;
#define OUT_COLOR gl_FragColor
`,de=`#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2 vUv;
#define OUT_COLOR gl_FragColor
#define NG_DERIV 1
`,ce=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 ngOut;
#define OUT_COLOR ngOut
#define NG_DERIV 1
`,fe=O?be:ve,ue=O?ce+ie:(se?de:le)+ie,G=(o,s)=>{const u=e.createShader(o);if(e.shaderSource(u,s),e.compileShader(u),!e.getShaderParameter(u,e.COMPILE_STATUS)){const T=e.getShaderInfoLog(u);throw e.deleteShader(u),new Error("ng-bg shader: "+T)}return u};let r=null;try{const o=G(e.VERTEX_SHADER,fe),s=G(e.FRAGMENT_SHADER,ue);if(r=e.createProgram(),e.attachShader(r,o),e.attachShader(r,s),e.linkProgram(r),e.deleteShader(o),e.deleteShader(s),!e.getProgramParameter(r,e.LINK_STATUS))throw new Error("ng-bg link: "+e.getProgramInfoLog(r))}catch(o){i.classList.add("ng-bg-fallback"),t.fallback=!0,t.ready=!0,t.error=String(o&&o.message?o.message:o),r&&e.deleteProgram(r);const s=e.getExtension("WEBGL_lose_context");return s&&s.loseContext(),y.destroyed+=1,n.onReady&&n.onReady(t),F(null,t,n,null,null)}const V=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,V),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);const W=e.getAttribLocation(r,"aPos"),l={res:e.getUniformLocation(r,"uRes"),time:e.getUniformLocation(r,"uTime"),intro:e.getUniformLocation(r,"uIntro"),mobile:e.getUniformLocation(r,"uMobile"),calm:e.getUniformLocation(r,"uCalm"),density:e.getUniformLocation(r,"uDensity"),speed:e.getUniformLocation(r,"uSpeed"),thick:e.getUniformLocation(r,"uThick"),ceil:e.getUniformLocation(r,"uCeil"),seed:e.getUniformLocation(r,"uSeed"),base:e.getUniformLocation(r,"uBase"),key:e.getUniformLocation(r,"uKeyCol"),near:e.getUniformLocation(r,"uNearCol"),mid:e.getUniformLocation(r,"uMidCol"),far:e.getUniformLocation(r,"uFarCol")};e.useProgram(r),e.enableVertexAttribArray(W),e.vertexAttribPointer(W,2,e.FLOAT,!1,0,0),e.disable(e.BLEND),e.disable(e.DEPTH_TEST),e.disable(e.CULL_FACE);const x=n.palette,g=o=>Array.isArray(o)?o:ye(o);e.uniform3f(l.base,...g(x.base)),e.uniform3f(l.key,...g(x.key)),e.uniform3f(l.near,...g(x.near)),e.uniform3f(l.mid,...g(x.mid)),e.uniform3f(l.far,...g(x.far)),e.uniform2f(l.seed,n.seed*37.1%97.3,n.seed*13.7%61.1),e.uniform1f(l.calm,n.calm),e.uniform1f(l.density,n.density),e.uniform1f(l.speed,n.speed),e.uniform1f(l.thick,n.thick),e.uniform1f(l.ceil,n.ceil),e.uniform1f(l.intro,0),i.appendChild(c);const j=window.matchMedia?window.matchMedia("(prefers-reduced-motion: reduce)"):null,w=!!(n.respectReducedMotion&&j&&j.matches);t.reduced=w;let K=1,Y=0,P=1;const B=()=>{const o=Math.max(1,i.clientWidth||window.innerWidth),s=Math.max(1,i.clientHeight||window.innerHeight),u=o/s<.95;Y=u?1:0;const T=u?n.dprCap.mobile:n.dprCap.desktop,he=u?n.internalScale.mobile:n.internalScale.desktop,ne=Math.min(window.devicePixelRatio||1,T)*he,U=ne*P;t.baseDpr=+ne.toFixed(3),K=U;const L=Math.max(2,Math.round(o*U)),R=Math.max(2,Math.round(s*U));(c.width!==L||c.height!==R)&&(c.width=L,c.height=R,e.viewport(0,0,L,R)),t.internalW=L,t.internalH=R,t.dpr=+U.toFixed(3),e.uniform2f(l.res,L,R),e.uniform1f(l.mobile,Y)},v=(o,s)=>{e.uniform1f(l.time,o),e.uniform1f(l.intro,s),e.drawArrays(e.TRIANGLES,0,3),t.frames+=1,t.draws=1,t.time=o};B(),v(0,0);let f=0,S=0,E=0,b=0;const me=Math.max(.4,n.settleAfter),X=()=>{t.running=!1,t.settled=!0,f&&cancelAnimationFrame(f),f=0,n.drift&&!w&&i.classList.add("ng-bg-drift")};let A=0,J=0,I=!1,C=0,Q=0,Z=!1;const $=o=>{if(f=requestAnimationFrame($),document.hidden)return;E||(E=o,S=o);const s=Math.min(.05,Math.max(0,(o-S)/1e3));S=o,b+=s;const u=Math.min(1,(o-E)/1600);if(v(b,u),u>=1&&H(),n.adapt&&document.readyState==="complete"){if(!I)A+=1,A>8&&(J+=s),A>=56&&(J/(A-8)>.017&&K>n.minScale&&(P=Math.max(n.minScale/t.baseDpr,P*.85),t.adapted=!0,B(),v(b,u)),I=!0);else if(!Z&&(C+=1,C>10&&(Q+=s),C>=34&&(Z=!0,Q/(C-10)>.024))){t.gaveUp=!0,X();return}}b>=me&&X()},ee=()=>{!t.mounted||t.running||t.settled||w||(t.running=!0,E=0,S=0,f=requestAnimationFrame($))};w?(v(2.4,1),t.settled=!0,H()):ee();const N=()=>{B(),(t.settled||w)&&v(b||2.4,1)};let _=null;typeof ResizeObserver<"u"&&(_=new ResizeObserver(N),_.observe(i)),window.addEventListener("resize",N);const te=()=>{i.classList.toggle("ng-bg-paused",!!document.hidden),document.hidden?(f&&cancelAnimationFrame(f),f=0,t.running=!1):!t.settled&&!w&&ee()};document.addEventListener("visibilitychange",te);const ae=o=>{o.preventDefault(),t.contextLost=!0,t.running=!1,f&&cancelAnimationFrame(f),f=0};c.addEventListener("webglcontextlost",ae),t.ready=!0,n.onReady&&n.onReady(t);const k=F(i,t,n,e,c);return k.setMood=o=>{const s=D[o]?D[o]:null;s&&(t.variant=o,i.setAttribute("data-ng-bg",o),e.useProgram(r),e.uniform3f(l.base,...g(s.palette.base)),e.uniform3f(l.key,...g(s.palette.key)),e.uniform3f(l.near,...g(s.palette.near)),e.uniform3f(l.mid,...g(s.palette.mid)),e.uniform3f(l.far,...g(s.palette.far)),e.uniform1f(l.calm,s.calm),e.uniform1f(l.density,s.density),e.uniform1f(l.thick,s.thick),e.uniform1f(l.ceil,s.ceil),v(b||2.4,1))},k.setTime=o=>{b=o,v(o,1)},k.disableAdapt=()=>{I=!0},k.destroy=()=>{if(!t.mounted)return;t.mounted=!1,t.running=!1,f&&cancelAnimationFrame(f),f=0,_&&_.disconnect(),window.removeEventListener("resize",N),document.removeEventListener("visibilitychange",te),c.removeEventListener("webglcontextlost",ae),i.classList.remove("ng-bg-drift"),e.deleteBuffer(V),e.deleteProgram(r);const o=e.getExtension("WEBGL_lose_context");o&&o.loseContext(),c.parentNode===i&&i.removeChild(c),y.destroyed+=1,t.destroyed=!0},k}function F(d,a,h,m,n){return{el:d,canvas:n,state:a,variant:a.variant,stats:()=>({variant:a.variant,ready:a.ready,frames:a.frames,draws:a.draws,settled:a.settled,running:a.running,reduced:a.reduced,fallback:a.fallback,error:a.error||null,time:+a.time.toFixed(3),internal:a.internalW+"x"+a.internalH,dpr:a.dpr,adapted:!!a.adapted,gaveUp:!!a.gaveUp,renderer:a.renderer,contexts:{created:y.created,destroyed:y.destroyed,live:y.created-y.destroyed}}),setMood:()=>{},setTime:()=>{},destroy:()=>{}}}function Le({variant:d="section",lift:a=!1}){const h=M.useRef(null),m=M.useRef(null);return M.useEffect(()=>{var t;const n=h.current;if(!n)return;if(/(?:^|[?&])nofield=1/.test(window.location.search)){(t=document.getElementById("ng-poster"))==null||t.remove();return}let i=null;try{i=xe(n,{variant:d})}catch{n.classList.add("ng-bg-fallback");return}return m.current=i,window.__ngField=i,document.documentElement.classList.add("ngfx-field-live"),()=>{var p;document.documentElement.classList.remove("ngfx-field-live"),delete window.__ngField,m.current=null;try{(p=i==null?void 0:i.destroy)==null||p.call(i)}catch{}}},[d]),M.useEffect(()=>{var n,i;(i=(n=m.current)==null?void 0:n.setMood)==null||i.call(n,a?"sectionDeep":d)},[a,d]),ge.jsx("div",{className:"ngfx-field",ref:h,"aria-hidden":!0})}export{Le as BgLayer,Le as default};
