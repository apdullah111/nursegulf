import { S } from './pathways-sources';
import type { Page } from './pathways';

/**
 * Saudi route. SCFHS owns classification, registration and the exam windows; DataFlow owns the
 * primary source verification; Prometric owns the seat. Each figure below names the body that
 * publishes it and the date it was read.
 */
export const snlePage: Page = {
  id: 'snle',
  planProcedure: { section: 'sequence' },
  kicker: 'Saudi Arabia · SNLE',
  title: 'From the Egyptian licence to a Saudi licence: the SNLE path, step by step',
  lede:
    'Eight steps, three systems, and one document that decides the timeline: the DataFlow verification report. What each body publishes, what it costs, and where people lose a round.',
  checked: '7 December 2026',
  sections: [
    {
      id: 'sequence',
      title: 'The sequence',
      steps: [
        {
          n: '1',
          title: 'Eight steps, in order',
          table: {
            head: ['#', 'Step', 'Who runs it'],
            rows: [
              ['1', 'Mumaris+ account with SCFHS', 'SCFHS'],
              ['2', 'DataFlow primary source verification of the degree, and of the licence if you hold one', 'DataFlow'],
              ['3', 'SCFHS Professional Classification, exam route, landing in the category Nurse Specialist', 'SCFHS'],
              ['4', 'Exam eligibility (scheduling permit)', 'SCFHS'],
              ['5', 'Prometric booking and sitting the SNLE', 'Prometric'],
              ['6', 'Job offer, work visa, iqama', 'Employer'],
              ['7', 'SCFHS Professional Registration, the licence itself, valid two years', 'SCFHS'],
              ['8', 'Renewal every two years with CME hours', 'SCFHS'],
            ],
          },
        },
        {
          n: '2',
          title: 'Two order caveats, both from SCFHS\'s own pages',
          body: [
            'SCFHS lets final-year students and interns sit the SNLE before they hold a classification: a recognised primary degree, or training commenced during the internship year, or a student one year from graduation. It also runs a separate eligibility service for a student in the final academic year or an intern.',
            'But classification itself requires at least one year of professional experience for non-Saudis. So the exam can run ahead of classification, while the classification decision cannot issue until the experience letter and the DataFlow final report are both in the file.',
          ],
          facts: [
            { k: 'Who may sit early', v: 'Final-year students and interns', checked: '7 December 2026', src: [S.scfhsGuide] },
            { k: 'Experience for non-Saudis', v: 'Not below one year', checked: '7 December 2026', src: [S.scfhsClassReq] },
          ],
          gap: 'The official pages support both orders for a fresh graduate with no experience: the exam is open to interns, while classification needs a year. Ask SCFHS inside the Mumaris+ application rather than picking one.',
        },
      ],
    },
    {
      id: 'dataflow',
      title: 'DataFlow: the primary source verification',
      steps: [
        {
          n: '3',
          title: 'What it verifies, and what you send',
          body: [
            'DataFlow approaches the issuing authorities directly to confirm a document is authentic, and confirms that the issuing authority is accredited. For the SCFHS nursing package the scope is fixed: one educational qualification, one professional licence, and the CrossCheck database.',
            'You submit a passport (mandatory), your degree, and your health licence certificate. A fresh graduate with no licence uses the degree-only package. If you have no licence from your last country of work, DataFlow wants an endorsement letter saying so, plus your experience certificate. A name-change certificate is needed if your name differs from your passport.',
          ],
          facts: [
            { k: 'Scope, SCFHS nursing package', v: 'One qualification, one licence, CrossCheck', checked: '7 December 2026', src: [S.dataflowKit] },
            { k: 'Letter of authorization', v: 'Digitally signed is mandatory; some authorities require a manual signature', checked: '7 December 2026', src: [S.dataflowFaq] },
            { k: 'Where to apply', v: 'The DataFlow application portal', checked: '7 December 2026', src: [S.dataflowPortal] },
          ],
          say: 'I am applying for the SCFHS nursing package: one qualification and one licence, with the CrossCheck.',
        },
        {
          n: '4',
          title: 'What it costs',
          table: {
            head: ['Item', 'Fee (SAR)'],
            rows: [
              ['Nurse, new licence: degree, licence and CrossCheck', '500'],
              ['Fresh graduate, new licence: degree only and CrossCheck', '600'],
              ['Renewal, nurse', '350'],
              ['Additional document', '300'],
              ['Express processing (average 14 working days)', '500'],
              ['Express plus application assistance', '650'],
              ['Application assistance only', '150'],
              ['SMS status updates', '9.75'],
              ['Report transfer to SCFHS', '200'],
            ],
          },
          facts: [{ k: 'Fee source', v: 'DataFlow\'s SCFHS customer reference kit', checked: '7 December 2026', src: [S.dataflowKit] }],
        },
        {
          n: '5',
          title: 'How long it takes',
          facts: [
            { k: 'Standard', v: 'Average 25 working days from the day all documents are in', checked: '7 December 2026', src: [S.dataflowKit] },
            { k: 'General FAQ', v: 'Usually 15 to 25 working days from payment and a complete set of documents', checked: '7 December 2026', src: [S.dataflowFaq] },
            { k: 'Express upgrade', v: 'Average 14 working days, at SAR 500 extra', checked: '7 December 2026', src: [S.dataflowKit] },
          ],
        },
        {
          n: '6',
          title: 'How it fails, and what that costs',
          list: [
            { t: 'Discrepancy', d: 'The issuing authority says it did not issue the document, or that it was tampered with; or the authority is not accredited.' },
            { t: 'Unable to verify', d: 'The authority will not disclose or will not cooperate, or could not be reached.' },
            { t: 'Unable to verify from your side', d: 'You did not supply what the authority asked for. No free appeal, and the extra document costs the SAR 300 add-on.' },
            { t: 'Documents added late', d: 'Extra fees and a delayed final report.' },
            { t: 'Bad scans', d: 'Blurred, cropped or incomplete scans delay the case.' },
            { t: 'Name mismatch', d: 'Documents against passport, with no name-change certificate.' },
            { t: 'Refunds', d: 'Only if requested within 48 hours of payment.' },
          ],
          facts: [
            { k: 'One free appeal', v: 'Per report, within 180 days of a discrepancy or unable-to-verify report', checked: '7 December 2026', src: [S.dataflowAppeal] },
            { k: 'Report authenticity', v: 'Every genuine report carries a Qryptal QR code that an employer can scan', checked: '7 December 2026', src: [S.dataflowCheck] },
          ],
          body: [
            'Order note from DataFlow itself: review your classification on Mumaris+ first, then submit the documents the classification requires.',
          ],
        },
      ],
    },
    {
      id: 'classification',
      title: 'Mumaris+ and the professional classification',
      steps: [
        {
          n: '7',
          title: 'Classification first, registration later',
          body: [
            'Classification is the first step: it lets you apply for registration, and it can be applied for from outside Saudi Arabia. Registration is the licence itself, it requires lawful residence in the Kingdom, and it is valid for two years.',
            'Applications go through Mumaris+ only. The portal would not load from this environment on 7 December 2026, so the flow described here comes from SCFHS\'s published service guides, not from the live screens.',
          ],
          facts: [
            { k: 'Category for a BSN graduate', v: 'Nurse Specialist', checked: '7 December 2026', src: [S.scfhsScope] },
            { k: 'Portal', v: 'Mumaris+, with iOS and Android apps', checked: '7 December 2026', src: [S.mumaris, S.scfhsRegGuide] },
          ],
        },
        {
          n: '8',
          title: 'What the file has to contain',
          list: [
            { t: 'Official qualification', d: 'Date of issue, graduation date, title and specialisation, plus all prior qualifications.' },
            { t: 'Verification result', d: 'From the SCFHS-approved verification company, for qualifications issued outside the Kingdom.' },
            { t: 'Academic record', d: 'Including programme description with clinical training detail.' },
            { t: 'Home-country licence', d: 'With a verification letter; where no registering body exists, an official Ministry of Health letter.' },
            { t: 'Experience letter', d: 'Not below one year for non-Saudis.' },
            { t: 'Employment identification letter', d: 'Issued within three months, where employed.' },
            { t: 'Medical report', d: 'Only for applicants over 65.' },
            { t: 'Passport', d: 'For non-Saudis.' },
          ],
          facts: [
            { k: 'Fee, Nursing Specialist on the exam route', v: 'SAR 1,100, being SAR 900 service plus SAR 200 administrative', checked: '7 December 2026', src: [S.scfhsFees], note: 'The schedule SCFHS still publishes is dated 2022. Treat it as the published figure, not a promise.' },
            { k: 'Qualification study, if your degree is not in the Mumaris+ list', v: 'SAR 300, and it must come first', checked: '7 December 2026', src: [S.scfhsFees] },
          ],
        },
        {
          n: '9',
          title: 'The hard blocks SCFHS states as rules',
          list: [
            { t: 'Academic record only', d: 'Classification cannot be executed with the academic record alone.' },
            { t: 'The verification report cannot be promised later', d: 'The final report must be attached, not attached afterwards.' },
            { t: 'Degree not listed', d: 'A Qualification Study application must come first, at SAR 300.' },
            { t: 'Incomplete file', d: 'Returned to you with 20 working days to complete it.' },
            { t: 'Negative verification', d: 'Refusal.' },
            { t: 'Failed professional evaluation', d: 'Refusal, with four evaluation attempts a year.' },
          ],
          facts: [
            { k: 'Published service times', v: 'Direct decision 7 working days; practical evaluation 35 working days; electronic written exam 30 working days', checked: '7 December 2026', src: [S.scfhsMumaris] },
            { k: 'Registration service guide', v: 'Direct decision 7 business days; practical assessment 45; written exam 30; national licensing exam 60', checked: '7 December 2026', src: [S.scfhsRegGuide] },
          ],
        },
      ],
    },
    {
      id: 'attestation',
      title: 'Attestation: the step most guides get wrong',
      steps: [
        {
          n: '10',
          title: 'DataFlow does not want attested documents',
          body: [
            'DataFlow states plainly that it does not require document attestation or apostilling for primary source verification, and does not require translated or physical copies. SCFHS\'s classification requirements ask for the verification company\'s result, not embassy stamps.',
            'So the "attestation" that matters for the SCFHS file is the DataFlow report. Foreign ministry and embassy legalisation is a different track, tied to the work visa and the employer\'s onboarding.',
          ],
          facts: [
            { k: 'Attestation and DataFlow', v: 'Not required for PSV', checked: '7 December 2026', src: [S.dataflowFaq] },
            { k: 'What SCFHS asks for', v: 'The verification result for the qualification, issued by the Commission\'s accredited verification company, and the same verification of the professional registration certificate', checked: '7 December 2026', src: [S.scfhsClassReqAr, S.scfhsClassReq] },
          ],
          gap: 'No SCFHS page I read makes embassy attestation a condition of classification or registration. That is an absence of a requirement, not a published exemption: if your employer or the visa stage asks for legalised paper, that is where it belongs.',
        },
        {
          n: '11',
          title: 'Where the legalisation track actually lives',
          list: [
            { t: 'Saudi Ministry of Foreign Affairs', d: 'Runs a document ratification service covering verification of educational documents, requested through its portal with payment via Sadad. The self-service form opens with a notice that the identity number must be diplomatic, administrative, consular or UN, so the individual route is not that screen.' },
            { t: 'Saudi embassy in Cairo', d: 'Lists Absher, Najiz, digital services, Saudi visa and Saudi real estate. It publishes no document-attestation page.' },
            { t: 'Egyptian Ministry of Foreign Affairs', d: 'Sets the Egyptian-side order: Egyptian documents certified by the Egyptian foreign ministry; experience letters first certified by the labour counsellor; foreign academic certificates through the educational or cultural office first, where one exists.' },
            { t: 'QVP', d: 'Saudi Arabia\'s Qualification Verification Program, which checks an expatriate worker\'s qualifications and experience against the labour market requirements. It is a visa-stage system, not part of the SCFHS file.' },
          ],
          facts: [
            { k: 'Saudi ratification service', v: 'Exists, covers educational documents', checked: '7 December 2026', src: [S.saudiMofa] },
            { k: 'Egyptian side order', v: 'As listed above', checked: '7 December 2026', src: [S.egyptMfaConsular] },
            { k: 'QVP', v: 'Qualification Verification Program, Qiwa', checked: '7 December 2026', src: [S.qvp] },
          ],
          gap: 'Whether QVP applies to nurses going from Egypt to Saudi Arabia is not verified on an official page. The programme is official; the nurse-and-Egypt scope is not confirmed here.',
        },
      ],
    },
    {
      id: 'exam',
      title: 'Prometric and the SNLE itself',
      steps: [
        {
          n: '12',
          title: 'Eligibility first, then the seat',
          body: [
            'You cannot book until SCFHS issues an eligibility number and a scheduling permit with an eligibility period. Scheduling is not open more than three months ahead. The eligibility service costs SAR 120 and SCFHS publishes five business days for it.',
          ],
          facts: [
            { k: 'Eligibility fee', v: 'SAR 120, five business days', checked: '7 December 2026', src: [S.scfhsEligibility] },
            { k: 'Eligibility window', v: 'Three months from issue, and you may take the same exam twice inside it', checked: '7 December 2026', src: [S.prometricFaq] },
            { k: 'Where you can sit', v: 'Any SCFHS-approved Prometric centre, locally or internationally, as locations appear when scheduling', checked: '7 December 2026', src: [S.scfhsGuide] },
          ],
          gap: 'Prometric does not publish an SNLE seat fee, only that it varies by country and is paid by card. And no static official list names an SCFHS centre in Egypt: the locator is interactive, so the centre appears at booking, not before.',
        },
        {
          n: '13',
          title: 'Booking, moving and losing a seat',
          list: [
            { t: 'Book online', d: 'At least two working days before the date you want, or by phone through the regional contact centre.' },
            { t: 'ID', d: 'Register with the passport or government ID number and country of issue, and bring that same document on the day. Testing outside your country of citizenship requires a valid passport.' },
            { t: 'Reschedule or cancel', d: 'Free at 30 or more calendar days before the test; USD 50 at 16 to 30 days; at 15 days or fewer there is no refund and the fee is lost.' },
          ],
          facts: [{ k: 'Booking rules', v: 'Prometric SCFHS FAQ', checked: '7 December 2026', src: [S.prometricFaq] }],
        },
        {
          n: '14',
          title: 'Exam day, format and the pass mark',
          facts: [
            { k: 'Format', v: '200 multiple-choice items in two blocks of 100, 120 minutes each, a 30-minute break, up to 10 percent pilot items', checked: '7 December 2026', src: [S.scfhsGuide] },
            { k: 'Pass score', v: '500 on a 200 to 800 scale, set by standard-setting and approved by the Central Assessment Committee', checked: '7 December 2026', src: [S.scfhsGuide] },
            { k: 'Arrival', v: 'Centres open 07:30. More than 30 minutes late, or absent, counts as an attempt unless an accepted documented excuse is presented', checked: '7 December 2026', src: [S.scfhsGuide] },
            { k: 'On the day', v: 'Scheduling permit and passport; names must match exactly. No permit or the wrong ID means no admission and a reschedule fee', checked: '7 December 2026', src: [S.scfhsGuide] },
            { k: 'Results', v: 'Announced 2 to 6 weeks after the test window closes, with a statement of results and a feedback report', checked: '7 December 2026', src: [S.scfhsGuide] },
          ],
          gap: 'How long a pass stays usable for classification is not stated on any official page I read. The three-month figure is the eligibility window, not the result\'s validity.',
        },
        {
          n: '15',
          title: 'Failing, retaking, and the trap inside a window',
          body: [
            'The SNLE guide sets one rule at two stages. Every eligible candidate may take the exam up to four times a year, counted from the first attempt. Once you have a pass, you are eligible for two further attempts to improve the mark for residency selection, and after one calendar year from the second of those, one further attempt a year.',
            'Inside a single testing window you may not sit the same exam twice. If you do, the first result is announced and the second is invalid but still counts as an attempt.',
          ],
          facts: [
            { k: 'Attempts', v: 'Up to four a year from the first attempt; after a pass, two further attempts to improve the mark, then one a year after a calendar year', checked: '7 December 2026', src: [S.scfhsGuide] },
            { k: 'Extra attempt', v: 'A separate SCFHS service once the statutory attempts are used', checked: '7 December 2026', src: [S.scfhsAttempt] },
            { k: 'Windows', v: 'On 7 December 2026 the eleventh 2026 window (1 to 24 December) and the first two 2027 windows were open for registration', checked: '7 December 2026', src: [S.scfhsDates] },
          ],
        },
      ],
    },
    {
      id: 'english',
      title: 'English: what SCFHS actually requires',
      steps: [
        {
          n: '16',
          title: 'No English certificate appears in the requirements',
          body: [
            'I read the classification requirements, the Mumaris FAQ in English and Arabic, the registration and re-registration requirements, the SNLE applicant guide and the executive rules of the classification bylaw. None of them lists IELTS, TOEFL, OET or STEP as a condition of classification, registration, eligibility or the SNLE.',
            'The only language rule published is about documents: an attached certificate must be in Arabic or English only. The exam itself is 200 English-language items with English references.',
          ],
          facts: [{ k: 'Document language rule', v: 'Arabic or English only', checked: '7 December 2026', src: [S.scfhsMumaris] }],
          gap: 'This is an absence of evidence, not a published exemption. Confirm inside your Mumaris+ application before paying for a test. If an employer asks for IELTS, that is the employer\'s requirement, not SCFHS\'s.',
        },
      ],
    },
    {
      id: 'registration',
      title: 'The licence itself, and renewal',
      steps: [
        {
          n: '17',
          title: 'Registration is the licence',
          body: [
            'Registration records your data in the Commission\'s database so you can practise, requires lawful residence in the Kingdom, and is valid for two years. The registration card is issued on approval, and the certificate is printed from Mumaris+ under My Certificates.',
          ],
          facts: [
            { k: 'Fee', v: 'SAR 120 per year, being SAR 70 service plus SAR 50 administrative', checked: '7 December 2026', src: [S.scfhsFees] },
            { k: 'Requirements', v: 'Employment letter issued within the last three months naming specialty, category and start date; valid iqama or national ID; medical report only over 65; fee paid', checked: '7 December 2026', src: [S.scfhsRegReq] },
            { k: 'Service time', v: 'Five business days', checked: '7 December 2026', src: [S.scfhsRegReq] },
          ],
          gap: 'The schedule prices registration for one year while registration runs two years, and no page says whether you pay two years up front.',
        },
        {
          n: '18',
          title: 'Renewal, CME hours and late fees',
          list: [
            { t: 'CME', d: '20 hours for technicians, 40 hours for specialists. Short hours get a one-year renewal, available once.' },
            { t: 'Paperwork', d: 'Employment identification letter within three months, iqama or national ID, verification results for anything not previously submitted, medical report only over 65.' },
            { t: 'When to apply', d: 'SCFHS advises within three months before expiry. The service pulls your data and CPD hours automatically; you review and pay; five business days.' },
            { t: 'Late fees', d: 'SAR 300 for 31 to 90 days late, SAR 600 for 91 to 180 days, SAR 600 beyond 180 days.' },
            { t: 'After a long absence', d: 'A non-Saudi who left on final exit for more than 180 days: if classified but not registered, re-classification; if registered and still valid, re-registration up to three months before expiry.' },
          ],
          facts: [{ k: 'Renewal rules', v: 'As listed above', checked: '7 December 2026', src: [S.scfhsReRegReq, S.scfhsFees, S.scfhsMumaris] }],
        },
      ],
    },
    {
      id: 'money',
      title: 'Fees and durations in one table',
      steps: [
        {
          n: '19',
          title: 'Every published figure, in one place',
          table: {
            head: ['Step', 'Fee (SAR)', 'Published duration'],
            rows: [
              ['Mumaris+ account', 'none published', 'immediate'],
              ['DataFlow PSV, nurse, new licence', '500', 'average 25 working days'],
              ['DataFlow PSV, fresh graduate, degree only', '600', 'average 25 working days'],
              ['DataFlow express upgrade', '+500', 'average 14 working days'],
              ['DataFlow additional document', '300', 'adds time'],
              ['DataFlow report transfer to SCFHS', '200', '5 days if no extra documents'],
              ['SCFHS classification, Nursing Specialist, exam route', '1,100', '7 days direct decision, 30 working days exam route'],
              ['SCFHS qualification study, if the degree is not listed', '300', 'not published'],
              ['SCFHS exam eligibility', '120', '5 business days'],
              ['Prometric seat, SNLE', 'not published, varies by country, card only', 'book two or more working days ahead'],
              ['Prometric reschedule or cancel', 'USD 50 at 16 to 30 days', 'full loss at 15 days or fewer'],
              ['SNLE results', '-', '2 to 6 weeks after the window closes'],
              ['Professional registration', '120 per year', '5 business days'],
              ['Late re-registration', '300, then 600 by band', '-'],
              ['Professional good-standing certificate', '300', 'not published'],
            ],
          },
          facts: [{ k: 'Realistic end to end', v: '3 to 6 months for a well-prepared graduate with a job offer already: DataFlow 3 to 6 weeks, classification 1 to 6 weeks after a complete file, eligibility 1 week, results 2 to 6 weeks, registration 1 week', checked: '7 December 2026', src: [S.dataflowKit, S.scfhsMumaris, S.scfhsGuide], note: 'This is arithmetic on the published service times, not a promise by any body.' }],
        },
      ],
    },
    {
      id: 'stuck',
      title: 'Where people get stuck',
      steps: [
        {
          n: '20',
          title: 'The official rejection reasons, grouped',
          list: [
            { t: 'DataFlow', d: 'Discrepancy or tampering, an unaccredited issuing authority, an authority that will not cooperate, documents you never supplied, late additions, illegible scans, a name mismatch with no certificate.' },
            { t: 'Classification', d: 'Academic record only, the verification report promised instead of attached, a degree missing from the Mumaris+ list, an incomplete file past its 20 working days, a negative verification, a failed evaluation, under one year of experience, a licence with no verification letter, an employment letter older than three months.' },
            { t: 'Registration and renewal', d: 'No lawful residence, an employment letter missing the category or start date, short CME hours, renewal left until after expiry, more than 180 days out of the Kingdom.' },
            { t: 'Exam', d: 'Late or absent, no permit or wrong ID, two sittings in one window, prohibited items or talking about content, expecting the result on the day.' },
          ],
          facts: [
            { k: 'Integrity penalties', v: 'Written warning, cancellation of the result, suspension of six months to three years, permanent disqualification', checked: '7 December 2026', src: [S.scfhsDates] },
            { k: 'Fraud warnings', v: 'Prometric does not sell test preparation, and any site claiming official content is unauthorised', checked: '7 December 2026', src: [S.prometricSchs, S.dataflowCheck] },
          ],
        },
      ],
    },
    {
      id: 'forms',
      title: 'The forms register: what exists, and what does not',
      intro:
        'Checked page by page on 7 December 2026. If a form is not listed here as existing, SCFHS does not publish one, and a site offering a template for it is inventing it.',
      steps: [
        {
          n: '21',
          title: 'Forms you download, print and sign',
          list: [
            { t: 'DataFlow Letter of Authorization', d: 'Bilingual English and Arabic; name, passport or ID number, date, signature. DataFlow warns the signature must match the signature on your submitted documents. Uploaded with the application.' },
            { t: 'SCFHS clinical experience form', d: 'The only SCFHS form with a supervisor signature and an institutional seal. It belongs to the Saudi Board Matching System, not to SNLE eligibility or classification. On this route SCFHS asks for an employer-issued experience letter with no template.' },
            { t: 'Prometric international scheduling form', d: 'Exists, but its own scope line limits it to testing in India, Pakistan, the Philippines, Nepal, Bangladesh and Indonesia. Not for Egypt; book online instead.' },
          ],
          facts: [{ k: 'Register source', v: 'One line per document, with the page that publishes it', checked: '7 December 2026', src: [S.dataflowKit, S.scfhsGuide, S.prometricSchs] }],
        },
        {
          n: '22',
          title: 'What has no downloadable form at all',
          list: [
            { t: 'Employment identification letter', d: 'Content requirements only: issued within three months, from HR or the facility representative, stating specialty, professional category and start date, signed and stamped.' },
            { t: 'Experience letter for non-Saudis', d: 'No template.' },
            { t: 'Home-country licence verification letter, or Ministry of Health letter where no registering body exists', d: 'No template.' },
            { t: 'Academic record, degree certificate, internship completion', d: 'The university\'s own documents. Neither SCFHS nor DataFlow asks the college to stamp anything; both verify with the issuing authority directly.' },
            { t: 'Medical report, over 65 only', d: 'No SCFHS template published.' },
          ],
        },
      ],
    },
    {
      id: 'gaps',
      title: 'What is not confirmed here',
      steps: [
        {
          n: '23',
          title: 'The open list',
          list: [
            { t: 'The Prometric seat fee for Egypt', d: 'Not published; it appears at booking.' },
            { t: 'A named Prometric centre in Egypt for SCFHS exams', d: 'No static official list. Locations appear when you schedule.' },
            { t: 'How long an SNLE pass stays valid for classification', d: 'Not stated officially.' },
            { t: 'Whether the classification fee includes the Prometric seat fee', d: 'They are separate systems and no page says either way.' },
            { t: 'Whether registration is paid one year or two years up front', d: 'The schedule prices one year; registration runs two.' },
            { t: 'The Mumaris+ screens', d: 'The portal is at portal.scfhs.org.sa; the step-by-step flow here comes from SCFHS guides, not from a walk-through of the portal itself.' },
            { t: 'Any English test requirement', d: 'None found; that is an absence of evidence, not an exemption.' },
            { t: 'Whether embassy attestation is required for the SCFHS file', d: 'No official page ties it to the file; the visa stage is the employer\'s and QVP\'s territory.' },
            { t: 'Whether QVP applies to nurses from Egypt', d: 'The programme is official; the nurse-specific scope is not verified.' },
            { t: 'Fee validity', d: 'The SCFHS schedule used is the 2022 file it still publishes.' },
            { t: 'Classification or eligibility first for a fresh graduate', d: 'Official pages support both; ask SCFHS inside the application.' },
          ],
        },
      ],
    },
  ],
  sources: [
    S.scfhsGuide, S.scfhsMumaris, S.scfhsRegGuide, S.scfhsClassReq, S.scfhsRegReq, S.scfhsReRegReq,
    S.scfhsFees, S.scfhsEligibility, S.scfhsDates, S.scfhsScope, S.scfhsAttempt, S.scfhsProcedural,
    S.dataflowKit, S.dataflowFaq, S.dataflowAppeal, S.dataflowPortal, S.dataflowCheck,
    S.prometricFaq, S.prometricSchs, S.prometricPolicy, S.prometricMinQual,
    S.saudiMofa, S.saudiEmbassyCairo, S.egyptMfaConsular, S.qvp, S.mumaris,
  ],
};
