import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prerenderedBodyFor } from './prerenderedBody';

/* The prerendered body of the page the reader actually loaded, shown while that route's chunk
   loads. It only matches the path it was captured for, so an in-app navigation shows nothing rather
   than the previous page's body, and it unmounts the moment the real component commits - no
   duplicate content, no second heading.

   WIDENED FROM CREDITS ALONE ON 21 DECEMBER 2026. Every prerendered route with a lazy chunk had the
   same gap: the page was on screen, the entry hydrated, and <main> went empty until the chunk
   landed. Measured on a throttled 390: /plan/ 2,695 ms, /pathways/ 2,367 ms, /documents/ 1,206 ms.
   The gap existed because this fallback answered only for credits.

   HELD, NOT STUCK. The body is the page the server sent, so its controls have no handlers behind
   them until the route commits. After HELD_LIMIT the body is made inert - no clicks, no focus - and
   a line above it says the page is still loading, with a way to retry. A chunk that never arrives
   must not leave a reader clicking a dead page. */
const HELD_LIMIT = 12000;
export function PrerenderedRouteBody({ fallback = null }: { fallback?: ReactNode }) {
  const html = prerenderedBodyFor(window.location.pathname);
  const [late, setLate] = useState(false);
  const held = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!html) return undefined;
    const t = window.setTimeout(() => setLate(true), HELD_LIMIT);
    return () => window.clearTimeout(t);
  }, [html]);
  useEffect(() => {
    const el = held.current;
    if (!el) return;
    if (late) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  }, [late]);
  if (!html) return <>{fallback}</>;
  return (
    <>
      {late && (
        <div
          role="status"
          style={{ position: 'relative', zIndex: 2, margin: '0 0 14px', padding: '12px 14px', borderRadius: 12, background: '#0b1a19', border: '1px solid rgba(45,212,191,.28)', color: '#e6f6f3', font: '15px/1.55 "Inter Variable",system-ui,sans-serif' }}
        >
          <b style={{ display: 'block', marginBottom: 4 }}>This page could not finish loading</b>
          The text below came with the page, but its controls are not live. That is usually a weak
          connection rather than anything wrong with the site.{' '}
          <a href="" style={{ color: '#2dd4bf', fontWeight: 700 }}>Try again</a>
        </div>
      )}
      <div ref={held} dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}
