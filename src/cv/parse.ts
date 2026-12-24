/**
 * Read a CV's text into the handful of facts the evaluator is allowed to judge.
 *
 * Everything here is mechanical: headings, dates, contact lines, certificate names. No model,
 * no guessing, and no reading of meaning. When something cannot be read it is recorded as
 * missing rather than filled in, because a filled-in value would make the score a guess.
 */
import { ITEMS, clusterOf, itemsIn } from './vocab';

export type Month = number; // year * 12 + (month - 1), month 1..12

export type Interval = { start: Month; end: Month | null; months: number };

export type Employer = {
  heading: string;
  hasMonthDates: boolean;
  hasTitle: boolean;
  months: number;
  title: string;
  /** a clinical placement or internship written under Experience: not a job, and not years of work */
  isTraining: boolean;
  /** the entry's own lines, so its dates are read without picking up the next entry's */
  block: string;
};

export type CertHit = {
  id: string;
  label: string;
  cat: string;
  line: string;
  /** the year printed next to the certificate, if any */
  year: number | null;
  /** an expiry the CV states, as ISO, when one could be read */
  expires: string | null;
  expired: boolean;
};

export type ParsedCV = {
  text: string;
  wordCount: number;
  sections: Record<string, string>;
  sectionOrder: string[];
  identity: {
    name: string;
    email: string;
    phone: string;
    phoneInternational: boolean;
    nameConsistent: boolean;
    links: string[];
  };
  education: {
    text: string;
    hasDegree: boolean;
    hasGraduationDate: boolean;
    hasSpecialisation: boolean;
    hasClinicalTraining: boolean;
    graduationYear: number | null;
  };
  experience: {
    text: string;
    months: number;
    /** months of clinical placements listed under Experience, kept out of `months` */
    trainingMonths: number;
    intervals: Interval[];
    employers: Employer[];
    clusters: string[];
    gaps: { after: string; months: number }[];
  };
  certificates: CertHit[];
  /** vocabulary ids the CV evidences anywhere in its text */
  items: string[];
  quantified: number;
  hasArabic: boolean;
  /** the page is written in a script this reader has no vocabulary for (not Latin, not Arabic) */
  scriptUnsupported: boolean;
  problems: string[];
};

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, أبريل: 4, مايو: 5, يونيو: 6, يوليو: 7, اغسطس: 8, أغسطس: 8,
  سبتمبر: 9, اكتوبر: 10, أكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
};

const HEADINGS: { key: string; re: RegExp }[] = [
  { key: 'summary', re: /^(professional\s+)?(summary|profile|objective|about me|personal statement|الملف الشخصي|الملف المهني|نبذة|الهدف)/i },
  { key: 'experience', re: /^(work\s+|professional\s+|clinical\s+|nursing\s+)?(experience|employment|employment history|career history|work history|الخبرة|الخبرات|الخبرة العملية)/i },
  { key: 'education', re: /^(education|academic( background| qualifications| history)?|qualifications?|degrees?|التعليم|المؤهلات|المؤهل الدراسي)/i },
  { key: 'certifications', re: /^(certifications?|certificates?|licen[cs]es?|licen[cs]ures?|credentials|registrations?|training( and certifications)?|الشهادات|التراخيص|التسجيل|الدورات)/i },
  { key: 'skills', re: /^(clinical\s+)?(skills|competencies|proficiencies|expertise|المهارات)/i },
  { key: 'languages', re: /^(languages|اللغات)/i },
  { key: 'references', re: /^(references|المراجع|المعرفون)/i },
];

// Arabic alternatives sit outside the \b group: JavaScript's \b is ASCII-only, so no boundary
// ever falls beside an Arabic letter and an Arabic job title inside the group never matched.
/** Words that sit in a CV's top lines and are never somebody's name: a role, a credential, a
 *  speciality, a place, or a section heading. Without this, "Registered Nurse" as the first line
 *  was read as a person called Registered, and the headline said "Registered's CV". */
