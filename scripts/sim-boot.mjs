/* The /sim page's first frame, written by scripts/prerender.mjs.

   sim/index.html is a build artifact: prerender writes it from the Vite shell, so the paint has to
   come from the build and not from a file sitting next to the page. The CSS goes into the head
   before the app's stylesheet link (which the same hook stops render-blocking, with a noscript copy
   so a visitor without JavaScript still gets a styled page), and the markup goes in as the first
   thing in the body, ahead of #root.

   Nothing here claims progress: no percentage, no countdown, no stage names. The line says what is
   happening and the screen leaves when the app is ready, not on a timer. */

export const SIM_BOOT_CSS = `
<!-- The bay paints from the document, not from the bundle. /sim is the one route where the first
     second is spent waiting for a 207 KB entry chunk, and until this existed that second was the
     landing page's own copy showing through, which is not what a visitor who asked for the ICU
     should see. The monitor field, the kicker and the line are written into the served HTML with
     their CSS inline, before the app's stylesheet, so the first paint depends on nothing but the
     document. The app's own loading screen (src/sim/SimLoading.tsx) is the same picture at the same
     sizes, and the handover script at the end of the body swaps one for the other inside a single
     task, at the same trace position, with no fade and no frame where both are on screen. -->
<style id="ng-boot-css">
  #ng-boot{position:fixed;inset:0;z-index:2147482001;display:flex;align-items:center;justify-content:center;
    background:#070d10;overflow:hidden;contain:layout paint style;cursor:default;
    font-family:Inter Variable,system-ui,-apple-system,sans-serif;color:#dceef2;
    -webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
  #ng-boot::before{content:'';position:absolute;inset:-20%;pointer-events:none;
    background:radial-gradient(58% 40% at 50% 48%,rgba(19,148,135,.17),rgba(19,148,135,.05) 54%,transparent 76%)}
  #ng-boot::after{content:'';position:absolute;inset:0;pointer-events:none;
    background:radial-gradient(120% 90% at 50% 50%,transparent 46%,rgba(3,7,9,.55) 100%)}
  #ng-boot .nb-stack{position:relative;width:100%;max-width:720px;display:flex;flex-direction:column;
    align-items:center;padding:0 0 max(8px,env(safe-area-inset-bottom,0px))}
  #ng-boot .nb-kick{margin:0 0 clamp(18px,4.4vh,30px);font-size:10px;line-height:1;font-weight:700;
    letter-spacing:.34em;text-transform:uppercase;color:#7f979b}
  #ng-boot .nb-strip{position:relative;width:100%;
    -webkit-mask-image:linear-gradient(90deg,transparent,#000 13%,#000 87%,transparent);
    mask-image:linear-gradient(90deg,transparent,#000 13%,#000 87%,transparent)}
  #ng-boot .nb-grid{position:absolute;inset:0;pointer-events:none;
    background-image:linear-gradient(rgba(45,212,191,.05) 1px,transparent 1px),
      linear-gradient(90deg,rgba(45,212,191,.05) 1px,transparent 1px),
      linear-gradient(rgba(45,212,191,.09) 1px,transparent 1px),
      linear-gradient(90deg,rgba(45,212,191,.09) 1px,transparent 1px);
    background-size:12px 12px,12px 12px,60px 60px,60px 60px;
    -webkit-mask-image:linear-gradient(180deg,transparent,#000 16%,#000 84%,transparent);
    mask-image:linear-gradient(180deg,transparent,#000 16%,#000 84%,transparent)}
  #ng-boot .nb-row{position:relative;display:flex;width:256%;will-change:transform;
    animation:nb-scroll 3.2s linear infinite}
  #ng-boot .nb-row svg{display:block;flex:0 0 50%;width:50%;height:auto}
  #ng-boot .nb-glow{fill:none;stroke:rgba(45,212,191,.07);stroke-width:14;stroke-linecap:round;stroke-linejoin:round}
  #ng-boot .nb-mid{fill:none;stroke:rgba(45,212,191,.22);stroke-width:3.6;stroke-linecap:round;stroke-linejoin:round}
  #ng-boot .nb-line{fill:none;stroke:#b6fff2;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
  #ng-boot .nb-label{display:flex;align-items:center;gap:10px;margin:clamp(16px,3.6vh,26px) 0 0;
    font-size:15px;line-height:1.3;font-weight:600;letter-spacing:.004em;color:#dceef2}
  #ng-boot .nb-dot{width:7px;height:7px;border-radius:50%;flex:none;background:#2dd4bf;
    box-shadow:0 0 0 3px rgba(45,212,191,.13),0 0 12px rgba(45,212,191,.55);
    animation:nb-pulse 1.6s ease-in-out infinite}
  @keyframes nb-scroll{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}
  @keyframes nb-pulse{0%,100%{opacity:.4;transform:scale(.82)}50%{opacity:1;transform:scale(1)}}
  @media (prefers-reduced-motion: reduce){#ng-boot .nb-row,#ng-boot .nb-dot{animation:none}}
</style>
<noscript><style>#ng-boot{display:none}</style></noscript>`;

