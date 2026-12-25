/**
 * The general reading: what this CV is on its own, before any country is chosen.
 *
 * No feed, no country file, no frequency counts. Every check here is something a screener does
 * with the page in front of them in the first ten seconds, or something a reader needs in order
 * to follow the CV at all, and every one of them is decided from the CV's own text.
 *
 * Each failure says what to add and where it goes, in the same shape the country findings use, so
 * the two readings look like one tool.
 */
import type { ParsedCV } from './parse';
import { itemsIn, labelOf, type ItemCat } from './vocab';
import type { Finding, Severity } from './score';

export type GeneralCheck = {
  id: string;
  label: string;
  severity: Severity;
  ok: boolean;
  /** what is missing, in the words the fix uses */
  missing: string[];
  /** where on the CV it goes */
  where: string;
  /** why a reader cares */
  why: string;
};

export type GeneralReading = {
  checks: GeneralCheck[];
  findings: Finding[];
  met: number;
  total: number;
  metWeight: number;
  totalWeight: number;
  percent: number;
  /** one sentence a person can read without the rest */
  headline: string;
};

const WEIGHT: Record<Severity, number> = { blocker: 3, gap: 2, minor: 1 };

const has = (p: ParsedCV, prefix: string) => p.items.filter((id) => id.startsWith(prefix));

/** numbers in the experience section that are not dates: what was done, how much, how many */
const SPELLED_COUNT = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|dozen|hundred)\b|اثنين|اثنان|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثمان|تسعة|تسع|عشرة|عشر|اثنا عشر/gi;
function evidenceCount(p: ParsedCV): number {
  // The profile paragraph counts: "12-bed unit", "four years in a tertiary hospital" is scale a
  // reader takes from the top of the page even though it sits outside the Experience entries.
  const body = (p.experience.text + '\n' + (p.sections.summary || '')).replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b\d{1,2}\/\d{1,2}\b/g, ' ');
  const digits = (body.match(/\b\d+\b/g) || []).length;
  // "six ventilated patients" is the same evidence as "6 ventilated patients", and a CV that
  // writes its numbers out was being told it had none.
  const spelled = (body.match(SPELLED_COUNT) || []).length;
  return digits + spelled;
}

/**
 * A clinical action named anywhere on the page. The skills check used to depend on the vocabulary
 * alone, so a CV that lists its duties inside Experience ("cannulated patients, dressed wounds")
 * and never repeats them in a Skills section was told it had no skills at all. That is a false
 * finding on a good CV, which is worse than a strict one.
 */
const CLINICAL_ACTION =
  /cannul|catheter|dressing|vital signs|suction|infusion|hygiene|monitor|assess|triage|ventilat|wound|medication|inject|suture|steril|handover|documentation|\becg\b|oxygen|nebulis|feeding|mobility|positioning|resuscitat|\bcpr\b|قسطرة|تضميد|علامات حيوية|شفط|محاليل|مراقبة|تقييم|أدوية|ادوية|حقن|تعقيم|تسليم|توثيق|تخطيط القلب|أكسجين|اكسجين|تغذية|وضعية|إنعاش|انعاش|رعاية المرضى|سحب|غازات الدم|التنفس الصناعي|جرعات|ضبط/gi;

/** A language named anywhere: a role line that says "worked in Arabic and English" counts. */
/** A ward or unit named anywhere: "Medical Ward" is a clinical area even though no posting
 *  cluster is called that, and the check was failing a CV that names its ward in the first line. */
const WARD_NAMED = /\bward\b|\bunit\b|قسم|وحدة/i;

const LANGUAGE_NAME =
  /\b(arabic|english|hindi|malayalam|tagalog|filipino|urdu|nepali|sinhala|bengali|tamil|telugu|french|german|spanish|russian|mandarin|chinese|indonesian|amharic|somali|swahili|yoruba|hausa|portuguese|italian|turkish)\b|العربية|الإنجليزية|الانجليزية|الهندية|المليبارية|الأردية|النيبالية|البنغالية|الفرنسية|الألمانية|التركية/gi;

/** A clause that says what somebody cannot do is not evidence that they can do it. */
const NEGATED =
  /\b(?:no|not|never|without|cannot|unable|none|nor)\b|n't\b|لم |لا |بدون|غير /i;

