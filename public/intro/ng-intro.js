/* ==========================================================================
   NurseGulf opening screen  ·  ng-intro.js
   A neon sign ignites, holds, then lets go into dust and reveals the site.

   Rules it is built to:
   - Never delays the app. The site is already parsed and hydrating behind it;
     this file only paints an overlay and removes it.
   - Runs on the site root only, once per browser session. The decision is made
     by the tiny inline script in <head> (it sets .ng-intro-on on <html>), so a
     deep link or a reload never reaches this code at all.
   - Click / tap / key / scroll skips it.
   - prefers-reduced-motion: the words appear, hold, and fade. No dust.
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

  var stage  = el.querySelector('.ngi-stage');
  var bg     = el.querySelector('.ngi-bg');
  var spill  = el.querySelector('.ngi-spill');
  var hint   = el.querySelector('.ngi-hint');
  var bloom  = el.querySelector('.ngi-bloom');
  var cvs    = el.querySelector('.ngi-dust');
  var signs  = [].slice.call(el.querySelectorAll('.ngi-sign')).filter(function (p) {
    return p.getClientRects().length > 0;
  });
  if (!signs.length) { finish(); return; }

  /* Timeline in ms from start. Tuned so the whole thing is over in under 2.8s:
     ignition 160-800, hold to 1700, dissolve 1700-2750. */
  var T = reduce
    ? { bgIn: 300, ign: 0,   hold: 1250, dis: 620, out: 520 }
    : { bgIn: 240, ign: 640, hold: 900,  dis: 1050, out: 600 };

  var IGN0 = reduce ? 0 : 160;
  var DIS0 = IGN0 + T.ign + T.hold;
  var OUT0 = DIS0 + (reduce ? 120 : 320);
  var END  = DIS0 + T.dis;
  if (OUT0 + T.out > END) END = OUT0 + T.out + 40;

  var t0 = 0, hiddenAt = 0, painted = false, fast = false, ended = false;
  var raf = 0, last = 0, dust = null, safety = 0, dustTried = false;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  /* ---------- reading the sign off the page ------------------------------- */

  /* Walks the rendered text character by character so the mask uses the real
     glyph positions, not a font guess. Groups characters into visual lines by
     their box top, so wrapping at any width is handled. */
  function measure() {
    var out = [];
    for (var s = 0; s < signs.length; s++) {
      var p = signs[s];
      var cs = window.getComputedStyle(p);
      var dir = cs.direction === 'rtl' ? 'rtl' : 'ltr';
      var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      var walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, null, false);
      var node, chars = [];
      while ((node = walker.nextNode())) {
        var data = node.nodeValue;
        for (var i = 0; i < data.length; i++) {
          var ch = data.charAt(i);
          var rng = document.createRange();
          rng.setStart(node, i); rng.setEnd(node, i + 1);
          var rects = rng.getClientRects();
          if (!rects.length) { chars.push({ ch: ch }); continue; }
          var rc = rects[0];
          chars.push({ ch: ch, l: rc.left, r: rc.right, t: rc.top, b: rc.bottom, h: rc.height });
        }
      }
      var lines = [], cur = null;
      for (var k = 0; k < chars.length; k++) {
        var c = chars[k];
        if (c.l === undefined) { if (cur) cur.text += c.ch; continue; }
        if (!cur || Math.abs(c.t - cur.t) > Math.max(5, c.h * 0.4)) {
          cur = { text: '', t: c.t, b: c.b, l: c.l, r: c.r, chars: [] };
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
        if (!ln.text) continue;
        ln.font = font; ln.dir = dir;
        out.push(ln);
      }
    }
    return out;
  }

  /* Paints the same text into an offscreen canvas so we can read its pixels.
     LTR lines are drawn glyph by glyph at their measured x, so the mask cannot
     drift from the real text. Arabic is drawn as a whole line: drawing it
     character by character would break the joins. */
  function drawMask(ctx, lines, ox, oy) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      ctx.font = ln.font;
      ctx.direction = ln.dir;
      var y = (ln.t + ln.b) / 2 - oy;
      if (ln.dir === 'rtl') {
        ctx.textAlign = 'right';
        ctx.fillText(ln.text, ln.r - ox, y);
      } else {
        ctx.textAlign = 'left';
        for (var k = 0; k < ln.chars.length; k++) {
          var c = ln.chars[k];
          if (c.ch === ' ') continue;
          ctx.fillText(c.ch, c.l - ox, (c.t + c.b) / 2 - oy);
        }
      }
    }
  }

  /* ---------- dust -------------------------------------------------------- */

  function buildDust() {
    var W = Math.round(window.innerWidth), H = Math.round(window.innerHeight);
    if (W < 2 || H < 2) return null;
    var lines = measure();
    if (!lines.length) return null;

    var m = document.createElement('canvas');
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.l < x0) x0 = ln.l; if (ln.r > x1) x1 = ln.r;
      if (ln.t < y0) y0 = ln.t; if (ln.b > y1) y1 = ln.b;
    }
    var M = 120;
    var bx = Math.max(0, Math.floor(x0 - M)), by = Math.max(0, Math.floor(y0 - M));
    var bw = Math.min(W - bx, Math.ceil((x1 - x0) + 2 * M));
    var bh = Math.min(H - by, Math.ceil((y1 - y0) + 2 * M));
    if (bw < 8 || bh < 8) return null;

    /* the mask is only as big as the sign plus room for the dust to travel */
    m.width = bw; m.height = bh;
    var mctx = m.getContext('2d', { willReadFrequently: true });
    if (!mctx) return null;
    drawMask(mctx, lines, bx, by);
    var src = mctx.getImageData(0, 0, bw, bh).data;

    var cap = W < 560 ? 5200 : (W < 1100 ? 7200 : 9200);
    var step = 2, pts = [];
    for (var y = 0; y < bh; y += step) {
      var row = y * bw;
      for (var x = 0; x < bw; x += step) {
        var a = src[(row + x) * 4 + 3];
        if (a < 42) continue;
        pts.push(x + bx + (Math.random() - .5) * 1.6, y + by + (Math.random() - .5) * 1.6, a);
      }
    }
    var n = pts.length / 3;
    if (!n) return null;

    /* subsample down to the cap, evenly, so density stays honest */
    var keep = Math.min(n, cap), ratio = n / keep;
    var N = keep;
    var px = new Float32Array(N), py = new Float32Array(N);
    var vx = new Float32Array(N), vy = new Float32Array(N);
    var life = new Float32Array(N), delay = new Float32Array(N);
    var sz = new Uint8Array(N), cr = new Uint8Array(N), cg = new Uint8Array(N), cb = new Uint8Array(N);
    var ph = new Float32Array(N);
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, spanX = Math.max(1, x1 - x0);

    for (var p = 0; p < N; p++) {
      var idx = Math.floor(p * ratio) * 3;
      var qx = pts[idx] - bx, qy = pts[idx + 1] - by, qa = pts[idx + 2] / 255;

      px[p] = qx; py[p] = qy;
      vx[p] = (Math.random() - .5) * 46 + (pts[idx] - cx) / spanX * 30 + 8;
      vy[p] = (Math.random() - .5) * 32 - 3;

      /* a few motes rise like embers instead of falling like ash */
      var ember = Math.random() < .06;
      if (ember) { vy[p] = -18 - Math.random() * 26; vx[p] *= .6; }

      life[p] = (ember ? 1.45 : .62) + Math.random() * (ember ? .9 : .78);
      delay[p] = (pts[idx] - x0) / spanX * 70 + Math.random() * 90;
      sz[p] = (Math.random() < .55 ? 2 : 1);
      ph[p] = Math.random() * 6.283;

      /* hot white at the tube core, teal at the fringe */
      var k = qa;
      cr[p] = 45 + (242 - 45) * k;
      cg[p] = 212 + (255 - 212) * k;
      cb[p] = 191 + (253 - 191) * k;
    }

    var maxEnd = 0;
    for (var q = 0; q < N; q++) {
      var e = delay[q] + life[q] * 1000;
      if (e > maxEnd) maxEnd = e;
    }
    cvs.style.display = '';
    cvs.width = bw; cvs.height = bh;
    cvs.style.width = bw + 'px';
    cvs.style.height = bh + 'px';
    cvs.style.left = bx + 'px';
    cvs.style.top = by + 'px';
    var ctx = cvs.getContext('2d');
    if (!ctx) return null;
    var img = ctx.createImageData(bw, bh);

    return { W: bw, H: bh, N: N, px: px, py: py, vx: vx, vy: vy, life: life,
             delay: delay, sz: sz, ph: ph, cr: cr, cg: cg, cb: cb, ctx: ctx, img: img,
             buf: new Uint32Array(img.data.buffer), maxEnd: maxEnd };
  }

  var GRAV = 132;

  function stepDust(ms, dt) {
    var d = dust;
    if (!d) return;
    var buf = d.buf, W = d.W, H = d.H;
    d.img.data.fill(0);
    var t = ms / 1000, alive = 0;

    for (var i = 0; i < d.N; i++) {
      var age = ms - d.delay[i];
      if (age <= 0) continue;
      var u = age / (d.life[i] * 1000);
      if (u >= 1) continue;
      alive++;

      d.vy[i] += GRAV * dt;
      d.vx[i] += Math.sin(d.py[i] * 0.019 + t * 2.1 + d.ph[i]) * 16 * dt;
      d.vy[i] += Math.cos(d.px[i] * 0.017 + t * 1.6 + d.ph[i]) * 10 * dt;
      d.px[i] += d.vx[i] * dt;
      d.py[i] += d.vy[i] * dt;

      var ix = d.px[i] | 0, iy = d.py[i] | 0;
      if (ix < 0 || iy < 0 || ix >= W || iy >= H) continue;

      var f = Math.pow(1 - u, 1.25);
      if (u < 0.12) f = 1;
      var A = (f * 268) | 0;
      if (A > 255) A = 255;
      if (A < 6) continue;
      var o = (A << 24) | (d.cb[i] << 16) | (d.cg[i] << 8) | d.cr[i];
      var j = iy * W + ix;
      buf[j] = o;
      if (d.sz[i] === 2) {
        var o2 = (A * 0.62) | 0;
        o2 = (o2 << 24) | (d.cb[i] << 16) | (d.cg[i] << 8) | d.cr[i];
        if (ix + 1 < W) buf[j + 1] = o2;
        if (iy + 1 < H) { buf[j + W] = o2; if (ix + 1 < W) buf[j + W + 1] = o2; }
      }
    }
    d.ctx.putImageData(d.img, 0, 0);
    if (ms > d.maxEnd + 60) { cvs.style.display = 'none'; dust = null; }
  }

  /* ---------- the loop ---------------------------------------------------- */

  /* a neon tube does not come on cleanly: it stutters, then settles */
  function flicker(p) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    var s = Math.sin(p * 41.3) * Math.sin(p * 88.7 + 1.7) * Math.sin(p * 27.9 + .6);
    var v = s > -0.12 ? 1 : 0.04;
    if (p > .82) v = 1;
    return v;
  }

  function frame(now) {
    if (ended) return;
    var t = now - t0;
    if (document.visibilityState === 'visible') painted = true;

    /* the backdrop is solid from the first paint and is faded only at the
       reveal, so the site is never visible for a frame before the sign is up */

    /* ignition, staggered a little per line */
    var lit = 0;
    for (var i = 0; i < signs.length; i++) {
      var p = T.ign ? clamp((t - IGN0 - i * 90) / (T.ign - 90), 0, 1) : (t > 60 ? 1 : 0);
      var v = T.ign ? flicker(p) : 1;
      if (v > lit) lit = v;
      signs[i].style.opacity = v;
    }

    /* steady burn with a shallow breath */
    if (t > IGN0 + T.ign && t < DIS0) {
      var br = 0.955 + 0.045 * Math.cos((t - IGN0 - T.ign) / 460);
      for (var k = 0; k < signs.length; k++) signs[k].style.opacity = br;
      spill.style.opacity = 0.62 + 0.16 * Math.cos((t - IGN0 - T.ign) / 520);
    } else if (t <= IGN0 + T.ign) {
      spill.style.opacity = 0.62 * lit;
    }

    /* hint appears once the sign is readable */
    hint.style.opacity = clamp((t - (IGN0 + T.ign * .55)) / 420, 0, 1) * .9;

    /* dissolve */
    if (t >= DIS0) {
      if (!dust && !reduce && !dustTried) {
        dustTried = true;
        try { dust = buildDust(); } catch (e) { dust = null; }
      }
      var fade = fast ? 90 : 130;
      stage.style.opacity = 1 - clamp((t - DIS0) / fade, 0, 1);
      hint.style.opacity = (1 - clamp((t - DIS0) / 160, 0, 1)) * .9;
      spill.style.opacity = (1 - clamp((t - DIS0) / 300, 0, 1)) * .55;

      if (dust) {
        var dt = Math.min(0.05, (now - last) / 1000) || 0.016;
        stepDust(t - DIS0, dt);
      }

      if (!reduce) {
        var pb = clamp((t - DIS0) / 700, 0, 1);
        bloom.style.opacity = Math.sin(pb * Math.PI) * 0.85;
        bloom.style.transform = 'translate(-50%,-50%) scale(' + (0.5 + 1.05 * ease(pb)) + ')';
      }
    }

    /* the site comes through */
    if (t >= OUT0) {
      bg.style.opacity = 1 - ease(clamp((t - OUT0) / T.out, 0, 1));
    }

    if (t >= END) { finish(); return; }
    last = now;
    raf = window.requestAnimationFrame(frame);
  }

  function finish() {
    if (ended) return;
    ended = true;
    if (raf) window.cancelAnimationFrame(raf);
    if (safety) window.clearTimeout(safety);
    window.removeEventListener('keydown', onSkip, true);
    document.removeEventListener('visibilitychange', onVis);
    el.removeEventListener('pointerdown', onSkip, true);
    el.removeEventListener('wheel', onWheel, { passive: false });
    el.removeEventListener('touchmove', onWheel, { passive: false });
    if (el.parentNode) el.parentNode.removeChild(el);
    root.classList.remove('ng-intro-on');
    dust = null;
  }

  function skip() {
    if (ended) return;
    var now = performance.now();
    if (now - t0 < DIS0) {
      fast = true;
      T.dis = Math.min(T.dis, 620);
      T.out = Math.min(T.out, 420);
      t0 = now - DIS0;
      END = DIS0 + T.dis;
      OUT0 = DIS0 + 150;
    } else {
      finish();
    }
  }

  function onSkip(e) {
    if (e && e.type === 'keydown') {
      if (e.key === 'Tab' || e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
    }
    skip();
  }
  function onWheel(e) { if (e.cancelable) e.preventDefault(); }

  function onVis() {
    var now = performance.now();
    if (document.visibilityState === 'hidden') { hiddenAt = now; return; }
    if (!painted) { t0 = now; last = now; }
    else if (hiddenAt) { t0 += now - hiddenAt; hiddenAt = 0; }
  }

  el.addEventListener('pointerdown', onSkip, true);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('touchmove', onWheel, { passive: false });
  window.addEventListener('keydown', onSkip, true);
  document.addEventListener('visibilitychange', onVis);

  safety = window.setTimeout(finish, 6500);

  t0 = performance.now();
  last = t0;
  raf = window.requestAnimationFrame(frame);
})();
