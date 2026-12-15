/* The prerendered route body, kept visible until the route's own chunk is ready.

   Two facts together produced the gap measured on 15 December: createRoot() wipes #root's children
   at its first commit, and every route component is a lazy import. So the prerendered page was on
   screen, then the app took the container and the route boundary rendered `null` until the chunk
   arrived - 4.4 seconds of no attribution on /credits/ on a throttled phone, with the HTML transfer
   finished at 1.3 s. The content did not change; it was removed and then put back.

   So the prerendered <main> is captured before React takes the container and rendered as the
   Suspense fallback for the first route only. It unmounts the instant the real component commits,
   so nothing is shown twice and no heading is duplicated, and a reader whose chunk never arrives
   keeps readable content instead of an empty page. In-app navigation keeps the old behaviour: the
   capture is consumed once, because showing the previous page's body under a new URL would be worse
   than a brief blank.
*/
let html = '';
let consumed = false;

export function capturePrerenderedMain(root: HTMLElement | null) {
  const main = root && root.querySelector('main');
  html = main ? main.innerHTML : '';
}

export function takePrerenderedMain(): string {
  if (consumed) return '';
  consumed = true;
  return html;
}
