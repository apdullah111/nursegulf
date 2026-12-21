/* ==========================================================================
   NurseGulf opening screen  ·  ng-intro.js

   One idea, three acts, 7.5s from the first frame (it was 5.6s, and 7.0s before
   that: the owner asked on 10 December for it slower again, with the line held
   dead still for three and a half seconds):
     0.0 - 2.0  ARRIVE   dust converges and becomes the credit; the line
                         settles out of a small rise, and the room lights as
                         the letters land
     2.0 - 5.5  HOLD     dead still for 3.5s. No breath, no flicker, no drift.
                         The dust canvas is not drawn at all during this act
     5.5 - 7.5  LEAVE    the lit letters break into dust and fall, the line
                         lets go, and the dark field lifts so the site comes
                         through underneath

   Rules it is built to:
   - Never delays the app. The site is parsed and hydrating behind the overlay;
     this file only paints an overlay and removes it. If the app never boots,
     the overlay still leaves on its own clock.
   - Runs on the site root only, once per browser session. The inline boot
     script in <head> decides that before first paint, so a deep link or a
     reload never reaches this code.
   - Click, tap, key or scroll anywhere skips straight to the site.
   - prefers-reduced-motion: the sentence fades in, holds, fades out. No
     particles are built at all.
   - If anything throws, the overlay is removed instead of trapping the page.
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  if (!root.classList.contains('ng-intro-on')) return;
  var el = document.getElementById('ng-intro');
  if (!el) return;

  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var stage = el.querySelector('.ngi-stage');
  var sign  = el.querySelector('.ngi-sign');
  var bg    = el.querySelector('.ngi-bg');
  var spill = el.querySelector('.ngi-spill');
  var hint  = el.querySelector('.ngi-hint');
  var bloom = el.querySelector('.ngi-bloom');
  var cvs   = el.querySelector('.ngi-dust');
  if (!sign) { finish(); return; }

  /* Timeline, ms. */
  var ARRIVE = 2000, HOLD = 3500, LEAVE = 2000;
  var HOLD_END = ARRIVE + HOLD;          /* 5500 */
  var END = HOLD_END + LEAVE;            /* 7500 */
  if (reduce) { ARRIVE = 340; HOLD = 1250; LEAVE = 520; HOLD_END = ARRIVE + HOLD; END = HOLD_END + LEAVE; }

  var t0 = 0, last = 0, raf = 0, ended = false, built = false;
  var bgFade = -1;
  var dust = null, safety = 0, safetyStarted = false, hiddenAt = 0, painted = false, skipping = false;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth(a, b, t) { var x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  /* a real arrival curve: fast out of the gate, long slow landing */
  function easeOut(x) { return 1 - Math.pow(1 - x, 4); }
  function easeInOut(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  /* ---------- reading the sign off the page ------------------------------- */

  /* Walks the rendered text character by character so the mask uses the real
     glyph positions rather than a font guess, and groups them into visual
     lines by their box top, so wrapping at any width is handled. */
  function measure() {
    var cs = window.getComputedStyle(sign);
    var dir = cs.direction === 'rtl' ? 'rtl' : 'ltr';
    var lineFont = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    var walker = document.createTreeWalker(sign, NodeFilter.SHOW_TEXT, null, false);
    var node, chars = [];
    while ((node = walker.nextNode())) {
      var data = node.nodeValue;
      /* the face of the run this text node sits in, not the face of the
         paragraph: the name is set in a serif, and the dust has to land on
         the glyphs that are actually painted or it hangs off their edges */
      var cfont = lineFont;
      try {
        var pcs = window.getComputedStyle(node.parentElement || sign);
        cfont = pcs.fontStyle + ' ' + pcs.fontWeight + ' ' + pcs.fontSize + ' ' + pcs.fontFamily;
      } catch (e) {}
      for (var i = 0; i < data.length; i++) {
        var ch = data.charAt(i);
        var rng = document.createRange();
        rng.setStart(node, i); rng.setEnd(node, i + 1);
        var rects = rng.getClientRects();
        if (!rects.length) { chars.push({ ch: ch, font: cfont }); continue; }
        var rc = rects[0];
        chars.push({ ch: ch, font: cfont, l: rc.left, r: rc.right, t: rc.top, b: rc.bottom, h: rc.height });
      }
    }
    var lines = [], cur = null;
    for (var k = 0; k < chars.length; k++) {
      var c = chars[k];
      if (c.l === undefined) { if (cur) cur.text += c.ch; continue; }
      if (!cur || Math.abs(c.t - cur.t) > Math.max(5, c.h * 0.4)) {
        cur = { text: '', t: c.t, b: c.b, l: c.l, r: c.r, chars: [], font: c.font || lineFont };
        lines.push(cur);
      }
      cur.text += c.ch;
      cur.chars.push(c);
      if (c.l < cur.l) cur.l = c.l;
      if (c.r > cur.r) cur.r = c.r;
      if (c.b > cur.b) cur.b = c.b;
    }
    for (var j = 0; j < lines.length; j++) {
      var ln = lines[j];
      ln.text = ln.text.replace(/\s+/g, ' ').trim();
      ln.dir = dir;
    }
    return lines.filter(function (l) { return l.text; });
  }

  /* Paints the same text into an offscreen canvas so its pixels can be read.
     Latin lines are drawn glyph by glyph at their measured x, so the mask
     cannot drift from the real text. */
  function drawMask(ctx, lines, ox, oy) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      ctx.direction = ln.dir;
      var y = (ln.t + ln.b) / 2 - oy;
      if (ln.dir === 'rtl') {
        ctx.font = ln.font;
        ctx.textAlign = 'right';
        ctx.fillText(ln.text, ln.r - ox, y);
      } else {
        ctx.textAlign = 'left';
        for (var k = 0; k < ln.chars.length; k++) {
          var c = ln.chars[k];
          if (c.ch === ' ') continue;
          ctx.font = c.font || ln.font;
          ctx.fillText(c.ch, c.l - ox, (c.t + c.b) / 2 - oy);
        }
      }
    }
  }

  /* ---------- the particles ------------------------------------------------ */

  var GRAV = 132;
  var MARGIN = 200;   /* room for the dust to gather from and fall into */

  function build() {
    var W = Math.round(window.innerWidth), H = Math.round(window.innerHeight);
    if (W < 2 || H < 2) return false;
    var lines = measure();
    if (!lines.length) return false;

    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.l < x0) x0 = ln.l; if (ln.r > x1) x1 = ln.r;
      if (ln.t < y0) y0 = ln.t; if (ln.b > y1) y1 = ln.b;
    }
    var bx = Math.max(0, Math.floor(x0 - MARGIN)), by = Math.max(0, Math.floor(y0 - MARGIN));
    var bw = Math.min(W - bx, Math.ceil((x1 - x0) + 2 * MARGIN));
    var bh = Math.min(H - by, Math.ceil((y1 - y0) + 2 * MARGIN));
    if (bw < 8 || bh < 8) return false;

    var m = document.createElement('canvas');
    m.width = bw; m.height = bh;
    var mctx = m.getContext('2d', { willReadFrequently: true });
    if (!mctx) return false;
    drawMask(mctx, lines, bx, by);
    var src = mctx.getImageData(0, 0, bw, bh).data;

    /* which visual line each row of the mask belongs to */
    var rowLine = new Int8Array(bh);
    for (var y = 0; y < bh; y++) {
      var gy = y + by, idx = -1;
      for (var li = 0; li < lines.length; li++) {
        if (gy >= lines[li].t - 6 && gy <= lines[li].b + 6) { idx = li; break; }
      }
      rowLine[y] = idx;
    }

    var cap = W < 560 ? 5200 : (W < 1100 ? 7400 : 9200);
    var step = 2, pts = [];
    for (var yy = 0; yy < bh; yy += step) {
      var row = yy * bw, rl = rowLine[yy];
      if (rl < 0) continue;
      for (var xx = 0; xx < bw; xx += step) {
        var a = src[(row + xx) * 4 + 3];
        if (a < 42) continue;
        pts.push(xx, yy, a, rl);
      }
    }
    var n = pts.length / 4;
    if (!n) return false;

    var keep = Math.min(n, cap), ratio = n / keep, N = keep;
    var tx = new Float32Array(N), ty = new Float32Array(N);        /* where the letter is */
    var sx = new Float32Array(N), sy = new Float32Array(N);        /* where the dust starts */
    var arc = new Float32Array(N);
    var delay = new Float32Array(N), dur = new Float32Array(N);    /* gather */
    var vx = new Float32Array(N), vy = new Float32Array(N);        /* scatter */
    var life = new Float32Array(N), sdelay = new Float32Array(N);
    var sz = new Uint8Array(N), cr = new Uint8Array(N), cg = new Uint8Array(N), cb = new Uint8Array(N);
    var ph = new Float32Array(N);

    var cx = (x0 + x1) / 2 - bx, cy = (y0 + y1) / 2 - by;
    var spanX = Math.max(1, x1 - x0);
    var perLine = [];
    for (var q = 0; q < lines.length; q++) perLine.push(0);

    for (var p = 0; p < N; p++) {
      var at = Math.floor(p * ratio) * 4;
      var px = pts[at], py = pts[at + 1], pa = pts[at + 2] / 255, pl = pts[at + 3];

      tx[p] = px; ty[p] = py;

      /* dust starts scattered around the letter, mostly above and below it,
         so the gather reads as falling into place rather than a zoom */
      var ang = Math.random() * 6.283;
      var rad = 40 + Math.pow(Math.random(), 0.7) * 150;
      sx[p] = Math.cos(ang) * rad * 1.5;
      sy[p] = Math.sin(ang) * rad * 0.85 - 20;
      arc[p] = (Math.random() - 0.5) * 26;

      /* each line assembles in its own beat */
      var lineBase = 40 + pl * 150;
      delay[p] = lineBase + Math.random() * 320 + (px / spanX) * 60;
      dur[p] = 520 + Math.random() * 300;

      vx[p] = (Math.random() - .5) * 46 + (px - cx) / spanX * 30 + 8;
      vy[p] = (Math.random() - .5) * 32 - 3;
      var ember = Math.random() < .06;
      if (ember) { vy[p] = -18 - Math.random() * 26; vx[p] *= .6; }
      /* lives stretched a little so the dust is still settling when the dark
         field lifts at 6.1s and the site comes up through it */
      life[p] = ((ember ? 1.45 : .62) + Math.random() * (ember ? .9 : .78)) * 1.15;
      sdelay[p] = (px / spanX) * 70 + Math.random() * 90;

      sz[p] = (Math.random() < .55 ? 2 : 1);
      ph[p] = Math.random() * 6.283;
      var k = pa;
      cr[p] = 45 + (242 - 45) * k;
      cg[p] = 212 + (255 - 212) * k;
      cb[p] = 191 + (253 - 191) * k;
      perLine[pl]++;
    }

    cvs.style.display = '';
    cvs.width = bw; cvs.height = bh;
    cvs.style.width = bw + 'px';
    cvs.style.height = bh + 'px';
    cvs.style.left = bx + 'px';
    cvs.style.top = by + 'px';
    var ctx = cvs.getContext('2d');
    if (!ctx) return false;
    var img = ctx.createImageData(bw, bh);

    dust = { W: bw, H: bh, N: N, tx: tx, ty: ty, sx: sx, sy: sy, arc: arc,
             delay: delay, dur: dur, vx: vx, vy: vy, life: life, sdelay: sdelay,
             sz: sz, cr: cr, cg: cg, cb: cb, ph: ph, ctx: ctx, img: img,
             buf: new Uint32Array(img.data.buffer), lines: lines.length,
             maxEnd: 0 };
    for (var z = 0; z < N; z++) {
      var e2 = sdelay[z] + life[z] * 1000;
      if (e2 > dust.maxEnd) dust.maxEnd = e2;
    }
    return true;
  }

  /* one particle, one pixel (or a 2x2 soft one), written straight into the
     image buffer so a frame costs no canvas API calls per particle */
  function put(buf, W, H, ix, iy, a, r, g, b, big) {
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
    var A = a * 255 | 0;
    if (A < 6) return;
    if (A > 255) A = 255;
    var o = (A << 24) | (b << 16) | (g << 8) | r;
    var j = iy * W + ix;
    buf[j] = o;
    if (big) {
      var o2 = (A * 0.62) | 0;
      o2 = (o2 << 24) | (b << 16) | (g << 8) | r;
      if (ix + 1 < W) buf[j + 1] = o2;
      if (iy + 1 < H) { buf[j + W] = o2; if (ix + 1 < W) buf[j + W + 1] = o2; }
    }
  }

  /* GATHER: every particle travels from its scattered start to its place on
     the letterform, then sits there and becomes a dot of the letter before it
     merges into the glyph. The settle is what makes it read as letters made of
     dust rather than a cloud fading up. */
  function gatherFrame(ms) {
    var d = dust;
    d.img.data.fill(0);
    for (var i = 0; i < d.N; i++) {
      var gp = (ms - d.delay[i]) / d.dur[i];
      if (gp <= 0 || gp >= 1) continue;

      var travel = gp / 0.58;
      var e = travel >= 1 ? 1 : 1 - Math.pow(1 - travel, 4);
      var off = 1 - e;
      var x = d.tx[i] + d.sx[i] * off + off * 2;
      var y = d.ty[i] + d.sy[i] * off + Math.sin(e * 3.14159) * d.arc[i];

      var a = gp < 0.10 ? gp / 0.10 : (gp > 0.86 ? (1 - gp) / 0.14 : 1);
      put(d.buf, d.W, d.H, x | 0, y | 0, a, d.cr[i], d.cg[i], d.cb[i], d.sz[i] === 2);
    }
    d.ctx.putImageData(d.img, 0, 0);
  }

  /* SCATTER: the lit letters break apart and fall. */
  function scatterFrame(ms, dt) {
    var d = dust;
    if (!d.px) { d.px = new Float32Array(d.N); d.py = new Float32Array(d.N); d.seeded = new Uint8Array(d.N); }
    d.img.data.fill(0);
    var t = ms / 1000;
    for (var i = 0; i < d.N; i++) {
      var age = ms - d.sdelay[i];
      if (age <= 0) continue;
      var u = age / (d.life[i] * 1000);
      if (u >= 1) continue;
      if (!d.seeded[i]) { d.px[i] = d.tx[i]; d.py[i] = d.ty[i]; d.seeded[i] = 1; }

      d.vy[i] += GRAV * dt;
      d.vx[i] += Math.sin(d.py[i] * 0.019 + t * 2.1 + d.ph[i]) * 16 * dt;
      d.vy[i] += Math.cos(d.px[i] * 0.017 + t * 1.6 + d.ph[i]) * 10 * dt;
      d.px[i] += d.vx[i] * dt;
      d.py[i] += d.vy[i] * dt;

      var f = Math.pow(1 - u, 1.25);
      if (u < 0.12) f = 1;
      put(d.buf, d.W, d.H, d.px[i] | 0, d.py[i] | 0, f, d.cr[i], d.cg[i], d.cb[i], d.sz[i] === 2);
    }
    d.ctx.putImageData(d.img, 0, 0);
  }

  /* ---------- the loop ---------------------------------------------------- */

  function frame(now) {
    if (ended || skipping) return;
    var t = now - t0;
    if (document.visibilityState === 'visible') painted = true;

    if (t < HOLD_END) {
      /* ARRIVE, then HOLD */
      if (!built) {
        built = true;
        if (!reduce) {
          /* the mask is measured against the sign where it will come to rest,
             so the settle must not be applied while the glyphs are measured */
          var tf0 = sign.style.transform;
          sign.style.transform = 'none';
          try { build(); } catch (e) { dust = null; }
          sign.style.transform = tf0;
        }
      }
      if (t < ARRIVE) {
        if (dust) gatherFrame(t);
        var g = clamp(t / ARRIVE, 0, 1);
        var ge = easeOut(g);
        /* the line is made of the dust until it lands, then it settles: it
           rises the last few pixels and comes up to full strength.
           THE STRENGTH IS NO LONGER WRITTEN HERE. It is a CSS animation on
           .ngi-sign (index.html), because this loop runs on the main thread and
           the app bundle is hydrating on that same thread: measured on the served
           site 21 December 2026, the ramp landed at 3.4-3.7s on two runs in three,
           which made a paragraph that arrives late the largest paint on the first
           screen and made LCP unstable. The compositor runs the animation from
           first paint whether this frame ever fires or not. */
        if (!reduce) sign.style.transform = 'translate3d(0,' + ((1 - ge) * 18).toFixed(2) + 'px,0) scale(' + (0.988 + 0.012 * ge).toFixed(4) + ')';
        /* the room lights a beat after the letters do */
        spill.style.opacity = (0.62 * easeOut(clamp((g - 0.52) / 0.48, 0, 1))).toFixed(3);
        hint.style.opacity = (0.85 * easeOut(clamp((t - 420) / 620, 0, 1))).toFixed(3);

      } else {
        /* dead still: nothing is written, nothing is drawn */
        if (!reduce && sign.style.transform !== 'none') sign.style.transform = 'none';
        if (spill.style.opacity !== '0.62') spill.style.opacity = 0.62;
        if (hint.style.opacity !== '0.85') hint.style.opacity = 0.85;
        if (cvs.style.display !== 'none') cvs.style.display = 'none';
      }

    } else {
      /* LEAVE: the letters let go first, the line lifts away over a real
         curve rather than cutting, and the dark field lifts last */
      var s = t - HOLD_END;
      /* The leave starts with the field still nearly opaque, so the page looks ready while the
         overlay is still over it. It used to keep taking clicks for the whole leave: a nav click at
         6s did nothing and the same click at 8s worked. The moment the fade begins the overlay stops
         being a surface, so a click that lands on a fading logo reaches the page underneath. */
      if (el.style.pointerEvents !== 'none') el.style.pointerEvents = 'none';
      if (stage.style.pointerEvents !== 'none') stage.style.pointerEvents = 'none';
      if (cvs.style.display === 'none') cvs.style.display = '';
      var lo = 1 - easeInOut(clamp(s / (LEAVE * 0.42), 0, 1));
      stage.style.opacity = lo.toFixed(3);
      if (!reduce) stage.style.transform = 'translate3d(0,' + (-10 * (1 - lo)).toFixed(2) + 'px,0) scale(' + (1 + 0.012 * (1 - lo)).toFixed(4) + ')';
      hint.style.opacity = (0.85 * (1 - smooth(0, 220, s))).toFixed(3);
      spill.style.opacity = (0.62 * (1 - smooth(0, 620, s))).toFixed(3);
      if (dust) {
        var dt = Math.min(0.05, (now - last) / 1000) || 0.016;
        scatterFrame(s, dt);
      }
      var pb = clamp(s / 1000, 0, 1);
      bloom.style.opacity = Math.sin(pb * Math.PI) * 0.55;
      bloom.style.transform = 'translate(-50%,-50%) scale(' + (0.5 + 1.0 * (1 - Math.pow(1 - pb, 3))) + ')';
      bg.style.opacity = 1 - smooth(120, 900, s);
      /* the dark field goes last, after the letters have broken, so the site
         comes up through the settling dust rather than cutting in behind it */
      var fa = 1 - smooth(700, 1500, s);
      if (bgFade !== fa) {
        bgFade = fa;
        el.style.backgroundColor = 'rgba(7,13,16,' + fa.toFixed(3) + ')';
      }
    }

    if (t >= END) { finish(); return; }
    last = now;
    raf = window.requestAnimationFrame(frame);
  }

  /* ---------- lifecycle --------------------------------------------------- */

  function finish() {
    if (ended) return;
    ended = true;
    if (raf) window.cancelAnimationFrame(raf);
    if (safety) window.clearTimeout(safety);
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onVis);
    el.removeEventListener('pointerdown', onSkip, true);
    el.removeEventListener('touchstart', onSkip, true);
    el.removeEventListener('wheel', onWheel, { passive: false });
    el.removeEventListener('touchmove', onWheel, { passive: false });
    if (ready) { try { ready.disconnect(); } catch (e) {} }
    if (el.parentNode) el.parentNode.removeChild(el);
    root.classList.remove('ng-intro-on');
    dust = null;
  }

  /* Skip is instant: the overlay fades over 200ms and the site is there. */
  function skip() {
    if (ended || skipping) return;
    skipping = true;
    if (raf) window.cancelAnimationFrame(raf);
    el.style.transition = 'opacity 200ms linear';
    el.style.opacity = '0';
    window.setTimeout(finish, 210);
  }

  function onSkip(e) { skip(); }
  function onKey(e) {
    if (e.key === 'Tab' || e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
    skip();
  }
  function onWheel(e) { if (e.cancelable) e.preventDefault(); skip(); }
  function onVis() {
    var now = performance.now();
    if (document.visibilityState === 'hidden') { hiddenAt = now; return; }
    if (!painted) {
      t0 = now; last = now;
      /* the safety net is measured from the same moment as the clock, so a slow first frame cannot
         make it fire early and cut the arrival it is meant to be a backstop for */
      if (!safetyStarted) { safetyStarted = true; window.clearTimeout(safety); safety = window.setTimeout(finish, END + 2500); }
    }
    else if (hiddenAt) { t0 += now - hiddenAt; hiddenAt = 0; }
  }

  /* The arrival ends when the page is ready, not on a clock that outlasts readiness.
     Measured 13 December on a throttled phone profile: the overlay was on screen for 7,220 ms while
     the app's own content was readable at 3,100 ms, so a reader who did nothing watched a splash for
     four seconds after there was a page to read. data-ng-app is the marker the app sets once it has
     rendered (src/main.tsx), so that is the signal. The minimum keeps the arrival visible rather than
     flashing past on a fast connection, and END below stays as the outer safety net for a page that
     never signals ready at all. */
  var MIN_ON_SCREEN = 1400;
  var insertedAt = performance.now();
  var ready = null;
  try {
    ready = new MutationObserver(function () {
      if (!root.hasAttribute('data-ng-app')) return;
      var age = performance.now() - insertedAt;
      if (age >= MIN_ON_SCREEN) skip();
      else window.setTimeout(skip, MIN_ON_SCREEN - age);
    });
    ready.observe(root, { attributes: true, attributeFilter: ['data-ng-app'] });
    if (root.hasAttribute('data-ng-app')) ready.takeRecords();
  } catch (e) { ready = null; }

  el.addEventListener('pointerdown', onSkip, true);
  el.addEventListener('touchstart', onSkip, true);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('touchmove', onWheel, { passive: false });
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('visibilitychange', onVis);
  safety = window.setTimeout(finish, END + 2500);

  function begin() {
    if (ended) return;
    /* The clock starts at the first painted frame, not at parse. Starting it at parse spent the
       arrival before it could be seen on a slow device: on a throttled phone the overlay was gone
       by 2.2s of wall clock and the visitor met the site with no arrival at all. A clock that runs
       before there is a frame to run it on measures the network, not the animation. */
    t0 = 0;
    last = 0;
    raf = window.requestAnimationFrame(frame);
  }

  /* the mask must be measured with the final font in place, so the dust lands
     on the letters it will become */
  var started = false;
  function once() { if (started) return; started = true; begin(); }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(once, once);
    window.setTimeout(once, 700);
  } else {
    once();
  }
})();
