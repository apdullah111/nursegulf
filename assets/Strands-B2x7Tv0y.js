import{r as R,F as L,G as A,H as F,j as N}from"./index-mp6kM_l1.js";import{ac as _,ad as P,Y as z,V as G,af as O,ag as U,E as W,ah as j}from"./three.module-BPTj81CV.js";const q=6.4,H=12e3,V=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,B=`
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
`;function K({onReady:r}){const p=R.useRef(null);return R.useEffect(()=>{const t=p.current;if(!t||!L())return;const w=A(),f=F();let l=0,h=!1,c=0,n=0,m=0,x=0;const a=new _({alpha:!0,antialias:!1,powerPreference:"low-power"}),T=(t.clientWidth||1)/Math.max(1,t.clientHeight||1)<.95?.9:w===0?1.2:1;a.setPixelRatio(Math.min(window.devicePixelRatio||1,T)),a.setClearColor(0,0),a.domElement.style.cssText="position:absolute;inset:0;width:100%;height:100%;display:block",t.appendChild(a.domElement);const g=new P,I=new z(-1,1,1,-1,0,1),i={uTime:{value:0},uRes:{value:new G(1,1)},uMobile:{value:0},uIntro:{value:0}},b=new O({vertexShader:V,fragmentShader:B,uniforms:i,transparent:!0,depthTest:!1,depthWrite:!1,blending:U}),u=new W(new j(2,2),b);u.frustumCulled=!1,g.add(u);const s={frames:0,draws:0,running:!1,tier:w,mode:"strands"};window.__ngStrands=s;const y=()=>{const e=t.clientWidth||1,o=t.clientHeight||1;a.setSize(e,o,!1),i.uRes.value.set(e,o),i.uMobile.value=e/Math.max(1,o)<.95?1:0};y();const d=e=>{i.uTime.value=e,i.uIntro.value=Math.min(1,e/1.1),a.render(g,I),s.frames+=1,s.draws=a.info.render.calls},v=()=>{h=!1,s.running=!1,cancelAnimationFrame(l),l=0},k=e=>{if(l=requestAnimationFrame(k),document.hidden)return;c||(c=e,m=e);const o=Math.min(.05,Math.max(0,(e-m)/1e3));m=e,n+=o,e-x>=33&&(x=e,d(n)),(n>q||e-c>H)&&(v(),t.classList.add("helix-still"),d(n))},M=()=>{h||f||(h=!0,s.running=!0,c=0,l=requestAnimationFrame(k))};f?(d(2.4),t.classList.add("helix-still"),s.running=!1):M();const C=()=>{y(),d(n)};window.addEventListener("resize",C);const E=new IntersectionObserver(e=>{e.some(S=>S.isIntersecting)&&!f&&!t.classList.contains("helix-still")?M():v()},{threshold:.01});return E.observe(t),r==null||r(),()=>{v(),E.disconnect(),window.removeEventListener("resize",C),u.geometry.dispose(),b.dispose(),a.dispose(),a.domElement.parentNode===t&&t.removeChild(a.domElement)}},[r]),N.jsx("div",{className:"hero-helix",ref:p,"aria-hidden":!0})}export{K as Strands,K as default};
