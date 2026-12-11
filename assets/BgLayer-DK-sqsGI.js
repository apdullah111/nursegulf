import{r as P,j as ge}from"./react-vendor-BriE5KIz.js";import{az as pe}from"./index-BYK8bX4E.js";const oe="ng-bg-style",ve=`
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
`,be=`attribute vec2 aPos;
varying vec2 vUv;
`+re,ye=`#version 300 es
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
`,B={hero:{density:12,calm:0,thick:1,ceil:.3,palette:{base:[.02,.058,.058],key:[.16,.52,.5],near:[.14,.64,.6],mid:[.1,.46,.5],far:[.06,.24,.4]}},section:{density:10,calm:1,thick:1.05,ceil:.21,palette:{base:[.019,.052,.053],key:[.14,.44,.44],near:[.12,.56,.54],mid:[.09,.4,.44],far:[.05,.22,.36]}},sectionDeep:{density:10.5,calm:1,thick:1.05,ceil:.24,palette:{base:[.019,.052,.053],key:[.14,.44,.44],near:[.12,.56,.54],mid:[.09,.4,.44],far:[.05,.22,.36]}}};function we(c){const a=c.replace("#",""),h=parseInt(a.length===3?a.split("").map(m=>m+m).join(""):a,16);return[(h>>16&255)/255,(h>>8&255)/255,(h&255)/255]}function xe(){if(document.getElementById(oe))return;const c=document.createElement("style");c.id=oe,c.textContent=ve,document.head.appendChild(c)}const b={created:0,destroyed:0};function ke(c,a={}){const h=B[a.variant]?a.variant:"section",m=B[h],n={density:a.density??m.density,speed:a.speed??1,calm:a.calm??m.calm,thick:a.thick??m.thick,ceil:a.ceil??m.ceil,seed:a.seed??0,settleAfter:a.settleAfter??6.4,drift:a.drift!==!1,adapt:a.adapt!==!1,minScale:a.minScale??.34,respectReducedMotion:a.respectReducedMotion!==!1,internalScale:{desktop:.45,mobile:.4,...a.internalScale||{}},dprCap:{desktop:1.5,mobile:2,...a.dprCap||{}},palette:{...m.palette,...a.palette||{}},onReady:a.onReady||null,onStats:a.onStats||null};xe();const s=c,t={mounted:!0,ready:!1,variant:h,frames:0,draws:0,settled:!1,running:!1,reduced:!1,internalW:0,internalH:0,dpr:0,time:0,renderer:"",contextLost:!1,fallback:!1};if(!s)return t.fallback=!0,I(null,t,n,null,null);s.classList.add("ng-bg"),s.hasAttribute("data-ng-bg")||s.setAttribute("data-ng-bg",h);const y=document.getElementById("ng-poster");let S=!1;const C=()=>{S||(S=!0,s.classList.add("ng-bg-live"),s.setAttribute("data-ng-bg-live",String(Math.round(performance.now()))),y&&(y.classList.add("ng-poster-out"),window.setTimeout(()=>{y.parentNode&&y.parentNode.removeChild(y)},800)))},d=document.createElement("canvas");d.setAttribute("aria-hidden","true"),d.style.cssText="position:absolute;left:50%;top:50%;width:112%;height:112%;transform:translate(-50%,-50%);display:block";const k={alpha:!1,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!1,preserveDrawingBuffer:!1,powerPreference:"low-power",desynchronized:!1};let e=d.getContext("webgl2",k);const w=!!e;if(e||(e=d.getContext("webgl",k)),!e)return s.classList.add("ng-bg-fallback"),s.style.background="transparent",t.fallback=!0,t.ready=!0,n.onReady&&n.onReady(t),I(null,t,n,null,null);b.created+=1,t.renderer=String(e.getParameter(e.RENDERER)||"");const se=w||!!e.getExtension("OES_standard_derivatives"),le=`precision highp float;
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
`,fe=w?ye:be,ue=w?ce+ie:(se?de:le)+ie,G=(o,r)=>{const u=e.createShader(o);if(e.shaderSource(u,r),e.compileShader(u),!e.getShaderParameter(u,e.COMPILE_STATUS)){const F=e.getShaderInfoLog(u);throw e.deleteShader(u),new Error("ng-bg shader: "+F)}return u};let i=null;try{const o=G(e.VERTEX_SHADER,fe),r=G(e.FRAGMENT_SHADER,ue);if(i=e.createProgram(),e.attachShader(i,o),e.attachShader(i,r),e.linkProgram(i),e.deleteShader(o),e.deleteShader(r),!e.getProgramParameter(i,e.LINK_STATUS))throw new Error("ng-bg link: "+e.getProgramInfoLog(i))}catch(o){s.classList.add("ng-bg-fallback"),t.fallback=!0,t.ready=!0,t.error=String(o&&o.message?o.message:o),i&&e.deleteProgram(i);const r=e.getExtension("WEBGL_lose_context");return r&&r.loseContext(),b.destroyed+=1,n.onReady&&n.onReady(t),I(null,t,n,null,null)}const V=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,V),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);const W=e.getAttribLocation(i,"aPos"),l={res:e.getUniformLocation(i,"uRes"),time:e.getUniformLocation(i,"uTime"),intro:e.getUniformLocation(i,"uIntro"),mobile:e.getUniformLocation(i,"uMobile"),calm:e.getUniformLocation(i,"uCalm"),density:e.getUniformLocation(i,"uDensity"),speed:e.getUniformLocation(i,"uSpeed"),thick:e.getUniformLocation(i,"uThick"),ceil:e.getUniformLocation(i,"uCeil"),seed:e.getUniformLocation(i,"uSeed"),base:e.getUniformLocation(i,"uBase"),key:e.getUniformLocation(i,"uKeyCol"),near:e.getUniformLocation(i,"uNearCol"),mid:e.getUniformLocation(i,"uMidCol"),far:e.getUniformLocation(i,"uFarCol")};e.useProgram(i),e.enableVertexAttribArray(W),e.vertexAttribPointer(W,2,e.FLOAT,!1,0,0),e.disable(e.BLEND),e.disable(e.DEPTH_TEST),e.disable(e.CULL_FACE);const L=n.palette,g=o=>Array.isArray(o)?o:we(o);e.uniform3f(l.base,...g(L.base)),e.uniform3f(l.key,...g(L.key)),e.uniform3f(l.near,...g(L.near)),e.uniform3f(l.mid,...g(L.mid)),e.uniform3f(l.far,...g(L.far)),e.uniform2f(l.seed,n.seed*37.1%97.3,n.seed*13.7%61.1),e.uniform1f(l.calm,n.calm),e.uniform1f(l.density,n.density),e.uniform1f(l.speed,n.speed),e.uniform1f(l.thick,n.thick),e.uniform1f(l.ceil,n.ceil),e.uniform1f(l.intro,0),s.appendChild(d);const j=window.matchMedia?window.matchMedia("(prefers-reduced-motion: reduce)"):null,x=!!(n.respectReducedMotion&&j&&j.matches);t.reduced=x;let K=1,Y=0,N=1;const z=()=>{const o=Math.max(1,s.clientWidth||window.innerWidth),r=Math.max(1,s.clientHeight||window.innerHeight),u=o/r<.95;Y=u?1:0;const F=u?n.dprCap.mobile:n.dprCap.desktop,he=u?n.internalScale.mobile:n.internalScale.desktop,ne=Math.min(window.devicePixelRatio||1,F)*he,O=ne*N;t.baseDpr=+ne.toFixed(3),K=O;const R=Math.max(2,Math.round(o*O)),A=Math.max(2,Math.round(r*O));(d.width!==R||d.height!==A)&&(d.width=R,d.height=A,e.viewport(0,0,R,A)),t.internalW=R,t.internalH=A,t.dpr=+O.toFixed(3),e.uniform2f(l.res,R,A),e.uniform1f(l.mobile,Y)},p=(o,r)=>{e.uniform1f(l.time,o),e.uniform1f(l.intro,r),e.drawArrays(e.TRIANGLES,0,3),t.frames+=1,t.draws=1,t.time=o};z(),p(0,0);let f=0,_=0,T=0,v=0;const me=Math.max(.4,n.settleAfter),X=()=>{t.running=!1,t.settled=!0,f&&cancelAnimationFrame(f),f=0,n.drift&&!x&&s.classList.add("ng-bg-drift")};let U=0,J=0,H=!1,D=0,Q=0,Z=!1;const $=o=>{if(f=requestAnimationFrame($),document.hidden)return;T||(T=o,_=o);const r=Math.min(.05,Math.max(0,(o-_)/1e3));_=o,v+=r;const u=Math.min(1,(o-T)/1600);if(p(v,u),u>=1&&C(),n.adapt&&document.readyState==="complete"){if(!H)U+=1,U>8&&(J+=r),U>=56&&(J/(U-8)>.017&&K>n.minScale&&(N=Math.max(n.minScale/t.baseDpr,N*.85),t.adapted=!0,z(),p(v,u)),H=!0);else if(!Z&&(D+=1,D>10&&(Q+=r),D>=34&&(Z=!0,Q/(D-10)>.024))){t.gaveUp=!0,X();return}}v>=me&&X()},ee=()=>{!t.mounted||t.running||t.settled||x||(t.running=!0,T=0,_=0,f=requestAnimationFrame($))};x?(p(2.4,1),t.settled=!0,C()):ee();const q=()=>{z(),(t.settled||x)&&p(v||2.4,1)};let M=null;typeof ResizeObserver<"u"&&(M=new ResizeObserver(q),M.observe(s)),window.addEventListener("resize",q);const te=()=>{s.classList.toggle("ng-bg-paused",!!document.hidden),document.hidden?(f&&cancelAnimationFrame(f),f=0,t.running=!1):!t.settled&&!x&&ee()};document.addEventListener("visibilitychange",te);const ae=o=>{o.preventDefault(),t.contextLost=!0,t.running=!1,f&&cancelAnimationFrame(f),f=0};d.addEventListener("webglcontextlost",ae),t.ready=!0,n.onReady&&n.onReady(t);const E=I(s,t,n,e,d);return E.setMood=o=>{const r=B[o]?B[o]:null;r&&(t.variant=o,s.setAttribute("data-ng-bg",o),e.useProgram(i),e.uniform3f(l.base,...g(r.palette.base)),e.uniform3f(l.key,...g(r.palette.key)),e.uniform3f(l.near,...g(r.palette.near)),e.uniform3f(l.mid,...g(r.palette.mid)),e.uniform3f(l.far,...g(r.palette.far)),e.uniform1f(l.calm,r.calm),e.uniform1f(l.density,r.density),e.uniform1f(l.thick,r.thick),e.uniform1f(l.ceil,r.ceil),p(v||2.4,1))},E.setTime=o=>{v=o,p(o,1)},E.disableAdapt=()=>{H=!0},E.destroy=()=>{if(!t.mounted)return;t.mounted=!1,t.running=!1,f&&cancelAnimationFrame(f),f=0,M&&M.disconnect(),window.removeEventListener("resize",q),document.removeEventListener("visibilitychange",te),d.removeEventListener("webglcontextlost",ae),s.classList.remove("ng-bg-drift"),e.deleteBuffer(V),e.deleteProgram(i);const o=e.getExtension("WEBGL_lose_context");o&&o.loseContext(),d.parentNode===s&&s.removeChild(d),b.destroyed+=1,t.destroyed=!0},E}function I(c,a,h,m,n){return{el:c,canvas:n,state:a,variant:a.variant,stats:()=>({variant:a.variant,ready:a.ready,frames:a.frames,draws:a.draws,settled:a.settled,running:a.running,reduced:a.reduced,fallback:a.fallback,error:a.error||null,time:+a.time.toFixed(3),internal:a.internalW+"x"+a.internalH,dpr:a.dpr,adapted:!!a.adapted,gaveUp:!!a.gaveUp,renderer:a.renderer,contexts:{created:b.created,destroyed:b.destroyed,live:b.created-b.destroyed}}),setMood:()=>{},setTime:()=>{},destroy:()=>{}}}function Re({variant:c="section",lift:a=!1}){const h=P.useRef(null),m=P.useRef(null);return P.useEffect(()=>{var k,e;const n=h.current;if(!n)return;if(/(?:^|[?&])nofield=1/.test(window.location.search)){(k=document.getElementById("ng-poster"))==null||k.remove();return}const s=navigator.deviceMemory,t=navigator.hardwareConcurrency||8,S=!!((e=navigator.connection)!=null&&e.saveData)||t<=2||typeof s=="number"&&s<=2,C=pe();if(S||C)return document.documentElement.setAttribute("data-ng-field","static"),n.setAttribute("data-field","static"),()=>{document.documentElement.removeAttribute("data-ng-field")};let d=null;try{d=ke(n,{variant:c})}catch{n.classList.add("ng-bg-fallback");return}return m.current=d,window.__ngField=d,document.documentElement.classList.add("ngfx-field-live"),document.documentElement.setAttribute("data-ng-field","live"),n.setAttribute("data-field","live"),()=>{var w;document.documentElement.classList.remove("ngfx-field-live"),delete window.__ngField,m.current=null;try{(w=d==null?void 0:d.destroy)==null||w.call(d)}catch{}}},[c]),P.useEffect(()=>{var n,s;(s=(n=m.current)==null?void 0:n.setMood)==null||s.call(n,a?"sectionDeep":c)},[a,c]),ge.jsx("div",{className:"ngfx-field",ref:h,"aria-hidden":!0})}export{Re as BgLayer,Re as default};
