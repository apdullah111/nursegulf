/**
 * The plan builder: three answers in, one ordered plan out.
 *
 * The plan is composed, never written. Every step comes from something the site already holds -
 * a step on a pathway page, a form in the documents catalogue, a practice section, the jobs feed,
 * the courses feed - so a plan cannot say something the section behind it does not say, and a
 * pathway page that gets corrected corrects every plan that used it.
 *
 * The questions are the ones the data can answer. Pathways exist for four destinations and jobs
 * exist for twenty, so "which country" would produce eighteen plans with no licensing steps in
 * them. It is asked as "which of the four paths", with "jobs only" as an honest fifth.
 *
 * Three refusals, in code rather than in a comment:
 *
 * 1. No step is invented to fill a gap. A pathway step the page marks as a gap is carried as a
 *    gap, in the page's own words.
 * 2. No plan is produced for a destination with no pathway behind it. composePlan returns null
 *    and the reason, and the caller draws the reason rather than an empty plan.
 * 3. Nothing here reads as personal advice. The plan is a route through published material with
 *    the date it was checked; the wording that says so is part of the returned object so a caller
 *    cannot drop it by forgetting.
 *
 * The answers are serialisable on purpose: they go in the query string, so a student can send the
 * plan to a classmate or open it again with no account. Nothing is stored and nothing is sent.
 */

export type Stage = 'student' | 'graduate' | 'licensed';
export type PathId = 'egypt' | 'snle' | 'nclex' | 'india' | 'jobs';
export type Aim = 'licence' | 'job' | 'study';

export type PlanAnswers = { stage: Stage; path: PathId; aim: Aim };

export const STAGES: { id: Stage; label: string; line: string }[] = [
  { id: 'student', label: 'Still studying', line: 'In the faculty, no licence yet.' },
  { id: 'graduate', label: 'Graduated, doing the paperwork', line: 'Finished, not yet licensed to practise.' },
  { id: 'licensed', label: 'Licensed and working', line: 'Holds the Egyptian practice licence.' },
];

export const PATHS: { id: PathId; label: string; line: string }[] = [
  { id: 'egypt', label: 'Egypt', line: 'The licence and the first job at home.' },
  { id: 'snle', label: 'Saudi Arabia (SNLE)', line: 'The Saudi licensing exam and registration.' },
  { id: 'nclex', label: 'United States (NCLEX-RN)', line: 'The US licence, from Egypt.' },
  { id: 'india', label: 'The NCLEX, sat in India', line: 'There is no test centre in Egypt; two Indian cities have one.' },
  { id: 'jobs', label: 'Jobs only, elsewhere', line: 'No licensing pathway here yet, but the jobs feed has this country.' },
];

export const AIMS: { id: Aim; label: string; line: string }[] = [
  { id: 'licence', label: 'The licence', line: 'End on the licensing steps for that path.' },
  { id: 'job', label: 'A first job', line: 'End on the live jobs for that country.' },
  { id: 'study', label: 'Further study', line: 'End on the scholarships section.' },
];

export type PlanStepKind = 'pathway' | 'form' | 'practice' | 'jobs' | 'courses' | 'scholarships';

export type PlanStep = {
  n: number;
  title: string;
  /** why this step is in this plan, in the site's own terms */
  why: string;
  kind: PlanStepKind;
  /** where the reader goes to do it; absent when the site holds nothing to link to */
  href?: string;
  /** the date the thing behind the step was checked, when it carries one */
  checked?: string;
  /** whether that date is the step's own or the whole pathway page's */
  checkedFrom?: 'step' | 'page';
  /** a step the source itself marks as open; carried in the source's words, never filled in */
  gap?: string;
};

export type Plan = {
  title: string;
  /** what the plan was composed from, so a stale plan is visible as stale */
  composedFrom: { page: string; checked?: string };
  steps: PlanStep[];
  /** things the pathway page warns about that are not actions: beside the plan, not numbered */
  notes?: { title: string; text: string }[];
  /**
   * What a reader has to have before step one, when the procedure was written for somebody who
   * already holds it. A student's plan cannot open with a step they cannot take: a plan whose first
   * step is impossible reads as a plan that was not written for them. So the prerequisite is
   * stated above the steps rather than filled with steps borrowed from the graduate's route.
   */
  prerequisite?: string;
  /** printed with every plan, so a caller cannot drop it */
  standing: string;
};

/** one section of a pathway page, flattened to what a plan can use */
export type PathwayStepSource = { n: string; title: string; who?: string; checked?: string; gap?: string; note?: boolean };

export type PlanSources = {
  /** where the jobs feed lives; the one-step plan for a jobs-only path points at it */
  jobsHref?: string;
  /** the pathway page for a destination, absent when the site has no page for it */
  pathway?: { id: string; title: string; checked?: string; steps: PathwayStepSource[] };
  /** how many live jobs the feed holds for a country, by path */
  jobsByPath: Partial<Record<PathId, number>>;
  /** the practice section a licence step is prepared in, when one exists */
  practiceByPath: Partial<Record<PathId, { label: string; href: string }>>;
  /** courses route for the Gulf, used when the path is the SNLE */
  gulfCoursesHref?: string;
};

const PATH_COUNTRY: Record<PathId, string> = {
  egypt: 'Egypt',
  snle: 'Saudi Arabia',
  nclex: 'United States',
  india: 'India',
  jobs: '',
};