const NOT_A_NAME =
  /\b(registered|nurse|nursing|staff|clinical|senior|junior|charge|head|midwife|doctor|physician|technician|student|intern|trainee|specialist|consultant|coordinator|supervisor|manager|officer|practitioner|educator|instructor|assistant|director|curriculum|vitae|resume|profile|summary|objective|experience|education|skills?|languages?|certificates?|licen[cs]es?|references?|contact|personal|details|medical|surgical|emergency|theatre|intensive|critical|paediatric|pediatric|renal|oncology|mental|health|care|ward|unit|hospital|university|college|institute|ministry|council|board|department|cairo|alexandria|giza|egypt|saudi|qatar|dubai|riyadh|jeddah|doha|kuwait|ممرض|ممرضة|تمريض|مسجل|مسجلة|خبرة|الخبرة|التعليم|المهارات|الملف|السيرة|هاتف|البريد|جامعة|مستشفى|قسم|وحدة|الرعاية|الطوارئ|اللغات|الشهادات)\b/i;

// "Nursing Officer" is the ordinary Gulf title and was not in the list, so a real job read as no
// title at all.
const TITLE_RE = /\b(staff nurse|registered nurse|nurse|rn\b|rgn\b|midwife|charge nurse|head nurse|nurse manager|nursing officer|nurse officer|officer|in[ -]charge|clinical instructor|nurse educator|practitioner|intern|trainee|supervisor|coordinator|specialist)\b|ممرض|ممرضة|رئيسة تمريض|فني تمريض/i;

const TOKEN = new RegExp(
  [
    '(\\d{1,2})[\\/.]((?:19|20)\\d{2})', // 1: MM/YYYY
    '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر)[a-z\\u0600-\\u06FF]*\\.?\\s*,?\\s*((?:19|20)\\d{2})', // 3: Mon YYYY
    '(present|current|now|to date|today|الآن|حتى الآن)', // 5
    '((?:19|20)\\d{2})', // 6: YYYY
    // "Aug'23" is how a compact CV writes a date, and it was wiping the whole experience section.
    // Last in the list, so the group numbers of the alternatives above do not move.
    '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?\\s*[\u2019\']\\s*(\\d{2})(?!\\d)', // 7: Mon'YY
  ].join('|'),
  'gi',
);

const SEP = /^\s*(?:[-–—~]|to|until|till|through|الى|إلى)\s*$/i;

type Token = { start: number; end: number; y: number; m: number | null; open: boolean };

function tokens(text: string): Token[] {
  const out: Token[] = [];
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    const s = m.index;
    const e = s + m[0].length;
    if (m[1] && m[2]) {
      const mo = Number(m[1]);
      if (mo >= 1 && mo <= 12) out.push({ start: s, end: e, y: Number(m[2]), m: mo, open: false });
    } else if (m[3] && m[4]) {
      const key = m[3].toLowerCase().slice(0, 4);
      const mo = MONTHS[key] ?? MONTHS[m[3].toLowerCase()] ?? null;
      out.push({ start: s, end: e, y: Number(m[4]), m: mo, open: false });
    } else if (m[7] && m[8]) {
      const key = m[7].toLowerCase().slice(0, 4);
      const mo = MONTHS[key] ?? null;
      out.push({ start: s, end: e, y: 2000 + Number(m[8]), m: mo, open: false });
    } else if (m[5]) {
      out.push({ start: s, end: e, y: 0, m: null, open: true });
    } else if (m[6]) {
      out.push({ start: s, end: e, y: Number(m[6]), m: null, open: false });
    }
  }
  return out;
}

const monthIndex = (t: Token): Month => t.y * 12 + (t.m ? t.m - 1 : 0);
const monthEnd = (t: Token): Month => t.y * 12 + (t.m ? t.m - 1 : 11);

