import { prerenderedBodyFor } from './prerenderedBody';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PhotoWall } from './photos';
import { PHOTO_WALL } from './generated/photo-wall';
import {
  IconActivity, IconAlertTriangle, IconArrowLeft, IconArrowRight, IconBabyCarriage, IconBook, IconBrain,
  IconBriefcase, IconCalendarEvent, IconChartBar, IconFileCheck, IconFileText, IconSchool, IconCheck, IconChevronRight, IconUser, IconClock, IconDroplet, IconFlag, IconHeart, IconHeartbeat,
  IconLayersLinked, IconLeaf, IconListCheck, IconNotes, IconPill, IconPlayerPause, IconPlayerPlay, IconRotate,
  IconShieldCheck, IconStethoscope, IconTarget, IconUsers, IconX, IconDots, IconInfoCircle,
} from '@tabler/icons-react';
import { ensureKey, hasSession, keyAuthRefused } from './bank';
import { checkAttemptSession, SessionVerdict } from './session';
import { breakEndsAtOnResume, timeoutSentence } from './resume';
import { StartGateCard } from './StartGate';
import { openAccountCard } from './accountCard';
import { useItemKeys } from './keys';
import { Answer, Bank, answerIsBlank, clearFailedChunks, emptyAnswer, getSataRule, highlightAsked, isCorrect, Item, keyIsPending, keyMissing, itemsForSection, loadBank, loadBankFirstPass, loadBankSection, loadBankSummary, markSeen, onReviewReady, pickItems, pickMixed, preloadBank, preloadReview, readInlineSummary, readSeen, SataRule, scoreSata, sectionCounts, setSataRule } from './bank';
import { pickExamSet } from './examSet';
import { oneMemberPerFamily } from './families';
import type { ExamResult, ExamState } from './Exam';
/* Screens nobody lands on get their own chunk: the entry carries the landing, the practice loop and
   the shared parts, not the exam shells and the three feed pages. */
const Exam = React.lazy(() => import('./Exam').then((m) => ({ default: m.Exam })));
const SnleExam = React.lazy(() => import('./SnleExam').then((m) => ({ default: m.SnleExam })));
const NclexExam = React.lazy(() => import('./NclexExam'));
const Review = React.lazy(() => import('./Review').then((m) => ({ default: m.Review })));
const Jobs = React.lazy(() => import('./Jobs').then((m) => ({ default: m.Jobs })));
const Cv = React.lazy(() => import('./Cv').then((m) => ({ default: m.Cv })));
const Scholarships = React.lazy(() => import('./Scholarships').then((m) => ({ default: m.Scholarships })));
const Books = React.lazy(() => import('./Books').then((m) => ({ default: m.Books })));
const Courses = React.lazy(() => import('./Courses').then((m) => ({ default: m.Courses })));
const Diplomas = React.lazy(() => import('./Diplomas').then((m) => ({ default: m.Diplomas })));
const Documents = React.lazy(() => import('./Documents').then((m) => ({ default: m.Documents })));
const Interview = React.lazy(() => import('./Interview').then((m) => ({ default: m.Interview })));
const PathwayRoute = React.lazy(() => import('./PathwayRoute'));
/* The paid surface. Its own chunk: a visitor exploring the site never downloads it. */
const Ready = React.lazy(() => import('./Ready').then((m) => ({ default: m.Ready })));
// Credits reads two records at import time - the ledger and the interview bank - and together they
// were 2.2 MB of the entry bundle for a page most visitors never open. Lazy like the rest, so the
// first visit does not pay for it.
const Credits = React.lazy(() => import('./Credits').then((m) => ({ default: m.Credits })));
import { NotFound } from './NotFound';
export { NotFound };
import { probeSection } from './courses';
/* Plan reads the whole pathway record at import time - the three licence routes, their sources and
   the document links - and none of it is on any screen a first visit opens. It rode in the entry as
   vite's default sink, so every page paid 245 KB of rendered modules for one secondary route. Lazy
   like the other secondary screens: the prerendered body shows while its chunk arrives, and the
   pathways chunk it shares with /pathways/ is fetched once by whichever opens first. */
const Plan = React.lazy(() => import('./Plan').then((m) => ({ default: m.Plan })));
const ItemView = React.lazy(() => import('./ItemView').then((m) => ({ default: m.ItemView })));
const Explanations = React.lazy(() => import('./ItemView').then((m) => ({ default: m.Explanations })));
import { COLLECTIONS, SPECS, SectionMeta, SECTIONS, TrackId, sectionMeta, trackCollections, trackSections } from './taxonomy';
import { Bar, Counter, Tilt, useReveal } from './motion';
import { readStore, writeStore, type Mistake, type Store } from './progress';
import { Heart, Ring } from './heart';
import { HeroHelix } from './hero/HeroHelix';
import { HeroStat } from './hero/HeroStat';
import { useMotionPref } from './scene/motionPref';
import { applyRouteMeta } from './meta';
import { practiceCreditOf } from './practiceCredit';
import { Empty } from './Empty';
import { isChunkFailure, isReloading, reloadForMissingChunk } from './chunkReload';
import { SiteFooter } from './SiteFooter';
/* The simulation is the heaviest thing in the app and nothing on any other route touches it, so it
   loads the way the exam shells do: on its own chunk, when its route is opened. */
const SimPage = React.lazy(() => import('./sim/Sim').then((m) => ({ default: m.SimPage })));
const Analytics = React.lazy(() => import('./Analytics').then((m) => ({ default: m.Analytics })));

/** the field lives in its own chunk so first paint never waits for it */
const BgLayer = React.lazy(() => import('./bg/BgLayer'));

const ICONS: Record<string, any> = {
  stethoscope: IconStethoscope, baby: IconBabyCarriage, heart: IconHeart, users: IconUsers, pill: IconPill,
  activity: IconActivity, shield: IconShieldCheck, alert: IconAlertTriangle, brain: IconBrain, leaf: IconLeaf,
  droplet: IconDroplet, target: IconTarget, layers: IconLayersLinked, book: IconBook, notes: IconNotes,
  chart: IconChartBar, check: IconListCheck,
};
const Icon = ({ name, size = 20 }: { name: string; size?: number }) => {
  const C = ICONS[name] || IconBook;
  return <C size={size} stroke={1.8} />;
};

// ------------------------------------------------------------------ storage

/* Saved progress is owned by ./progress: it holds the shape, the storage key and the source
   the screens read from, so the day per-user sync lands only that file changes. */
const EXAM_KEY = 'ng.exam.v2';
const RESULT_KEY = 'ng.result.v2';

/** One convention for every count on the site: an item is counted once, case-study items included.
    Case sets are counted per item, never as one set, so the practice total and the mock page agree. */
const trackTotal = (bank: Bank, track: TrackId) =>
  bank.totals && typeof bank.totals[track] === 'number' ? bank.totals[track] : bank.items.filter((i) => i.track === track).length;

// Routes that show nothing but counts, so they never need a batch file. Everything else asks for
// the bank when you open it, which is what keeps the landing page down to one small manifest.

const SECONDARY = new Set(['mistakes', 'progress', 'jobs', 'cv', 'scholarships', 'pathways', 'plan', 'documents', 'courses', 'events', 'diplomas', 'credits', 'sim', 'interview']);

/** The six NCLEX section cards that lead to pages a signed-out reader can read. Listed by id on
 *  purpose: the same map() draws the SNLE track's four cards, and those keep the button and the
 *  account gate they have today. A change scoped by track would have moved them too; a change
 *  scoped by id moves only what was approved. */
const PUBLIC_SECTION_CARDS = new Set(['management_of_care', 'pharmacology', 'physiological_adaptation', 'safety_infection', 'reduction_risk', 'basic_care']);

/** More-sheet rows whose destination is a public page, and the route each one opens. Analytics
 *  points at /ready/, the public readiness page, not at the analytics screen: that screen is about
 *  a history a reader who is not signed in does not have yet, and the tab bar keeps the real one. */
const PUBLIC_MORE_ROUTES: Record<string, string> = {
  documents: 'documents', books: 'books', interview: 'interview',
  jobs: 'jobs', sim: 'sim', cv: 'cv', pathways: 'pathways', scholarships: 'scholarships', credits: 'credits',
  courses: 'courses', events: 'events', progress: 'ready',
};
const COUNT_ONLY = new Set(['home', 'learn', 'courses', 'events', 'diplomas', 'jobs', 'cv', 'scholarships', 'pathways', 'pathway', 'credits', 'sim']);

const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** An item clears only after two correct answers on two different days, with no miss in between.
    A miss wipes the streak, so a mastered item that goes wrong again comes straight back. */
function trackAnswer(mistakes: Record<string, Mistake>, item: Item, ok: boolean, at: number): Record<string, Mistake> {
  const next = { ...mistakes };
  const m = next[item.id];
  if (ok) {
    if (!m) return next;
    const days = Array.from(new Set([...m.days, dayKey(at)]));
    if (days.length >= 2) delete next[item.id];
    else next[item.id] = { ...m, days, lastCorrectAt: at };
  } else {
    next[item.id] = {
      track: item.track,
      wrong: (m?.wrong ?? 0) + 1,
      days: [],
      lastCorrectAt: 0,
      lastWrongAt: at,
      firstAt: m?.firstAt ?? at,
    };
  }
  return next;
}

function readResult(): ExamResult | null {
  try { return JSON.parse(localStorage.getItem(RESULT_KEY) || 'null'); } catch { return null; }
}
function writeResult(r: ExamResult | null) {
  try { r ? localStorage.setItem(RESULT_KEY, JSON.stringify(r)) : localStorage.removeItem(RESULT_KEY); } catch { /* ignore */ }
}
function readExam(): ExamState | null {
  try { return JSON.parse(localStorage.getItem(EXAM_KEY) || 'null'); } catch { return null; }
}
/**
 * Was this document loaded by a reload?
 * Only a reload may reopen a live attempt by itself. Back and forward arrive as other navigation
 * types, so they can never drop a candidate back into a running clock.
 */
function loadedByReload(): boolean {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.type) return nav.type === 'reload';
  } catch { /* navigation timing unavailable */ }
  return (performance as any).navigation?.type === 1;
}

function writeExam(s: ExamState | null) {
  try { s ? localStorage.setItem(EXAM_KEY, JSON.stringify(s)) : localStorage.removeItem(EXAM_KEY); } catch { /* ignore */ }
}

// ------------------------------------------------------------------ backdrop