const STANDING =
  'A route through pages NurseGulf publishes, with the date each part was checked. It is not personal advice, and the body that owns each step is the authority on it.';

export function encodeAnswers(a: PlanAnswers): string {
  return `stage=${a.stage}&path=${a.path}&aim=${a.aim}`;
}

/** anything unreadable is dropped rather than guessed: a half-understood URL must not invent a plan */
export function decodeAnswers(search: string): PlanAnswers | null {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const stage = STAGES.find((s) => s.id === q.get('stage'))?.id;
  const path = PATHS.find((p) => p.id === q.get('path'))?.id;
  const aim = AIMS.find((x) => x.id === q.get('aim'))?.id;
  return stage && path && aim ? { stage, path, aim } : null;
}

/**
 * Compose the plan. Returns null with a reason when the site has nothing to build from - which is
 * the honest answer for a destination whose pathway page does not exist yet.
 */
export function composePlan(answers: PlanAnswers, sources: PlanSources): { plan: Plan } | { refusal: string } {
  const { stage, path, aim } = answers;
  const pathway = sources.pathway;

  if (path !== 'jobs' && !pathway) {
    return { refusal: `There is no pathway page for ${PATH_COUNTRY[path]} yet, so there is no ordered plan to give you. The jobs feed is still there if you want to look at what is being advertised.` };
  }
  /* Jobs without a licensing pathway is a real answer to a real question, not an error. The option's
     own line already says the true thing - no licensing pathway for that country yet, but the jobs
     feed has them - so the plan is one step that says it and points at the feed. It used to refuse
     here on a count that is always absent (the feed is counted per country, never for the path
     'jobs'), so the reader who picked the combination the page offered got a refusal that was
     wrong about the reason. */
  if (path === 'jobs') {
    return {
      plan: {
        title: `Jobs only · ${STAGES.find((s) => s.id === stage)?.label} · ${AIMS.find((a) => a.id === aim)?.label}`,
        composedFrom: { page: 'the jobs feed' },
        standing: 'One step, and the honest reason there is only one: this country has no licensing pathway page yet. The jobs feed is what exists today, and it is the employer that decides what the job needs.',
        steps: [{
          n: 1,
          title: 'Work from the jobs feed while the licensing pathway is written',
          why: 'There is no licensing pathway page for this country yet, so there is no ordered route to give you. The feed carries what employers are advertising now, which is the part of the answer that exists today.',
          kind: 'jobs',
          href: sources.jobsHref,
        }],
      },
    };
  }

  const steps: PlanStep[] = [];
  const notes: { title: string; text: string }[] = [];

  if (pathway) {
    for (const step of pathway.steps) {
      if (step.note) {
        notes.push({ title: step.title, text: step.gap || '' });
        continue;
      }
      steps.push({
        n: 0,
        title: step.title,
        why: `Step ${step.n} of the licensing procedure${step.who ? `, run by ${step.who}` : ''}.`,
        kind: 'pathway',
        href: `/pathway/${pathway.id}/`,
        ...(step.checked ? { checked: step.checked, checkedFrom: 'step' as const }
          : pathway.checked ? { checked: pathway.checked, checkedFrom: 'page' as const } : {}),
        ...(step.gap ? { gap: step.gap } : {}),
      });
    }
  }

  const practice = sources.practiceByPath[path];
  if (practice && aim !== 'study') {
    steps.push({
      n: 0,
      title: `Sit the practice for ${practice.label}`,
      why: 'The exam is the step most people fail on preparation rather than knowledge.',
      kind: 'practice',
      href: practice.href,
    });
  }

  if (aim === 'job') {
    const country = PATH_COUNTRY[path];
    const count = sources.jobsByPath[path] ?? 0;
    steps.push({
      n: 0,
      title: count ? `Apply for the ${count} live jobs in ${country}` : `The jobs feed for ${country}`,
      why: 'Applications go out in parallel with the licence, not after it.',
      kind: 'jobs',
      href: '/jobs/',
    });
  }
  if (aim === 'study') {
    steps.push({
      n: 0,
      title: 'Look at funded study',
      why: 'A scholarship is a route to the same licence with the fees covered, and the deadlines are earlier than they look.',
      kind: 'scholarships',
      href: '/scholarships/',
    });
  }
  if (path === 'snle' && sources.gulfCoursesHref) {
    steps.push({
      n: 0,
      title: 'Take the free CE that maps to the SNLE',
      why: 'The courses feed carries the SNLE blueprint domain on each row, so the certificate and the exam point the same way.',
      kind: 'courses',
      href: sources.gulfCoursesHref,
    });
  }

  if (!steps.length) return { refusal: 'Nothing in the site answers those three answers yet.' };

  return {
    plan: {
      title: `${PATH_COUNTRY[path] || 'Jobs'} · ${STAGES.find((s) => s.id === stage)?.label} · ${AIMS.find((a) => a.id === aim)?.label}`,
      composedFrom: { page: pathway ? pathway.title : 'the jobs feed', ...(pathway?.checked ? { checked: pathway.checked } : {}) },
      steps: steps.map((s, i) => ({ ...s, n: i + 1 })),
      ...(notes.length ? { notes } : {}),
      ...(stage === 'student'
        ? { prerequisite: 'Before step one you need the Egyptian registration: the qualification exam and the syndicate card. The pathway pages below are written for a nurse who already holds it, so until then the steps you can actually take are the practice and the free certificates.' }
        : {}),
      standing: STANDING,
    },
  };
}
