import{r as I,j as N}from"./react-vendor-BriE5KIz.js";import{af as P,ac as _,Y as j,V as q,aj as z,ak as U,E as V,al as W}from"./three.module-qaMnnYNH.js";import{ag as G,ah as O,ai as H}from"./index-Ow0zbS1k.js";const B=6.4,D=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,Y=`
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uRes;
uniform float uMobile;
uniform float uIntro;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

void main() {
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * aspect, uv.y);

  float t = uTime;
  /* the axis runs 25 degrees off vertical: diagonal strands bend and cross, they do not
     hang in a curtain */
  vec2 dir = vec2(0.4226, 0.9063);
  vec2 perp = vec2(0.9063, -0.4226);
  p += perp * (t * 0.013);

  /* a strong warp, two scales: strands converge and separate instead of staying parallel */
  float w1 = fbm(p * 1.15 + vec2(0.0, t * 0.018));
  float w2 = fbm(p * 2.40 - vec2(t * 0.012, 5.2));
  float bend = (w1 - 0.5) * 2.6 + (w2 - 0.5) * 0.9;

  /* density lives in space, not in the frame: a wide hero shows fewer, thicker strands and
     a phone sees the same field through a narrow window, so more cross it and each is thinner */
  float density = uMobile > 0.5 ? 14.0 : 9.0;
  float s = dot(p, dir) * density + bend * 1.8;
  float id = floor(s);
  float f = fract(s) - 0.5;

  /* three layers, not one gradient: near, mid, far */
  float h = hash(vec2(id, 3.7));
  float near = step(h, 0.30);
  float far = step(0.68, h);
  float mid = 1.0 - near - far;

  float tvar = hash(vec2(id, 9.1));
  float thick = near * mix(0.10, 0.17, tvar) + mid * mix(0.06, 0.10, tvar) + far * mix(0.028, 0.05, tvar);
  if (uMobile > 0.5) thick *= 0.72;

  float d = abs(f) / max(0.001, thick);
  float core = 1.0 - smoothstep(0.10, 1.0, d);

  /* one raking direction, upper left: a lit flank, and the shadow that gives the strand a side */
  float flank = clamp(-f / max(0.001, thick), -1.0, 1.0);
  float shade = mix(0.10, 1.0, smoothstep(-1.0, 0.30, flank));
  float spec = pow(max(0.0, 1.0 - abs(flank + 0.55)), 5.0) * mix(0.25, 0.9, near);

  float layerLum = near * 1.0 + mid * 0.50 + far * 0.24;
  float lum = core * (shade + spec) * layerLum;

  vec3 nearCol = vec3(0.24, 0.92, 0.84);
  vec3 midCol = vec3(0.16, 0.70, 0.72);
  vec3 farCol = vec3(0.10, 0.36, 0.56);
  vec3 col = (nearCol * near + midCol * mid + farCol * far) * lum;

  float mask = 1.0;
  if (uMobile > 0.5) {
    /* on a phone the field lives around the content and never in it: full strength above the
       copy and below the buttons, almost nothing where the lede and the CTAs sit */
    float around = max(smoothstep(0.66, 0.80, uv.y), 1.0 - smoothstep(0.08, 0.20, uv.y));
    mask = mix(0.16, 1.0, around) * 1.26;
  } else {
    mask = mix(0.55, 1.0, smoothstep(0.05, 0.90, uv.x)) * 1.20;
    /* the copy owns its own space: a soft ellipse over the headline and lede, so the field
       is present everywhere except where it would compete with the words */
    float e = length((uv - vec2(0.42, 0.46)) * vec2(1.0, 0.9));
    mask *= mix(0.45, 1.0, smoothstep(0.18, 0.46, e));
  }
  mask *= smoothstep(0.0, 0.12, uv.y) * (1.0 - smoothstep(0.90, 1.0, uv.y));

  gl_FragColor = vec4(col * mask * uIntro, clamp(lum * mask * uIntro, 0.0, 1.0));
}
`;function $({onReady:c}){const y=I.useRef(null);return I.useEffect(()=>{const t=y.current;if(!t||!G())return;const k=O(),d=H();let o=0,i=!1,r=0,f=0,m=0,w=0,h=0,u=0;const a=new P({alpha:!0,antialias:!1,powerPreference:"low-power"}),S=(t.clientWidth||1)/Math.max(1,t.clientHeight||1)<.95?.55:k===0?1.2:1;a.setPixelRatio(Math.min(window.devicePixelRatio||1,S)),a.setClearColor(0,0),a.domElement.style.cssText="position:absolute;inset:0;width:100%;height:100%;display:block",t.appendChild(a.domElement);const M=new _,F=new j(-1,1,1,-1,0,1),l={uTime:{value:0},uRes:{value:new q(1,1)},uMobile:{value:0},uIntro:{value:0}},C=new z({vertexShader:D,fragmentShader:Y,uniforms:l,transparent:!0,depthTest:!1,depthWrite:!1,blending:U}),x=new V(new W(2,2),C);x.frustumCulled=!1,M.add(x);const s={frames:0,draws:0,running:!1,tier:k,mode:"strands"};window.__ngStrands=s;const E=()=>{const e=t.clientWidth||1,n=t.clientHeight||1;a.setSize(e,n,!1),l.uRes.value.set(e,n),l.uMobile.value=e/Math.max(1,n)<.95?1:0};E();const v=e=>{l.uTime.value=e,l.uIntro.value=Math.min(1,e/1.1),a.render(M,F),s.frames+=1,s.draws=a.info.render.calls},p=()=>{i=!1,s.running=!1,cancelAnimationFrame(o),o=0},g=e=>{if(o=requestAnimationFrame(g),document.hidden)return;r||(r=e,m=e);const n=Math.max(0,(e-m)/1e3),b=Math.min(.05,n);m=e,f+=b,e-w>=33&&(w=e,v(f)),h=n>.08?h+1:0,((e-r)/1e3>=B||h>=6)&&(p(),t.classList.add("helix-still"),v(f))},L=()=>{i||d||(i=!0,s.running=!0,r=0,o=requestAnimationFrame(g))};d?(v(2.4),t.classList.add("helix-still"),s.running=!1):L();const R=()=>{E(),v(f)};window.addEventListener("resize",R);const T=()=>{if(document.hidden){i&&(u=performance.now(),p());return}!u||d||t.classList.contains("helix-still")||(r+=performance.now()-u,u=0,h=0,m=performance.now(),w=0,i=!0,s.running=!0,o=requestAnimationFrame(g))};document.addEventListener("visibilitychange",T);const A=new IntersectionObserver(e=>{e.some(b=>b.isIntersecting)&&!d&&!t.classList.contains("helix-still")?L():p()},{threshold:.01});return A.observe(t),c==null||c(),()=>{p(),A.disconnect(),window.removeEventListener("resize",R),document.removeEventListener("visibilitychange",T),x.geometry.dispose(),C.dispose(),a.dispose(),a.domElement.parentNode===t&&t.removeChild(a.domElement)}},[c]),N.jsx("div",{className:"hero-helix",ref:y,"aria-hidden":!0})}export{$ as Strands,$ as default};
