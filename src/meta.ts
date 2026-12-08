/**
 * Per-route document title and description.
 *
 * The app is client-rendered, so this is the only thing that makes a route's title distinct in a
 * tab, a bookmark, a shared link preview, or a crawler that runs scripts. The base values live in
 * index.html; anything not listed here falls back to them.
 */
import { pathwayById } from './pathways';

export const BASE_TITLE = 'NurseGulf Practice · Gulf nursing licensing exam question bank';
export const BASE_DESC =
  'Practice questions with clear explanations and timed mock exams for nurses preparing for Gulf nursing licensing exams.';

type Meta = { title: string; desc: string };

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
  cv: {
    title: 'CV check: what your CV already proves · NurseGulf',
    desc: 'Your CV read against what the postings in this feed actually ask for, and against the SCFHS classification file, with every gap named and sourced.',
  },
  jobs: {
    title: 'Nursing jobs abroad · NurseGulf',
    desc: "Nursing posts abroad from the site's own feed, with the employer, the city and the licence each post asks for.",
  },
  scholarships: {
    title: 'Nursing scholarships and funding · NurseGulf',
    desc: "Nursing scholarships and funding from the site's own feed, with the country, the level and the deadline.",
  },
  progress: {
    title: 'Analytics: where you stand on the exam blueprint · NurseGulf',
    desc: 'Readiness against the published exam blueprint, the areas costing you marks, and the honest limits of the number.',
  },
  courses: {
    title: 'Nursing courses and continuing education · NurseGulf',
    desc: "Courses and continuing education for nurses, from the site's own feed.",
  },
  credits: {
    title: 'Credits: what NurseGulf is built on · NurseGulf',
    desc: 'The 3D anatomy models, the typefaces and the interface icons, with the licence each one comes under.',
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

const SIM: Meta = {
  title: 'ICU simulator: a virtual patient in the bed · NurseGulf',
  desc: 'A simulated ICU patient whose monitor is computed from physiology, with the drug cupboard, the pump and the line, and every dose cited to its label.',
};

const NOT_FOUND: Meta = {
  title: 'Page not found · NurseGulf',
  desc: 'That address does not match a page on NurseGulf.',
};

export function metaOf(route: { name: string; arg?: string }): Meta {
  if (route.name === 'notfound') return NOT_FOUND;
  if (route.name === 'sim') return SIM;
  if (route.name === 'pathways') return PATHS.hub;
  if (PATHS[route.name]) return PATHS[route.name];
  if (route.name === 'pathway') {
    const p = pathwayById(route.arg);
    if (p && PATHS[p.id]) return PATHS[p.id];
  }
  return { title: BASE_TITLE, desc: BASE_DESC };
}

export function applyRouteMeta(route: { name: string; arg?: string }) {
  if (typeof document === 'undefined') return;
  const { title, desc } = metaOf(route);
  if (document.title !== title) document.title = title;
  let el = document.querySelector('meta[name="description"]');
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', 'description');
    document.head.appendChild(el);
  }
  if (el.getAttribute('content') !== desc) el.setAttribute('content', desc);
  /* a not-found page must never be indexed, and the tag has to leave again when the visitor
     navigates to a real page in the same session */
  let robots = document.querySelector('meta[name="robots"]');
  if (route.name === 'notfound') {
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    robots.setAttribute('content', 'noindex');
  } else if (robots) robots.remove();
}
