/* The prerendered body of the page the reader actually loaded, kept visible until the route's own
   chunk is ready.

   Two facts together produced the gap measured on 15 December: createRoot() wipes #root's children
   at its first commit, and every route component is a lazy import. So the prerendered page was on
   screen, the app took the container, the route boundary rendered `null` while the chunk loaded, and
   the content came back seconds later. Nothing was slow about the content; it was removed and put
   back.

   The first attempt captured `#root main` and rendered nothing, because the prerendered pages for
   this route contain no <main> at all - the SSR body is a bare <div class="wrap"> with the heading
   and the attribution in it. So the capture is #root's whole innerHTML, matched to the path it was
   captured for. Matching by path, rather than consuming the capture once, is what lets the fallback
   render on the mount that matters: React mounts the boundary before the route is parsed from the
   URL, so an earlier render legitimately has nothing to show.
*/
let html = '';
let path = '';

export function capturePrerenderedBody(root: HTMLElement | null) {
  /* #root holds the route body AND the site footer, and the fallback renders inside the app's own
     <main class="wrap">, so capturing all of #root would put a second footer inside main. The route
     body is the first element child, and its innerHTML is exactly what <main class="wrap"> holds once
     the real component renders - same markup, same nesting, so nothing shifts when it is replaced. */
  let captured = '';
  if (root) {
    /* Most prerendered pages put the body in a .wrap div, and the fallback renders inside the app's
       own <main class="wrap">, so the wrap's innerHTML is what goes back in - same markup, same
       nesting, nothing shifts. The pathway screens are the exception: their SSR body starts with the
       pathways sub-nav and has no .wrap at all, so the first-element rule captured the nav alone and
       the fallback showed a nav with an empty page under it. For those, take #root's whole content
       and drop the footer, which the app renders itself. */
    const wrap = root.querySelector('.wrap');
    if (wrap) captured = wrap.innerHTML;
    else {
      const clone = root.cloneNode(true) as HTMLElement;
      const foot = clone.querySelector('footer');
      if (foot) foot.remove();
      captured = clone.innerHTML;
    }
  }
  html = captured;
  try { path = window.location.pathname; } catch { path = ''; }
}

export function prerenderedBodyFor(nowPath: string): string {
  return html && nowPath === path ? html : '';
}
