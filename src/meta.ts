/**
 * Per-route document title, description, canonical and robots.
 *
 * The app is client-rendered, so this is the only thing that makes a route's title distinct in a
 * tab, a bookmark, a shared link preview, or a crawler that runs scripts. The base values live in
 * index.html; anything not listed here falls back to them.
 *
 * One table for the app's own screens (APP below, keyed by the path the router pushes) and one for
 * the prerendered content pages (PATHS, keyed by route id). scripts/prerender.mjs reads the same
 * appPathMeta() through the SSR bundle and refuses to write a page whose route has no entry, so a
 * new route cannot ship as another page's title.
 */
import { SECTIONS } from './taxonomy';
import { COLLECTION_SPECS } from './collections.mjs';
/* The prerenderer's own table, imported rather than copied: every route that has a title and a
   description there is a route the shell can name after hydration, and a route added to that file
   gets its title here without a second edit. */
import ROUTE_META from '../scripts/route-meta.json';

export const BASE_TITLE = 'NurseGulf Practice · Gulf nursing licensing exam question bank';
export const BASE_DESC =
  'Practice questions with clear explanations and timed mock exams for nurses preparing for Gulf nursing licensing exams.';

export type Meta = { title: string; desc: string; /** canonical path when it differs from the route */ canonical?: string; noindex?: boolean };

const PATHS: Record<string, Meta> = {
  hub: {
    title: 'Pathways: from the Egyptian licence to a licence abroad · NurseGulf',
    desc: 'The Egyptian paperwork, the Saudi SNLE route and the US NCLEX-RN route, step by step, with every fee, form and source dated and linked.',
  },
  egypt: {
    title: 'The Egyptian nursing licence and the paperwork behind it · NurseGulf',
    desc: 'The qualification exam, the Ministry licence, the syndicate card, and the two separate verifications, each with the sender that owns it.',
  },
  snle: {
    title: 'Saudi SNLE from Egypt: DataFlow, Mumaris+, Prometric · NurseGulf',
    desc: 'The eight steps to a Saudi nursing licence, with the classification, verification, exam and renewal fees and rules dated and linked to SCFHS.',
  },
  nclex: {
    title: 'US NCLEX-RN from Egypt: state board, TruMerit, visa · NurseGulf',
    desc: 'The U.S. licence from the state board to the visa: the SSN gate, credentials evaluation, English scores, the exam fee rise, VisaScreen and the green card step.',
  },
  jobs: {
    title: 'Nursing jobs abroad · NurseGulf',
    desc: "Nursing posts abroad from the site's own feed, with the employer, the city and the licence each post asks for.",
  },
  scholarships: {
    title: 'Nursing scholarships and funding · NurseGulf',
    desc: "Nursing scholarships and funding from the site's own feed, with the country, the level and the deadline.",
  },
  courses: {
    title: 'Nursing courses and continuing education · NurseGulf',
    desc: "Courses and continuing education for nurses, from the site's own feed.",
  },
  events: {
    title: 'Nursing events and exam sittings · NurseGulf',
    desc: "Conferences, open days and exam sittings, from the site's own feed.",
  },
  india: {
    title: 'Sitting the NCLEX in India: Delhi and Mumbai · NurseGulf',
    desc: 'The whole trip from Cairo to an NCLEX seat: the visa at the Cairo counter, the nonstop flights, the four centres, the metro, hotels and the exam room.',
  },
};

/** The app's own screens: every path that gets an index.html of its own (see APP_PATHS in
 *  prerender.tsx) plus the two state routes that only exist in a live session. A path not in here
 *  and not a section route returns null, and the build refuses to write it. */