/** Drop every clause that carries a negation, so "no experience with ventilators" counts for nothing. */
function withoutNegatedClauses(text: string): string {
  return text
    .split(/[.;\n•·|]/)
    .filter((c) => !NEGATED.test(c))
    .join('\n');
}

/** a licence line: the word for a licence, plus a body or a number that could be checked */
// "Registered with the Egyptian Nursing Syndicate" is the commonest licence line in Egypt and had
// no word the check recognised.
const LICENCE_WORD = /licen[cs]e|licensure|registration|registered with|practising certificate|practice certificate|ترخيص|تسجيل|مقيد|عضوية/i;
/** A licence the CV says it does not hold yet: preparing for the exam, scheduled, pending. */
const LICENCE_PENDING =
  /\b(?:prepar\w*|studying|scheduled|pending|awaiting|planning|applying|in progress|not yet|will (?:take|sit|obtain)|to be obtained)\b|قيد|لم أحصل|سوف|بصدد/i;
const LICENCE_BODY = /(\d{3,}|ministry|\bmoh\b|\bmohp\b|board|council|syndicate|\bdha\b|\bdoh\b|qchp|scfhs|\bnmc\b|هيئة|وزارة|نقابة)/i;

export function readGeneral(p: ParsedCV): GeneralReading {
  const employers = p.experience.employers;
  const dated = employers.filter((e) => e.hasMonthDates).length;
  const titled = employers.filter((e) => e.hasTitle).length;
  const certsDated = p.certificates.filter((c) => c.year !== null).length;
  // A named licence counts even when no register in the vocabulary lists it: a Gulf applicant
  // often carries a home-country licence, and "Egyptian MoH licence 2021-44571" was being read
  // as no licence at all.
  // A CV that says it is preparing for the licence exam is not a CV that holds a licence. The
  // line test already needed the word and a body or number, and a scheduled exam year satisfied the
  // number, so a line that says pending, scheduled or preparing is now not evidence.
  const lines = p.text.split('\n');
  const heldLine = (l: string) => LICENCE_WORD.test(l) && LICENCE_BODY.test(l) && !LICENCE_PENDING.test(l);
  const licenceFromVocab = p.items
    .filter((id) => id.startsWith('reg_'))
    .some((id) => {
      const line = lines.find((l) => itemsIn(l).includes(id));
      return !!line && !LICENCE_PENDING.test(line);
    });
  const licence = licenceFromVocab || lines.some(heldLine);
  // "I have never cannulated a central line and I have no experience with ventilators" was two
  // clinical actions and a vocabulary hit, so the check praised a sentence that says the opposite.
  const skillsText = withoutNegatedClauses(p.text);
  const skillItems = itemsIn(skillsText).filter((id) => id.startsWith('sk_')).length;
  const clinicalActions = new Set((skillsText.match(CLINICAL_ACTION) || []).map((w) => w.toLowerCase())).size;
  const languagesNamed = new Set((p.text.match(LANGUAGE_NAME) || []).map((w) => w.toLowerCase())).size;
  // An email address containing "nurse" is not the same as saying what you are, so strip the
  // contact block before reading the first lines, and keep Arabic outside the ASCII-only \b.
  const first = p.text
    .slice(0, 400)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]{2,}/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ');
  const roleLine = /\b(registered nurse|staff nurse|nurse|midwife)\b|ممرض|ممرضة/i.test(first);
  const evidence = evidenceCount(p);
  const phoneOk = !!p.identity.phone && (p.identity.phoneInternational || /^\s*\+/.test(p.identity.phone));

  const checks: GeneralCheck[] = [
    {
      id: 'contact',
      label: 'A way to reach you on the first screen',
      severity: 'blocker',
      ok: !!p.identity.email || !!p.identity.phone,
      missing: ['An email address and a phone number, on the top line of the page'],
      where: 'the line under your name',
      why: 'A screener who cannot reply in ten seconds does not read the rest.',
    },
    {
      id: 'phone_intl',
      label: 'A phone number written in international form',
      severity: 'minor',
      /* A check named "A phone number written in international form" cannot pass because there is
         no phone: a CV with no digits in it was scoring a positive here, and the headline then told
         its owner they "does show an international number" while the gap list below flagged contact
         details as the blocker. Absence is not compliance. */
      ok: !!p.identity.phone && phoneOk,
      missing: ['The country code on the number, written as +20 10 4220 4019'],
      where: 'the line under your name',
      why: 'A Gulf hospital calling from outside Egypt cannot dial a local number without it.',
    },
    {
      id: 'role_line',
      label: 'What you are, said in the first lines',
      severity: 'gap',
      ok: roleLine,
      missing: ['One line naming the job you are applying for, such as "Registered Nurse, medical ward"'],
      where: 'directly under your name',
      why: 'A reader decides which pile the page belongs in before finishing the first paragraph.',
    },
    {
      id: 'education_dated',
      label: 'Your degree, with the school and the year',
      severity: 'gap',
      ok: p.education.hasDegree && p.education.hasGraduationDate,
      missing: [
        p.education.hasDegree
          ? 'The graduation date beside the degree'
          : 'The degree itself, with the subject, where it was awarded, and the year',
      ],
      where: 'the Education section',
      why: 'A licensing body reads the qualification and its date before anything else.',
    },
    {
      id: 'licence',
      label: 'Your nursing licence named',
      severity: 'blocker',
      ok: licence,
      missing: ['The licence with its issuing body, its number and its year'],
      where: 'the Certifications section',
      why: 'It is the one line that separates a graduate from someone allowed to practise.',
    },
    {
      id: 'certs_dated',
      label: 'A year on every certificate',
      severity: 'gap',
      ok: p.certificates.length > 0 && certsDated === p.certificates.length,
      missing: [
        p.certificates.length
          ? `The year on ${p.certificates.length - certsDated === 1 ? 'one certificate' : `${p.certificates.length - certsDated} certificates`}`
          : 'Any certificate at all, such as BLS, infection control or IV cannulation',
      ],
      where: 'the Certifications section',
      why: 'An undated certificate cannot be checked by anyone reading it.',
    },
    {
      id: 'roles_dated',
      label: 'Month-level dates on every job',
      severity: 'gap',
      ok: employers.length > 0 && dated === employers.length,
      missing: [
        employers.length
          ? `Months as well as years on ${employers.length - dated === 1 ? 'one role' : `${employers.length - dated} roles`}`
          : 'Your work history, with employer, title and dates',
      ],
      where: 'each entry in the Experience section',
      why: 'Years alone hide a gap and overstate a short post.',
    },
    {
      id: 'roles_titled',
      label: 'A job title on every role',
      severity: 'gap',
      ok: employers.length > 0 && titled === employers.length,
      missing: ['The title you held on each entry, such as "Staff Nurse"'],
      where: 'the first line of each Experience entry',
      why: 'A ward, a hospital and a date with no title says nothing about what you were doing.',
    },
    {
      id: 'clinical_area',
      label: 'A named clinical area',
      severity: 'gap',
      ok: p.experience.clusters.length > 0 || WARD_NAMED.test(p.text),
      missing: ['The kind of unit you worked in, such as medical, surgical, ICU, emergency or theatre'],
      where: 'the Experience section',
      why: 'It is the first thing a nurse manager matches against their own vacancy.',
    },
    {
      id: 'evidence',
      label: 'Something countable about what you did',
      severity: 'gap',
      ok: evidence >= 2,
      missing: ['Numbers that show scale, such as beds on the ward, patients per shift or procedures done'],
      where: 'the bullet points under each role',
      why: 'Duties describe the job. Numbers describe what you did in it.',
    },
    {
      id: 'skills',
      label: 'The clinical skills you can do',
      severity: 'gap',
      // Two named skills, or two clinical actions described in the duties, is the same evidence.
      ok: skillItems >= 2 || clinicalActions >= 2,
      missing: ['The hands-on skills you can perform unsupervised, listed plainly'],
      where: 'a Skills section',
      why: 'It is the part a reader scans for their own list.',
    },
    {
      id: 'languages',
      label: 'The languages you work in',
      severity: 'minor',
      ok: languagesNamed > 0,
      missing: ['Each language with how well you speak it'],
      where: 'a Languages line',
      why: 'In the Gulf it decides which patients you can be assigned.',
    },
    {
      id: 'training',
      label: 'Your clinical training listed',
      severity: 'minor',
      ok: p.education.hasClinicalTraining || p.experience.trainingMonths > 0,
      missing: ['The clinical placements from your degree, with the ward and the dates'],
      where: 'a Clinical training block under Education',
      why: 'For a new graduate it is the closest thing to experience on the page.',
    },
    {
      id: 'length',
      label: 'A length a reader will finish',
      severity: 'minor',
      ok: p.wordCount >= 120 && p.wordCount <= 900,
      missing: [
        p.wordCount < 120
          ? 'More substance, because the page is thin enough to read in twenty seconds'
          : 'Cutting it back, because a screener gives one page, not four',
      ],
      where: 'the whole page',
      why: 'Length is not quality, but too short says nothing and too long is not read.',
    },
    {
      id: 'gaps',
      label: 'No unexplained gap between roles',
      severity: 'minor',
      ok: p.experience.gaps.length === 0,
      missing: p.experience.gaps.map((g) => `A line covering the ${g.months} months after the role ending ${g.after}`),
      where: 'between the Experience entries',
      why: 'An unexplained gap is read as something being hidden.',
    },
  ];

  const findings: Finding[] = checks
    .filter((c) => !c.ok)
    .sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity])
    .map((c) => ({
      id: c.id,
      severity: c.severity,
      title: c.label,
      detail: c.missing.join('; '),
      where: c.where,
      basis: { kind: 'structure', why: c.why },
      action: 'add',
    }));

  const totalWeight = checks.reduce((n, c) => n + WEIGHT[c.severity], 0);
  const metWeight = checks.filter((c) => c.ok).reduce((n, c) => n + WEIGHT[c.severity], 0);
  const met = checks.filter((c) => c.ok).length;

  return {
    checks,
    findings,
    met,
    total: checks.length,
    metWeight,
    totalWeight,
    percent: totalWeight ? Math.round((metWeight / totalWeight) * 100) : 0,
    headline: headlineFor(checks, p),
  };
}