/** date ranges in a block of text, as month intervals */
export function intervalsIn(text: string): Interval[] {
  const tk = tokens(text);
  const out: Interval[] = [];
  for (let i = 0; i < tk.length; i++) {
    const a = tk[i];
    const b = tk[i + 1];
    if (!b) continue;
    const between = text.slice(a.end, b.start);
    if (!SEP.test(between)) continue;
    if (a.open) continue;
    const start = monthIndex(a);
    const end = b.open ? null : monthEnd(b);
    if (end !== null && end < start) continue;
    const months = (end === null ? monthIndex({ ...a, y: 9999, m: 1 } as Token) : end) - start + 1;
    out.push({ start, end, months: Math.max(1, months) });
    i++;
  }
  return out;
}

function merge(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((x, y) => x.start - y.start);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= (last.end === null ? Infinity : last.end) + 1) {
      if (last.end !== null) {
        if (iv.end === null) last.end = null;
        else if (iv.end > last.end) last.end = iv.end;
      }
    } else out.push({ ...iv });
  }
  for (const iv of out) {
    const end = iv.end === null ? nowMonth() : iv.end;
    iv.months = Math.max(0, end - iv.start + 1);
  }
  return out;
}

function nowMonth(): Month {
  const d = new Date();
  return d.getFullYear() * 12 + d.getMonth();
}

// Arabic-Indic digits (١٢) are ordinary on an Egyptian CV. They are folded to ASCII here so every
// date, count and year downstream reads them without knowing which alphabet wrote them.
const norm = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/[\u066B]/g, '.')
    .replace(/[\u066C]/g, ',');


/**
 * One entry per dated role. A CV writes the title first and the dates under it, or the dates
 * first and the title beside them; both are handled by taking the nearest line above the date
 * range that is not itself a date range.
 */
function employersIn(expText: string, eduSpan: [number, number] | null): Employer[] {
  if (!expText) return [];
  const lines = expText.split('\n');
  const isDateLine = (l: string) => intervalsIn(l).length > 0;
  const entries: Employer[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isDateLine(lines[i])) continue;
    if (i > 0 && isDateLine(lines[i - 1])) continue; // part of the same block
    let h = i - 1;
    while (h >= 0 && !lines[h].trim()) h--;
    const heading = h >= 0 && !isDateLine(lines[h]) ? lines[h].trim() : lines[i].trim();
    const end = (() => {
      for (let j = i + 1; j < lines.length; j++) {
        if (isDateLine(lines[j])) {
          let k = j - 1;
          while (k > i && !lines[k].trim()) k--;
          return k + 1;
        }
      }
      return lines.length;
    })();
    const block = lines.slice(Math.max(0, h), end).join('\n');
    const iv = intervalsIn(lines[i]);
    // An internship or a rotation year is supervised practice, not a post: the heading often says
    // "Nurse Intern" or "امتياز" and nothing else, so those words count here too.
    // A block of placements written under Experience is supervised practice, not a post. The
    // heading usually says so, but a CV that titles it "Clinical instructor" was counting four
    // years of student placements as a second job: 3.4 years of work became 7.2, and that number
    // is compared against a posting's minimum. Dates that sit entirely inside the degree years,
    // over a block that talks about placements, are study.
    const supervised = /placement|rotation|supervised|clinical hours|clinical practice|امتياز|تدريب/i.test(heading + ' ' + block);
    const withinStudy = !!eduSpan && iv.length > 0 && iv.every((x) => x.start >= eduSpan[0] && (x.end === null ? nowMonth() : x.end) <= eduSpan[1]);
    const isTraining = (/clinical\s+(training|placement|rotation|attachment|practice)|training|internship|\bintern\b|\brotations?\b|placement|امتياز|تدريب/i.test(heading)
      || (supervised && withinStudy))
      && !/\b(staff|registered|charge|head|senior)\s+nurse\b/i.test(heading);
    entries.push({
      heading: heading.slice(0, 90),
      isTraining,
      block,
      hasMonthDates: /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}[\/.]\d{4}|يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر)/i.test(lines[i]),
      hasTitle: TITLE_RE.test(heading) || TITLE_RE.test(lines[i]),
      months: merge(iv).reduce((n, x) => n + x.months, 0),
      title: (block.match(new RegExp(TITLE_RE.source, 'i')) || [''])[0],
    });
  }
  return entries;
}