const APP: Record<string, Meta> = {
  books: {
    title: 'Nursing textbooks, free to download · NurseGulf',
    desc: 'Complete nursing textbooks with the licence stated on every card, free to download and open to anyone.',
  },
  practice: {
    title: 'Practice questions with a rationale for every option · NurseGulf',
    desc: 'Practise in sets of ten across the SCFHS and NCLEX-RN content areas, with an explanation for every option and your misses kept in one place.',
  },
  learn: {
    title: 'Study: one screen per section · NurseGulf',
    desc: 'The blueprint, the weights and the numbers behind each section, with the items that test it.',
  },
  study: {
    title: 'Study: one screen per section · NurseGulf',
    desc: 'The blueprint, the weights and the numbers behind each section, with the items that test it.',
    /* /study/ is the word in the nav and the address people type; /learn/ is what the router pushes
       for it, so the duplicate points at the canonical one. */
    canonical: 'learn',
  },
  mock: {
    title: 'Mock exam: timed and blueprint-weighted · NurseGulf',
    desc: 'A full timed simulation on the published blueprint, with the result, the areas that cost you marks and a review of every item.',
  },
  cases: {
    title: 'Case studies: clinical judgment in six steps · NurseGulf',
    desc: 'Case sets in the same six-step format as the exam, each screen scored the way the real client scores it.',
  },
  mistakes: {
    title: 'Mistakes · NurseGulf',
    desc: 'The items you have missed, with the explanation you were shown the first time.',
    noindex: true,
  },
  progress: {
    title: 'Analytics: where you stand on the exam blueprint · NurseGulf',
    desc: 'Readiness against the published exam blueprint, the areas costing you marks, and the honest limits of the number.',
    noindex: true,
  },
  results: {
    title: 'Your result · NurseGulf',
    desc: 'The score for the attempt you just finished, and a review of every item.',
    noindex: true,
  },
  exam: {
    title: 'Start practising or take a timed mock exam · NurseGulf',
    desc: 'A timed attempt. Nothing here is meant to be reached by a link.',
  },
  diplomas: {
    title: 'Professional diplomas · NurseGulf',
    desc: 'There are no free postgraduate nursing diplomas here yet, and that is deliberate: every one we checked charges tuition. What is free is the courses, where the certificate comes from the issuer.',
  },
  credits: {
    title: 'Credits: what NurseGulf is built on · NurseGulf',
    desc: 'The 3D anatomy models, the typefaces and the interface icons, with the licence each one comes under.',
  },
  cv: {
    title: 'CV check: what your CV already proves · NurseGulf',
    desc: 'Your CV read against what the postings in this feed actually ask for, and against the SCFHS classification, with every gap named and sourced.',
  },
  interview: {
    title: 'Hospital interview questions, with the answer explained · NurseGulf',
    desc: 'Interview practice by hospital: one set per hospital and the general sets that apply anywhere.',
  },
  documents: {
    title: 'Official forms and documents by country · NurseGulf',
    desc: 'The forms a nurse has to print, sign and hand in, by country: licensure, exam, immigration, employment, leave. Fetched from the authority that publishes each one, served here, dated.',
  },
  sim: {
    title: 'ICU simulator: a virtual patient in the bed · NurseGulf',
    desc: 'A simulated ICU patient whose monitor is computed from physiology, with the drug cupboard, the pump and the line, and every dose cited to its label.',
  },
};

const sectionName = (id: string) => SECTIONS.find((s) => s.id === id)?.name || '';

/**
 * The meta for an app path, given the path the router pushes ("practice", "practice/adult",
 * "study"). Null means "this is not an app route", and the build treats that as an error rather
 * than falling back to the landing page's title.
 */
const EXACT_META = ROUTE_META as Record<string, { title: string; desc: string }>;

/* A description that names a count carries tokens in the table, because the prerender fills them
   from the bank at build time. The shell must never write the braces: it fills them from the same
   bank the page renders, and before the count is known it drops the clause exactly the way the
   prerender drops it for a collection with nothing to count. */
const answerClause = (answers: number, questions: number) => {
  if (!answers) return '';
  if (answers >= questions) return ', with a model answer under each question';
  return `, with a model answer under ${answers} of them`;
};

/* A set written for the interview is not a set a candidate was reported as being asked, so the head
   says preparation and never that the hospital asks it. */
const preparationDesc = (desc: string, questions: number, answers: number) => {
  const name = (/^What (.+?) asks nurses at interview/.exec(desc) || [])[1] || '';
  return `Preparation questions for nurses interviewing at ${name}: ${questions} questions${answers >= questions ? ', each with a model answer' : ''}.`;
};

export function fillInterviewDesc(desc: string, questions: number, answers: number, reported = true): string {
  if (!desc.includes('{questions}')) return desc;
  if (!reported && questions) return preparationDesc(desc, questions, answers);
  if (!questions) {
    return desc
      .replace(/\{answers\}/g, '')
      .replace(/:\s*\{questions\}\s*and\s*/g, ', and ')
      .replace(/:\s*\{questions\}\s*/g, ': ')
      .replace(/\s*\{questions\}\s*/g, ' ')
      .replace(/\s*:\s*(?=[.,])/g, '')
      .replace(/\s*:\s*$/, '')
      .trim();
  }
  return desc
    .replace(/\{questions\}/g, `${questions} question${questions === 1 ? '' : 's'}`)
    .replace(/\{answers\}/g, answerClause(answers, questions));
}

/** Called by the interview page once its collection is in hand, so the head a visitor ends up with
 *  carries the same numbers the page renders. */
export function setInterviewDescription(id: string, questions: number, answers: number, reported = true) {
  if (typeof document === 'undefined') return;
  const meta = EXACT_META[`interview/${id}`];
  if (!meta || !meta.desc.includes('{questions}')) return;
  const el = document.querySelector('meta[name="description"]');
  if (el) el.setAttribute('content', fillInterviewDesc(meta.desc, questions, answers, reported));
}

