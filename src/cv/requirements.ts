/**
 * Destination requirements, taken from this site's own pathway research.
 *
 * Each one names the authority it comes from, because the finding shown to the reader cites it.
 * A destination the site has not documented has no requirement set, and the evaluator says so
 * rather than inventing one.
 */
import type { ParsedCV } from './parse';

export type Destination = {
  code: string;
  name: string;
  route: string;
  documented: boolean;
  note: string;
};

export const DESTINATIONS: Destination[] = [
  { code: 'SA', name: 'Saudi Arabia', route: 'SCFHS classification, then the SNLE', documented: true,
    note: 'Scored against the SCFHS classification, and against what the postings we can read actually ask for.' },
  { code: 'AE', name: 'United Arab Emirates', route: 'DHA or DOH licensing', documented: false,
    note: 'This site has no guide to UAE licensing yet, so what DHA or DOH requires is not scored here. Everything else is scored against what the UAE postings we can read actually ask for.' },
  { code: 'QA', name: 'Qatar', route: 'QCHP registration', documented: false,
    note: 'This site has no guide to Qatar registration yet, so what QCHP requires is not scored here.' },
  // The five destinations below have a requirement file published in cv/ and had no chip, so
  // nothing on the page could ask for them: content a reader could not reach. Their notes do not
  // name a regulator, because the site has no guide for these countries yet and a wrong regulator
  // is worse than an unnamed one. Naming them is a separate pass, from primary sources.
  { code: 'KW', name: 'Kuwait', route: 'Ministry of Health licence', documented: false,
    note: 'This site has no guide to Kuwait registration yet, so what the Ministry of Health requires is not scored here. Everything else is scored against what the Kuwait postings in the feed actually ask for.' },
  // The NHRA licensing procedure page this note rests on is the same page the interview bank's
  // three nursing items cite. If it moves, both break: the note here and those citations.
  { code: 'BH', name: 'Bahrain', route: 'NHRA licence', documented: false,
    note: 'This site has no guide to Bahrain registration yet, so what the NHRA requires is not scored here. Everything else is scored against what the Bahrain postings in the feed actually ask for.' },
  // Oman has postings in the feed and no requirement set, so the page says two things under this
  // note: that the postings cannot be ranked, and that no readable posting text is held. The note
  // used to end "Everything else is scored against what the Oman postings in the feed actually ask
  // for", which is false twice over in that state - nothing is scored against them - and it printed
  // directly above those two lines. A note may only claim scoring the page is actually doing.
  { code: 'OM', name: 'Oman', route: 'Ministry of Health licence', documented: false,
    note: 'This site has no guide to Oman registration yet, so what the Ministry of Health requires is not scored here.' },
  { code: 'JO', name: 'Jordan', route: 'Jordanian Nursing Council registration', documented: false,
    note: 'This site has no guide to Jordan registration yet, so what the Jordanian Nursing Council requires is not scored here. Everything else is scored against what the Jordan postings in the feed actually ask for.' },
  { code: 'LB', name: 'Lebanon', route: 'Ministry of Public Health licence', documented: false,
    note: 'This site has no guide to Lebanon registration yet, so what the Ministry of Public Health requires is not scored here. Licensed nurses belong to the Order of Nurses in Lebanon. Everything else is scored against what the Lebanon postings in the feed actually ask for.' },
  { code: 'GB', name: 'United Kingdom', route: 'NMC registration', documented: false,
    note: 'This site has no guide to UK registration yet, so what the NMC requires is not scored here. Everything else is scored against what the UK postings in the feed actually ask for.' },
  // Three destinations with a requirement set published in cv/ and no chip, so nothing on the page
  // could ask for them: content a reader could not reach. The sets exist (Egypt 4 postings, New
  // Zealand 232, Ireland 42) and are built from the employers' own adverts, so the chips follow.
  // Ireland's and New Zealand's regulators are the ones this site already names elsewhere; Egypt's
  // is left unnamed rather than guessed.
  { code: 'EG', name: 'Egypt', route: 'Egyptian nursing registration', documented: false,
    note: 'This site has no guide to Egyptian registration yet, so what the Ministry of Health and Population requires is not scored here. Everything else is scored against what the Egyptian postings in the feed actually ask for.' },
  { code: 'NZ', name: 'New Zealand', route: 'Nursing Council of New Zealand registration', documented: false,
    note: 'This site has no guide to New Zealand registration yet, so what the Nursing Council requires is not scored here. Everything else is scored against what the New Zealand postings in the feed actually ask for.' },
  { code: 'IE', name: 'Ireland', route: 'NMBI registration', documented: false,
    note: 'This site has no guide to Irish registration yet, so what the NMBI requires is not scored here. Everything else is scored against what the Irish postings in the feed actually ask for.' },
  { code: 'SG', name: 'Singapore', route: 'Singapore Nursing Board registration', documented: false,
    // Singapore has neither a set nor postings, so the trailing scoring sentence would be dormant
    // rather than wrong today - and it becomes wrong the moment Singapore gets a posting. A sentence
    // that is only true while a country stays empty is not a true sentence.
    note: 'This site has no guide to Singapore registration yet, so what the Singapore Nursing Board requires is not scored here.' },
  // Germany has the most postings of any country outside the Gulf, and it has no requirement set
  // because the data for one does not exist in our own feed. The German rows we hold are the
  // duties paragraph and nothing else (about 158 characters, Vivantes' "Ihre Aufgaben"), and
  // today's feed rows carry no advert prose at all. A German set needs the advert's own
  // "Ihr Profil" block, where the language level and the Anerkennung route are stated, and that
  // has to be fetched from each posting page: a crawl, not a read of data we already have.
  // Until that exists the country has no requirement set, and its panel says so after asking for
  // the file rather than promising one.
  { code: 'DE', name: 'Germany', route: 'Anerkennung of the nursing qualification', documented: false,
    note: 'This site has no guide to German recognition yet, so what the Anerkennung requires is not scored here.' },
  // Australia and the United States have requirement sets in cv/ too (475 and 1,366 records, built
  // from the employers' own adverts). Without a chip the sets are unreachable: the picker is
  // DESTINATIONS filtered by the countries the feed carries. Egypt, New Zealand and Ireland are
  // added in the same commit; these two are kept separate because they landed after it.
  { code: 'AU', name: 'Australia', route: 'Australian nursing registration', documented: false,
    note: 'This site has no guide to Australian registration yet, so what the regulator requires is not scored here. Everything else is scored against what the Australian postings in the feed actually ask for.' },
  { code: 'US', name: 'United States', route: 'state board of nursing licence', documented: false,
    note: 'This site has no guide to US licensure yet, so what a state board requires is not scored here. Everything else is scored against what the US postings in the feed actually ask for.' },
];

