import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
/* Order is the cascade: tokens define the scales, style.css is the product
   stylesheet, ui.css and fig.css are the primitives that win over the older
   per-section rules, then the exam shells and the motion layer. The exam
   shells sit after the product layer on purpose: they must never inherit it. */
import './tokens.css';
import './base.css';
import './style.css';
import './ui.css';
import './fig.css';
import './exam.css';
import './motion.css';
import './scene/scene.css';
import './hero/hero.css';
import './bg/bg.css';
import { MantineProvider, createTheme } from '@mantine/core';
import { App } from './App';
import { capturePrerenderedBody, prerenderedBodyFor } from './prerenderedBody';
import { BANK_GROUP, installChunkRecovery, reloadForMissingChunk } from './chunkReload';

/* A publish replaces every hashed file, so a tab that is already open holds chunk URLs that no
   longer exist: the dynamic import 404s and the route renders with nothing in it. Vite fires
   `vite:preloadError` when that happens, on every lazy route in the app. The reload-once rule lives
   in src/chunkReload.ts now, because the route boundary hits the same failure by a different route
   and two copies of the rule drifted: this one reloaded inside ten seconds and never looked at the
   path, so a second section opened in the same tab could reload the page again and again. What is
   left here is the screen to show when the retry was already spent. */
function chunkFailureScreen() {
  const root = document.getElementById('root');
  if (!root) return;
  /* The page the reader loaded, if this is the page they loaded. Wiping #root to say "this did not
     finish loading" took the attribution off the screen along with everything else; keeping the
     prerendered body above the message means the page still says what it is while it says it is
     broken. The message drops to an h2 in that case, so the document keeps one h1 - the body's. */
  const keep = prerenderedBodyFor(window.location.pathname);
  /* The opening screen is a fixed, full-viewport overlay at z-index 2147483000 and it only comes
     down when the app reports that it mounted - which, when a chunk failed, never happens. So the
     card and the kept body were behind an opaque overlay and the reader saw the background and
     nothing else. Take the overlay down here: this screen exists precisely because the app will not
     mount, so nothing else is going to lower it. */
  try {
    document.documentElement.classList.remove('ng-intro-on');
    const intro = document.getElementById('ng-intro');
    if (intro) (intro as HTMLElement).style.display = 'none';
  } catch { /* the overlay is a nicety; the card below is the point */ }
  /* The wave-field poster is a fixed, full-viewport image at z-index 0, and the app is what takes
     it down: src/bg/BgLayer removes it and living-background.js fades it. Both live inside the route
     content, so a failed route chunk means nothing ever takes it down - the page underneath was
     correct and complete the whole time, and the reader got a wave field with no page under it.
     The document's own fail-open does not cover this: it waits for data-ng-app, which the entry sets
     as soon as it renders the shell, long before any route chunk arrives. Drop the poster here, the
     same way the app does, and let the kept body through. */
  try {
    const poster = document.getElementById('ng-poster');
    if (poster) {
      poster.classList.add('ng-poster-out');
      (poster as HTMLElement).style.opacity = '0';
    }
  } catch { /* same: the card is the point */ }
  root.innerHTML = '';
  /* The notice goes first, as a compact banner, and the kept page follows it. Below the body it was
     twenty screens of Credits before the reader met the one line explaining why nothing worked. */
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.setAttribute('style', 'position:relative;z-index:2;padding:20px 20px 22px;background:#080e0f;border-bottom:1px solid rgba(45,212,191,.28);color:#e6f6f3;font:16px/1.6 "Inter Variable",system-ui,sans-serif');
  box.innerHTML = (keep ? '<h2 style="font-size:19px;margin:0 0 8px">This page did not finish loading</h2>' : '<h1 style="font-size:19px;margin:0 0 8px">This page did not finish loading</h1>')
    + '<p style="margin:0 0 14px;color:#9fb3ae;max-width:52ch">Part of this page could not be downloaded. That is usually a weak connection rather than anything wrong with the site. Try again. If it keeps happening, a newer version may have been published while this tab was open.</p>'
    + '<a href="" style="display:inline-block;padding:10px 18px;border-radius:12px;background:#2dd4bf;color:#04100f;font-weight:700;text-decoration:none">Try again</a>';
  root.appendChild(box);
  if (keep) {
    /* Above the poster's stacking level on purpose. The poster is position:fixed at z-index 0 and it
       has pointer-events:none, so it never answers a hit test - which is how a covered page reads as
       visible to everything except the eye. Sitting the kept body at z-index 1 means the page shows
       even if a poster outlives this function. */
    const body = document.createElement('div');
    body.setAttribute('style', 'position:relative;z-index:1');
    body.innerHTML = keep;
    root.appendChild(body);
  }
}