export function appPathMeta(path: string): Meta | null {
  const clean = path.replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const [head, arg, ...rest] = clean.split('/');
  if (head === 'practice' || head === 'learn') {
    if (!arg) return APP[head] || null;
    /* 'all' is not a section, it is the default section id: /practice/ and /practice/all/ are the
       same screen, which is why the app stopped pushing the second one. The path still has to answer,
       because links and bookmarks made while it did are out there, so it serves the practice shell
       with the practice metadata and canonicalises to /practice/. */
    if (head === 'practice' && arg === 'all') {
      const base = APP.practice;
      return base ? { ...base, canonical: 'practice' } : null;
    }
    /* A focused collection is not a section: /practice/c:<id>/ is the link the Study cards push, so
       it needs a title of its own rather than the practice shell's. Its description says what the set
       is, and does not borrow the blueprint's language, because it is not a blueprint area. */
    const collId = arg && arg.startsWith('c:') ? arg.slice(2)
      : arg === 'collection' && rest.length ? rest.join('/')
      : arg && arg.startsWith('collection/') ? arg.slice(11) : '';
    if (head === 'practice' && collId) {
      const c = (COLLECTION_SPECS as any[]).find((x) => x.id === collId);
      if (!c) return null;
      return {
        title: `${c.name} · NurseGulf`,
        desc: `${c.blurb} A focused practice set drawn from the bank, with an explanation for every option.`,
      };
    }
    const name = sectionName(arg);
    if (!name) return null;
    return head === 'practice'
      ? {
          title: `${name} practice questions · NurseGulf`,
          desc: `${name} items from the bank, in sets of ten, with an explanation for every option.`,
        }
      : {
          title: `${name}: the section, its weights and its items · NurseGulf`,
          desc: `What ${name} covers on the blueprint, how heavily it is weighted, and the items that test it.`,
        };
  }
  /* A path the prerenderer has its own title for: the shell must say the same thing the document
     already says, or a client-side route change renames the tab and the share sheet. */
  const exact = EXACT_META[clean];
  if (exact) return { title: exact.title, desc: fillInterviewDesc(exact.desc, 0, 0) };
  if (arg) return null;
  return APP[head] || null;
}

const NOT_FOUND: Meta = {
  title: 'Page not found · NurseGulf',
  desc: 'That address does not match a page on NurseGulf.',
};

export function metaOf(route: { name: string; arg?: string }): Meta {
  if (route.name === 'notfound') return NOT_FOUND;
  if (route.name === 'pathways') return PATHS.hub;
  if (route.name === 'pathway') {
    /* pathwayById only ever matches an exact id (pathways.tsx: PATHWAY_PAGES.find(p => p.id === id)),
       so looking the id up in PATHS directly gives the same answer and keeps the pathway pages out
       of the entry chunk, where they were riding along only to be searched by id. */
    const p = route.arg ? PATHS[route.arg] : undefined;
    if (p) return p;
  }
  const app = appPathMeta(route.arg ? route.name + '/' + route.arg : route.name);
  if (app) return app;
  if (PATHS[route.name]) return PATHS[route.name];
  return { title: BASE_TITLE, desc: BASE_DESC };
}

export function applyRouteMeta(route: { name: string; arg?: string }) {
  if (typeof document === 'undefined') return;
  const { title, desc, canonical, noindex } = metaOf(route);
  if (document.title !== title) document.title = title;
  let el = document.querySelector('meta[name="description"]');
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', 'description');
    document.head.appendChild(el);
  }
  if (el.getAttribute('content') !== desc) el.setAttribute('content', desc);
  /* The canonical is the prerendered page's own link when the page has one; for an app route the
     shell carries the one prerender wrote, and a client-side visit to /study/ has to point at
     /learn/ the same way the file does. A not-found page carries none. */
  const link = document.querySelector('link[rel="canonical"]');
  if (route.name === 'notfound') {
    if (link) link.remove();
  } else if (route.name === 'home') {
    /* THE HOME PAGE KEEPS THE CANONICAL THE DOCUMENT ALREADY DECLARES, WHICH IS THE SITE ROOT.
       This branch used to run for home too, and it wrote https://nursegulf.pages.dev/home/ - a URL
       that 404s and serves noindex. The cause is a fallthrough, not a typo: appPathMeta('home')
       finds the home entry in scripts/route-meta.json, that entry carries a title and a description
       and no canonical, so `app.canonical || route.name + ...` fell through to the route NAME and
       the builder appended it to the origin. Every load of the home page rewrote the served
       canonical to /home/ the moment the app mounted, and Google recorded it on 29 December 2026 at
       07:54 - the served HTML was right the whole time, which is why reading the bytes with curl
       could never show it. Home is the root: there is no path to append, and the prerendered
       document is the authority on it. */
  } else {
    const app = appPathMeta(route.arg ? route.name + '/' + route.arg : route.name);
    if (app && typeof location !== 'undefined') {
      const base = (import.meta as any).env?.BASE_URL || '/';
      const rel = app.canonical || (route.name + (route.arg ? '/' + route.arg : ''));
      const href = location.origin + base + rel.replace(/^\/+/, '') + '/';
      if (!link) {
        const el = document.createElement('link');
        el.rel = 'canonical';
        document.head.appendChild(el);
      }
      const cur = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
      if (cur && cur.href !== href) cur.href = href;
    }
  }
  /* a not-found page must never be indexed, and the tag has to leave again when the visitor
     navigates to a real page in the same session */
  let robots = document.querySelector('meta[name="robots"]');
  const wants = route.name === 'notfound' || noindex === true;
  if (wants) {
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    robots.setAttribute('content', 'noindex');
  } else if (robots) robots.remove();
}