export const SIM_BOOT_BODY = `
<div id="ng-boot" role="status" aria-live="polite">
  <div class="nb-stack">
    <p class="nb-kick" aria-hidden="true">ICU &middot; ADULT</p>
    <div class="nb-strip" aria-hidden="true">
      <div class="nb-grid"></div>
      <div class="nb-row">
        <svg viewBox="0 0 720 200" width="720" height="200" focusable="false" aria-hidden="true">
          <use class="nb-glow" href="#nb-ecg" /><use class="nb-mid" href="#nb-ecg" /><use class="nb-line" href="#nb-ecg" />
        </svg>
        <svg viewBox="0 0 720 200" width="720" height="200" focusable="false" aria-hidden="true">
          <use class="nb-glow" href="#nb-ecg" /><use class="nb-mid" href="#nb-ecg" /><use class="nb-line" href="#nb-ecg" />
        </svg>
      </div>
    </div>
    <p class="nb-label"><span class="nb-dot" aria-hidden="true"></span>Preparing the bay&hellip;</p>
  </div>
</div>
<svg width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;overflow:hidden">
  <defs><path id="nb-ecg" d="M0 118L14 118C18 118 20 107 24 107C28 107 30 118 34 118L52 118L57 133L63 42L69 141L75 118L96 118C102 118 106 95 114 95C122 95 126 118 132 118L180 118M180 118L194 118C198 118 200 107 204 107C208 107 210 118 214 118L232 118L237 133L243 42L249 141L255 118L276 118C282 118 286 95 294 95C302 95 306 118 312 118L360 118M360 118L374 118C378 118 380 107 384 107C388 107 390 118 394 118L412 118L417 133L423 42L429 141L435 118L456 118C462 118 466 95 474 95C482 95 486 118 492 118L540 118M540 118L554 118C558 118 560 107 564 107C568 107 570 118 574 118L592 118L597 133L603 42L609 141L615 118L636 118C642 118 646 95 654 95C662 95 666 118 672 118L720 118" /></defs>
</svg>
<script id="ng-boot-handover">
/* One frame, no fade. The moment the app's own loading screen exists in the document, this puts its
   trace at the position the static one had reached, drops the component's entrance (the static
   paint already made it) and takes the static paint out - all inside the same task, so no frame is
   ever painted with both.

   Three ways out that do not involve the overlay. The briefing (.sim-begin) being on screen means
   the bay is ready, so if no overlay follows within 600ms there is nothing left to wait for. If the
   entry chunk fails and the honest failure screen appears, the static paint goes at once. And if
   the app has still not signalled at the poster's own deadline, this leaves with it: index.html's
   fail-open (POSTER_WAIT_MS) lets the prerendered page through at 12s when nothing has mounted, and
   a static screen sitting above the page it just uncovered would undo exactly that. */
(function () {
  var DEADLINE_MS = 12000;
  var stat = document.getElementById('ng-boot');
  if (!stat) return;
  var dropped = false, mo = null, grace = null, watch = null;
  function mounted() { return document.documentElement.hasAttribute('data-ng-app'); }
  function drop() {
    if (dropped) return;
    dropped = true;
    if (grace) clearTimeout(grace);
    if (watch) clearInterval(watch);
    if (mo) mo.disconnect();
    if (stat.parentNode) stat.parentNode.removeChild(stat);
  }
  function phase(fromEl, toEl) {
    if (!fromEl || !toEl || !fromEl.getAnimations || !toEl.getAnimations) return;
    var a = fromEl.getAnimations()[0], b = toEl.getAnimations()[0];
    if (a && b && typeof a.currentTime === 'number') b.currentTime = a.currentTime;
  }
  function align(live) {
    /* the trace and the dot are the only things moving, and they are named differently on each
       side (nb-* here, ng-simboot-* in the component), so they are paired by element */
    phase(stat.querySelector('.nb-row'), live.querySelector('.ng-simboot-row'));
    phase(stat.querySelector('.nb-dot'), live.querySelector('.ng-simboot-dot'));
    var stack = live.querySelector('.ng-simboot-stack');
    if (stack) stack.style.animation = 'none';
  }
  function look() {
    if (dropped) return;
    var live = document.querySelector('.ng-simboot');
    if (live) { align(live); drop(); return; }
    if (document.getElementById('ng-entry-fail')) { drop(); return; }
    if (!grace && document.querySelector('.sim-begin')) grace = setTimeout(drop, 600);
  }
  look();
  mo = new MutationObserver(look);
  mo.observe(document.body, { childList: true, subtree: true });
  setTimeout(function () { if (!mounted()) drop(); }, DEADLINE_MS);
  /* the app is alive but never put its overlay up: the sim itself is on screen, so there is nothing
     left for this to cover */
  watch = setInterval(function () {
    if (dropped) { clearInterval(watch); return; }
    if (mounted() && !document.querySelector('.ng-simboot') && document.querySelector('.sim-page')) drop();
  }, 400);
})();
</script>`;