/** Short names, so the headline reads like a sentence and not like the check list. */
const SHORT: Record<string, string> = {
  contact: 'contact details',
  phone_intl: 'an international number',
  role_line: 'a role line',
  education_dated: 'a dated degree',
  licence: 'a named licence',
  certs_dated: 'dated certificates',
  roles_dated: 'month-level dates',
  roles_titled: 'job titles',
  clinical_area: 'a named clinical area',
  evidence: 'numbers that show scale',
  skills: 'a skills list',
  languages: 'languages',
  training: 'clinical placements',
  length: 'a length a reader finishes',
  gaps: 'no unexplained gaps',
};

/** One sentence: what the page already is, then the two things worth fixing first. */
function headlineFor(checks: GeneralCheck[], p: ParsedCV): string {
  // The fallback already ends in the noun, so it cannot take a possessive: building the sentence
  // from a label plus "CV" produced "This CV's CV passes 3 of 15 checks" on every nameless CV.
  // Neutral when there is no name we are confident about: "Your CV" never invents one, where a
  // possessive built from whatever the top line said produced "Registered's CV".
  const subject = p.identity.name ? `${p.identity.name.split(' ')[0]}'s CV` : 'Your CV';
  const failed = checks
    .filter((c) => !c.ok)
    .sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity]);
  const serious = failed.filter((c) => c.severity !== 'minor');
  const passed = checks.filter((c) => c.ok).map((c) => SHORT[c.id] || c.label.toLowerCase());

  if (!failed.length) {
    return `${subject} carries everything a reader looks for on a nursing page: ${passed.slice(0, 4).join(', ')}. There is nothing structural to fix.`;
  }
  const fix = (serious.length ? serious : failed).slice(0, 2).map((c) => SHORT[c.id] || c.label.toLowerCase());
  if (!serious.length) {
    return `${subject} carries the structure a reader needs, and passes ${checks.length - failed.length} of ${checks.length} checks. What is left is polish: ${fix.join(' and ')}.`;
  }
  return `${subject} passes ${checks.length - failed.length} of ${checks.length} checks, and ${passed.length ? `does show ${passed.slice(0, 2).join(' and ')}` : 'does not yet show the basics'}. The two worth fixing first: ${fix.join(' and ')}.`;
}

/** Skill and language labels, for a caller that wants the raw vocabulary names. */
export const labelFor = (id: string) => labelOf(id);
export type { ItemCat };