function Backdrop({ motion, quiet = false, scene = false }: { motion?: boolean; quiet?: boolean; scene?: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [sceneState, setSceneState] = useState<'idle' | 'ready' | 'gone'>('idle');
  const [showScene, setShowScene] = useState(false);
  /** the old 2D dots stay as the fallback: no WebGL, or the scene failed to start */
  const dotsOn = sceneState !== 'ready';

  useEffect(() => {
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    let timer = 0;
    if (typeof idle === 'function') idle(() => setShowScene(true), { timeout: 2500 });
    else timer = window.setTimeout(() => setShowScene(true), 1400);
    return () => { if (timer) window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!dotsOn) return;
    const canvas = ref.current;
    if (!canvas) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !motion;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const dots: { x: number; y: number; vx: number; vy: number; r: number }[] = [];
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.max(18, Math.min(52, Math.round((w * h) / 34000)));
      dots.length = 0;
      for (let i = 0; i < target; i++) {
        dots.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.16, vy: (Math.random() - 0.5) * 0.16, r: Math.random() * 1.5 + 0.7 });
      }
    };
    resize();
    window.addEventListener('resize', resize);
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        if (!reduce) { d.x += d.vx; d.y += d.vy; }
        if (d.x < 0 || d.x > w) d.vx *= -1;
        if (d.y < 0 || d.y > h) d.vy *= -1;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(94,234,212,0.42)';
        ctx.fill();
      }
      for (let i = 0; i < dots.length; i++) {
        for (let j = i + 1; j < dots.length; j++) {
          const dx = dots[i].x - dots[j].x;
          const dy = dots[i].y - dots[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(dots[i].x, dots[i].y);
            ctx.lineTo(dots[j].x, dots[j].y);
            ctx.strokeStyle = `rgba(45,212,191,${0.09 * (1 - dist / 130)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    draw();
    const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else if (!reduce) { raf = requestAnimationFrame(draw); } };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [dotsOn, motion]);
  return (
    <div className="bg" aria-hidden>
      <div className="aurora a1" /><div className="aurora a2" /><div className="aurora a3" />
      {/* The field is site-wide and replaces both the 2D dot canvas and the home-page 3D scene:
          one lit, rendered surface behind every route instead of particles, and one WebGL context
          in the page rather than two. */}
      <Suspense fallback={null}><BgLayer variant="section" lift={!quiet} /></Suspense>
      <div className="grid" /><div className="grain" /><div className="veil" />
    </div>
  );
}

// ------------------------------------------------------------------ app

type Route = { name: string; arg?: string; item?: string; /** the third segment: read|test on /interview/<id>/read/ */ mode?: string };

/**
 * The bottom bar is data: five destinations plus More. Adding a section later is a change to
 * this list (or to MORE_GROUPS below), never a layout change in the bar.
 */
const TABS: { key: string; label: string; Icon: any; aria: string }[] = [
  { key: 'home', label: 'Home', Icon: IconHeartbeat, aria: 'Home' },
  { key: 'learn', label: 'Study', Icon: IconNotes, aria: 'Study' },
  { key: 'practice', label: 'Practice', Icon: IconListCheck, aria: 'Practice' },
  { key: 'mock', label: 'Mock exam', Icon: IconClock, aria: 'Mock exam' },
  /* Jobs gives up its slot to Analytics. The bar is six columns and the labels only fit at this
     width; Jobs keeps a card and a button on the home page and its own row in the More sheet, so
     it is one tap from the landing, while analytics is the surface a candidate returns to. */
  { key: 'progress', label: 'Analytics', Icon: IconChartBar, aria: 'Analytics' },
];

/** everything not in the bar, grouped. A new section is one entry here. */
const moreGroups = (hasSection: boolean): { title: string; items: { key: string; label: string; desc: string; Icon: any }[] }[] => [
  {
    title: 'Your progress',
    items: [
      { key: 'progress', label: 'Analytics', desc: 'Readiness on the blueprint, weak topics and every mock you have taken', Icon: IconChartBar },
      { key: 'mistakes', label: 'Mistakes', desc: 'Every item you have got wrong, ready to retry', Icon: IconRotate },
    ],
  },
  {
    title: 'Explore',
    items: [
      { key: 'jobs', label: 'Jobs', desc: 'Nursing vacancies in every country the feed covers', Icon: IconBriefcase },
      { key: 'sim', label: 'ICU simulator', desc: 'A patient in a bed, a monitor that computes, and every drug on the shelf', Icon: IconHeartbeat },
      { key: 'cv', label: 'CV check', desc: 'What your CV already proves, and what to add, read against the feed', Icon: IconFileCheck },
      { key: 'pathways', label: 'Pathways', desc: 'The licence route to Saudi Arabia and the US, step by step', Icon: IconTarget },
      { key: 'scholarships', label: 'Scholarships', desc: "Master's and PhD funding, checked for Egypt", Icon: IconSchool },
      ...(hasSection ? [{ key: 'courses', label: 'Courses & events', desc: 'Free courses, certificates, conferences and events', Icon: IconBook }] : []),
      ...(hasSection ? [{ key: 'events', label: 'Events', desc: 'Conferences, congresses and webinars, with the dates and the registration link', Icon: IconCalendarEvent }] : []),
    ],
  },
  {
    title: 'About',
    items: [
      { key: 'credits', label: 'Credits', desc: 'The models, typefaces and icons this site is built on', Icon: IconInfoCircle },
    ],
  },
];

/** measured from the real bar, never guessed: drives every page's bottom padding */
function setNavHeight() {
  const el = document.querySelector('.tabbar');
  const h = el ? Math.round(el.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty('--nav-h', `${h}px`);
}

/** A quiet way in for anyone who wants their progress on another device. It never gates anything:
    the site works fully without an account, and this only opens the account dialog. It renders
    nothing once a session exists, because the account chip takes its place. */
function SignInEntry({ where, onDone }: { where?: 'sheet'; onDone?: () => void }) {
  /* Read through the same account state as everything else on the page. This used to poll the
     session once every 1.5 seconds, so a signed-in reader kept a "Sign in" link in the header for
     the first seconds of every load, beside their own avatar. Nothing is drawn until the account
     layer can answer, and nothing is drawn once it says somebody is signed in. */
  const phase = useAuth().phase;
  if (phase !== 'out') return null;
  const open = () => {
    if (onDone) onDone();
    const a = (window as any).NurseGulfAuth;
    if (a && a.open) { a.open('signin'); return; }
    // the account bundle loads on demand: a click is the first thing that needs it
    const load = (window as any).__ngLoadAuth;
    if (load) load().then(() => { const b = (window as any).NurseGulfAuth; if (b && b.open) b.open('signin'); });
  };
  if (where === 'sheet') {
    return (
      <div className="more-group">
        <h4>Account</h4>
        <button className="more-item signin-sheet" data-auth-open="" onClick={open}>
          <span className="more-ic"><IconUser size={18} stroke={1.8} /></span>
          <span className="more-txt">
            <b>Sign in</b>
          </span>
          <IconChevronRight size={16} stroke={2} />
        </button>
      </div>
    );
  }
  return <button className="signin-link" data-auth-open="" onClick={open}>Sign in</button>;
}

/** Signed in, the More sheet says who is signed in and offers the way out. The account chip on the
    page already does this, but it is a small floating avatar on a phone and a person looking for
    "sign out" looks in the menu, not at a circle. Nothing here changes behaviour: the same sign-out
    the chip runs, one row for the name and the address it is on. */
function AccountEntry({ onDone }: { onDone?: () => void }) {
  const phase = useAuth().phase;
  if (phase !== 'in') return null;
  const a = authApi();
  const profile = a && a.getProfile ? a.getProfile() : null;
  const session = a && a.getSession ? a.getSession() : null;
  const meta = (session && session.user && session.user.user_metadata) || {};
  const name = (profile && profile.full_name) || meta.full_name || '';
  const email = (profile && profile.email) || (session && session.user && session.user.email) || '';
  const signOut = () => {
    if (onDone) onDone();
    const b = (window as any).NurseGulfAuth;
    if (b && b.signOut) b.signOut();
  };
  return (
    <div className="more-group acct-group">
      <h4>Account</h4>
      <div className="more-item acct-who">
        <span className="more-ic"><IconUser size={18} stroke={1.8} /></span>
        <span className="more-txt">
          <b>{name || 'Signed in'}</b>
          <em className="acct-mail" title={email}>{email}</em>
        </span>
      </div>
      {/* Nothing is sold on this site, so there is no subscribe entry point and no trial row. The
          account row and Sign out are the whole group. */}
      <button className="more-item acct-out" onClick={signOut}>
        <span className="more-txt"><b>Sign out</b></span>
        <IconChevronRight size={16} stroke={2} />
      </button>
    </div>
  );
}

/** Signed out, a tap on an answer opens the account dialog instead of selecting, so a reader who
    follows "click to highlight the three findings" meets a sign-up form. The gate is right; the
    card said nothing about it, so the first tap read as a broken control. This says what will
    happen before the tap, and why, and offers the way in. It renders nothing once a session exists
    and it changes nothing about the gate itself. */
/* One reader of the account state, used by the note above the item and by the item itself: the note
   says why answering needs an account, and the item stops looking tappable while it does.

   The account layer arms after load, then probes the stored session. Until that probe answers,
   nothing here knows whether anyone is signed in, and 'unknown' is the only honest state: reading
   "no session yet" as "signed out" put the sign-up note and a dead item in front of a signed-in
   reader for the first seconds of every page load, next to their own avatar. So the three states
   are kept apart, and the signed-out surface is drawn only in the one that means it. */
type AuthPhase = 'unknown' | 'out' | 'in';

/* The account layer is a browser script, so it does not exist where the pages are prerendered: that
   pass renders this tree in node, with no window at all. Every read of it goes through here, and the
   answer without a browser is the same one a browser gives before the layer arms. */
function authApi(): any {
  return typeof window === 'undefined' ? null : (window as any).NurseGulfAuth;
}

function readAuth(): { phase: AuthPhase; ready: boolean; state: string } {
  const a = authApi();
  if (!a || typeof a.phase !== 'function') return { phase: 'unknown', ready: false, state: 'idle' };
  const p = a.phase();
  const phase: AuthPhase = p === 'in' ? 'in' : p === 'out' ? 'out' : 'unknown';
  const state = typeof a.progressState === 'function' ? String(a.progressState()) : (a.progressReady && a.progressReady() ? 'ready' : 'idle');
  return { phase, ready: phase === 'in' && state === 'ready', state };
}

const authSubs = new Set<() => void>();
let authTicker: any = null;
let authBound = false;
function subscribeAuth(fn: () => void) {
  authSubs.add(fn);
  if (!authBound) {
    authBound = true;
    window.addEventListener('ng:auth', () => authSubs.forEach((f) => f()));
  }
  /* the interval is the backstop for an account bundle that fails to load at all */
  if (!authTicker) authTicker = setInterval(() => authSubs.forEach((f) => f()), 1000);
  return () => {
    authSubs.delete(fn);
    if (!authSubs.size && authTicker) { clearInterval(authTicker); authTicker = null; }
  };
}

/* What the account may see of the offer. One read, from ng_my_access, through the account layer:
   'out' when nobody is signed in, 'visitor' when signed in with nothing, 'entitled' when paid,
   lifetime or on a trial, 'unknown' until the read lands. Only 'visitor' ever draws the way to pay:
   an entitled person is not sold the thing they already own, and a signed-out visitor is asked to
   make an account before they are shown anything to buy. */
type AccessState = 'out' | 'visitor' | 'entitled' | 'unknown';
function readAccess(): { state: AccessState; plan: string | null; days: number | null } {
  const a = authApi();
  if (!a || typeof a.getAccess !== 'function') return { state: 'out', plan: null, days: null };
  const v = a.getAccess() || {};
  const state: AccessState =
    v.state === 'entitled' ? 'entitled' : v.state === 'visitor' ? 'visitor' : v.state === 'unknown' ? 'unknown' : 'out';
  return { state, plan: v.plan || null, days: typeof v.days_left === 'number' ? v.days_left : null };
}

function useAccess() {
  const [snap, setSnap] = useState(readAccess);
  useEffect(() => {
    const read = () => setSnap((prev) => {
      const next = readAccess();
      return next.state === prev.state && next.plan === prev.plan && next.days === prev.days ? prev : next;
    });
    read();
    const onAccess = () => read();
    window.addEventListener('nursegulf:access', onAccess);
    const off = subscribeAuth(read);
    return () => { window.removeEventListener('nursegulf:access', onAccess); off(); };
  }, []);
  return snap;
}

function useAuth() {
  const [snap, setSnap] = useState(readAuth);
  useEffect(() => {
    const read = () => setSnap((prev) => {
      const next = readAuth();
      return next.phase === prev.phase && next.ready === prev.ready && next.state === prev.state ? prev : next;
    });
    read();
    /* The account bundle arms on load plus idle, which on a slow phone can land after the first
       paint. Ask for it directly and read again the moment it is armed. */
    const load = (window as any).__ngLoadAuth;
    if (load && !(window as any).NurseGulfAuth) load().then(read).catch(() => {});
    return subscribeAuth(read);
  }, []);
  return snap;
}

function useSignedOut() {
  return useAuth().phase === 'out';
}

/* Some stems end by telling the reader to click. Signed out nothing is clickable, and a page that
   says "click to highlight" above a control that cannot answer is the thing that reads as broken,
   so the instruction is dropped at render time. The stem itself is bank data and is not touched. */
const CLICK_INSTRUCTION = /(?:^|[.!?]\s+)((?:Click|Tap|Select the|Highlight the)[^.!?]*)[.!?]?\s*$/i;
function stripInstruction(stem: string) {
  return typeof stem === 'string' ? stem.replace(CLICK_INSTRUCTION, '').trimEnd() : stem;
}

/** The item with the account state attached: signed out, its controls are not live. */
function LockedItem(props: any) {
  const locked = useSignedOut();
  const item = locked ? { ...props.item, stem: stripInstruction(props.item.stem) } : props.item;
  return <ItemView {...props} item={item} locked={locked} />;
}

/** The one primary action, worded for the state the reader is in: signed out it says what it does. */
function LockedLabel({ children, lockedText }: any) {
  return useSignedOut() ? <>{lockedText}</> : <>{children}</>;
}

function AnswerGate() {
  const signedOut = useSignedOut();
  if (!signedOut) return null;
  /* Both doors, sign-in first. The card used to offer only Create an account while the sentence
     above it said "sign in", and the page's own action and the header both said Sign in - so the
     reader most likely to meet this card, a returning one, was told to make a second account. The
     sentence is right as it stands; only the button set was wrong. */
  return (
    <div className="ans-gate" role="note">
      <p><b>Answering needs an account.</b> Sign in and your answers and progress stay with your account, on any device.</p>
      <div className="ans-gate-actions">
        <button type="button" className="btn p" data-auth-open="" onClick={() => openAccountCard('signin')}>Sign in</button>
        <button type="button" className="btn s" data-auth-open="" onClick={() => openAccountCard('signup')}>Create an account</button>
      </div>
    </div>
  );
}

/* One route throwing must never take the header and the rest of the site with it. Without a
   boundary, React unmounts the whole tree and leaves the flat page background, which is exactly
   what a visitor reads as "the site is broken" with no way out. */
class RouteBoundary extends React.Component<{ children: any; keep?: string }, { error: any }> {
  state = { error: null as any };
  static getDerivedStateFromError(error: any) { return { error }; }
  /* A chunk this build expects and the server no longer has is the one failure a reload repairs,
     so it is repaired here without asking the reader. Everything else - a render that threw, a data
     file that is missing, and a chunk still missing after the retry - falls through to the card. */
  componentDidCatch(error: any) {
    if (isChunkFailure(error)) reloadForMissingChunk();
  }
  render() {
    /* On its way out to a reload: paint nothing rather than the card, so a reader with a stale tab
       never sees an error they did not have to act on. */
    if (isReloading()) return null;
    if (this.state.error) {
      /* What threw, on the card. A boundary that says only "could not load" costs a round trip with
         whoever saw it: on 12 December a reader reported a page that "hangs and then tells me to
         reload", and neither lane could tell which card he had seen or what had thrown. The message
         and its name are the smallest thing that answers both, and they are already in memory here. */
      const e: any = this.state.error;
      const name = (e && (e.name || 'Error')) || 'Error';
      const msg = String((e && (e.message || e)) || 'no message').replace(/\s+/g, ' ').slice(0, 160);
      return (
        <>
          {/* A route chunk that never arrives used to replace the page with this card and nothing
              else, so a reader lost the attribution that had been on screen a moment before. The
              prerendered body stays above the card: the page still says what it is, and the card
              says why it is not working. One h1 either way - the body carries it, the card an h3. */}
          {this.props.keep ? <div dangerouslySetInnerHTML={{ __html: this.props.keep }} /> : null}
          <div className="card pad" role="alert">
            <h3>This page could not load</h3>
            <p className="sub">The rest of the site is fine. Reload the page, or pick another section from the menu.</p>
            <p className="sub" data-route-error="">{name}: {msg}</p>
            <button className="btn p" onClick={() => location.reload()}>Reload the page</button>
          </div>
        </>
      );
    }
    return this.props.children;
  }
}

/* A boundary catches what its children throw, never what it throws itself: the route has to be a
   component below the boundary, not a call the boundary makes in its own render. */
const RouteBody = ({ render }: { render: () => any }) => render();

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
function PrerenderedRouteBody({ name }: { name: string }) {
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
  if (!html) return null;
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

export function App() {
  // the landing's counts are written into the HTML at build time: the first paint has them
  const [bank, setBank] = useState<Bank | null>(() => readInlineSummary());
  const [error, setError] = useState<string | null>(null);
  const [store, setStore] = useState<Store>(() => readStore());
  const firstStoreWrite = useRef(true);
  /* Whether the account layer has answered yet, and whether the account's saved progress has been
     read into this browser. Both the label on the analytics screen and the store below follow it. */
  const auth = useAuth();
  const [route, setRoute] = useState<Route>(() => { migrateLegacyHash(); return parsePath(); });
  /* one entrance for the whole site: sections and cards fade up as they come into view, and the
     scan re-runs per route so a page that arrives after its chunk still enters the same way */
  useReveal(route.name + (route.arg || ''));
  // An attempt reopens by itself only when it is live, the route is the mock route and this load
  // was a reload. Leaving the exam, or coming back by the back or forward button, cannot silently
  // drop a candidate into a timed exam; the mock screen still offers the attempt back.
  /* Dev-only companion to devExam below: the shell needs items and the home route loads none, so
     under the flag the whole bank is fetched once. Dead code in a production build, like devExam. */
  const [devBank, setDevBank] = useState<Bank | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('examshell')) return;
    let alive = true;
    loadBank().then((b) => { if (alive) setDevBank(b); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const [exam, setExam] = useState<ExamState | null>(() => {
    const e = readExam();
    if (!e || e.paused || !e.live) return null;
    return parsePath().name === 'mock' && loadedByReload() ? e : null;
  });
  const [result, setResult] = useState<ExamResult | null>(() => readResult());
  /* Why the last Start did not open a paper: no account, or an account whose session has ended. It
     is rendered next to the control that was pressed, by the page that owns that control. */
  const [startGate, setStartGate] = useState<Exclude<SessionVerdict, 'ok'> | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [motion, setMotion] = useMotionPref();
  // the courses section only exists on the site once its data files do: a nav item leading to an
  // empty page is worse than no nav item, so the entry is built from what the files contain
  const [hasSection, setHasSection] = useState(false);
  const roRef = useRef<ResizeObserver | null>(null);

  useEffect(() => { probeSection().then((a) => setHasSection(a.courses || a.events || a.diplomas)); }, []);

  // The bar's real height, safe-area inset included, becomes --nav-h. Page bottom padding is
  // built from that number, so no page can end up under the bar whatever the labels do.
  const tabRef = useCallback((el: HTMLElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    if (!el) return;
    setNavHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => setNavHeight());
      ro.observe(el);
      roRef.current = ro;
    }
  }, []);

  useEffect(() => {
    setNavHeight();
    const on = () => setNavHeight();
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      roRef.current?.disconnect();
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);

  useEffect(() => { setMoreOpen(false); }, [route.name, route.arg]);

  // Title and description follow the route: one shared title for every page is a defect on its own.
  useEffect(() => { applyRouteMeta(route); }, [route.name, route.arg]);

  const go = useCallback((name: string, arg?: string, mode?: string) => {
    const url = pathFor(name, arg, mode);
    if (location.pathname !== url) history.pushState({}, '', url);
    /* THE ROUTE COMES BACK FROM THE URL, NOT FROM THE CALL. A click used to set {name, arg} straight
       from its own arguments, so a collection card passing 'collection/community_health' produced a
       route arg of 'collection/community_health' - a section id that exists nowhere - while a full
       load of the same URL ran it through parsePath and got 'c:community_health'. The page then had
       no pool and no collection match, and reported "the question batch did not arrive" for a batch
       it never asked for. Two representations of one route is the whole defect; reading the address
       back makes the click and the cold load the same route by construction. */
    setRoute(parsePath());
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  /* ONE CLICK HANDLER FOR EVERY LINK THAT IS ALSO A ROUTE. A plain left click is intercepted and routed in the app; a
     modified or middle click is left alone so the browser opens a new tab. The href is what a crawler follows. */
  const navClick = useCallback((name: string, arg?: string, mode?: string) =>
    (e: React.MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(name, arg, mode);
    }, [go]);

  // leaving an exam keeps the saved attempt, so the persist effect must not erase it on the way out
  const keepSaved = useRef(false);
  const leaveExam = useCallback(() => {
    keepSaved.current = true;
    const now = Date.now();
    setExam((current) => {
      if (current) {
        writeExam({
          ...current,
          paused: true,
          live: false,
          // leaving is not supposed to cost exam time: keep exactly what was left on the clock
          remainingMs: Math.max(0, current.deadline - now),
          breakRemainingMs: current.phase === 'break' ? Math.max(0, (current.breakEndsAt ?? 0) - now) : undefined,
        });
      }
      return null;
    });
    go('mock');
  }, [go]);

  /** resume is deliberate: the candidate picks the attempt back up from the mock screen */
  const resumeExam = useCallback(async () => {
    const saved = readExam();
    if (!saved) return;
    /* The same check a fresh paper gets: resuming on a session that has ended spends the time that
       was left on a paper nothing can mark. */
    setStartGate(null);
    const verdict = await checkAttemptSession();
    if (verdict !== 'ok') { setStartGate(verdict); return; }
    const now = Date.now();
    // The confirm promises they resume where they stopped, so the clock is rebuilt from the time
    // they had left. An attempt paused past its old deadline still resumes with the time it had.
    const remaining = saved.remainingMs ?? Math.max(0, saved.deadline - now);
    /* A break interrupted by a reload is resumed AS A BREAK, not skipped. The stored attempt carries
       an absolute breakEndsAt but no breakRemainingMs when the page was reloaded rather than left
       through the mock screen, so the old arithmetic (now + 0) made the break look expired and the
       candidate landed in the next section with a full clock and the break unspent. Keeping the
       stored deadline lets the break screen render with its real remaining time; a deadline that has
       genuinely passed still expires on mount, which is the behaviour that was already correct.
       breakUsed is left exactly as stored: the break screen's own Next stays the only early exit. */
    const breakEndsAt = breakEndsAtOnResume(saved, now);
    setExam({
      ...saved,
      paused: false,
      live: true,
      deadline: now + remaining,
      breakEndsAt,
      remainingMs: undefined,
      breakRemainingMs: undefined,
    });
  }, []);
  // Back leaves the exam instead of trapping him in it. A dialog on the back button is the trap,
  // so the attempt is kept and the mock screen offers it back to him when he wants it.
  useEffect(() => {
    if (!exam) return;
    const guard = () => leaveExam();
    window.addEventListener('popstate', guard);
    return () => window.removeEventListener('popstate', guard);
  }, [exam, leaveExam]);
  useEffect(() => {
    if (!moreOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    /* The sheet is a dialog, so it behaves like one for a keyboard: focus moves into it when it
       opens, Tab and Shift+Tab stay inside it, Escape closes it, and focus goes back to the control
       that opened it. Without this, Tab walked into the page behind the sheet and the person who
       opened it with the keyboard was left at the top of the document when it closed. */
    const opener = document.activeElement as HTMLElement | null;
    const sheet = document.querySelector('.more-sheet') as HTMLElement | null;
    const focusables = () => sheet
      ? Array.from(sheet.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
          .filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null)
      : [];
    const first = focusables()[0];
    if (first) first.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMoreOpen(false); return; }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); list[list.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === list.length - 1)) { e.preventDefault(); list[0].focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey, true);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [moreOpen]);

  /* Development-only switches. A production URL must not be able to swap in fixture items or
     dictate which questions a run uses; both were conveniences from building the app. */
  const dev = !!(import.meta as any).env?.DEV;
  const fixtures = dev && /fixtures=1/.test(location.search);

  useEffect(() => {
    if (fixtures || !readInlineSummary()) {
      loadBankSummary().then(setBank).catch((e) => setError(String(e?.message || e)));
      return;
    }
    /* The counts are already in the page, so nothing waits for them. But they were written at build
       time: if the bank changed since, the page would keep showing an old number and nothing on it
       would say so. Once the page is idle, read the manifest again and correct the numbers in place
       if they moved. Silent when they match, which is every ordinary visit. */
    let cancelled = false;
    const recheck = () => loadBankSummary({ fresh: true })
      .then((fresh) => {
        if (cancelled || !fresh || !fresh.counts) return;
        setBank((cur) => {
          if (!cur) return fresh;
          const same = JSON.stringify(cur.counts) === JSON.stringify(fresh.counts)
            && JSON.stringify(cur.totals) === JSON.stringify(fresh.totals);
          if (same) return cur;
          return { ...cur, counts: fresh.counts, topics: fresh.topics, types: fresh.types, totals: fresh.totals, summary: fresh.summary };
        });
      })
      .catch(() => { /* the page is already correct as built; a failed recheck changes nothing */ });
    const w = window as any;
    const id = w.requestIdleCallback ? w.requestIdleCallback(recheck, { timeout: 6000 }) : window.setTimeout(recheck, 4000);
    return () => {
      cancelled = true;
      if (w.cancelIdleCallback && w.requestIdleCallback) w.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };
  }, [fixtures]);

  // Items arrive when a screen needs them, not before: the landing only reads the manifest.
  // A restored attempt needs them on any route: reloading in the middle of an exam must not leave
  // the shell with no items behind it.
  /* A path that does not exist is not a screen that needs the bank. Without this the not-found
     page still pulled every exam group, so a mistyped address cost a student the whole bank. */
  const needsItems = (!COUNT_ONLY.has(route.name) && route.name !== 'notfound') || !!exam;
  const [itemsLoading, setItemsLoading] = useState(false);
  /* The whole bank, not the first pass. A case set's screens live in the group files, so a screen
     that draws case sets is not loaded until every group is: the first pass carries the shard,
     which holds no case records at all. */
  const [bankWhole, setBankWhole] = useState(false);
  /* What the items in memory actually cover: 'all', or one section of one track. Without this a
     section's items would look like the whole bank and a later All sections view would answer from
     a twelfth of it. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  /* A section's groups failing is its own failure: the screen names it and offers a retry of that
     module, rather than telling the learner the site was updated. */
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const practiceSection = route.name === 'practice' ? (route.arg || 'all') : null;
  /* A question named by id can belong to any section, and a section load only fetches its own
     groups, so a deep link asks for the whole bank rather than failing to find an item that exists. */
  const practiceItem = route.name === 'practice' && route.item ? route.item : null;
  /* store.track, not the `track` const: that one is declared further down the component, so reading
     it here is a temporal-dead-zone throw that takes the whole route down. */
  const want = practiceItem ? 'all' : practiceSection && practiceSection !== 'all' && !String(practiceSection).startsWith('c:') ? `${store.track}|${practiceSection}` : 'all';
  /* A collection is drawn from items in every section, so it needs the whole bank for the same
     reason an item id does: the section loader fetches one section's groups, and a collection is
     not a section. Loading 'all' through loadBankSection still only fetched the first pass, which
     is why the screen kept saying the batch did not arrive. */
  const wantsWholeBank = !!practiceItem || route.name === 'cases' || String(practiceSection || '').startsWith('c:');
  /* A focused collection is drawn from items across sections, so the loader must ask for the whole
     bank: loadBankSection('c:<id>') asked for a section that does not exist, fetched nothing, and the
     screen said the batch did not arrive - a card on Study leading to a dead page. */
  const loadSectionId = practiceSection && String(practiceSection).startsWith('c:') ? 'all' : (practiceSection as string);
  /* What the loaded pool is loaded FOR: the track is part of the key. Without it, switching track
     kept the previous track's pool and every picker for the new track read an empty set, which the
     screen can only report as a batch that did not arrive. */
  const loadKey = `${store.track}|${want}`;
  useEffect(() => {
    if (!needsItems || !bank || itemsLoading) return;
    /* A pool loaded for 'all' is not the whole bank: the first pass is a shard. A collection needs
       every group, so a shard that arrived for 'all' must not satisfy this route. Without bankWhole
       here, a visit to /practice/ earlier in the session marked 'all' as loaded, and a click from
       Study into a collection found "already loaded" and issued nothing - the URL changed and the
       screen said the batch did not arrive, while a full load of the same URL worked. */
    if (loadedFor === loadKey && (bank.items.length || want !== 'all') && (!wantsWholeBank || bankWhole)) return;
    setItemsLoading(true);
    setItemsError(null);
    const job = want === 'all'
      /* An id is a name the whole bank answers to. The first-pass pool decides what a session
         draws, which is a different question, so a deep link loads the bank and resolves against
         all of it. Loading the pool here narrowed the address space to whatever happened to be in
         it, and every id outside it opened the not-found card. */
      /* The case screen's content is the case sets, and those only exist in the group files: the
         first pass (the shard) holds none, so the screen used to draw its "no case studies" card
         for the seconds before the whole bank landed, which reads as a site with no cases. Ask
         for the whole bank here and skip the second pass it would otherwise need. */
      ? ((wantsWholeBank) ? loadBank() : loadBankFirstPass(store.track)).then((full) => {
          setBank({ ...full, counts: bank.counts, topics: bank.topics, types: bank.types, totals: bank.totals, collections: bank.collections, summary: bank.summary });
          setLoadedFor(loadKey);
          if (wantsWholeBank) setBankWhole(true);
          if (route.name === 'cases') return;
          /* the rest of the bank arrives after the first question is readable, not before it:
             a mixed session only needs a pool, and nobody should wait on twelve groups to see
             question one. Kept off the critical path, and a failure here changes nothing. */
          /* The rest of the bank lands after the first question is readable, and it updates the
             page when it does. Warming the cache without telling the page is what left the mock
             cards gated on a first-pass pool of 60 while the bank held thousands: a card greys
             itself out from that pool, so it stayed greyed out for the whole visit. */
          window.setTimeout(() => {
            preloadBank()
              .then(() => loadBank())
              .then((whole) => {
                setBank((prev: any) => ({ ...whole, counts: prev.counts, topics: prev.topics, types: prev.types, totals: prev.totals, collections: prev.collections, summary: prev.summary }));
                setBankWhole(true);
              })
              .catch(() => {});
          }, 6000);
        })
      /* A section loads only its own groups. Items already in memory are kept: opening a second
         section should not throw the first one away, and All sections still asks for everything. */
      : loadBankSection(store.track, loadSectionId).then((part) => {
          setBank((prev: any) => {
            const byId = new Map(prev.items.map((i: any) => [i.id, i]));
            part.items.forEach((i) => byId.set(i.id, i));
            const cases = [...prev.cases];
            part.cases.forEach((c) => { if (!cases.some((x: any) => x.id === c.id)) cases.push(c); });
            return { ...prev, items: [...byId.values()], cases, errors: [...(prev.errors || []), ...(part.errors || [])] };
          });
          setLoadedFor(loadKey);
          /* part.errors, not bank.errors: `bank` here is the value from before this load, so a
             section that just failed would read as clean. */
          const errs = (part.errors || []).filter((x: string) => /section|group/i.test(x));
          /* the bank's own list is prefixed with the section id for diagnosis; the screen reads
             better without it */
          if (errs.length) setItemsError(errs[0].replace(/^[^:()]{1,40}:\s*/, ''));
        });
    job
      .catch((e) => setItemsError(String(e?.message || e)))
      .finally(() => setItemsLoading(false));
  }, [needsItems, bank, itemsLoading, fixtures, want, loadKey, practiceSection, loadedFor, retryTick, route.name, wantsWholeBank, bankWhole]);

  /* the rationale streams in after the questions, and the screen that shows it has to re-render
     when it lands rather than waiting for the next click */
  /* The exam route is its own chunk and used to be imported at the moment of the tap: the data was
     in memory but the shell code was not, which is most of the 752 ms between tap and question. */
  useEffect(() => {
    if (route.name !== 'mock' && route.name !== 'cases' && !exam) return;
    import('./Exam');
    import('./SnleExam');
  }, [route.name, !!exam]);

  const [, setReviewTick] = useState(0);
  useEffect(() => onReviewReady(() => setReviewTick((v) => v + 1)), []);
  /* The rationale payload is a third of the bank. It is only read on a review screen or after
     checking an answer, so it starts loading when one of those is on screen - never on the picker,
     where it would compete with the questions the candidate is waiting for. */
  useEffect(() => {
    if (!bank || !bank.items.length) return;
    if (route.name === 'notfound') return;
    /* A practice section needs its own review group and no other; an attempt can span every
       section, and the results screen reviews whatever that attempt held, so those still take the
       whole set. */
    if (route.name === 'practice') {
      /* A section route needs its own review group. All sections used to fall back to every
         review module, twelve chunks of explanations a mixed session mostly will not open. The
         sections the session actually drew are preloaded below, once the set exists. */
      if (practiceSection && practiceSection !== 'all') preloadReview(store.track, practiceSection);
      return;
    }
    if (exam || route.name === 'results') preloadReview();
  }, [bank, !!exam, route.name, practiceSection, store.track]);

  useEffect(() => {
    /* Two guards, because every write to this key is a save the account layer sends up. The first
       run is the mount, and writing there put this device's copy back over whatever the account
       layer had just merged in between hydration and this effect. The second is for a change that
       arrives while a merge is landing: a store that knows fewer answers than the copy already on
       disk is never written over it, the disk copy is adopted instead. */
    if (firstStoreWrite.current) { firstStoreWrite.current = false; return; }
    const onDisk = readStore();
    if (Object.keys(store.answers || {}).length < Object.keys(onDisk.answers || {}).length) {
      setStore(onDisk);
      return;
    }
    /* A store that is already on disk is not written again. The answer handler writes
       the store itself and then sets state, so this effect used to write the same bytes
       a second time a few milliseconds later - and every write to this key is a save the
       account layer sends up, so that second write was a second identical save. */
    if (JSON.stringify(onDisk) === JSON.stringify(store)) return;
    writeStore(store);
  }, [store]);
  /* The account layer reads the account's copy at boot and at sign-in, merges it with this
     browser's, and writes the result to the same key. That write used to be invisible to a page
     that was already mounted: the store in memory kept the empty copy it was born with, so a
     second device signed in to an account with answers still read "No answers on this device yet"
     until someone reloaded by hand. The merge is announced; this is the listener that makes the
     screens re-read it. Nothing is written back here - writeStore above owns that. */
  useEffect(() => {
    const onExternal = () => {
      const next = readStore();
      setStore((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    window.addEventListener('ng:store-external', onExternal);
    /* The account read can finish before this listener exists, and an announce with no listener
       is gone. So read once on subscribe, and again whenever the account layer says its progress
       is ready: the merge is on disk by then. */
    onExternal();
    return () => window.removeEventListener('ng:store-external', onExternal);
  }, [auth.phase, auth.ready]);
  // the exam shell owns the whole screen: page chrome that floats over it must stand down
  useEffect(() => {
    document.body.classList.toggle('exam-live', !!exam);
    return () => document.body.classList.remove('exam-live');
  }, [exam]);
  const firstWrite = useRef(true);
  useEffect(() => {
    // the first run must not write: on a boot with a paused attempt it would erase the very
    // attempt the mock screen is about to offer back
    if (firstWrite.current) { firstWrite.current = false; return; }
    if (keepSaved.current) { keepSaved.current = false; return; }
    writeExam(exam);
  }, [exam]);

  useEffect(() => {
    const onPop = () => setRoute(parsePath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const retryItems = () => {
    /* The reader's own Try again is the retry trigger: a chunk that failed twice is not asked for
       again until this runs, so the failure card is not quietly hammering the network behind itself. */
    clearFailedChunks();
    setItemsError(null);
    setLoadedFor(null);
    setRetryTick((t) => t + 1);
  };

  const setTrack = (track: TrackId) => {
    setStore((s) => ({ ...s, track }));
    /* A section id belongs to one track: adult and management are gulf, the nclex sections are
       named differently. Carrying the id across a track change lands on a section that does not
       exist on the new track, which renders "No items in this section yet" and, because that
       state has no picker, leaves no way back but the browser. Fall back to All sections here. */
    if (route.name === 'practice' && route.arg) {
      /* replace, not push: pushing would leave the old section's URL one Back press away, and Back
         would land on it with the new track still selected, which is the same dead state again. */
      const url = pathFor('practice');
      if (location.pathname !== url) history.replaceState({}, '', url);
      setRoute({ name: 'practice' });
    }
  };

  /* A section id belongs to exactly one track (taxonomy SECTIONS), and a URL carries the section but
     never the track. Without this, a visitor who arrived on /learn/pharmacology/ or
     /practice/basic_care/ with the other track stored was shown "No study sheet for this section
     yet" until they found the track switch, and the same page with the matching track stored shows
     the whole section. A search result lands on a URL, not on a session, so the URL has to be enough:
     the section decides the track, and the switch stays a visible control rather than a prerequisite
     for content. setStore directly, not setTrack, because setTrack also rewrites the URL and the URL
     is already the thing that asked for this. */
  const routeSectionTrack = route.name === 'practice' || route.name === 'learn'
    ? SECTIONS.find((s) => s.id === route.arg)?.track
    : undefined;
  useEffect(() => {
    if (!routeSectionTrack) return;
    setStore((s) => (s.track === routeSectionTrack ? s : { ...s, track: routeSectionTrack }));
  }, [routeSectionTrack]);

  /* The two branches below render BEFORE the practice screen exists, so the section heading it
     renders on its own four branches was missing here: a reader on /practice/<section>/ whose bank
     did not load got the retry card with no h1 at all, and a screen reader had no page name. The
     heading is the same words the screen uses, and it is only rendered in these two branches, so a
     normal page still has exactly one h1. Other routes keep their own headings and are untouched. */
  const outerHeading = (() => {
    if (route.name !== 'practice' && route.name !== 'learn') return null;
    const name = SECTIONS.find((x) => x.id === route.arg)?.name || '';
    const base = route.name === 'practice' ? 'Practice questions' : 'Study';
    return <h1 className="sr-only">{name ? base + ' \u00b7 ' + name : base}</h1>;
  })();

  if (error) {
    return (
      <>
        <Backdrop motion={motion} />
        <div className="app"><div className="wrap"><div className="card pad">{outerHeading}<h2>Could not load the question bank</h2><p className="sub">{error}</p></div></div></div>
      </>
    );
  }
  if (!bank) {
    return (
      <>
        <Backdrop />
        <div className="app"><div className="wrap"><div className="loading">{outerHeading}<span className="spinner" />Loading the bank…</div></div></div>
      </>
    );
  }

  /* Dev-only: the NCLEX shell with a synthetic attempt, so its layout can be measured without an
     account and without touching a real user. import.meta.env.DEV is replaced with false in a
     production build, so this branch is dead code in anything that ships and can never reach a
     reader or a database. Reached at /?examshell=1 on the dev server only. */
  const devExam: ExamState | null = import.meta.env.DEV && new URLSearchParams(location.search).has('examshell')
    ? {
        key: 'dev-shell',
        track: 'nclex',
        title: 'Dev shell',
        itemIds: (() => {
          const pool = (devBank ?? bank).items;
          const wantCase = new URLSearchParams(location.search).get('examshell') === 'case';
          const picked = pool.filter((i) => (wantCase ? !!i.caseId : !i.caseId));
          return (picked.length ? picked : pool).slice(0, 3).map((i) => i.id);
        })(),
        index: 0,
        answers: {},
        flags: {},
        startedAt: Date.now(),
        deadline: Date.now() + 3600 * 1000,
        limitMs: 3600 * 1000,
        breakUsed: false,
        phase: 'exam',
        part: 0,
        shell: 'nclex',
        live: false,
      }
    : null;
  const attempt = exam ?? devExam;

  if (attempt) {
    const which = attempt.shell ?? (attempt.track === 'gulf' ? 'snle' : 'app');
    const ExamShell = which === 'snle' ? SnleExam : which === 'nclex' ? NclexExam : Exam;
    return (
      <React.Suspense fallback={null}><ExamShell
        bank={bank}
        initial={attempt}
        onPersist={(s) => setExam(s)}
        onFinish={async (r) => {
          /* The attempt is finished the moment it is submitted, not when grading completes: the
             stored exam is cleared first so the landing cannot offer to resume a paper that has
             already been handed in, whatever the reader does in the second the grading takes. */
          setExam(null);
          /* The correct index is not in the served bank: an item has none until its key is fetched
             (bank.ts applyKey), and the exam shells fetch nothing themselves. Grading at submit
             therefore read an empty key and called every right answer wrong, then stored that
             verdict in the answers row and in the mock score. So every item in the attempt asks
             for its key first, and the grade is taken from the key that came back.

             A key that did not arrive is not counted as a wrong answer: the item is left out of
             this attempt's score and total and no answers row is written for it, because a
             missing key is our failure and not something the reader did. One retry first, since
             ensureKey caches nothing after a failure. */
          const items = r.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean) as Item[];
          const arrived = await Promise.all(items.map(async (it) => (await ensureKey(it)) || (await ensureKey(it))));
          const graded = items.filter((_, k) => arrived[k]);
          /* Why a key did not arrive, recorded with the result so the result screen can say it. A
             session that ended is a different thing from a key that was asked for and did not come
             back: the first is the reader's to fix with one sign-in, the second is ours. Recorded
             here, at submit, so it survives the reload and the sign-in that follow. */
          const keyGap: ExamResult['keyGap'] = graded.length === items.length
            ? undefined
            : (keyAuthRefused() || !hasSession() ? 'session' : 'keys');
          const rec: ExamResult = keyGap ? { ...r, keyGap } : r;
          const okOf = (it: Item) => isCorrect(it, r.answers[it.id] ?? null);
          const score = graded.filter(okOf).length;
          const record: Store = {
            ...store,
            answers: { ...store.answers },
            mocks: graded.length
              ? [...store.mocks, { at: r.finishedAt, score, total: graded.length, secs: Math.round((r.finishedAt - r.startedAt) / 1000), label: r.title, track: r.track }]
              : [...store.mocks],
          };
          let mistakes = record.mistakes || {};
          graded.forEach((it) => {
            const ok = okOf(it);
            /* pick travels with the verdict: an answers row without it cannot say what the reader
               chose, and the drill and the mocks were the two paths still writing {at, ok}. */
            record.answers[it.id] = { ok, at: r.finishedAt, pick: r.answers[it.id] ?? null };
            mistakes = trackAnswer(mistakes, it, ok, r.finishedAt);
          });
          record.mistakes = mistakes;
          setStore(record);
          writeResult(rec);
          setResult(rec);
          go('results');
        }}
        onExit={() => {
          // abandoning means the attempt is gone now, not after the next render: clear the
          // stored exam before leaving, so the mock screen cannot offer to resume it
          try { localStorage.removeItem(EXAM_KEY); } catch { /* storage blocked */ }
          setExam(null);
          go('mock');
        }}
        onLeave={leaveExam}
      /></React.Suspense>
    );
  }

  const track = store.track;
  const spec = SPECS[track];
  const sections = trackSections(track);
  const counts = sectionCounts(bank, track);

  const startExam = async (rawList: Item[], title: string, minutes: number) => {
    /* A paper that cannot be marked is not a paper. One check before the clock starts, so a session
       that has already ended asks for a sign-in here instead of handing in twenty unmarkable
       questions twelve minutes later. The account layer's click gate covers a visitor who has no
       account at all; this covers the session that exists on the page and no longer answers. */
    setStartGate(null);
    const verdict = await checkAttemptSession();
    if (verdict !== 'ok') { setStartGate(verdict); return; }
    // Hard gate: an exam may only contain items from its own track, and the SNLE track is
    // four-option MCQ only. This runs after every caller, so no pin, collection or case
    // study can put a bowtie, matrix, cloze or case item into the SNLE shell.
    // A case set is not the simulation: its items are case_study screens, so they are allowed
    // through on the Gulf track and run in the general exam shell, which is the one built for
    // them. Only an all-MCQ Gulf attempt opens the SNLE shell.
    const itemList = rawList.filter((i) => i.track === track && (track !== 'gulf' || i.itemType === 'mcq' || !!i.caseId));
    if (!itemList.length) return;
    const shell: 'snle' | 'nclex' | 'app' = track === 'gulf' && itemList.every((i) => i.itemType === 'mcq' && !i.caseId) ? 'snle' : track === 'nclex' ? 'nclex' : 'app';
    // A short attempt must never call itself a full simulation, however it was started.
    const honestTitle = /full simulation/i.test(title) && itemList.length < spec.minItems
      ? `Simulation · ${itemList.length} items`
      : title;
    // The SNLE shell runs every attempt as two blocks, so its clock is per block: the attempt's
    // own minutes split in half, not the whole session on the first block.
    const blockMinutes = shell === 'snle' && itemList.length > 1 ? Math.max(1, Math.round(minutes / 2)) : undefined;
    const state: ExamState = {
      key: 'exam-' + Date.now(),
      track,
      title: honestTitle,
      itemIds: itemList.map((i) => i.id),
      index: 0,
      answers: {},
      flags: {},
      startedAt: Date.now(),
      deadline: Date.now() + (blockMinutes ?? minutes) * 60000,
      limitMs: (blockMinutes ?? minutes) * 60000,
      breakUsed: false,
      phase: 'exam',
      part: 0,
      shell,
      live: true,
      blockMinutes,
    };
    markSeen(state.itemIds);
    setExam(state);
  };

  const body = () => {
    switch (route.name) {
      case 'learn':
        return route.arg
          ? <Recap bank={bank} track={track} sectionId={route.arg} go={go} store={store} />
          : <Learn bank={bank} track={track} go={go} counts={counts} />;
      case 'practice':
        /* A section whose file did not arrive says so, names the failure, and retries that module.
           It must not read as a stale deploy: the student's progress and account are untouched. */
        if (itemsError) {
          /* This branch returns before Practice renders, so the section heading Practice owns was
             missing here: the failure state had no h1 at all, which is the state a reader is most
             likely to reach with a slow connection. Same heading, same words, and still exactly one
             in every other state because those go through Practice. */
          return (
            <>
              {outerHeading}
              <Empty
                kind="down"
                title="This section's questions did not load"
                body="The question batch for this section did not arrive. Your account and progress are unaffected. Try again."
                actions={<button className="btn s" onClick={retryItems}>Try again</button>}
              />
            </>
          );
        }
        return <Practice
          bank={bank}
          track={track}
          sectionId={route.arg || 'all'}
          itemId={practiceItem}
          loading={itemsLoading}
          expectedCount={route.arg?.startsWith('c:') ? undefined : route.arg ? counts.get(route.arg) : bank.standalone?.[track]}
          onRetry={retryItems}
          store={store}
          setStore={setStore}
          go={go}
        />;
      case 'cases':
        return <Cases bank={bank} track={track} go={go} startExam={startExam} pace={spec.paceMinutes} loading={!bankWhole && bank.cases.length === 0 && !itemsError} startGate={startGate} clearStartGate={() => setStartGate(null)} />;
      case 'mock':
        return <Mock bank={bank} track={track} startExam={startExam} go={go} counts={counts} resume={readExam()} resumeExam={resumeExam} startGate={startGate} clearStartGate={() => setStartGate(null)} />;
      case 'progress':
        return <Analytics bank={bank} store={store} go={go} startExam={startExam} account={auth.phase === 'in' && auth.ready} pending={auth.phase === 'in' && (auth.state === 'loading' || auth.state === 'idle')} startGate={startGate} clearStartGate={() => setStartGate(null)} />;
      case 'mistakes':
        return <Mistakes bank={bank} track={track} store={store} startExam={startExam} go={go} startGate={startGate} clearStartGate={() => setStartGate(null)} />;
      case 'plan':
        return <Plan onGo={(n) => go(n)} />;
      case 'pathways':
        return <PathwayRoute go={go} />;
      case 'pathway':
        return <PathwayRoute arg={route.arg} go={go} />;
      case 'jobs':
        return <Jobs />;
      case 'documents':
        return <Documents />;
      case 'interview':
        return <Interview go={go} id={route.arg} mode={route.mode} store={store} setStore={setStore} />;
      case 'cv':
        return <Cv />;
      case 'scholarships':
        return <Scholarships />;
      case 'books':
        return <Books />;
      case 'courses':
        return <Courses part="courses" onPart={(p) => go(p)} />;
      case 'events':
        return <Courses part="events" onPart={(p) => go(p)} />;
      /* /diplomas/ is its own page and it says what it is: a section with nothing in it yet, why,
         and what is free instead. It used to render the courses list, which showed a hundred
         courses to a reader who had followed a link promising diplomas. */
      case 'diplomas':
        return <Diplomas />;
      case 'credits':
        return <Credits />;
      case 'sim':
        return <SimPage onLeave={() => go('home')} />;
      case 'results':
        /* loading: the bank is on its way (the first pass, or the whole bank a paper can span).
           failed: a load settled and reported an error rather than finishing. */
        return <Results
          bank={bank}
          result={result}
          go={go}
          loading={itemsLoading || !bankWhole}
          failed={!!itemsError || !!((bank && bank.errors && bank.errors.length) || 0)}
          onRetry={retryItems}
        />;
      case 'ready':
        return <Ready bank={bank} result={result} go={go} />;
      case 'notfound':
        return <NotFound path={route.arg || ''} go={go} />;
      default:
        return <Home bank={bank} track={track} setTrack={setTrack} go={go} counts={counts} store={store} />;
    }
  };

  return (
    <>
      {/* the landing carries the hero helix, so the backdrop drops its own DNA, instruments and ECG
          there: two helices and a stethoscope behind one headline is clutter, not atmosphere */}
      <Backdrop motion={motion} quiet={route.name === 'home'} scene={route.name === 'home'} />
      <div className="app">
        {/* The simulator is a place, not a page: the tab bar is already suppressed on it, and the
            header goes with it. A nurse mid-scenario could otherwise switch exam track from inside
            the bay, which loses the run, and it costs 60 of 740px on the phone that matters most.
            "Leave the bay" is the way out. */}
        <header className={'top' + (route.name === 'sim' ? ' is-off' : '')}>
          <div className="top-in">
            {/* A LINK, NOT A BUTTON. A plain left click is intercepted and routed in the app; a middle click or a
                cmd-click is left to the browser, which opens a new tab - the one thing a button can never do. The
                href is what a crawler and a reader with scripts off follow. */}
            <a className="logo" href={pathFor('home')} onClick={navClick('home')} aria-label="NurseGulf, home">
              <span className="logo-mark"><IconHeartbeat size={19} /></span><span className="logo-word">NurseGulf</span>
            </a>
            <nav className="nav-d" aria-label="Main">
              {([['home', 'Home'], ['learn', 'Study'], ['practice', 'Practice'], ['mock', 'Mock exam'], ['sim', 'ICU simulator'], ['documents', 'Documents'], ['books', 'Books']] as [string, string][]).map(([k, n]) => (
                <a key={k} className={route.name === k ? 'on' : ''} href={pathFor(k)} onClick={navClick(k)}>{n}</a>
              ))}
              {/* The secondary items need about 1100 px to sit beside the track switch and Sign in.
                  Below that they fold into the More sheet, which the phone already has, instead of
                  pushing the last one past the edge: it was still painted there, under the clip, and
                  no longer clickable. */}
              {([['mistakes', 'Mistakes'], ['progress', 'Analytics'], ['jobs', 'Jobs'], ['plan', 'Plan'], ['cv', 'CV check'], ['scholarships', 'Scholarships'], ['pathways', 'Pathways'], ...(hasSection ? [['courses', 'Courses']] : [])] as [string, string][]).map(([k, n]) => (
                <a key={k} className={'nav-2' + (route.name === k || (k === 'courses' && (route.name === 'events' || route.name === 'diplomas')) ? ' on' : '')} href={pathFor(k)} onClick={navClick(k)}>{n}</a>
              ))}
              <button className={'nav-more' + (SECONDARY.has(route.name) ? ' on' : '')} onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen}>More</button>
            </nav>
            {/* The switch showed which track was active in colour only, so a screen reader read two
                buttons and no state. aria-pressed says which one is on; the group label was already
                here and stays. Buttons rather than radios on purpose: radios owe arrow-key
                navigation, and this control is two plain buttons that already work with Tab. */}
            <div className="track-switch" role="group" aria-label="Exam track">
              <button className={track === 'gulf' ? 'on' : ''} aria-pressed={track === 'gulf'} onClick={() => setTrack('gulf')}>Saudi SNLE</button>
              <button className={track === 'nclex' ? 'on' : ''} aria-pressed={track === 'nclex'} onClick={() => setTrack('nclex')}>NCLEX-RN</button>
            </div>
            <SignInEntry />
          </div>
        </header>
        <main className="wrap" key={route.name + (route.arg || '')}><Suspense fallback={<PrerenderedRouteBody name={route.name} />}><RouteBoundary keep={route.name === 'credits' ? prerenderedBodyFor(window.location.pathname) : ''}><RouteBody render={body} /></RouteBoundary></Suspense>
        </main>
        {/* the simulator is a place, not a page: the bar would sit between the patient and
            his drugs on a phone, so it steps aside there. The sticky site header, and the
            bay's own Leave control, are the way out. The footer steps aside for the same
            reason: the bay is the whole screen. */}
        {route.name !== 'sim' && <SiteFooter />}
        <nav className={'tabbar' + (route.name === 'sim' ? ' is-off' : '')} aria-label="Main" ref={tabRef}>
          {TABS.map((t) => (
            <button
              key={t.key}
              className={route.name === t.key ? 'on' : ''}
              onClick={() => go(t.key)}
              aria-label={t.aria}
              aria-current={route.name === t.key ? 'page' : undefined}
            >
              <span className="ic"><t.Icon size={19} stroke={1.9} /></span>
              <span className="lbl">{t.label}</span>
            </button>
          ))}
          <button
            className={'more-btn' + (moreOpen ? ' on' : '')}
            onClick={() => setMoreOpen((v) => !v)}
            aria-label="More sections"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            <span className="ic"><IconDots size={19} stroke={2.1} /></span>
            <span className="lbl">More</span>
          </button>
        </nav>

        {moreOpen && (
          <div className="more-wrap" role="dialog" aria-modal="true" aria-label="More sections">
            <button className="more-scrim" onClick={() => setMoreOpen(false)} aria-label="Close menu" tabIndex={-1} />
            <div className="more-sheet">
              <div className="more-head">
                <div>
                  <h3>More</h3>
                </div>
                <button className="more-x" onClick={() => setMoreOpen(false)} aria-label="Close menu">
                  <IconX size={18} stroke={2.2} />
                </button>
              </div>
              {/* A section asked for by name sits above the groups, not inside one we made up.
                  These three rows are anchors for the same reason the mapped ones are: the page each
                  one opens renders signed out, and a reader who asked for Documents got a
                  registration wall. Mistakes and Sign in stay buttons - those two are the gate. */}
              <div className="more-group">
                <a
                  className={'more-item' + (route.name === 'documents' ? ' on' : '')}
                  href={pathFor('documents')}
                  data-browse=""
                  onClick={(e) => { setMoreOpen(false); navClick('documents')(e); }}
                >
                  <span className="more-ic"><IconFileText size={18} stroke={1.8} /></span>
                  <span className="more-txt">
                    <b>Documents</b>
                    <em>Every official form a nurse has to print and sign</em>
                  </span>
                  <IconChevronRight size={16} stroke={2} />
                </a>
                <a
                  className={'more-item' + (route.name === 'books' ? ' on' : '')}
                  href={pathFor('books')}
                  data-browse=""
                  onClick={(e) => { setMoreOpen(false); navClick('books')(e); }}
                >
                  <span className="more-ic"><IconBook size={18} stroke={1.8} /></span>
                  <span className="more-txt">
                    <b>Books</b>
                    <em>Complete nursing textbooks, free to download, with the licence on every card</em>
                  </span>
                  <IconChevronRight size={16} stroke={2} />
                </a>
                <a
                  className={'more-item' + (route.name === 'interview' ? ' on' : '')}
                  href={pathFor('interview')}
                  data-browse=""
                  onClick={(e) => { setMoreOpen(false); navClick('interview')(e); }}
                >
                  <span className="more-ic"><IconUsers size={18} stroke={1.8} /></span>
                  <span className="more-txt">
                    <b>Interview bank</b>
                    <em>What each hospital asks at interview, with the answer explained</em>
                  </span>
                  <IconChevronRight size={16} stroke={2} />
                </a>
                {/* The drug library is a set of its own pages, not a route of this app, so this one
                    is an anchor and a full page load rather than a go(). It sat on the site with
                    nothing linking to it: 138 pages a visitor could only reach by knowing the
                    address. */}
                <a
                  className="more-item"
                  style={{ textDecoration: 'none' }}
                  href={BASE + 'drugs/'}
                  onClick={() => setMoreOpen(false)}
                >
                  <span className="more-ic"><IconPill size={18} stroke={1.8} /></span>
                  <span className="more-txt">
                    <b>ICU drug library</b>
                    <em>138 drugs with the labelled dose, the ceiling and the harm to watch for</em>
                  </span>
                  <IconChevronRight size={16} stroke={2} />
                </a>
              </div>
              {moreGroups(hasSection).map((g) => (
                <div className="more-group" key={g.title}>
                  <h4>{g.title}</h4>
                  {g.items.map((it) => {
                    /* Three rows in this sheet lead to pages that are public and in the sitemap, and
                       they opened the account dialog instead: a reader who asked for the courses list
                       got a registration wall. Those are anchors now, same appearance and same place
                       in the sheet; every other row keeps its button, and so do Mistakes and Sign in. */
                    const publicRoute = PUBLIC_MORE_ROUTES[it.key];
                    const cls = 'more-item' + (route.name === it.key || (it.key === 'courses' && (route.name === 'events' || route.name === 'diplomas')) ? ' on' : '');
                    const inner = (
                      <>
                        <span className="more-ic"><it.Icon size={18} stroke={1.8} /></span>
                        <span className="more-txt">
                          <b>{it.label}</b>
                          <em>{it.desc}</em>
                        </span>
                        <IconChevronRight size={16} stroke={2} />
                      </>
                    );
                    return publicRoute ? (
                      <a
                        key={it.key}
                        className={cls}
                        href={pathFor(publicRoute)}
                        data-browse=""
                        onClick={(e) => { setMoreOpen(false); navClick(publicRoute)(e); }}
                      >{inner}</a>
                    ) : (
                      <button key={it.key} className={cls} onClick={() => { setMoreOpen(false); go(it.key); }}>{inner}</button>
                    );
                  })}
                </div>
              ))}
              <AccountEntry onDone={() => setMoreOpen(false)} />
              <SignInEntry where="sheet" onDone={() => setMoreOpen(false)} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

const BASE = import.meta.env.BASE_URL; // '/nursegulf/', trailing slash

/** The URL a route is served at. Home is the base itself, so the site's root is the home page. */
function pathFor(name: string, arg?: string, mode?: string) {
  if (name === 'home') return BASE;
  /* /practice/ and /practice/all/ are the same screen: route.arg defaults to 'all' in the loader and
     again in the screen, so the section id 'all' and no section id render identically. Only
     /practice/ exists as a file. The app used to push /practice/all/ from four buttons and from the
     stored "last section" state, so the product handed people a URL the host answers with its 404
     page - it looked fine on a hard reload because 404.html is the app shell, while every crawler,
     link preview and uptime monitor saw a 404 on a URL we were asking Google to trust.
     The fix belongs here and not at the call sites: two of the seven callers pass a section id out
     of state, so they can produce 'all' without ever naming it. */
  if (name === 'practice' && (!arg || arg === 'all')) return `${BASE}practice/`;
  // The trailing slash is the form a static host serves from a directory, and the form the
  // prerendered files and the canonical links use, so the app pushes exactly that.
  return `${BASE}${name}${arg ? '/' + arg : ''}${mode ? '/' + mode : ''}/`;
}

/* Every route the app renders. An address outside this list is not a page, and it used to fall
   through to the landing page: a typo in a link somebody pasted into a lecture slide looked exactly
   like the site working. */
import { ROUTE_NAMES } from './routes';

function parsePath(): Route {
  const root = BASE.replace(/\/$/, '');
  let p = location.pathname;
  if (root && p.startsWith(root)) p = p.slice(root.length);
  p = p.replace(/^\/+/, '').replace(/\/+$/, '');
  const [name, arg, third] = p.split('/');
  /* /study/ was never a route of this app, but it is the word in the nav and the one a visitor
     types or bookmarks. It used to fall through to the home page; it is Study. */
  const alias = name === 'study' ? 'learn' : name;
  if (alias && !ROUTE_NAMES.has(alias)) return { name: 'notfound', arg: p };
  /* /pathway/ carries its page in the next segment: a made-up one is not the hub, it is nothing.
     Whether the id is real is answered where the pathway pages are loaded, so the shell does not
     have to carry the index to ask the question; an unknown id renders the same not-found page. */
  const route: Route = { name: alias || 'home', arg: arg || undefined };
  /* One question, opened by id. Read here rather than inside the runner, because the address is the
     thing people share: ?item=, ?id= and ?itemId= all mean the same thing, and /practice/item/<id>
     is the same request written as a path. Accepting the three spellings is not politeness, it is
     the difference between a link working and a link quietly opening a different question. */
  /* /interview/<hospital>/<read|test>/: the third segment is which of the two ways in; anything
     else falls back to reading, so a stray segment is not a page that does not exist. */
  if (route.name === 'interview') {
    route.mode = third === 'test' ? 'test' : third === 'read' ? 'read' : undefined;
  }
  if (route.name === 'practice') {
    const asked = new URLSearchParams(location.search);
    const id = asked.get('item') || asked.get('itemId') || asked.get('id');
    if (id && id.trim()) route.item = id.trim();
    else if (arg === 'item' && third) { route.item = third; route.arg = undefined; }
    /* A focused collection: /practice/collection/<id>/. Colon-free on purpose - a directory named
       c:<id> cannot be served from github.io, because Pages runs a Jekyll build over the tree and
       Jekyll drops a path whose name contains a colon. The old /practice/c:<id>/ spelling is still
       read here so a link already out there resolves. */
    else if (arg === 'collection' && third) { route.arg = 'c:' + third; }
  }
  return route;
}

/**
 * Old links carry the route in the fragment (#/pathway/snle). A fragment is not a page to a
 * crawler and not a page to GitHub Pages, so the fragment form is retired: anything that arrives
 * with one is moved to the real path before the router reads the URL, and the entry is replaced so
 * the back button does not bounce through the old form.
 */
function migrateLegacyHash() {
  if (!location.hash.startsWith('#/')) return;
  const legacy = location.hash.slice(2).replace(/^\/+/, '');
  const [name, arg] = legacy.split('/');
  const url = pathFor(name || 'home', arg);
  try { history.replaceState({}, '', url); } catch { /* ignore */ }
}

/**
 * Cut a summary at the last whole word before a character budget, then let the CSS clamp hold
 * the height. -webkit-line-clamp truncates at the last character that fits, so a card that only
 * clamped cut words in half ("the bab...", "independe..."). The budget is what three lines hold at
 * the narrowest width the site serves (360px), so the text never reaches the clamp; the clamp stays
 * as a guard for a summary that is one very long word.
 */
function clipWords(text: string, budget: number): string {
  const t = (text || '').trim();
  if (t.length <= budget) return t;
  let cut = t.slice(0, budget);
  const space = cut.lastIndexOf(' ');
  if (space > budget * 0.6) cut = cut.slice(0, space);
  /* A word can be whole and still leave a thought hanging: "She lives alone and..." reads like a
     sentence that ran out. Dropping a trailing function word costs three characters and makes the
     summary read as deliberate. Two passes, because "one of the" ends in two of them. */
  const FUNC = /(?:^|\s)(and|but|or|the|a|an|of|to|in|on|at|is|was|were|are|be|been|being|has|have|had|do|does|did|will|would|can|could|should|may|might|must|not|he|she|it|they|we|you|with|for|his|her|their|our|as|by|that|this|which|who|from|into|over|than|then|so|if|when|while|because|about|after|before|during|very|too|also|just|only|\d+)$/i;
  for (let i = 0; i < 3; i++) cut = cut.replace(FUNC, '');
  return cut.replace(/[\s,;:.\-]+$/, '') + '\u2026';
}

// -------------------------------------------------------------- not found

/** What a visitor gets at an address that is not a page. The host already answers with a 404, so
    this only has to say so plainly and offer the three ways back into the site. */
// ------------------------------------------------------------------ home

export function Home({ bank, track, setTrack, go, counts, store }: any) {
  /* A link that behaves like a link. Home does not receive navClick - it lives in App, where the
     router is - so the same three lines are stated here: a plain click is routed in the app, and a
     middle or modified click is left to the browser to open in a new tab. */
  const linkTo = (name: string, arg?: string) => (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(name, arg);
  };
  const spec = SPECS[track as TrackId];
  const sections = trackSections(track);
  const total = trackTotal(bank, track);
  /* The dial counts every item in the track once, case screens included. The case figure beside it
     is its own count from the build - items carrying a case link - and not the difference between
     two other numbers: a residue matches today's data and then goes wrong in silence the first time
     a case gains a screen. The set count comes from the same manifest. */
  const standaloneTotal = typeof bank.standalone?.[track] === 'number' ? bank.standalone[track] : total;
  const caseTotal = typeof bank.caseItems?.[track] === 'number' ? bank.caseItems[track]
    : Math.max(0, total - standaloneTotal);
  const caseSets = typeof bank.totals?.[`${track}_cases`] === 'number' ? bank.totals[`${track}_cases`]
    : bank.casesByTrack?.[track]?.count ?? 0;
  const last = store.last;
  return (
    <>
      <section className="hero">
        <HeroHelix />
        {/* The heart is a swappable node, not part of the scene: the hero only places <Heart /> in the
            .heart-stage column. Mesh, materials and lights live in Heart3D.tsx and the model in
            public/models/heart.glb, so replacing the heart is a change in those two files and nothing
            in the hero layout or the helix knows about it. */}
        <Heart />
        <div className="hero-copy">
          <span className="eyebrow"><span className="dot" />{track === 'gulf' ? 'Saudi SNLE · Gulf licensing' : 'NCLEX-RN · 2026 test plan'}</span>
          <h1>Practise on the blueprint. <em>Understand every answer.</em></h1>
          <p className="lead">
            {track === 'gulf'
              ? 'A question bank for the Saudi Nursing Licensure Examination, built around the SCFHS published content shares, with an explanation for every option.'
              : 'An NCLEX-RN bank built around the 2026 test plan, including clinical-judgment case studies in the same six-step format as the exam.'}
          </p>
          <div className="hero-actions">
            <button className="btn p" data-gate="" onClick={() => go('practice', 'all')}>Start practising <IconArrowRight size={18} /></button>
            <button className="btn s" data-gate="" onClick={() => go('mock')}>Take a mock exam</button>
          </div>
          {/* quiet, under the call to action rather than beside it: the person who needs this is
              returning, not shopping, and it must not compete with the thing the page asks for */}
          <p className="hero-signin">Already have an account? <SignInEntry /></p>
        </div>
        {/* the count belongs under the heart: it gives the left column a composition of its own
            instead of one small object floating in a void */}
        <HeroStat
          value={total}
          label="Items in the bank"
          caption={track === 'gulf'
            ? `Across four nursing areas${caseTotal ? `, including ${caseTotal} case-study screens${caseSets ? ` in ${caseSets} sets` : ''}` : ''}, with an explanation for every option.`
            : `Across eight content areas${caseTotal ? `, including ${caseTotal} case-study screens${caseSets ? ` in ${caseSets} sets` : ''}` : ''}, with an explanation for every option.`}
        />
        <div className="hero-cards">
          <Tilt className="card pad glow preview" max={7}>
            <div className="qtop"><span className="tag teal">{spec.name}</span><span>{track === 'gulf' ? 'Fixed length' : '85 to 150 items, set by your answers'}</span></div>
            <ul className="facts">
              {spec.facts.map((f: string) => <li key={f}><IconCheck size={15} />{f}</li>)}
            </ul>
            <p className="note">Source: {spec.source.label}</p>
          </Tilt>
          <div className="card pad hc-blueprint">
            <div className="qtop"><span className="tag teal">Content shares</span><span>{sections.length} areas</span></div>
            <div className="hc-bar" role="img" aria-label={sections.map((s: any) => `${s.name} ${s.weight}%`).join(', ')}>
              {sections.map((s: any, i: number) => <i key={s.id} className={'hc-seg s' + (i % 4)} style={{ flexGrow: s.weight }} />)}
            </div>
            <ul className="hc-legend">
              {[...sections].sort((a: any, b: any) => b.weight - a.weight).slice(0, 4).map((s: any) => (
                <li key={s.id}><i className={'hc-sw s' + (sections.indexOf(s) % 4)} />{s.short}<b>{s.weight}%</b></li>
              ))}
            </ul>
            <p className="note">{track === 'gulf' ? 'SCFHS SNLE content shares' : 'NCLEX-RN 2026 test plan shares'}</p>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="sec-head"><h2>What the exam covers</h2></div>
        <p className="sec-note">
          {track === 'gulf' ? 'Saudi Nursing Licensure Examination, by nursing area.' : 'NCLEX-RN 2026 test plan, by category.'}
        </p>
        <div className="card pad">
          {sections.map((s) => {
            const n = counts.get(s.id) || 0;
            const shown = s.weight;
            return (
              <div key={s.id} className="brow">
                <div className="meta">
                  <b>{s.name}</b>
                  <span>{s.range ? `${s.range[0]}–${s.range[1]}%` : `${s.weight}%`} · {n} items</span>
                </div>
                <Bar pct={(shown / 40) * 100} label={`${s.name}: ${shown} of 40 items shown`} />
              </div>
            );
          })}
          <p className="note">
            Source: <a href={spec.source.url} target="_blank" rel="noreferrer">{spec.source.label}</a>
          </p>
        </div>
      </section>
      <section className="sec">
        <div className="sec-head"><h2>The hospitals in the bank</h2></div>
        <PhotoWall items={PHOTO_WALL} />
      </section>

      {last && (
        <section className="sec">
          <div className="card pad resume">
            <div>
              <span className="tag teal">Continue</span>
              <h3>{sectionMeta(last.track, last.section).name}</h3>
            </div>
            <button className="btn p" data-gate="" onClick={() => go('practice', last.section)}>Continue <IconArrowRight size={18} /></button>
          </div>
        </section>
      )}

      <section className="sec">
        <div className="grid-t">
          {/* The two promo cards are the same card as the section cards below them,
              because they are the same thing: a way into a section. The old version
              was a card with a button inside it, sat directly above cards that are
              themselves the button, which is two interaction models in one screen. */}
          {/* [data-browse] is the account layer's own word for "this is navigation, not a door". The gate
              is a capture-phase listener over the whole document that decides with two selector lists, so
              without this attribute a public card inherits the registration wall - which is what happened:
              Jobs and Scholarships opened "Create your account" while both pages were public, crawlable and
              in the sitemap. The attribute is named at the card rather than by adding .topic to the exempt
              list, because .topic is every card on the page including the practice ones, which are meant
              to ask. */}
          <button className="topic" data-browse="" onClick={() => go('jobs')}>
            <div className="top"><div className="ic"><IconBriefcase size={20} stroke={1.8} /></div><span className="tag">Jobs</span></div>
            <div><h3>Nursing vacancies by country</h3><p>Open postings from the boards the feed reads, grouped by the country they are in.</p></div>
            <span className="topic-go">Browse jobs <IconChevronRight size={16} /></span>
          </button>
          <button className="topic" data-browse="" onClick={() => go('scholarships')}>
            <div className="top"><div className="ic"><IconSchool size={20} stroke={1.8} /></div><span className="tag">Scholarships</span></div>
            <div><h3>Scholarships and master&rsquo;s programmes</h3><p>Funding for a master&rsquo;s or a PhD, with what each one actually covers.</p></div>
            <span className="topic-go">Browse funding <IconChevronRight size={16} /></span>
          </button>
        </div>
      </section>

      <section className="sec">
        <div className="sec-head"><h2>Sections</h2><a className="btn g" href={pathFor('learn')} data-browse="" onClick={linkTo('learn')}>Study sheets <IconChevronRight size={16} /></a></div>
        <div className="grid-t">
          {sections.slice(0, 6).map((s) => {
            /* One card, two kinds of door. The six NCLEX section cards lead to pages that render
               signed out, so each is an anchor with a real href: a plain click is routed in the app,
               and a middle or modified click is left to the browser, which a button can never do.
               The SNLE track draws these same cards from its own four ids and keeps the button and
               the gate it has today - hence the id list above rather than a track test. */
            const card = (
              <>
                <div className="top"><div className="ic"><Icon name={s.icon} /></div><span className="tag">{counts.get(s.id) || 0} items</span></div>
                <div><h3>{s.name}</h3><p>{s.blurb}</p></div>
              </>
            );
            return PUBLIC_SECTION_CARDS.has(s.id) ? (
              <a key={s.id} className="topic" href={pathFor('practice', s.id)} data-browse="" onClick={linkTo('practice', s.id)}>{card}</a>
            ) : (
              <button key={s.id} className="topic" onClick={() => go('practice', s.id)}>{card}</button>
            );
          })}
        </div>
      </section>
    </>
  );
}

// ------------------------------------------------------------------ learn

function Learn({ bank, track, go, counts }: any) {
  const sections = trackSections(track);
  const collections = trackCollections(track);
  /* Study is a manifest screen: it reads the counts the build published and never loads the item
     pool. Counting the case card from `bank.cases` therefore read the pool it never fills, and the
     card said "0 CASES" against a bank that holds eight sets. The set count is the same manifest
     field the mock reads; a visit that does hold the pool still reports what it can see. */
  const cases = (bank.cases || []).filter((c: any) => c.items.some((i: Item) => i.track === track));
  const caseSets = typeof bank.totals?.[`${track}_cases`] === 'number' ? bank.totals[`${track}_cases`]
    : bank.casesByTrack?.[track]?.count ?? 0;
  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <h1>Study</h1>
        <p className="sub">One screen per section.</p>
      </div>
      {/* [data-browse] is the account layer's own word for "this is navigation, not a door", and
         the word the home page's six section cards and the jobs and scholarships cards already
         carry. Without it the capture-phase gate in auth/ng-auth.js holds the click on a signed-out
         visit, so tapping "Adult nursing" opens nothing at all - measured 20 December on both
         hosts, with the gate's own stack on the swallowed click. These cards move a person between
         pages, which is browsing; the questions behind them stay gated, which is the door. */}
      <div className="grid-t">
        {sections.map((s: SectionMeta) => (
          <button key={s.id} className="topic" data-browse="" onClick={() => go('learn', s.id)}>
            <div className="top"><div className="ic"><Icon name={s.icon} /></div><span className="tag">{counts.get(s.id) || 0} items</span></div>
            <div><h2>{s.name}</h2><p>{s.blurb}</p></div>
          </button>
        ))}
      </div>

      {collections.length > 0 && (
        <section className="sec">
          <div className="sec-head"><h2>Focused practice</h2></div>
          <p className="sub">Sets that cut across the categories.</p>
          <div className="grid-t">
            {collections.map((c: any) => {
              /* Every number on this screen comes from the manifest the build wrote, because this
                 screen never loads the pool it is describing. The pool is the fallback for an older
                 manifest, not the source: counting it here is what read zero on every visit. */
              const n = c.cases
                ? (caseSets || cases.length)
                : (bank.collections?.[track]?.[c.id] ?? bank.items.filter((i: Item) => i.track === track && !i.caseId && c.match(i)).length);
              return (
                <button key={c.id} className="topic" data-browse="" onClick={() => (c.cases ? go('cases') : go('practice', 'collection/' + c.id))}>
                  <div className="top"><div className="ic"><Icon name={c.icon} /></div><span className="tag">{n} {c.cases ? 'cases' : 'items'}</span></div>
                  <div><h3>{c.name}</h3><p>{c.blurb}</p></div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

/**
 * The section's share of the blueprint and what the bank holds for it, in the same words the
 * prerendered block uses (scripts/section-blocks.mjs builds it there from the same manifest).
 *
 * It was served to a crawler and absent from the app: the one sentence that says how big the section
 * is and how much of the bank covers it existed only in HTML that React replaces on mount, so a
 * reader with scripts on never saw it. Both sides read the same manifest, so the numbers cannot
 * drift; a count typed into prose is what went stale on these pages before.
 */
const TOPIC_WORDS: Record<string, string> = {
  ebp: 'evidence-based practice', aki: 'acute kidney injury', icp: 'intracranial pressure',
  copd: 'COPD', dvt: 'DVT', iv: 'IV', gi: 'GI', tb: 'TB', ckd: 'chronic kidney disease',
};
function sectionFacts(bank: any, track: string, meta: SectionMeta, n: number): string {
  const label = track === 'gulf' ? 'SNLE' : 'NCLEX-RN';
  const share = meta.weight === null || meta.weight === undefined
    ? ''
    : ` is ${meta.weight} per cent of the ${label} exam${meta.range ? `, published range ${meta.range[0]} to ${meta.range[1]}` : ''}.`;
  const topics = (bank?.topics?.[track]?.[meta.id] || {}) as Record<string, number>;
  const top = Object.entries(topics).filter(([, c]) => Number(c) > 1)
    .sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 5)
    .map(([k, c]) => `${k.split('_').map((w) => TOPIC_WORDS[w] || w).join(' ')} (${c})`);
  const filed = top.length === 0
    ? ''
    : `, filed under ${top.length === 1 ? top[0] : `${top.slice(0, -1).join(', ')} and ${top[top.length - 1]}`}`;
  return `${meta.name}${share} ${Number(n).toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'} in the bank test it${filed}.`;
}

function Recap({ bank, track, sectionId, go, store }: any) {
  const [notes, setNotes] = useState<any[] | null>(null);
  const [facts, setFacts] = useState<any[] | null>(null);
  const meta = sectionMeta(track, sectionId);
  useEffect(() => {
    const base = (import.meta as any).env?.BASE_URL || '/';
    fetch(base + 'bank/notes.json', { cache: 'no-store' })
      .then((r) => r.json()).then((d) => setNotes(d.sections || [])).catch(() => setNotes([]));
    /* The same file the served block is built from, so the app and the prerender say one thing. */
    fetch(base + 'bank/section-facts.json', { cache: 'no-store' })
      .then((r) => r.json()).then((d) => setFacts(d.sections || [])).catch(() => setFacts([]));
  }, []);
  const note = (notes || []).find((n) => n.track === track && sectionMeta(track, n.section).id === meta.id);
  /* This route is count-only: it never loads a batch file, so counting bank.items always said zero
     and the page told every visitor the section had no items. The counts are written into the
     manifest at build time, which is where the Study list already reads them. */
  const n = sectionCounts(bank, track).get(meta.id) ?? 0;
  /* The screen's own words come from bank/section-facts.json, which the prerender writes from the
     same function that builds the served block (scripts/section-blocks.mjs). Rendering them a second
     time here from different data is what lost the topic clause and the drug-library line: the app
     had its own copy of the sentence and its own shorter list. */
  const fact = (facts || []).find((f: any) => f.track === track && f.id === meta.id);
  const stepAction = (key: string, label: string) => {
    if (key === 'drugs') return <a href={`${(import.meta as any).env?.BASE_URL || '/'}drugs/`}>{label}</a>;
    if (key === 'mock') return <button className="recap-step" onClick={() => go('mock')}>{label}</button>;
    if (key === 'progress') return <button className="recap-step" onClick={() => go('progress')}>{label}</button>;
    return <button className="recap-step" onClick={() => go('practice', meta.id)}>{label}</button>;
  };
  return (
    <>
      <button className="back" onClick={() => go('learn')}><IconArrowLeft size={16} /> Study</button>
      <div className="recap">
        <span className="tag teal">{track === 'gulf' ? 'SNLE' : 'NCLEX-RN'}</span>
        <h1>{meta.name}</h1>
        {/* Every sibling on this screen, because the served block carries that nav and the app did
            not: a reader with scripts on had no way from one section to the next except back through
            Study, and "Management and leadership" was reachable from the HTML but not the DOM. */}
        {/* "Sections" is the footer's nav name (SiteFooter.tsx), and two landmarks with one accessible
            name cannot be told apart in a screen reader's landmark list. This nav is the study
            sections of one track, so it says so. */}
        <nav className="recap-nav" aria-label="Study sections">
          <button className="back" onClick={() => go('learn')}><IconArrowLeft size={16} /> All sections</button>
          {trackSections(track).map((s: SectionMeta) => (
            <button
              key={s.id}
              className={'btn' + (s.id === meta.id ? ' p' : '')}
              aria-current={s.id === meta.id ? 'page' : undefined}
              onClick={() => go('learn', s.id)}
            >{s.short || s.name}</button>
          ))}
        </nav>
        <p className="sub">{note?.intro || meta.blurb}</p>
        <p>{fact?.sentence || sectionFacts(bank, track, meta, n)}</p>
        {notes === null && <p className="note">Loading the study sheet…</p>}
        {notes !== null && !note && <div className="card pad"><p className="sub" style={{ margin: 0 }}>No study sheet for this section yet.</p></div>}
        {note && (
          <ul className="sheet">
            {note.bullets.map((b: string) => <li key={b}>{b}</li>)}
          </ul>
        )}
        <h2>What to do with it</h2>
        {fact?.whatToDo
          ? <p>{fact.whatToDo}</p>
          : <p>Every item in the bank carries an explanation of the correct answer and, where a reason could be tied to an option, a reason for each wrong option. The sheet is that material condensed to what has to be recalled under a clock: eight rules rather than a summary of a chapter. Read it once, then open a ten-item set on the same section, because a rule that has not been tested is a rule that has been read.</p>}
        <h2>Where to go next</h2>
        <ul className="recap-next">
          {(fact?.nextSteps || [
            { key: 'practice', label: 'Practise this section', tail: 'ten items from the same section, marked as they are answered.' },
            { key: 'mock', label: 'The mock exam', tail: 'a timed sitting on the whole blueprint, with a result per section.' },
            { key: 'progress', label: 'Analytics', tail: 'which sections and topics the answers so far say are still weak.' },
          ]).map((st: any) => (
            <li key={st.key}>{stepAction(st.key, st.label)}: {st.tail}</li>
          ))}
        </ul>
        <div className="actions">
          <button className="btn p" data-gate="" onClick={() => go('practice', meta.id)}>Practise this section <IconArrowRight size={18} /></button>
          {n === 0 && <span className="note">Items for this section are still being written.</span>}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ practice

/**
 * The credit a multiple-response answer earned, at a glance: what was right, what was picked
 * that cost, and whether the item counts. The rule is switchable, the items are not.
 */
function SataSummary({ item, answer, rule }: { item: Item; answer: Answer; rule: SataRule }) {
  const s = scoreSata(item, answer, rule);
  return (
    <div className={'sata-sum' + (s.correct ? ' ok' : ' bad')}>
      <div className="sata-sum-row">
        <b>{s.hits} of {s.correctCount} right</b>
        {s.misses > 0 && <span className="sata-sum-cost">{s.misses} wrong {s.misses === 1 ? 'pick' : 'picks'}</span>}
        <span className="sata-sum-credit">credit {s.credit} of {s.correctCount}</span>
        <span className="sata-sum-verdict">{s.correct ? 'Counts as correct' : 'Counts as wrong'}</span>
      </div>
      <div className="sata-sum-bar" aria-hidden="true">
        <i style={{ width: `${Math.round(s.fraction * 100)}%` }} />
      </div>
    </div>
  );
}

function Practice({ bank, track, sectionId, itemId, loading, expectedCount, onRetry, store, setStore, go }: any) {
  const signedOut = useSignedOut();
  const collection = sectionId.startsWith('c:') ? COLLECTIONS.find((c) => c.id === sectionId.slice(2)) : null;
  /* A question opened by id. This used to be read only when import.meta.env.DEV was true, so in a
     production build the parameter was read and thrown away and the runner drew whatever it liked:
     a tester could not tell a working id from an ignored one, because both put a valid question on
     the screen. That is the failure this replaces. An id that does not resolve is now said out loud
     below instead of being substituted, and nothing is filtered out of an explicitly named set - a
     filter that silently drops the item somebody asked for is the same lie one layer down. */
  const asked = useMemo(
    () => (itemId ? String(itemId).split(',').map((s: string) => s.trim()).filter(Boolean) : null),
    [itemId],
  );
  const askedItems = useMemo(
    () => (asked ? asked.map((id: string) => bank.items.find((i: Item) => i.id === id)).filter(Boolean) : null),
    [asked, bank.items],
  );
  const askedMissing = useMemo(
    () => (asked ? asked.filter((id: string) => !(askedItems || []).some((i: Item) => i.id === id)) : []),
    [asked, askedItems],
  );
  /* The question decides the track. A shared link should open what it names, not whatever this
     browser practised last. */
  useEffect(() => {
    const t = askedItems && askedItems.length ? (askedItems[0] as Item).track : null;
    if (t && t !== track) setStore((s: any) => ({ ...s, track: t }));
  }, [askedItems, track]);
  const pool = useMemo(() => {
    if (askedItems) return askedItems;
    if (collection) return bank.items.filter((i: Item) => i.track === track && !i.caseId && collection.match(i));
    if (sectionId === 'all') return bank.items.filter((i: Item) => i.track === track && !i.caseId);
    return itemsForSection(bank, track, sectionId);
  }, [bank, track, sectionId, askedItems, collection]);

  const [set, setSet] = useState<Item[]>(() => (askedItems ? askedItems.slice(0, 10) : pickMixed(pool, 10)));
  const [i, setI] = useState(0);
  /** answer and checked state per item, so Previous brings the item back as it was left */
  const [given, setGiven] = useState<Record<number, { pick: Answer; checked: boolean }>>({});
  const [correctCount, setCorrectCount] = useState(0);
  /* Set when the answer key for the question could not be fetched. The answer is not marked in that
     case: a marked answer with an empty rationale reads as a wrong answer, and a session that has
     ended must be named rather than shown as a blank panel. */
  const [keyProblem, setKeyProblem] = useState(false);
  /* A separate state from keyProblem, because it is a different fact: the answer did not reach the
     account, so the key cannot be served for it. The reader can act on this one - retry - where the
     delivery notice could only be read. */
  const [saveProblem, setSaveProblem] = useState(false);
  /* The check now saves the answer to the account before it asks for the explanation, so there is a
     real wait between the press and the marked answer. The card says so on the button rather than
     leaving the reader pressing a button that looks ignored. */
  const [checking, setChecking] = useState(false);
  const [rule, setRule] = useState<SataRule>(() => getSataRule());
  const pickRule = (r: SataRule) => { setSataRule(r); setRule(r); };

  /* The pool grows under a running session: the rest of the bank arrives after the first question
     is readable. Keyed on the pool, this effect re-dealt the set every time a late group landed and
     sent the learner back to question one. The deal is frozen per section instead, and the pool is
     read through a ref so a bigger bank only changes the next set, never this one. */
  const poolRef = useRef(pool);
  poolRef.current = pool;
  const poolKey = `${track}|${sectionId}|${collection ? collection.id : ''}|${askedItems ? 'asked' : ''}`;
  /* Depends on whether the pool has arrived, not on its size: the first non-empty pool deals the
     set once, and the later groups that grow the bank leave the running session alone. */
  const poolEmpty = pool.length === 0;
  useEffect(() => {
    const fresh = poolRef.current;
    setSet(askedItems ? askedItems.slice(0, 10) : pickMixed(fresh, 10));
    setI(0); setGiven({}); setCorrectCount(0);
    restored.current.clear();
  }, [poolKey, poolEmpty]);

  useEffect(() => { if (set.length) markSeen([set[0].id]); }, [set]);
  /* Explanations for the items actually dealt, and only those: a session that drew four sections
     preloads four review groups, not twelve, and one that drew one section preloads one. */
  useEffect(() => {
    if (!set.length) return;
    const secs = [...new Set(set.map((it: any) => String(it.section || '')).filter(Boolean))];
    secs.forEach((sec) => preloadReview(track, sec));
  }, [set, track]);

  /* The key for the question on screen, and for the one after it, asked for when they are dealt
     rather than when Check is pressed. The fetch used to start at the press, so the reader waited a
     round trip before the mark and the explanation appeared. Nothing is graded from a key that has
     not arrived: the check still awaits ensureKey and still says so when it does not come. Practice
     only - the exam paths are untouched.
     Only for a reader who has a session: the key is served to an account, so for a signed-out
     visitor every prefetch is a round trip that returns nothing, and most people who open this page
     have not signed up yet. Measured on 12 Dec: four requests on render for a signed-out visitor
     (two questions, each retried once, all empty). They get no prefetch until Check, which asks
     only after the gate has told them they need an account. */
  useEffect(() => {
    if (signedOut) return;
    let hasToken = false;
    try {
      const auth = (window as any).NurseGulfAuth;
      const session = auth && typeof auth.getSession === 'function' ? auth.getSession() : null;
      hasToken = !!(session && session.access_token);
    } catch { hasToken = false; }
    if (!hasToken) return;
    const cur = set[i];
    if (cur) ensureKey(cur);
    const next = set[i + 1];
    if (next) ensureKey(next);
  }, [set, i, signedOut]);

  const meta = collection ? { name: collection.name, blurb: collection.blurb } : sectionMeta(track, sectionId === 'all' ? 'all' : sectionId);
  const q = set[i];
  const citedTier = (item: Item): boolean =>
    practiceCreditOf(item.id) !== null ||
    (item.sources || []).some((s: any) => String(s?.url || '').trim() !== '');

  /* An item this person has already answered opens on its graded state: the option they chose,
     marked right or wrong, with the explanation. That is what "your answers stay with your
     account" has to look like when someone comes back to the item; before, the card was blank
     with a disabled "Choose an answer", which reads as the answer never having been kept.
     Only an answer recorded since picks started being saved can be drawn: an older record still
     counts in the analytics, and its item opens ungraded rather than guessing which option it was. */
  const restored = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!q) return;
    const rec = (store.answers || {})[q.id];
    if (!rec || rec.pick == null || restored.current.has(q.id)) return;
    restored.current.add(q.id);
    setGiven((g) => (g[i] ? g : { ...g, [i]: { pick: rec.pick as Answer, checked: true } }));
    if (rec.ok) setCorrectCount((c) => c + 1);
  }, [q?.id, i, store.answers]);

  // The section chooser lives on the practice page itself: without it the only way to practise one
  // section was a "Practise this section" button buried on a Study page.
  const chooser = (
    <div className="practice-bar">
      <label>
        <span>Section</span>
        <select value={sectionId} onChange={(e) => go('practice', e.target.value)} aria-label="Choose a practice section">
          <option value="all">All sections</option>
          {trackSections(track).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {collection && <option value={sectionId}>{collection.name}</option>}
        </select>
      </label>
      <span className="note">
        {sectionId === 'all'
          ? `${(typeof bank.standalone?.[track] === 'number' ? bank.standalone[track] : pool.length).toLocaleString('en-US')} standalone ${(typeof bank.standalone?.[track] === 'number' ? bank.standalone[track] : pool.length) === 1 ? 'item' : 'items'} available`
          : `${pool.length.toLocaleString('en-US')} ${pool.length === 1 ? 'item' : 'items'} available`}
      </span>
    </div>
  );

  /* An id the bank does not have is answered here, by name, rather than with a different question.
     While the bank is still arriving this says so instead of claiming the id does not exist. */
  if (asked && askedMissing.length) {
    /* The bank arrives asynchronously. Until it holds any items at all, "no such id" would be a
       guess, so this says what it is doing rather than guessing wrong on the first paint. */
    if (loading || !bank.items.length) {
      return <div className="card pad empty"><p>Opening {asked.join(', ')}…</p></div>;
    }
    return (
      <>
        <button className="back" onClick={() => go('practice')}><IconArrowLeft size={16} /> Practice</button>
        <Empty
          kind="list"
          title={askedMissing.length === 1 ? `No question with the id ${askedMissing[0]}` : `No questions with these ids: ${askedMissing.join(', ')}`}
          body="Item ids look like nclex-0001. This address names an id the bank does not have, so it says that rather than opening a different question."
          actions={<button className="btn p" data-gate="" onClick={() => go('practice')}>Open the practice index</button>}
        />
      </>
    );
  }

  /* The page name renders on every branch, not only the branch that shows a question. A reader who
     lands on "Loading questions", "Questions did not load", "No questions in this section yet" or
     "Set finished" is on the same page and needs the same heading; those four branches rendered
     none, so the document had an h1 in the prerendered HTML and lost it once the client decided
     which branch to show. */
  const pageHeading = (
    <h1 className="sr-only">{sectionId === 'all' ? 'Practice questions' : 'Practice questions \u00b7 ' + meta.name}</h1>
  );

  if (!set.length) {
    if (loading) {
      return <>{pageHeading}<div className="card pad empty"><h3>Loading questions</h3><p>The questions for this selection are on their way.</p></div></>;
    }
    if (expectedCount !== 0) {
      return (
        <>
          {pageHeading}
          <button className="back" onClick={() => go('learn')}><IconArrowLeft size={16} /> Study</button>
          <Empty
            kind="down"
            title="Questions did not load"
            body="The question batch for this selection did not arrive. Try again."
            actions={<button className="btn s" onClick={onRetry}>Try again</button>}
          />
        </>
      );
    }
    return (
      <>
        {pageHeading}
        <button className="back" onClick={() => go('learn')}><IconArrowLeft size={16} /> Study</button>
        <Empty
          kind="list"
          title="No questions in this section yet"
          body="The question bank currently lists no questions for this section."
          actions={<button className="btn p" data-gate="" onClick={() => go('practice', 'all')}>Practise all items</button>}
        />
      </>
    );
  }

  if (!q) {
    return (
      <>
      {pageHeading}
      {chooser}
      <div className="card pad empty">
        <div className="ic"><IconCheck size={26} /></div>
        <h3>Set finished</h3>
        <p>{correctCount} of {set.length} right. A fresh set pulls items you have not seen before.</p>
        <div className="actions" style={{ justifyContent: 'center' }}>
          <button className="btn p" data-gate="" onClick={() => { setSet(pickMixed(pool, 10)); setI(0); setGiven({}); setCorrectCount(0); }}>New set</button>
          <button className="btn s" onClick={() => go('progress')}>See your analytics</button>
        </div>
      </div>
      </>
    );
  }

  const cur = given[i] || { pick: emptyAnswer(q), checked: false };
  const pick = cur.pick;
  const checked = cur.checked;
  /* The card states the requirement, so the button honours it: where the stem says how many
     findings to pick, checking waits for that many; where it names no number, one selection is
     enough, exactly as before. The total comes from the stem, never from the answer. */
  const need = q.itemType === 'highlight' ? highlightAsked(q) : null;
  const pickedN = Array.isArray(pick) ? pick.length : 0;
  const short = need !== null && pickedN < need;
  const setPick = (p: Answer) => setGiven((g) => ({ ...g, [i]: { pick: p, checked: false } }));

  const check = async () => {
    setSaveProblem(false);
    if (checking) return;
    setChecking(true);
    try {
      /* The correct option is not in the served bank - it arrives with the item's key, in `k`. So
         the key is asked for first, the answer is graded from it, and the graded answer is then
         written to the store and pushed to the account. Grading before the key lands marks every
         answer wrong: the item has no correct index until then. */
      const gotKey = await ensureKey(q);
      if (!gotKey && hasSession() && !keyAuthRefused()) {
        /* Nothing is marked and nothing is counted: the reader is told the key did not arrive, and
           told to sign in again, rather than shown an empty rationale under a marked answer. */
        setKeyProblem(true);
        return;
      }
      setKeyProblem(false);
      const ok = isCorrect(q, pick);
      const at = Date.now();
      const nextStore: Store = {
        ...store,
        last: { track, section: sectionId },
        answers: { ...store.answers, [q.id]: { ok, at, pick } },
        mistakes: trackAnswer(store.mistakes || {}, q, ok, at),
      };
      /* Written straight to storage rather than waiting for the effect that mirrors React state, so
         the save does not depend on the next render. */
      writeStore(nextStore);
      setStore(nextStore);
      const auth = (typeof window !== 'undefined' && (window as any).NurseGulfAuth) || null;
      if (auth && typeof auth.pushNow === 'function') {
        try { await auth.pushNow(); } catch (e) {
          /* The answer is graded here and not on the account. Marking it checked would show a verdict
             for something the server never received, so the check stops and the reader is told the
             true thing: it is not saved yet, and pressing Check answer again retries both. */
          setSaveProblem(true);
          return;
        }
      }
      setSaveProblem(false);
      setGiven((g) => ({ ...g, [i]: { pick, checked: true } }));
      setCorrectCount((c) => c + (ok ? 1 : 0));
    } finally {
      setChecking(false);
    }
  };

  const advance = () => {
    const nx = i + 1;
    setI(nx);
    setKeyProblem(false);
    if (set[nx]) markSeen([set[nx].id]);
  };

  const back = () => {
    const pv = i - 1;
    if (pv < 0) return;
    setI(pv);
    setKeyProblem(false);
    if (set[pv]) markSeen([set[pv].id]);
  };

  return (
    <>
      {/* the practice screen had no heading at all: a screen reader got no page name, and the
          heading order started at the item stem. The section name is deliberately not repeated
          here, because it is already in the chooser directly below. */}
      {pageHeading}
      {chooser}
      {/* The practice page is where a reader meets both tiers of item, so it says which is which
          once, in the reader's line of sight rather than in a footer. A question either credits the
          source it was developed with reference to, or says it was written in-house to the SNLE
          blueprint; neither half claims a citation for the in-house tier. */}
      <p className="note practice-tier">
        Every question here is one of two kinds: developed with reference to a cited source, credited
        under that source's licence where the question is answered, or written in-house with no
        external source. The question itself says which.
      </p>
      {/* The section name was repeated here and in the chooser directly above it, and the item type
          was the raw field value ("mcq", "sata"), which reads as a database dump. The row now says
          where you are in the set, how hard the item is, and what kind of item it is, in words. */}
      <div className="qhead">
        <div>
          <span className="qhead-n">Question {i + 1} of {set.length}</span>
          <span className="tag level">{q.difficulty}</span>
          {/* Which of the two tiers this question belongs to, in the same row as difficulty, so a
              reader can tell before answering. It is the rule Review already applies: an item is
              cited when it carries a credit record or a source with a URL, and in-house otherwise.
              The per-line credit under the explanation is untouched - this says which tier, that
              says where exactly. */}
          {/* Two tiers, and the second one is named for what it actually is. It said "SNLE
              blueprint" on every uncited item, including NCLEX-RN ones, which claimed a blueprint
              alignment nothing had established - the item was written in-house, and that is the
              fact the reader can rely on. The cited tier is unchanged: it still means a source and
              a licence exist behind the item. */}
          <span className="tag src" data-tier={citedTier(q) ? 'cited' : 'in-house'}>
            {citedTier(q) ? 'Cited source' : 'In-house'}
          </span>
          <span data-free-slot="" />
        </div>
        <button className="back" onClick={() => go('learn')}><IconArrowLeft size={16} /> Study</button>
      </div>
      <div className="card pad qcard">
        <AnswerGate />
        <LockedItem item={q} answer={pick} onChange={setPick} mode="app" disabled={checked} reveal={checked} />
        {q.itemType === 'sata' && (
          <div className="sata-rule" role="group" aria-label="Scoring rule for multiple-response items">
            <span>Scoring</span>
            <button className={rule === 'partial' ? 'on' : ''} onClick={() => pickRule('partial')}>Partial credit</button>
            <button className={rule === 'all' ? 'on' : ''} onClick={() => pickRule('all')}>All or nothing</button>
          </div>
        )}
        {checked && q.itemType === 'sata' && <SataSummary item={q} answer={pick} rule={rule} />}
        {checked && <Explanations item={q} />}
        {saveProblem && (
          <div className="qnote" role="alert">
            <p>
              Your answer is not saved on your account yet, so it cannot be checked. Check your
              connection and press Check answer again - nothing was marked and it does not count as wrong.
            </p>
            <button className="btn s" onClick={check}>Check answer again</button>
          </div>
        )}
        {keyProblem && (
          <div className="qnote" role="alert">
            <p>
              We could not load the answer for this question, so nothing was marked and it does not
              count as wrong. If your session has ended, sign in again, then press Check answer.
            </p>
            {signedOut && (
              <button className="btn s" data-gate="" data-auth-open="" onClick={() => openAccountCard('signin')}>Sign in again</button>
            )}
          </div>
        )}
        <div className="actions">
          <button className="btn s" onClick={back} disabled={i === 0}>Previous</button>
          {!checked
            ? <button className="btn p" data-gate="" data-auth-open="" aria-busy={checking} disabled={checking || (signedOut ? false : pick === null || (Array.isArray(pick) && !pick.some((x) => x >= 0)) || short)} onClick={signedOut ? () => openAccountCard('signin') : check}><LockedLabel lockedText="Sign in to answer">{checking ? 'Saving your answer…' : short && need !== null ? `Select ${need - pickedN} more` : pick === null ? 'Choose an answer' : 'Check answer'}</LockedLabel></button>
            : <button className="btn p" onClick={advance}>{i + 1 === set.length ? 'See result' : 'Next question'} <IconArrowRight size={18} /></button>}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ mock

/* The SNLE paper is built to the blueprint: 40/30/20/10, with each section allowed to move by five
   points. The full simulation is assembled to those shares instead of drawn flat from the pool,
   because a flat draw put some section outside its band on one run in three. */
const GULF_WEIGHTS = SECTIONS.filter((s: SectionMeta) => s.track === 'gulf').map((s: SectionMeta) => ({ id: s.id, weight: s.weight }));

export function Mock({ bank, track, startExam, go, counts, resume, resumeExam, startGate, clearStartGate }: any) {
  const spec = SPECS[track as TrackId];
  /* The account line below is for a reader who has no account. A signed-in reader was being told
     that sitting a mock needs one, which is false for the person reading it. */
  const signedOut = useSignedOut();
  const [starting, setStarting] = useState<string | null>(null);
  // The SNLE simulation is four-option single-best-answer only. Varied gulf types live in
  // practice, never here, so no mock can carry a cloze, matrix or case screen into the exam shell.
  // one counting convention: every item of the track, case-study items included, is counted everywhere.
  // A case item only makes sense inside its six-screen set, so the mock draws from the standalone
  // items; the Gulf simulation stays four-option single-best-answer, which is what keeps it at 200.
  const pool = bank.items.filter((i: Item) => i.track === track && !i.caseId && (track !== 'gulf' || i.itemType === 'mcq'));
  /* The SNLE paper has no case sets, so the Gulf mock page must not offer one: a card there is the
     site telling a candidate the mock contains something it does not. The Gulf case sets stay in
     the bank and are reached from Study, where they are practice and are labelled as such. */
  const cases = track === 'gulf' ? [] : bank.cases.filter((c: any) => c.items.some((i: Item) => i.track === track));
  /* The sentence below says "in the bank", so its count comes from the manifest, which knows how many
     case sets the track holds. cases.length is what has loaded, which is why a cold load could say
     "1 case study in the bank" when the bank held 35. The linked-screen total can only be counted
     over the sets that are here, so it is printed only once every set has arrived rather than
     counting a fraction and calling it the total. */
  const caseTotal = typeof bank.casesByTrack?.[track]?.count === 'number' ? bank.casesByTrack[track].count : cases.length;
  const caseScreenTotal = cases.reduce((n: number, c: any) => n + c.items.length, 0);
  const full = spec.minItems;
  // the exam's own minutes, without the scheduled break: the break is not exam time and the card
  // must not count it as if it were
  const examMinutes = spec.parts.reduce((n, p) => n + p.minutes, 0);
  // the SNLE shell runs every attempt as two blocks, so its card says so: the exam's own counter is
  // per block, and a card promising twenty items over a header reading "of 10" reads as a short-change
  const splitInTwo = (o: any) => track === 'gulf' && !o.caseId && (o.items || 0) > 1;
  /* The batches arrive long after the first paint - 101 files, minutes on a phone - so a number
     derived from bank.items is a zero that means "not loaded", not "not there". Until the items
     are in, the same numbers come from the manifest the page already holds; while even that is
     missing the card says it is loading rather than showing a zero. */
  const itemsReady = bank.items.length > 0;
  /* The size a card advertises is the bank's own standalone count for the track, read from the
     manifest the page holds at first paint, and it does not move when the batches land. It used to
     be the loaded pool, so on a cold load the Gulf half mock said "60 items · 120 min" and became
     "100 items · 120 min" ten seconds later: a dip in the one number a reader uses to decide
     whether to start, and a reader who clicked at 60 was handed the longer set. The pool still
     binds where it must - the short gate below greys a set out when the bank cannot fill it - so
     nothing that stops an uncompletable set starting is traded away for a steadier card. */
  const poolCount: number | null = typeof bank.standalone?.[track] === 'number'
    ? bank.standalone[track]
    : itemsReady ? pool.length : null;
  const caseScreens: number | null = itemsReady ? (cases[0]?.items.length || 0)
    : bank.casesByTrack?.[track]?.first?.screens ?? null;
  const options = [
    { id: 'quick', title: track === 'nclex' ? 'Quick practice run' : 'Quick mock', items: poolCount == null ? null : Math.min(20, poolCount), minutes: Math.round(20 * spec.paceMinutes), blurb: track === 'nclex' ? 'Twenty items in the app\u2019s own practice interface. Practice, not the exam, and it does not wear the exam chrome.' : 'A short timed set across every section, to check your pace.' },
    { id: 'case', title: 'Case study set', items: caseScreens, minutes: Math.round(((caseScreens || 6) * spec.paceMinutes)),
      /* The sentence has to describe the set the button will actually open: it said "six linked
         screens" while the Gulf sets are four, which is the kind of prose that goes stale the moment
         a set is written to a different step count. The badge was already generated; this now is. */
      blurb: caseScreens
        ? `One full case study: ${caseScreens} linked screens, one per clinical-judgment step.`
        : 'One full case study, one screen per clinical-judgment step.',
      caseId: cases[0]?.id },
    { id: 'half', title: 'Half mock', items: poolCount == null ? null : Math.min(Math.round(full / 2), poolCount), minutes: Math.round((full / 2) * spec.paceMinutes), blurb: 'Half the real length, with the real proportions.' },
    { id: 'full', title: 'Full simulation', items: full, minutes: examMinutes, blurb: track === 'nclex' ? `${full} items, the official minimum, up to ${Math.round(examMinutes / 60)} hours: the real exam adapts between ${spec.minItems} and ${spec.maxItems} items inside that clock.` : `${full} items, ${Math.round(examMinutes / 60)} hours, the real interface and the real clock.` },
  /* The case card used to be hidden on the Gulf track because the SNLE simulation is four-option
     single-best-answer only. A case set never enters that shell: startExam picks the app shell for
     any list that carries a case item, which is where Gulf case screens belong. So the card shows
     on whichever track actually holds case sets, and is absent rather than empty on one that does
     not. */
  ].filter((o) => o.id !== 'case' || cases.length > 0);
  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <h1>Mock exam</h1>
        {/* said before the click, not at the click: the mock is behind the account, and a
            visitor who is told here signs up; one who is surprised at Start leaves. Signed in, the
            sentence is false, so it is not rendered at all. */}
        {signedOut ? (
          <p className="sub" style={{ margin: '8px 0 0' }}>Sitting a mock needs an account. It is free, and it is what keeps your score and your progress.</p>
        ) : null}
      </div>

      {/* The refusal sits directly above the cards, at the control that was pressed. */}
      <StartGateCard kind={startGate} onClear={clearStartGate} />

      {resume && (
        <div className="card pad resume" style={{ marginBottom: 18 }}>
          <div>
            <span className="tag teal">Exam in progress</span>
            <h2>{resume.title}</h2>
          </div>
          <button className="btn p" data-gate="" onClick={() => resumeExam && resumeExam()}>Resume</button>
        </div>
      )}

      <div className="grid-t">
        {options.map((o) => {
          const loading = o.items === null;
          const n = o.items ?? 0;
          /* One number for how big the bank is, the same one the readiness line further down
             prints: the manifest's total for the track, which is in hand at first paint. The pool is
             what a set draws from, and it only binds once the whole track is in memory. Gating on a
             first-pass pool told a visitor the bank held 60 when the bank held 1,669. */
          const bankSize = trackTotal(bank, track);
          const poolComplete = bank.items.filter((i: Item) => i.track === track).length >= bankSize;
          const short = !loading && !(o as any).caseId && itemsReady && (bankSize < n || (poolComplete && pool.length < n));
          const disabled = loading || n === 0 || short;
          const label = loading ? 'Loading the bank…'
            : n === 0 ? 'No items for this set in the bank yet'
            : short ? 'Not enough items in the bank for this set yet'
            : 'Start';
          return (
            <div key={o.id} className="topic" style={{ cursor: 'default' }}>
              {/* The badge says the size of the set, and nothing else. It used to carry the block
                  structure too, which turned a badge into a sentence: it wrapped to two lines and
                  spread into a full-width capsule sitting on top of the clock. A badge is a fact,
                  a sentence goes in the body. */}
              <div className="top"><div className="ic"><IconClock /></div><span className="tag">{loading ? 'Loading…'
                : `${n} items · ${o.minutes} min`}</span></div>
              <div><h2>{o.title}</h2><p>{o.blurb}</p>
                {!loading && splitInTwo(o) && (
                  <p className="note">Two blocks of {Math.ceil(n / 2)}, {Math.round(o.minutes / 2)} minutes each.</p>
                )}
                {short && <p className="note">This set needs {n} items; the bank holds {bankSize}.</p>}
              </div>
              <button className="btn p" data-gate="" disabled={disabled} onClick={async () => {
                if (loading) return;
                /* Start must open the first question, never an empty shell. The picker has been
                   warming the bank since it mounted, so this is normally already in memory and the
                   await costs nothing; if it is not, the button says so for the moment it takes. */
                if (starting) return;
                setStarting(o.id);
                try {
                  /* Load the rest before drawing a set the first pass cannot fill. The shard
                     carries 60 items and a full simulation needs 200, so drawing from the pool as it
                     stands would hand back a short paper under a card that promised the real length. */
                  const ready = pool.length >= n ? bank : await loadBank();
                  const rpool = ready.items.filter((i: Item) => i.track === track && !i.caseId && (track !== 'gulf' || i.itemType === 'mcq'));
                  const rcases = ready.cases.filter((c: any) => c.items.some((i: Item) => i.track === track));
                  const forcedId = (import.meta as any).env?.DEV ? new URLSearchParams(location.search).get('item') : null;
                  /* The gulf paper is assembled to the blueprint, so its pool goes through the
                     duplicate-family filter here: a 200-item paper is where two members of one family
                     would do the most damage, and pickItems covers the other track's path. */
                  const list = forcedId ? forcedId.split(',').map((id) => ready.items.find((i: Item) => i.id === id.trim())).filter(Boolean)
                    : (o as any).caseId ? (rcases.find((c: any) => c.id === (o as any).caseId)?.items || [])
                      : track === 'gulf' ? pickExamSet(oneMemberPerFamily<Item>(rpool), n, GULF_WEIGHTS, readSeen()) : pickItems(rpool, n);
                  startExam(list, `${spec.name} · ${o.title}`, o.minutes);
                } finally { setStarting(null); }
              }}>
                {starting === o.id ? 'Starting…' : label}
              </button>
            </div>
          );
        })}
      </div>

      {/* The simulation card already describes the real exam's routing. What the candidate still
          needs at the point of starting is the plain difference between that and what they are
          about to sit: this mock is fixed length. One line, no hedging, and it does not pretend
          the mock adapts. */}
      {track === 'nclex' && (
        <p className="note">This mock is a fixed length. The real NCLEX-RN adapts to your answers and can stop at {spec.minItems} items or run to {spec.maxItems}, so a fixed set rehearses the items, not the routing.</p>
      )}

      <section className="sec">
        <div className="sec-head"><h2>Blueprint readiness</h2></div>
        <p className="sub">The bank holds {trackTotal(bank, track)} items for this track.</p>
        <div className="panel">
          {trackSections(track).map((s: SectionMeta) => (
            <div key={s.id} style={{ marginBottom: 14 }}>
              <div className="meta"><b>{s.name}</b><span>{counts.get(s.id) || 0} items</span></div>
              <Bar pct={Math.min(100, ((counts.get(s.id) || 0) / 25) * 100)} label={`${s.name}: ${counts.get(s.id) || 0} of 25 items`} />
            </div>
          ))}
        </div>
        {/* The line belongs to the tracks whose mock offers case sets. On Gulf it does not, and the
            count now comes from the manifest rather than from what has loaded - so gating on the
            count alone would print "8 case studies in the bank" under a mock that deliberately
            contains none, which is the sentence the case card's absence exists to avoid. */}
        {track !== 'gulf' && caseTotal > 0 && <p className="note">{caseTotal} case stud{caseTotal > 1 ? 'ies' : 'y'} in the bank{cases.length >= caseTotal ? `, ${caseScreenTotal} linked screens` : ''}.</p>}
      </section>
    </>
  );
}

// ------------------------------------------------------------------ cases

function Cases({ bank, track, go, startExam, pace, loading, startGate, clearStartGate }: any) {
  // Each track keeps its own case library: a Gulf visitor sees the Gulf sets, an NCLEX visitor the
  // NCLEX ones. The sets are written to different step counts, so the line under the title is
  // worked out from the sets actually on screen rather than hard-coded.
  const cases = bank.cases.filter((c: any) => c.items.some((i: Item) => i.track === track));
  const perCase = new Set<number>(cases.map((c: any) => c.items.length as number));
  const firstCount = [...perCase][0];
  const SCREEN_WORDS: Record<number, string> = { 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven' };
  const screensLine = perCase.size === 1 && firstCount
    ? `${SCREEN_WORDS[firstCount] || firstCount} linked screens per case.`
    : 'One screen per clinical-judgment step.';
  const [open, setOpen] = useState<string | null>(null);
  if (!cases.length) {
    const header = (
      <>
        <button className="back" onClick={() => go('learn')}><IconArrowLeft size={16} /> Study</button>
        <div className="sec-head"><h1>Case studies</h1></div>
      </>
    );
    /* Loading is not empty. A case set's screens live in the group files, so on a cold visit this
       screen has no cases to draw until the bank arrives. Saying "no case studies in the bank yet"
       during that window is a claim about the bank the page cannot make yet, and a reader who
       leaves inside those seconds has been told the site has no case studies at all. */
    if (loading) {
      return (
        <>
          {header}
          <div className="card pad empty"><h2>Loading case studies</h2><p>The case sets are on their way.</p></div>
        </>
      );
    }
    return (
      <>
        {header}
        <Empty
          kind="list"
          title="No case studies in the bank yet"
          body="Each case is a set of linked screens that walk the clinical-judgment steps: recognise, analyse, prioritise, plan, act, evaluate."
        />
      </>
    );
  }
  const active = cases.find((c: any) => c.id === open);
  if (active) {
    return (
      <>
        <button className="back" onClick={() => setOpen(null)}><IconArrowLeft size={16} /> Case studies</button>
        <h1 style={{ marginBottom: 10 }}>{active.title}</h1>
        <p className="sub">{active.stem}</p>
        {startExam && active.items.length > 0 && (
          <div style={{ margin: '0 0 18px' }}>
            <StartGateCard kind={startGate} onClear={clearStartGate} />
            <button
              className="btn p"
              data-gate=""
              onClick={() => startExam(active.items, `Case study · ${active.title}`, Math.round(active.items.length * (pace || 1.4)))}
            >
              Practise this case <IconArrowRight size={18} />
            </button>
          </div>
        )}
        <div className="exhibits">
          {active.exhibits.map((e: any) => (
            <div key={e.label} className="card pad exhibit">
              <h4>{e.label}</h4>
              {e.body.split('\n').map((l: string, i: number) => <p key={i}>{l}</p>)}
            </div>
          ))}
        </div>
        <div className="steps">
          {active.items.map((it: Item, k: number) => (
            <details key={it.id} className="card pad step">
              <summary><span className="tag teal">Screen {k + 1}</span><b>{it.cjStep?.replace(/_/g, ' ')}</b></summary>
              <ItemView item={it} answer={emptyAnswer(it)} onChange={() => {}} mode="app" disabled reveal />
              <Explanations item={it} />
            </details>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <h1>Case studies</h1>
        <p className="sub">{screensLine}</p>
      </div>
      <div className="grid-t">
        {cases.map((c: any) => (
          <button key={c.id} className="topic" onClick={() => setOpen(c.id)}>
            <div className="top"><div className="ic"><IconLayersLinked /></div><span className="tag">{c.items.length} screens</span></div>
            <div><h2>{c.title}</h2><p className="clamp-3">{clipWords(c.stem, 108)}</p></div>
          </button>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ mistakes

function Mistakes({ bank, track, store, startExam, go, startGate, clearStartGate }: any) {
  const rows = Object.entries(store.mistakes || {})
    .map(([id, m]: any) => ({ it: bank.items.find((i: Item) => i.id === id) as Item | undefined, m }))
    .filter((r: any) => r.it && r.it.track === track && (r.m.days || []).length < 2)
    .sort((a: any, b: any) => b.m.wrong - a.m.wrong || b.m.lastWrongAt - a.m.lastWrongAt);
  const items = rows.map((r: any) => r.it) as Item[];
  const count = items.length;
  const spec = SPECS[track];
  const minutes = Math.max(10, Math.min(spec.parts.reduce((n: number, p: any) => n + p.minutes, 0), count * 1.5));
  /* The row has to say what state the item is in, not leave the count to imply it. A reader who
     has just answered this correctly sees it listed and would read the listing as "still wrong"
     unless the row says otherwise. The rule is unchanged: one correct today, one more on another
     day, and a miss wipes the streak. */
  const reason = (m: any) => {
    const days: string[] = m.days || [];
    if (!days.length) return 'needs two correct answers, on two different days';
    const last = m.lastCorrectAt || 0;
    const when = last && dayKey(last) === dayKey(Date.now())
      ? 'answered correctly today'
      : `answered correctly on ${days[days.length - 1]}`;
    return `${when} - one more correct on another day clears it`;
  };

  return (
    <>
      <h1 style={{ marginBottom: 8 }}>Mistakes</h1>
      <p className="sub">Every item you have answered wrong on this track.</p>

      <StartGateCard kind={startGate} onClear={clearStartGate} />

      {count === 0 ? (
        <Empty
          kind="list"
          title="Nothing in the collection yet"
          body="Every item you answer wrong in a practice set or a mock lands here, with the section it came from and how many times you have missed it. An item clears once you have answered it correctly twice, on two different days."
          actions={<button className="btn p" data-gate="" onClick={() => go('practice', 'all')}>Start practising</button>}
        />
      ) : (
        <div className="card pad sheet-in mist-hero">
          <div>
            <b className="mist-count">{count}</b>
            <span className="mist-count-label">{count === 1 ? 'item to clear' : 'items to clear'}</span>
          </div>
          <div className="mist-hero-copy">
            <h3>Drill only what is still wrong</h3>
          </div>
          <button className="btn p" data-gate="" onClick={() => startExam(items, 'Mistakes drill', minutes)}>
            Start the drill
          </button>
        </div>
      )}

      {count > 0 && (
        <div className="card pad sheet-in" style={{ marginTop: 18 }}>
          <div className="mist-head">
            <h3 style={{ margin: 0 }}>What is still in it</h3>
            <button className="btn s" onClick={() => go('practice', 'all')}>Practise all sections</button>
          </div>
          {rows.map((r: any) => (
            <div className="mist-row" key={r.it.id}>
              <div className="mist-row-main">
                <span className={'pill ' + ((r.m.days || []).length ? 'a' : 'r')}>
                  {(r.m.days || []).length ? 'half way' : 'not yet right'}
                </span>
                <span className="mist-stem">{r.it.stem}</span>
              </div>
              <div className="mist-row-meta">
                <span>{sectionMeta(r.it.track, r.it.section).name}</span>
                <span>missed {r.m.wrong}{r.m.wrong === 1 ? ' time' : ' times'}</span>
                <span className="mist-reason">{reason(r.m)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ results

/** A clock's length in words: 48 minutes, 1 minute, 25.5 minutes. */
const limitWords = (ms: number) => {
  const m = ms / 60000;
  const shown = Number.isInteger(m) ? String(m) : m.toFixed(1);
  return `${shown} ${shown === '1' ? 'minute' : 'minutes'}`;
};
/** A moment, as a date and a time: 11 Dec 2026, 16:12. */
const moment = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Results({ bank, result, go, loading, failed, onRetry }: any) {
  /* Every reviewed item needs its key; each is one request, and only for the attempt on screen. */
  useItemKeys(result ? result.itemIds.map((id: string) => bank.items.find((i: Item) => i.id === id)).filter(Boolean) : []);
  if (!result) {
    return (
      <Empty
        kind="data"
        title="No exam result yet"
        body="A mock exam's score and its question-by-question review appear here once you finish one."
        actions={<button className="btn p" onClick={() => go('mock')}>Take a mock</button>}
      />
    );
  }
  /* The population is the paper the candidate sat, not the slice of the bank that happens to be
     loaded. Every id in the stored record becomes a row; an item whose text has not arrived yet is
     a row with no item, never a row that disappears. Filtering the ids by what the bank holds is
     what made a reload shrink a twenty-item paper to two and take the wrong count with it. */
  const rows = result.itemIds.map((id: string) => {
    const it = bank.items.find((i: Item) => i.id === id) || null;
    const a = result.answers[id] ?? null;
    return { it, a, ok: it ? isCorrect(it, a) : false };
  });
  const items = rows.map((r) => r.it).filter(Boolean) as Item[];
  const score = rows.filter((r) => r.it && r.ok).length;
  const missing = rows.filter((r) => !r.it).length;
  /* A question whose key never arrived was not marked, so it is neither right nor wrong: it leaves
     the numerator and the denominator both, and the line under the score says how many did. The
     attempt record the exam shell writes already works this way - it grades only the items whose key
     arrived - so counting them here was the results screen contradicting the record it was drawn
     from. A site failure must not cost a reader a point, and a denominator that shrinks in silence
     is its own lie, so the count is said out loud. */
  const unmarked = rows.filter((r) => r.it && keyMissing(r.it)).length;
  const marked = rows.length - unmarked - missing;
  /* A key that has been asked for and has not come back is a count nobody knows yet, so the score
     says it is marking rather than printing a total that will change under the reader's eyes. */
  const marking = rows.some((r) => r.it && keyMissing(r.it) && keyIsPending(r.it.id));
  const pct = Math.round((score / Math.max(1, marked)) * 100);
  /* Three states that used to read as one. A reader who answered nothing, a reader whose session
     ended mid-paper, and a reader whose keys genuinely did not arrive all met the same sentence -
     "No question in this attempt could be marked." - and only the first of those is about them.
     Answer state is read before key state, in the same order the review counts it. */
  const answered = rows.filter((r) => r.it && !answerIsBlank(r.a)).length;
  const blankPaper = answered === 0;
  /* Why nothing could be marked, when nothing could. Recorded at submit; a result stored before that
     was recorded falls back to what the page can see now, which is whether there is an account here
     to read the keys with. */
  const sessionEnded = result.keyGap === 'session';
  const needsSignIn = unmarked > 0 && !hasSession();
  const secs = Math.round((result.finishedAt - result.startedAt) / 1000);
  // never let a short attempt call itself a full simulation, even from an older saved result
  const honestTitle = /full simulation/i.test(result.title) && rows.length < SPECS[result.track as TrackId].minItems
    ? `Simulation · ${rows.length} items`
    : result.title;

  /* Two different waits, and neither of them is a failure.
     The bank is still arriving: the screen says it is loading and shows no count at all, because a
     count that is not known yet is a guess and "0 of 0 correct" is a lie while it waits. This is the
     state a reader on a slow connection sits in, and it used to read as "18 questions could not be
     loaded" and "2 questions could not be marked" for as long as the load took.
     The bank arrived and the paper's questions did not: that is a failure, it has its own sentence,
     and it offers the one action that can help. */
  if (missing > 0) {
    const heading = <h1 style={{ marginBottom: 6 }}>{honestTitle}</h1>;
    if (loading && !failed) {
      return (
        <>
          {heading}
          <div className="card pad empty" role="status">
            <h3>Loading your result</h3>
            <p>The questions from this attempt are still arriving. The score appears when they do.</p>
          </div>
        </>
      );
    }
    return (
      <>
        {heading}
        <Empty
          kind="down"
          title="Your result could not be loaded"
          body="The questions from this attempt did not arrive, so the paper cannot be marked. Your answers and your progress are unaffected."
          actions={<button className="btn s" onClick={onRetry}>Try again</button>}
        />
      </>
    );
  }

  const bySection = new Map<string, { n: number; ok: number; name: string }>();
  rows.forEach((r) => {
    if (!r.it || keyMissing(r.it)) return;
    const meta = sectionMeta(result.track, r.it.section);
    const cur = bySection.get(meta.id) || { n: 0, ok: 0, name: meta.name };
    cur.n += 1; cur.ok += r.ok ? 1 : 0;
    bySection.set(meta.id, cur);
  });
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>{honestTitle}</h1>
      <p className="sub">
        {/* A run that ended by timeout names the limit its clock was given, not the gap between the
            first question and the moment the record was closed: a candidate who closed the tab and
            came back two days later was reading "Finished in 6240 min 56 s" on a forty-eight minute
            paper. Capping that number would print a duration nobody measured, so the moment it
            expired is given as a date and time instead. A run the candidate finished themselves
            keeps its real elapsed time, which is a fact about them. */}
        {result.reason === 'timeout' ? (
          timeoutSentence(result)
        ) : (
          secs < 60 ? `Finished in ${secs} seconds.` : `Finished in ${Math.floor(secs / 60)} min ${secs % 60} s.`
        )}
      </p>
      <div className="score-hero card pad glow sheet-in">
        <div className="score-ring">
          {/* The dial is a score. With nothing marked there is no score, so it is not drawn: the
              card keeps the sentence and the buttons and states no number at all, and while the keys
              are still arriving it states nothing rather than a zero. A paper nobody answered has no
              score either: 0% is a verdict on answers that were never given. */}
          {!marking && marked > 0 && !blankPaper && <Ring value={pct} label="score" size={150} />}
          <div className="score-meta">
            {marking ? (
              <>
                <b>Marking your answers…</b>
                <span>The score appears when every question has been marked.</span>
              </>
            ) : sessionEnded ? (
              /* The session ended, so the keys were never readable. This is the sentence a signed-out
                 reader must meet instead of "No question in this attempt could be marked": the
                 paper was fine, the account was not, and one sign-in puts it right. */
              <>
                <b>Your session ended, so this paper could not be marked.</b>
                <span>
                  You were signed out during the attempt, and the answer keys are read with your account. Nothing here is your
                  answers being marked wrong, and nothing in this attempt counts against you. Sign in and sit the paper again.
                </span>
              </>
            ) : blankPaper ? (
              /* Nobody answered anything. That is a fact about the attempt, not a marking failure,
                 and saying so is the whole of what this screen knows. */
              <>
                <b>You did not answer any question in this attempt.</b>
                <span>
                  {marked > 0
                    ? `All ${marked} questions were left blank, so there is no score to give. A blank scores as incorrect.`
                    : 'Nothing was picked, so there was nothing to mark. The answer keys for this paper did not arrive either.'}
                </span>
              </>
            ) : marked === 0 ? (
              needsSignIn ? (
                <>
                  <b>Sign in to have this paper marked.</b>
                  <span>
                    The answer keys are read with your account, and this browser is signed out, so nothing can be marked here.
                    This is not your answers being marked wrong.
                  </span>
                </>
              ) : (
                <>
                  <b>The answer keys for this paper did not arrive, so nothing could be marked.</b>
                  <span>This is not your answers being marked wrong, and nothing in this attempt counts against you. Try the paper again.</span>
                </>
              )
            ) : (
              <>
                <b>{score} of {marked} correct</b>
                {unmarked > 0 && (
                  <span>
                    {unmarked} question{unmarked === 1 ? '' : 's'} could not be marked and
                    {unmarked === 1 ? ' is' : ' are'} left out of the score.
                  </span>
                )}
                {unmarked > 0 && sessionEnded && (
                  <span>Your session ended during the attempt, so their keys could not be read. This is not your answers being marked wrong.</span>
                )}
              </>
            )}
            {/* A paper with nothing marked has no verdict, so it gets neither sentence; a paper
                still being marked has no verdict yet, so it gets neither sentence either. A paper
                nobody answered has no verdict to give: 0 of 20 is a fact, and a pass line drawn
                over answers that were never given is not. */}
            {!marking && marked > 0 && !blankPaper && (
              <span>{pct >= 70 ? 'At or above the usual pass line.' : 'Below the usual pass line. Review the wrong answers below.'}</span>
            )}
          </div>
        </div>
        <div className="actions" style={{ margin: 0 }}>
          {/* The one thing a reader can do about a paper that could not be marked because the
              session ended, put where the other next steps are. */}
          {(sessionEnded || (needsSignIn && marked === 0)) && (
            <button className="btn p" data-auth-open="" onClick={() => openAccountCard('signin')}>Sign in</button>
          )}
          <button className="btn p" onClick={() => go('mock')}>Another mock</button>
          <button
            className="btn s"
            onClick={() => document.querySelector('.rv')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            Review every question
          </button>
          <button className="btn s" onClick={() => go('mistakes')}>Work on your mistakes</button>
          <button className="btn s" onClick={() => go('progress')}>See your analytics</button>
        </div>
      </div>
      <Review items={items} answers={result.answers} title={honestTitle} />
      {/* A heading over no rows reads as a section that failed rather than one that is empty, and a
          bar drawn while keys are still arriving would change under the reader. */}
      {!marking && bySection.size > 0 && (
        <div className="card pad sheet-in" style={{ marginTop: 18 }}>
          <h3 style={{ marginBottom: 14 }}>By section</h3>
          {[...bySection.values()].map((s) => (
            <div key={s.name} style={{ marginBottom: 14 }}>
              <div className="meta"><b>{s.name}</b><span>{s.ok}/{s.n}</span></div>
              <Bar pct={(s.ok / s.n) * 100} label={`${s.name}: ${s.ok} of ${s.n} correct`} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
