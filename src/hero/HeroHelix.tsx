import React, { useEffect, useState } from 'react';

const Strands = React.lazy(() => import('./Strands').then((m) => ({ default: m.Strands })));

/**
 * The field is decoration, so it is the last thing to arrive: three.js and the shader are their own
 * chunk, mounted once the page has loaded and the browser is idle. The hero paints without it, and
 * the canvas fades in under the copy rather than holding the first frame back.
 * ?lite=1 leaves the page with no 3D at all, the same escape hatch the heart and the backdrop use.
 */
export function HeroHelix() {
  const [mount, setMount] = useState(false);

  useEffect(() => {
    if (/(?:^|[?&])lite=1/.test(window.location.hash || window.location.search)) return;
    const w = window as any;
    let id: any = 0;
    let done = false;
    const start = () => {
      if (done) return;
      done = true;
      id = w.requestIdleCallback ? w.requestIdleCallback(() => setMount(true), { timeout: 2500 }) : window.setTimeout(() => setMount(true), 700);
    };
    const onLoad = () => start();
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', onLoad, { once: true });
    return () => {
      done = true;
      window.removeEventListener('load', onLoad);
      if (w.cancelIdleCallback && w.requestIdleCallback) w.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };
  }, []);

  if (!mount) return null;
  return <React.Suspense fallback={null}><Strands /></React.Suspense>;
}

export default HeroHelix;