export function parseCV(raw: string): ParsedCV {
  const text = norm(raw);
  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const problems: string[] = [];
  // A CV in Malayalam or Tagalog would otherwise be scored against English patterns and told it
  // has no licence and no dates. That is a confident wrong reading, so it is refused instead.
  const letters = text.replace(/[^\p{L}]/gu, '');
  const latin = (letters.match(/[A-Za-z]/g) || []).length;
  const arabic = (letters.match(/[\u0600-\u06FF]/g) || []).length;
  const scriptUnsupported = letters.length > 60 && (letters.length - latin - arabic) / letters.length > 0.5;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  if (wordCount < 60) problems.push('The text is very short. If the CV was scanned as an image, the words were never extracted.');

  // ---- sections
  const sections: Record<string, string> = {};
  const order: string[] = [];
  let current = '';
  for (const line of lines) {
    const t = line.trim().replace(/[:\s]+$/, '');
    if (t.length > 0 && t.length <= 60) {
      const hit = HEADINGS.find((h) => h.re.test(t) && !/[.!?]\s*$/.test(t));
      if (hit) {
        current = hit.key;
        if (!order.includes(current)) order.push(current);
        if (!sections[current]) sections[current] = '';
        continue;
      }
    }
    if (current) sections[current] = (sections[current] || '') + line + '\n';
  }
  if (!order.includes('experience')) problems.push('No experience section heading was found, so dated roles had to be read from the whole page.');
  if (!order.includes('education')) problems.push('No education section heading was found.');

  // ---- identity
  // A referee's email and number are not the applicant's. The references block is cut out of the
  // text the identity is read from, so "REFERENCES: Dr Hana, hana@example-hospital.com" can no
  // longer satisfy the contact check and put somebody else's number under the applicant's name.
  const refs = (sections.references || '').trim();
  const identityText = refs
    ? text
        .replace(sections.references, '\n')
        .replace(/^[ \t]*(?:references?|المراجع|المعرفون)[ \t]*:?[ \t]*$/gim, '')
    : text;
  const idLines = identityText.split('\n');
  const email = (identityText.match(/[\w.+-]+@[\w-]+\.[\w.-]{2,}/) || [''])[0];
  // A number a recruiter can reach through a link is still a number: wa.me/201112345678 is a
  // phone with the country code in it.
  const waNumber = (identityText.match(/wa\.me\/(\d{7,})/i) || [])[1];
  const phoneRaw =
    (identityText.match(/(?:\+|00)\s?\d[\d\s\-().]{6,}\d/) || identityText.match(/\b0\d[\d\s\-().]{7,}\d/) || [''])[0].trim() ||
    (waNumber ? '+' + waNumber : '');
  const phoneInternational = /^(?:\+|00)/.test(phoneRaw);
  const links = Array.from(new Set(identityText.match(/(?:https?:\/\/|www\.)[^\s,;)]+/gi) || []));
  // The name is not always in the first six lines: a two-column CV puts a photo, a nationality
  // and a date of birth in a side column above it, and the name then sits further down the page.
  // Look for the first line shaped like a person's name, stopping at the first section heading.
  // No stopping at the first heading: a two-column CV opens with the side column's headings
  // (LANGUAGES, SKILLS, LICENCE) and the name comes after them, further down the page.
  const nameScope = idLines.slice(0, 26).map((l) => l.trim()).filter(Boolean);
  const looksLikeName = (l: string) => {
    if (l.length < 5 || l.length > 48) return false;
    // field lines, contact lines, links and anything with a number in it are not a name
    if (/[@\d:\\/|,()\[\]+]|http|www\./i.test(l)) return false;
    if (/curriculum|resume|vitae|سيرة/i.test(l)) return false;
    // a role, a credential or a place is not a person
    if (NOT_A_NAME.test(l)) return false;
    if (HEADINGS.some((h) => h.re.test(l))) return false;
    // Title Case Latin, two to four words, and no proficiency tail ("Arabic - native" is a language line)
    if (/^\p{Lu}/u.test(l) && /^\p{L}[\p{Ll}'’.]*(?:\s+\p{L}[\p{Ll}'’.]*){1,3}$/u.test(l) &&
      !/(native|fluent|good|basic|excellent|beginner|advanced|level)$/i.test(l)) return true;
    // Arabic with no digits or punctuation: a name line and nothing else
    if (/^[\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+){1,4}$/.test(l)) return true;
    return false;
  };
  const nameCandidates = nameScope.filter(looksLikeName);
  const name = nameCandidates[0] || '';
  const nameConsistent = nameCandidates.length <= 1 || nameCandidates.every((n) => n.toLowerCase() === nameCandidates[0].toLowerCase());

  // ---- education
  const eduText = sections.education || '';
  const eduAll = eduText + '\n' + text
    .split('\n')
    .filter((l) => /univers|college|institut|جامعة|معهد|كلية/i.test(l))
    // Only a line that names an award at a school, not any line that happens to mention one: a
    // certificate course at the same university was supplying the year for an undated degree, and
    // so was a job at the university hospital.
    .filter((l) => /bachelor|bsc|b\.?sc|bsn|diploma|master|msn|degree|بكالوريوس|دبلوم|ليسانس/i.test(l)
      || (/(?:19|20)\d{2}/.test(l) && !/course|certificate|training|workshop|دورة|شهادة|hospital|clinic|مستشفى/i.test(l)))
    .join('\n');
  const hasDegree = /bachelor|bsc|b\.?sc|bsn|diploma|master|msn|degree|بكالوريوس|دبلوم|ليسانس/i.test(eduAll);
  const gradMatch = eduAll.match(/(?:graduat\w*|graduation|class of|تخرج\w*)[^\n]{0,30}?((?:19|20)\d{2})/i)
    || eduAll.match(/((?:19|20)\d{2})\s*(?:[-–]\s*((?:19|20)\d{2}))?/);
  const graduationYear = gradMatch ? Number(gradMatch[1]) : null;
  const hasGraduationDate = Boolean(gradMatch);
  const hasSpecialisation = hasDegree && /nursing|تمريض/i.test(eduAll);
  const hasClinicalTraining = /clinical\s+(training|practice|placement|rotation|hours|attachment)|practical\s+training|تدريب\s+سريري|clinical rotations?/i.test(text);
  // The years a degree ran, so a placement block dated inside them is not read as a job.
  const spanMatch = eduAll.match(/((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})/);
  const eduSpan: [number, number] | null = spanMatch
    ? [Number(spanMatch[1]) * 12, Number(spanMatch[2]) * 12 + 11]
    : gradMatch
      ? [(Number(gradMatch[1]) - 4) * 12, Number(gradMatch[1]) * 12 + 11]
      : null;

  // ---- experience
  const expText = sections.experience || '';
  const expScope = expText || text;
  const allEntries = employersIn(expText, eduSpan);
  const employers = allEntries.filter((e) => !e.isTraining);
  const trainingEntries = allEntries.filter((e) => e.isTraining);
  // A clinical placement written under Experience is not years of work, so it never counts towards
  // the total that a licensing gate or a posting's minimum years is measured against.
  const jobIntervals = employers.flatMap((e) => intervalsIn(e.block));
  const intervals = merge(jobIntervals.length ? jobIntervals : intervalsIn(expScope));
  const totalMonths = intervals.reduce((n, iv) => n + iv.months, 0);
  const trainingMonths = trainingEntries.reduce((n, e) => n + e.months, 0);

  // A clinical rotation is real exposure to a clinical area even though it is not months of work,
  // so training entries count here while staying out of the years total above.
  const clusters = Array.from(new Set(
    allEntries
      .map((e) => clusterOf(e.isTraining ? e.heading + ' ' + e.title + ' ' + e.block : e.heading + ' ' + e.title))
      .filter((c) => c !== 'general'),
  ));

  const gaps: { after: string; months: number }[] = [];
  for (let i = 1; i < intervals.length; i++) {
    const prev = intervals[i - 1];
    const cur = intervals[i];
    if (prev.end === null) break;
    const gap = cur.start - prev.end - 1;
    if (gap >= 6) gaps.push({ after: `role ending ${fmtMonth(prev.end)}`, months: gap });
  }

  // ---- certificates
  const certSection = sections.certifications || '';
  const certSectionLines = certSection.split('\n');
  const certLines = certSection + '\n' + text;
  const certificates: CertHit[] = [];
  for (const it of ITEMS) {
    // A course that the vocabulary files as a skill (infection control, IV cannulation) is still a
    // certificate when the CV prints it in the Certifications section, so it belongs in this list -
    // but only when the CV prints it THERE. it.where is where a MISSING line belongs, not evidence
    // of where this CV put it: cert_infection's where is "Certifications", so asking it whether the
    // item is on a certificate line read the words "infection control" in a SKILLS list as an
    // undated certificate and told the reader to add a year to something that is not one. The
    // question is asked of the CV's own section text instead.
    const onCertLine = certSectionLines.some((l) => it.re.test(l));
    if (it.cat !== 'registration' && it.cat !== 'certification' && !onCertLine) continue;
    const line = certLines.split('\n').find((l) => it.re.test(l));
    if (!line) continue;
    const trimmed = line.trim().slice(0, 160);
    // The year that belongs to this certificate, not the first year on the line: "BLS (2025),
    // ACLS (2024), Infection control (2023)" was giving 2025 to all three.
    const at = it.re.exec(line)?.index ?? 0;
    const years = Array.from(trimmed.matchAll(/((?:19|20)\d{2})/g)).map((x) => ({ y: Number(x[1]), at: x.index ?? 0 }));
    const year = (years.find((x) => x.at >= at) ?? [...years].reverse().find((x) => x.at < at))?.y ?? null;
    let expires: string | null = null;
    let expired = false;
    const exp = trimmed.match(/(?:valid\s+(?:until|to|till)|expir\w*|renewal|ينتهي|صالح حتى)[^\d]{0,12}(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*)?((?:19|20)\d{2})/i);
    if (exp) {
      const mo = exp[1] ? (MONTHS[exp[1].toLowerCase().slice(0, 4)] || 12) : 12;
      const y = Number(exp[2]);
      expires = `${y}-${String(mo).padStart(2, '0')}-01`;
      expired = y * 12 + mo < nowMonth();
    }
    certificates.push({ id: it.id, label: it.label, cat: it.cat, line: trimmed, year, expires, expired });
  }

  // ---- everything the CV evidences
  const items = itemsIn(text);

  const expLines = expScope.split('\n').map((l) => l.trim()).filter((l) => l.length > 3);
  // A numbered line: it carries a figure and something the figure counts. "12-bed bay",
  // "8 patients per shift" and "4 junior nurses" all count; a date line on its own does not.
  const numbered = expLines.filter((l) =>
    /\d/.test(l) && /(?:%|patients?|beds?|cases?|hours?|staff|nurses?|procedures?|deliveries|shifts?|bays?|team)/i.test(l)).length;
  const quantified = expLines.length ? numbered / expLines.length : 0;

  return {
    text,
    wordCount,
    sections,
    sectionOrder: order,
    identity: { name, email, phone: phoneRaw, phoneInternational, nameConsistent, links },
    education: { text: eduText || eduAll, hasDegree, hasGraduationDate, hasSpecialisation, hasClinicalTraining, graduationYear },
    experience: { text: expScope, months: totalMonths, trainingMonths, intervals, employers, clusters, gaps },
    certificates,
    items,
    quantified,
    hasArabic: /[\u0600-\u06FF]/.test(text),
    scriptUnsupported,
    problems,
  };
}

export const fmtMonth = (m: Month) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;

export const yearsOf = (months: number) => months / 12;