window.addEventListener('vite:preloadError' as any, ((event: Event) => {
  event.preventDefault();
  /* The payload is an Error for a failed dynamic import and an event or string for a failed
     preload link, so JSON.stringify alone turns the first one into "{}" and loses the URL. Read
     every shape: the message carries the chunk URL for an import error. */
  const detail: any = (event as any)?.payload ?? (event as any)?.detail ?? '';
  const where: string[] = [];
  if (typeof detail === 'string') where.push(detail);
  else if (detail) {
    if (detail.message) where.push(String(detail.message));
    if (detail.url) where.push(String(detail.url));
    if (detail.filename) where.push(String(detail.filename));
  }
  try { where.push(JSON.stringify(detail)); } catch { /* circular or unstringifiable */ }
  /* A bank group is not a route chunk. When one fails the practice screen can say which section did
     not arrive and retry that module; reloading the tab would re-fetch the same group over the same
     bad link, which is the loop this handler exists to avoid. So a bank group failure is left to the
     route, and only everything else takes the reload-once path. */
  if (BANK_GROUP.test(where.join(' '))) return;
  if (reloadForMissingChunk()) return;
  chunkFailureScreen();
}) as EventListener);

const theme = createTheme({
  primaryColor: 'brand',
  colors: { brand: ['#e6f6f3','#c6ebe4','#9fdcd1','#72cbbd','#4bb9a8','#2dd4bf','#14b8a6','#0f766e','#0b625c','#084e49'] },
  fontFamily: 'Inter Variable, system-ui, sans-serif',
  headings: { fontFamily: 'Plus Jakarta Sans Variable, Inter Variable, sans-serif', fontWeight: '800' },
  defaultRadius: 'md',
  /* One closed set, the 4/8 grid the composed sites in this class use: 4, 8, 12, 16, 24, 32, 48, 64,
     96, 128. Mantine's default has no token above 32 and its xs is 10, so every section ended up with
     its own hand-picked pixel value. xs-xl keep their meaning (8-32) and the four larger steps are
     named so nothing new has to invent a number. */
  spacing: { xs: '8px', sm: '12px', md: '16px', lg: '24px', xl: '32px', '2xl': '48px', '3xl': '64px', '4xl': '96px', '5xl': '128px' } as any,
});
/* Capture the prerendered route body BEFORE createRoot takes the container: its first commit wipes
   #root's children, and the route chunk has not arrived yet. See src/prerenderedBody.ts. */
const __host = document.getElementById('root')!;
capturePrerenderedBody(__host);
/* A stale tab is recovered here, before the first paint: the listener catches a chunk that fails
   outside a React boundary, and the boundary in App handles the route chunks. */
installChunkRecovery();

const __root = createRoot(__host);
__root.render(<MantineProvider theme={theme} forceColorScheme="dark"><App /></MantineProvider>);
/* The document's own bootstrap (inline in index.html) has to know that the app really mounted, not
   merely that #root has children: the prerendered HTML fills #root before any script runs, so a
   child count cannot tell a working page from a dead one. This is the one signal that means "the
   entry ran and rendered", and the bootstrap disarms on it. */
requestAnimationFrame(() => { try { document.documentElement.setAttribute('data-ng-app', 'ready'); } catch { /* the marker is a nicety */ } });
