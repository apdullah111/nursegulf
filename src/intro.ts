/* The opening screen.

   The user asked for this on 7 Dec, in his words: a start screen on first open, neon text reading
   "This website was designed by Abdullah Hassan, a nursing student at the Egyptian-Chinese
   University.", then a dissolve like dust, and then the site appears normally. On 10 Dec 18:36 he
   asked for it slower. So: the letters scatter in, gather into the line, hold, scatter out again,
   and only then does the site show.

   Rules this keeps:
   - The words are his, exactly, English. Nothing is added, nothing is reworded.
   - Only position and opacity move (intro.css). Font, size, spacing and the words themselves are
     the line as it would read with no animation at all.
   - It shows once per browser, on the first open. `?intro=1` shows it again, which is how it gets
     looked at after a change.
   - A click, a key or a scroll ends it at once. A reader who does not want to wait never has to.
   - prefers-reduced-motion gets the line with no travel: it is simply there, holds, and goes.

   The timings are the slow ones the second ask implies: about ten seconds from first letter to a
   clean site, of which the line sits still for 3.6 of them. */

import './intro.css';

export const INTRO_LINE = 'This website was designed by Abdullah Hassan, a nursing student at the Egyptian-Chinese University.';
export const INTRO_SEEN_KEY = 'ng.intro.v1';

/* Phase lengths in ms. The whole sequence is derived from these, so slowing it down is one edit. */
const LETTER_STAGGER = 14;   // between one letter and the next
const SCATTER_IN = 900;      // the letters are already scattered when they arrive
const GATHER = 1600;         // they travel into the line
const HOLD = 3600;           // the line sits still (the 3-4 s asked for)
const SCATTER_OUT = 1300;    // they leave again
const FADE_OUT = 600;        // the screen itself goes
const REDUCED_HOLD = 2600;

function rnd(span: number): number {
  return (Math.random() * 2 - 1) * span;
}

function buildLine(): { root: HTMLDivElement; letters: HTMLSpanElement[] } {
  const root = document.createElement('div');
  root.className = 'ng-intro';
  root.setAttribute('role', 'presentation');
  const line = document.createElement('p');
  line.className = 'ng-intro-line';
  line.setAttribute('aria-label', INTRO_LINE);
  const letters: HTMLSpanElement[] = [];
  let n = 0;
  for (const word of INTRO_LINE.split(' ')) {
    const w = document.createElement('span');
    w.className = 'ng-intro-word';
    w.setAttribute('aria-hidden', 'true');
    for (const ch of word) {
      const s = document.createElement('span');
      s.className = 'ng-intro-ch';
      s.textContent = ch;
      /* Where the letter starts, where it goes when it leaves, and when it moves. */
      const startX = rnd(180);
      const startY = rnd(150);
      s.style.setProperty('--dx', startX.toFixed(1) + 'px');
      s.style.setProperty('--dy', startY.toFixed(1) + 'px');
      s.style.setProperty('--dr', rnd(18).toFixed(1) + 'deg');
      s.style.setProperty('--ds', (0.86 + Math.random() * 0.3).toFixed(2));
      s.style.setProperty('--d', n * LETTER_STAGGER + 'ms');
      s.style.setProperty('--ox', rnd(220).toFixed(1) + 'px');
      s.style.setProperty('--oy', rnd(190).toFixed(1) + 'px');
      s.style.setProperty('--or', rnd(22).toFixed(1) + 'deg');
      s.style.setProperty('--do', n * (LETTER_STAGGER - 4) + 'ms');
      letters.push(s);
      w.appendChild(s);
      n += 1;
    }
    line.appendChild(w);
  }
  root.appendChild(line);
  return { root, letters };
}

export function shouldShowIntro(): boolean {
  try {
    const forced = new URLSearchParams(location.search).get('intro');
    if (forced === '1') return true;
    return localStorage.getItem(INTRO_SEEN_KEY) !== '1';
  } catch {
    return false;
  }
}

function markSeen(): void {
  try { localStorage.setItem(INTRO_SEEN_KEY, '1'); } catch { /* private mode: the screen just shows again */ }
}

/* Returns a function that ends the screen immediately, so a caller (or a test) can close it. */
export function mountIntro(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (!shouldShowIntro()) return () => {};

  const reduced = (() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  })();

  const { root } = buildLine();
  document.body.appendChild(root);
  document.body.style.overflow = 'hidden';

  const timers: number[] = [];
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    for (const t of timers) window.clearTimeout(t);
    document.removeEventListener('keydown', onSkip, true);
    document.removeEventListener('wheel', onSkip, true);
    root.removeEventListener('click', onSkip);
    document.body.style.overflow = '';
    markSeen();
  };

  const leave = () => {
    if (closed) return;
    root.classList.add('is-out');
    timers.push(window.setTimeout(close, FADE_OUT));
  };

  function onSkip() {
    if (closed) return;
    root.classList.add('is-out');
    timers.push(window.setTimeout(close, FADE_OUT));
  }

  root.addEventListener('click', onSkip);
  document.addEventListener('keydown', onSkip, true);
  document.addEventListener('wheel', onSkip, { capture: true, passive: true });

  if (reduced) {
    root.classList.add('is-visible', 'is-gathered', 'is-lit');
    timers.push(window.setTimeout(leave, REDUCED_HOLD));
    return onSkip;
  }

  const at = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, ms)); };
  const lastLetter = (INTRO_LINE.replace(/ /g, '').length - 1) * LETTER_STAGGER;

  at(60, () => root.classList.add('is-visible', 'is-lit'));
  at(60 + SCATTER_IN, () => root.classList.add('is-gathered'));
  at(60 + SCATTER_IN + lastLetter + GATHER + HOLD, () => root.classList.add('is-scattering'));
  at(60 + SCATTER_IN + lastLetter + GATHER + HOLD + SCATTER_OUT, leave);

  return onSkip;
}