export type Requirement = {
  id: string;
  label: string;
  severity: 'blocker' | 'gap' | 'minor';
  test: (p: ParsedCV) => boolean;
  missing: (p: ParsedCV) => string[];
  where: string;
  citation: string;
  why: string;
};

export const SA_REQUIREMENTS: Requirement[] = [
  {
    id: 'sa_qualification_line',
    label: 'The nursing qualification, with graduation date and specialisation',
    severity: 'blocker',
    test: (p) => p.education.hasDegree && p.education.hasGraduationDate && p.education.hasSpecialisation,
    missing: (p) => {
      const parts: string[] = [];
      if (!p.education.hasDegree) parts.push('the degree itself, with the awarding university');
      if (!p.education.hasGraduationDate) parts.push('the graduation date');
      if (!p.education.hasSpecialisation) parts.push('the title and specialisation of the degree');
      return parts;
    },
    where: 'Education',
    citation: 'SCFHS classification: the official qualification with date of issue, graduation date, title and specialisation.',
    why: 'This is the line DataFlow verifies first. If the date or the exact degree title is missing, the verification stops before it starts.',
  },
  {
    id: 'sa_academic_record',
    label: 'Clinical training detail from the nursing programme',
    severity: 'gap',
    test: (p) => p.education.hasClinicalTraining,
    missing: () => ['a line on the clinical placements or supervised practice hours in the programme'],
    where: 'Education',
    citation: 'SCFHS classification: the academic record, including a programme description with clinical training detail.',
    why: 'Classification cannot run on the certificate alone. The clinical training detail is what makes the academic record complete.',
  },
  {
    id: 'sa_home_licence',
    label: 'A home-country practice licence',
    severity: 'blocker',
    test: (p) => p.certificates.some((c) => c.id === 'reg_moh_eg') || /\blicen[cs](e|ed|ure)\b/i.test(p.text),
    missing: () => ['a line naming the home-country practice licence. If you hold none yet, say that in one line instead of leaving the section out'],
    where: 'Licences',
    citation: 'SCFHS classification: the home-country licence with a verification letter. DataFlow verifies the licence inside the nursing package.',
    why: 'Without it the file runs as the fresh-graduate, degree-only DataFlow package, which costs more and proves less.',
  },
  {
    id: 'sa_home_licence_details',
    label: 'The licence with its number and dates',
    severity: 'gap',
    test: (p) => p.certificates.some((c) => c.id === 'reg_moh_eg') || (/\blicen[cs]e\s*(no|number|#)/i.test(p.text) && /\b(19|20)\d\d\b/.test(p.text)),
    missing: () => ['the Egyptian practice licence, with issuing body, licence number, issue and expiry dates'],
    where: 'Licences',
    citation: 'SCFHS classification: the home-country licence with a verification letter. DataFlow verifies the licence inside the nursing package.',
    why: 'A licence named without its number and dates cannot be verified, so the verification letter has nothing to match.',
  },
  {
    id: 'sa_experience_year',
    label: 'At least one year of professional experience, shown with dates',
    severity: 'blocker',
    test: (p) => p.experience.months >= 12,
    missing: (p) => [p.experience.months > 0
      ? `the rest of the year, because the CV dates about ${p.experience.months} months and classification for non-Saudis needs twelve`
      : 'a dated experience section, with employer, job title, and month and year for start and end'],
    where: 'Experience',
    citation: 'SCFHS professional classification: at least one year of professional experience for non-Saudis, evidenced by an experience letter.',
    why: 'This is the one hard gate on experience in the Saudi route. The SNLE can be sat before it; classification cannot.',
  },
  {
    id: 'sa_employer_dates',
    label: 'Every employer with month-level dates and a job title',
    severity: 'gap',
    test: (p) => p.experience.employers.length > 0 && p.experience.employers.every((e) => e.hasMonthDates && e.hasTitle),
    missing: (p) => {
      if (!p.experience.employers.length) return ['one entry per employer, each with a job title and month and year dates'];
      const bad = p.experience.employers.filter((e) => !e.hasMonthDates || !e.hasTitle);
      return bad.slice(0, 4).map((e) => `month-level dates and a job title for "${e.heading.slice(0, 60)}"`);
    },
    where: 'Experience',
    citation: 'SCFHS asks for an experience letter and an employment identification letter issued within three months; both are drawn from the CV record.',
    why: 'Year-only dates force the employer to guess, and the letter has to match the CV exactly.',
  },
  {
    id: 'sa_specialty_shown',
    label: 'A named clinical area that matches the role you want',
    severity: 'gap',
    test: (p) => p.experience.clusters.length > 0,
    missing: () => ['the clinical area in the job title or the first line of each role, for example "Staff Nurse, Medical ICU"'],
    where: 'Experience',
    citation: 'SCFHS classifies into a category and a specialty, and the employment letter has to name the specialty.',
    why: 'Four years of "Staff Nurse" with no area gives the classifier nothing to place.',
  },
  {
    id: 'sa_name_consistency',
    label: 'Name written once, in full, the way the passport writes it',
    severity: 'minor',
    test: (p) => Boolean(p.identity.name) && p.identity.nameConsistent,
    missing: () => ['the full name at the top of the CV in the same form as the passport, with no shortened version'],
    where: 'Header',
    citation: 'Prometric admits a candidate only when the scheduling permit and the passport match exactly; DataFlow treats a name mismatch as a discrepancy.',
    why: 'A name mismatch is a documented DataFlow discrepancy, and at the test centre it means no admission.',
  },
  {
    id: 'sa_contact',
    label: 'Email and a phone number in international form',
    severity: 'gap',
    test: (p) => Boolean(p.identity.email) && p.identity.phoneInternational,
    missing: (p) => {
      const out: string[] = [];
      if (!p.identity.email) out.push('a professional email address');
      if (!p.identity.phoneInternational) out.push('the phone number in international form, +20 for an Egyptian number');
      return out;
    },
    where: 'Header',
    citation: 'Practical requirement: a licensing body and an employer outside the country both have to reach the candidate.',
    why: 'A number written 01xxxxxxxxx cannot be dialled from Riyadh.',
  },
];

export const SA_NOTES: string[] = [
  'SCFHS does not list IELTS, TOEFL, OET or STEP as a condition of classification, registration, eligibility or the SNLE. Do not add an English certificate for SCFHS. If an employer asks for one, that is the employer asking.',
  'DataFlow does not require attested or apostilled documents for primary source verification. Embassy legalisation belongs to the visa stage, not to the SCFHS file.',
  'The verification report has to be in the file before classification. It cannot be promised for later.',
  'Registration, the licence itself, needs lawful residence in the Kingdom. It comes after the job offer, not before.',
];
