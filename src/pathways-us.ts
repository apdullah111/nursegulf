import { S } from './pathways-sources';
import type { Page } from './pathways';

/**
 * US route. The state board owns the licence, TruMerit (the former CGFNS) owns the credential
 * evaluation and VisaScreen, NCSBN and Pearson VUE own the exam, USCIS and the State Department
 * own the visa. Nothing here is written for someone who has not qualified.
 */
export const usPage: Page = {
  id: 'nclex',
  /* The U.S. order is the order of seven of its sections: state board, TruMerit, English, the
     NCLEX itself, VisaScreen, immigration, the licence. Listed rather than derived, because the
     page also holds sections that are not steps. One step per section is the granularity that
     fits in a head; one per line inside them would be forty steps and the reference document
     again. */
  planProcedure: { sections: ['board', 'trumerit', 'english', 'nclex', 'visascreen', 'immigration', 'licence'] },
  kicker: 'United States · NCLEX-RN',
  title: 'The U.S. licence, from the state board to the visa: what actually gates you',
  lede:
    'There is no federal nursing licence, no NCLEX centre in Egypt, and one number decides whether you can apply at all: a Social Security Number. The licence itself is finishable in 9 to 18 months. The immigrant visa at the end is a queue of years, and it is on this page before the fees rather than after them.',
  checked: '8 December 2026',
  sections: [
    {
      id: 'board',
      title: 'The state board comes first',
      steps: [
        {
          n: '1',
          title: 'A U.S. nursing licence is issued by a state',
          body: [
            'The board you pick decides four things: whether you may register for the NCLEX without a U.S. Social Security Number, which English test and score it accepts, which credentials evaluation it accepts, and what its application costs.',
            'Changing boards later costs USD 50 with Pearson VUE and can waste an evaluation report you already paid for. So the board is the first decision, not the last.',
          ],
          facts: [{ k: 'Change of board', v: 'USD 50, and the evaluation may be wasted', checked: '7 December 2026', src: [S.nclexFees] }],
        },
        {
          n: '2',
          title: 'The SSN question has three separate stages',
          body: ['People lose months here because they read one stage and assume it covers all three.'],
          list: [
            { t: 'Registering for the NCLEX with Pearson VUE', d: 'NCSBN does not list an SSN among what Pearson VUE needs: a program code, an email address and a payment card.' },
            { t: 'The board\'s licensure application', d: 'This is where boards differ, and where an applicant with no SSN is stopped.' },
            { t: 'Issuing the licence', d: 'Several boards let you apply and test, then refuse to print a licence until an SSN exists. You can pass the NCLEX and still not be licensed.' },
          ],
          facts: [
            { k: 'NCLEX registration needs', v: 'Program code, email, card', checked: '7 December 2026', src: [S.nclexReg] },
            { k: 'Compact licence', v: 'Always requires a valid U.S. SSN, so it is out of reach at the start', checked: '7 December 2026', src: [S.nclexBulletin] },
            {
              k: 'Jurisdictions that will only accept a U.S. SSN on the licensure application',
              v: 'Alabama, Arkansas, California, Connecticut, Florida, Guam, Hawaii, Idaho, Illinois, Indiana, Kansas, Kentucky, Louisiana, Maine, Massachusetts, Michigan, Minnesota, Mississippi, New Hampshire, North Carolina, North Dakota, Oklahoma, Oregon, Rhode Island, Utah, Vermont, West Virginia, Wyoming',
              checked: '7 December 2026',
              src: [S.ncsbnIenManual],
              note: 'NCSBN\'s own manual for internationally educated nurses prints this list in one place, and it also records what boards have done about it: some accept an ITIN, some issue a letter to take to the Social Security office, some ask for an affidavit or a request for exception, and New York assigns a random nine-digit number instead. Several boards on that list describe applying without an SSN on their own pages, Florida and North Carolina among the ones checked above, so read this list as the reason to open the board\'s page before paying anything, not as the board\'s final answer.',
            },
          ],
        },
        {
          n: '3',
          title: 'Boards verified open to an applicant with no SSN',
          table: {
            head: ['Board', 'SSN rule', 'English exam'],
            rows: [
              ['New York (NYSED)', 'Not required to qualify. If you have one, disclose it.', 'None listed on the foreign-graduate pathway'],
              ['Florida', 'Not required to apply or test. Required before a licence is issued.', 'Yes, if instruction and textbooks were not in English'],
              ['North Carolina', 'Required before a licence is issued; you may test while an SSN application is pending', 'Yes'],
              ['Michigan', 'Required at application, with a published SSN affidavit route', 'Working knowledge; exempt where the programme was taught in English'],
              ['Illinois', 'SSN or ITIN recorded; with neither, the board\'s affidavit and the number within 10 days of getting one', 'Yes, where English is not the first language'],
              ['Ohio', 'Required by state and federal law on the application', 'TOEFL iBT 84 as printed on a 2021 form: old scale, treat as stale'],
              ['Georgia', 'SSN appears on the checklist', 'TOEFL where required'],
              ['Virginia', 'Not addressed; the board says contact it before filing if you have no SSN', 'Yes, and it republishes the federal table'],
              ['Texas', 'Not required to apply or test; the board publishes a fingerprint route for applicants with no SSN', 'Yes, if the programme was not conducted in English'],
            ],
          },
          list: [
            { t: 'New York', d: 'USD 143. Evaluation: TruMerit CVS-NY at USD 425, or Form 2F plus transcript and Form 3F.' },
            { t: 'Florida', d: 'USD 110. Evaluation: TruMerit, Josef Silny, IEE, ERES, SpanTran or Ashland, sent by the agency.' },
            { t: 'North Carolina', d: 'USD 113. Evaluation: CES Professional Report, TruMerit Certificate or VisaScreen.' },
            { t: 'Michigan', d: 'USD 212.90. Evaluation: CES Professional, TruMerit Certificate or Josef Silny.' },
            { t: 'Illinois', d: 'Exam fee on the board\'s reference sheet. Evaluation: TruMerit.' },
            { t: 'Ohio', d: 'USD 75 plus a transaction fee. Evaluation: CES Professional Report, sent by TruMerit to the board.' },
            { t: 'Georgia', d: 'USD 40. Evaluation: TruMerit.' },
            { t: 'Virginia', d: 'Fee not verified. Evaluation: a board-approved independent review.' },
            { t: 'Texas', d: 'Fee not verified. Evaluation: a CES Full Education Professional report dated within one year, plus a verification of licensure from every country where you are licensed. The jurisprudence exam comes before the authorisation to test.' },
          ],
          facts: [{ k: 'Read from', v: 'Each board\'s own page, on 7 and 8 December 2026', src: [S.nysedFaq, S.nysedPath5, S.flEdu, S.ncbon, S.miGuide, S.ilAffidavit, S.ohSample, S.gaGuide, S.vaIntl, S.txExam, S.txNoSsn] }],
        },
        {
          n: '4',
          title: 'Boards verified closed to an applicant with no SSN',
          table: {
            head: ['Board', 'What the board\'s own page says'],
            rows: [
              ['California', 'A valid SSN or ITIN is required to apply; without either the online application will not proceed'],
              ['Arkansas', 'A valid United States social security number is required for individuals applying for licensure'],
              ['North Dakota', 'A U.S. SSN is required for initial licensure by examination; an ITIN or Canadian SIN does not substitute'],
              ['Maryland', 'SSN disclosure is mandatory; an application without the number is returned unprocessed'],
            ],
          },
          body: [
            'California deserves its own line because it is where most people look first. The international graduate fee is USD 750, the highest here, and the SSN or ITIN gate sits in front of it. An ITIN is obtainable from the IRS without work authorisation, so California is not absolutely closed, but it is closed to someone holding neither number.',
          ],
          facts: [{ k: 'Sources', v: 'Each board\'s page, read 7 December 2026', src: [S.caInstructions, S.caFees, S.arIntl, S.ndIntl, S.mdIntl] }],
        },
        {
          n: '5',
          title: 'Choosing, if you have the choice',
          list: [
            { t: 'New York', d: 'The cheapest and cleanest door with no SSN and no English test: USD 143, and TruMerit\'s New York service at USD 425 replaces the general evaluation. Not a compact state, so the licence is good in New York only.' },
            { t: 'Florida and North Carolina', d: 'The practical choices if the plan is a high-volume hospital system in the South. Both require an English test and both withhold the licence until an SSN exists.' },
            { t: 'Texas', d: 'Open to an applicant with no SSN, and the only board here that publishes the fingerprint workaround in full: service code 11G64G, prints on an FBI FD-258 card taken by a law enforcement agency, USD 10 plus USD 29.75. Strictest on documents: the jurisprudence exam before the authorisation to test, a CES report dated within one year, and a first-time international applicant must be within four years of graduation.' },
            { t: 'Anywhere else', d: 'Do not pick a state you do not intend to work in. Endorsement to a second state is another application and another fee.' },
          ],
        },
      ],
    },
    {
      id: 'trumerit',
      title: 'TruMerit, the body formerly called CGFNS',
      steps: [
        {
          n: '6',
          title: 'CGFNS is now TruMerit, and there are four products',
          body: [
            'cgfns.org still resolves, but the live service pages, fees and forms are on trumerit.org. Every older guide that says CGFNS now means TruMerit. The four products are not interchangeable, and applicants routinely buy the wrong one.',
          ],
          table: {
            head: ['Product', 'What it is for', 'Fee (USD)'],
            rows: [
              ['CES Professional Report', 'The standard report a state board uses for licensure. Compares your education to U.S. standards and validates every licence, registration and diploma.', '485'],
              ['CES Academic Report', 'For further study at a U.S. university. Not for licensure.', '485'],
              ['CVS for New York State', 'The New York-only verification, accepted by NYSED', '425'],
              ['VisaScreen', 'The federal visa certificate. Not a licence, and not a substitute for an evaluation.', '740'],
            ],
          },
          facts: [{ k: 'Fees', v: 'TruMerit fee schedule, read 7 December 2026', src: [S.trumeritFee] }],
        },
        {
          n: '7',
          title: 'What the CES Professional verifies',
          list: [
            { t: 'Secondary school completion', d: 'Diploma or external exam certificate.' },
            { t: 'Every licence, registration and university diploma', d: 'In any country, held now or before, validated by the issuing authority itself.' },
            { t: 'A complete academic record', d: 'Sent directly by each nursing school.' },
            { t: 'Comparability', d: 'A statement of how your nursing education compares with U.S. nursing standards.' },
            { t: 'English', d: 'Where the state requires it, an English Language Proficiency Report attached to the report.' },
          ],
          facts: [{ k: 'Source', v: 'TruMerit CES Professional Report page', checked: '7 December 2026', src: [S.trumeritCes] }],
        },
        {
          n: '8',
          title: 'What you actually send, and who sends it',
          list: [
            { t: 'Secondary school document', d: 'Copy of the diploma or external exam certificate, in English. You may translate this one yourself with a certified statement of accuracy; TruMerit translates for a fee if you cannot.' },
            { t: 'Transcript, sent by the university', d: 'In English, directly to TruMerit. Not by you. The institution does the translation.' },
            { t: 'Transcript Validation Form', d: 'Downloaded inside your own TruMerit account after you order, signed by you on page one, completed by the university, returned with the transcript. It is behind a login and cannot be downloaded publicly.' },
            { t: 'Licence validation, sent by the licensing authority', d: 'Directly to TruMerit, with the authority\'s signature dated within the last three years, and nine months for some boards.' },
            { t: 'English scores, sent by the test agency', d: 'Only where the state requires the proficiency report.' },
          ],
          facts: [{ k: 'Submission rules', v: 'TruMerit document FAQ', checked: '7 December 2026', src: [S.trumeritDocs, S.trumeritRequired] }],
        },
        {
          n: '9',
          title: 'The fee detail, and how long it takes',
          facts: [
            { k: 'What USD 485 includes', v: 'One report recipient, two academic credentials and two licences', checked: '7 December 2026', src: [S.trumeritCes] },
            { k: 'Extra recipient', v: 'USD 175 each', checked: '7 December 2026', src: [S.trumeritCes] },
            { k: 'Extra credential', v: 'USD 125 each', checked: '7 December 2026', src: [S.trumeritCes] },
            { k: 'English report attached to a CES', v: 'USD 125', checked: '7 December 2026', src: [S.trumeritFee] },
            { k: 'Expedited review', v: 'USD 425 on top, and it does not promise a ten-day report', checked: '7 December 2026', src: [S.trumeritFee] },
            { k: 'Application lifetime', v: '12 months; reprocessing an expired application costs USD 225, once only', checked: '7 December 2026', src: [S.trumeritFee] },
            { k: 'Second report after the first', v: 'USD 295', checked: '7 December 2026', src: [S.trumeritFee] },
            { k: 'Published speed', v: '70 percent of CES reports within 7 business days of full primary-source documentation', checked: '7 December 2026', src: [S.trumeritCes] },
          ],
          body: [
            'The real duration is set by Egypt, not by TruMerit: the university transcript and the licensing authority\'s validation are the slowest items and neither is under your control.',
          ],
        },
        {
          n: '10',
          title: 'The six reasons people stall here',
          list: [
            { t: 'Sending your own documents', d: 'A transcript in an envelope from you is not a primary-source document, however official it looks. It is rejected.' },
            { t: 'A notarised copy instead of a validation', d: 'Notarisation proves a copy is a copy. TruMerit needs the authority to confirm the licence is real, current and unencumbered.' },
            { t: 'A stale signature', d: 'A validation signed more than three years ago fails, nine months for some boards.' },
            { t: 'The wrong translator', d: 'For transcripts the institution translates, not a translation office.' },
            { t: 'The wrong report', d: 'A CES Academic Report will not be accepted for licensure.' },
            { t: 'Letting it expire', d: 'Twelve months pass quickly when a university is slow, and the USD 225 reprocess is once only.' },
          ],
        },
      ],
    },
    {
      id: 'english',
      title: 'English: two requirements, not one',
      steps: [
        {
          n: '11',
          title: 'The board\'s requirement and the federal requirement are different',
          body: [
            'The state board sets its own test list and scores for the licence, and New York lists none. The federal government sets a separate requirement for the visa, delivered through VisaScreen and applied by TruMerit. Meeting one does not meet the other.',
          ],
          list: [
            { t: 'Accepted for the CES English report', d: 'Cambridge B2 First, C1 Advanced, C2 Proficiency; IELTS; MET; OET; Pearson PTE Academic; TOEFL iBT; TOEIC.' },
            { t: 'Validity', d: 'Scores must be less than two years old and sent to TruMerit directly from the testing agency.' },
            { t: 'At-home tests', d: 'Not accepted. TruMerit states this explicitly. Book a test centre.' },
            { t: 'Who sets the score', d: 'TruMerit does not: the state board does.' },
            { t: 'VisaScreen difference', d: 'TOEIC is no longer accepted for VisaScreen for exams taken on or after 12 May 2026.' },
          ],
          facts: [{ k: 'Accepted tests', v: 'As listed above', checked: '7 December 2026', src: [S.trumeritCes, S.hrsa] }],
        },
        {
          n: '12',
          title: 'The federal scores, effective 12 May 2026',
          table: {
            head: ['Test', 'Overall', 'Speaking', 'Reading, listening, writing'],
            rows: [
              ['Cambridge B2 First / C1 / C2', '169', '194', '—'],
              ['TOEFL iBT', '4.5', '4.5', '3.5 each'],
              ['IELTS Academic', '6.5', '7', '—'],
              ['MET', '58', '59', '—'],
              ['OET', '—', '360 speaking, 340 reading, 350 writing, 320 listening', '—'],
              ['Pearson PTE Academic', '55', '76', '62 each'],
            ],
          },
          facts: [{ k: 'Source', v: 'HRSA, foreign healthcare worker requirements', checked: '7 December 2026', src: [S.hrsa] }],
        },
        {
          n: '13',
          title: 'Board-level scores, as printed',
          list: [
            { t: 'Florida', d: 'IELTS 6.5 overall with 7.0 speaking; OET 300; TOEFL 76 before 21 January 2026, then 4.5 overall with 4.5 speaking; MET 55/55; PTE 55.' },
            { t: 'North Carolina', d: 'TOEFL overall 4.5, or IELTS Academic 6.5 with 6.0 in every module; expires two years after the test date.' },
            { t: 'Virginia', d: 'Republishes the federal table exactly.' },
            { t: 'Ohio', d: 'TOEFL iBT 84 on a 2021 form, which is the old 0 to 120 scale.' },
            { t: 'Maryland', d: 'TOEFL 26 speaking, or IELTS 7 speaking with 6 elsewhere and 6.5 overall, on a page last updated 31 January 2018.' },
          ],
          facts: [{ k: 'Sources', v: 'Each board page, read 7 December 2026', src: [S.flEdu, S.ncbon, S.vaIntl, S.ohSample, S.mdEnglish] }],
        },
        {
          n: '14',
          title: 'What the tests cost in Egypt',
          list: [
            { t: 'IELTS, through the British Council in Egypt', d: 'EGP 10,200 for IELTS on computer, Academic or General Training. IELTS for UK Visas and Immigration is EGP 11,500, and IELTS for UKVI Life Skills EGP 6,900.' },
            { t: 'TOEFL iBT, PTE Academic and OET', d: 'No Egypt price is published on a page that can be read. ETS shows the TOEFL fee only after you pick a testing location, Pearson shows the PTE price only after you pick where you will take it, and the OET fee page did not load. Check all three at booking.' },
          ],
          facts: [{ k: 'The one cost that is published', v: 'EGP 10,200 for IELTS Academic, on computer, in Egypt', checked: '8 December 2026', src: [S.bcIelts] }],
          gap: 'This page prints no TOEFL, PTE or OET fee for Egypt, because none of the three is published outside a booking flow. Budget from the IELTS figure and take the rest at booking.',
        },
        {
          n: '15',
          title: 'The four traps',
          list: [
            { t: 'The scale changed', d: 'TOEFL changed its scoring in January 2026. Boards still printing 84 or 76 are quoting the old scale, while the federal figure is now 4.5. Comparing a new score to an old threshold is how people book the wrong exam.' },
            { t: 'Two-year validity, checked at two moments', d: 'A score can be valid when the CES issues and expired by the time VisaScreen is filed. Take the test when the timeline is clear, not first.' },
            { t: 'The at-home test does not count', d: 'Book a centre.' },
            { t: 'No board requirement is not no requirement', d: 'New York asks for no English exam, and VisaScreen still needs a federal score.' },
          ],
        },
      ],
    },
    {
      id: 'nclex',
      title: 'The NCLEX: registration, the fee rise, and the seat',
      steps: [
        {
          n: '16',
          title: 'The order, and what can overlap',
          list: [
            { t: '1', d: 'Apply to the state board for licensure.' },
            { t: '2', d: 'Meet the board\'s eligibility requirements, including the evaluation and English scores.' },
            { t: '3', d: 'Register for the NCLEX with Pearson VUE and pay.' },
            { t: '4', d: 'Receive the Pearson registration acknowledgment.' },
            { t: '5', d: 'The board marks you eligible in Pearson\'s system.' },
            { t: '6', d: 'Receive the Authorization to Test email.' },
            { t: '7', d: 'Schedule the appointment.' },
          ],
          body: [
            'Steps 1 and 3 can overlap, and most people register with Pearson while the board is still reviewing. The Authorization to Test cannot arrive until the board declares eligibility: in New York the board says plainly that Pearson will not let you test until it has reviewed the application and the credentials.',
          ],
          facts: [{ k: 'Source', v: 'Candidate bulletin, and NYSED pathway 5', checked: '7 December 2026', src: [S.nclexBulletin, S.nysedPath5] }],
        },
        {
          n: '17',
          title: 'The fee, and the date it changes',
          table: {
            head: ['Item', 'Now', 'From 1 February 2027'],
            rows: [
              ['Registration, U.S. licensure', 'USD 200', 'USD 350'],
              ['International scheduling fee', 'USD 150', 'USD 150'],
              ['Total at an international centre', 'USD 350', 'USD 500'],
              ['Change board after registering', 'USD 50', 'USD 50'],
              ['Change exam type, RN to PN or back', 'USD 50', 'USD 50'],
            ],
          },
          body: [
            'Registering before 1 February 2027 saves USD 150. There are no refunds, for any reason: not duplicate registration, not a missed appointment, not cancelling inside 24 business hours.',
          ],
          facts: [{ k: 'Fee rise', v: 'Announced by NCSBN; registrations completed before the date are charged the current fee', checked: '7 December 2026', src: [S.nclexFees, S.nclexFeeChange] }],
        },
        {
          n: '18',
          title: 'The mechanics that decide whether you lose the fee',
          facts: [
            { k: 'Program code', v: 'Required at registration; it is the board\'s code, from a list linked off the registration page', checked: '7 December 2026', src: [S.nclexReg, S.nclexCodes] },
            { k: 'Registration lifetime', v: '365 days waiting for the board to make you eligible; if eligibility never comes, the fee is forfeited', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'Two open registrations', v: 'Not allowed for the same exam', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'Authorization to Test', v: 'Valid for the period the board sets, 90 days on average, and it cannot be extended. Texas publishes 75 days, North Carolina 180; New York and Florida publish no number', checked: '8 December 2026', src: [S.nclexBulletin, S.ncbon, S.txExam] },
            { k: 'If it expires', v: 'You re-register and pay again; there is no extension for any reason', checked: '8 December 2026', src: [S.ncsbnAtt] },
            { k: 'Appointment offer', v: 'Within 30 days for a first-time candidate, 45 days for a repeat candidate', checked: '7 December 2026', src: [S.nclexBulletin] },
          ],
        },
        {
          n: '19',
          title: 'Where the exam can be sat, and why the two lists disagree',
          body: [
            'There is no NCLEX centre in Egypt, and none in Saudi Arabia, the UAE, Qatar, Kuwait, Bahrain or Oman. That is true on both lists.',
            'The January 2026 international centre PDF lists every country and city, and for an Egyptian applicant the useful rows are India (20 centres in 15 cities), Türkiye (Istanbul), Jordan on the NCLEX website\'s own locations page, and the far options in Europe and Africa. The PDF, dated January 2026, does not list Jordan and does list China; the website page does the opposite and carries no date.',
          ],
          facts: [
            { k: 'Centre list', v: 'NCSBN list dated January 2026, checked 7 December 2026', src: [S.ncsbnList] },
            { k: 'Locations page', v: 'Adds Jordan, omits China, undated', checked: '7 December 2026', src: [S.nclexLocations] },
            { k: 'Any centre, any state', v: 'A candidate may test at any Pearson Professional Center regardless of where they apply for licensure', checked: '7 December 2026', src: [S.ncsbnAnyCentre] },
          ],
          gap: 'Where the two lists disagree the booking system is the final word: a centre you cannot select when scheduling does not exist for you, whatever a list says. Check Jordan in the scheduling system before planning around it.',
        },
        {
          n: '20',
          title: 'Why India is the practical choice',
          list: [
            { t: 'Capacity', d: '20 centres in 15 cities, more than any country on the list except Canada and the United Kingdom. More seats means a better chance of an appointment inside the window.' },
            { t: 'The visa is obtained in Cairo', d: 'The Embassy of India in Cairo takes a printed application at the counter in Zamalek. No travel to get the visa, and no e-visa: the Indian portal\'s country list does not include Egypt.' },
            { t: 'One nonstop flight', d: 'Cairo to Delhi on EgyptAir, on the sample date checked.' },
          ],
          facts: [
            { k: 'Visa', v: 'EGP 5,422 for one-year multiple-entry tourist; EGP 10,686 for five years', checked: '7 December 2026, schedule effective 1 April 2026', src: [S.visaFees] },
            { k: 'Not an e-visa', v: 'Egypt is not on the e-visa country list; the Cairo embassy describes a counter application', checked: '7 December 2026', src: [S.indianEvisa, S.visa] },
          ],
          body: [
            'The pathway page on sitting the exam in India carries the whole trip: the two cities, the four centres, the metro, the hotel bands and the exam room. This page only decides that India is where you go.',
          ],
        },
        {
          n: '21',
          title: 'Who can be refused at a centre',
          list: [
            { t: 'Identification', d: 'At an international centre the only acceptable ID is a passport book or card: physical, unexpired, in Roman characters, with a photograph and signature, matching the registration exactly. A mismatch means being turned away and paying again.' },
            { t: 'Sanctions', d: 'Candidates living in a U.S.-sanctioned country cannot test, and a passport from a sanctioned country needs proof of residency elsewhere. Egypt is not comprehensively sanctioned and does not appear among the listed programmes.' },
          ],
          facts: [
            { k: 'ID rules', v: 'NCLEX acceptable identification', checked: '7 December 2026', src: [S.nclexId] },
            { k: 'Sanctions list', v: 'Treasury country information', checked: '7 December 2026', src: [S.ofac] },
          ],
        },
        {
          n: '22',
          title: 'The exam itself',
          facts: [
            { k: 'Length', v: '85 to 150 items, computer-adaptive', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'Time', v: 'Five hours including breaks and the introductory screens', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'Item types', v: 'Next Gen NCLEX case studies, with partial credit on items that have more than one key', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'Results', v: 'Released only by the board, within six weeks; an unofficial quick-result service exists in participating states after two business days', checked: '7 December 2026', src: [S.nclexBulletin] },
          ],
          note: 'The 145-item maximum you will read in older guides is the pre-2023 figure.',
        },
        {
          n: '23',
          title: 'Failing, and rebooking',
          facts: [
            { k: 'Between attempts', v: 'At least 45 test-free days', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'Attempts a year', v: 'Up to eight', checked: '7 December 2026', src: [S.nclexBulletin] },
            { k: 'What you pay again', v: 'The full registration fee plus the international fee; some boards require a fresh board application', checked: '7 December 2026', src: [S.ilRnEx] },
          ],
        },
        {
          n: '24',
          title: 'The traps at this stage',
          list: [
            { t: 'Name mismatch', d: 'Passport, registration and board application must be identical. Egyptian passports carry Arabic and Roman forms: use the Roman form everywhere, consistently.' },
            { t: 'Booking a centre before the authorization arrives', d: 'Not possible, but people buy flights.' },
            { t: 'The authorization expiring while you wait for a seat', d: 'International centres are few and fill up; waiting until the window is nearly over can mean no seat and a new fee.' },
            { t: 'No-show', d: 'The fee and the authorization are both lost.' },
          ],
        },
      ],
    },
    {
      id: 'visascreen',
      title: 'VisaScreen, the federal certificate',
      steps: [
        {
          n: '25',
          title: 'What it is, and what it is not',
          body: [
            'VisaScreen is a federal screening certificate, issued by TruMerit as the ICHP certificate, required by section 343 of the 1996 immigration law for health care workers seeking an occupational visa. It is not a licence and it does not let anyone work. It is what the consulate and the border look at.',
          ],
          list: [
            { t: 'Education', d: 'Comparable to a U.S. graduate in the same profession.' },
            { t: 'Licences', d: 'Every professional licence ever held, valid and unrestricted, validated by the issuing authority.' },
            { t: 'English', d: 'The federal scores in the section above.' },
            { t: 'For RNs only', d: 'Proof of passing the NCLEX-RN, or the TruMerit Nurse Qualifying Exam.' },
            { t: 'Photograph', d: 'Passport-style, JPG, square, under 5 MB, taken within six months.' },
          ],
          facts: [{ k: 'Sources', v: 'TruMerit and USCIS', checked: '7 December 2026', src: [S.trumeritVisa, S.uscisHealth] }],
        },
        {
          n: '26',
          title: 'What it costs and how long it takes',
          table: {
            head: ['Item', 'Fee (USD)'],
            rows: [
              ['Initial application, certificate included', '740'],
              ['Expedited review', '650'],
              ['Renewal', '475'],
              ['Paper certificate', '195'],
              ['Certificate verification letter', '150'],
              ['Reprocess an expired application', '250'],
            ],
          },
          facts: [{ k: 'Published speed', v: '90 percent within 3.5 business days of full documentation; half same-day', checked: '7 December 2026', src: [S.trumeritVisa] }],
        },
        {
          n: '27',
          title: 'Two things people get wrong',
          list: [
            { t: 'Treating it as the last step before flying', d: 'It must be valid at the visa interview and at each admission to the United States. Expiring mid-process means a USD 475 renewal.' },
            { t: 'The 212(r) alternative', d: 'A foreign nurse can instead present a certified statement if they hold a valid unrestricted licence in the state of intended employment, the state verifies foreign licences as authentic, they passed the NCLEX, and they graduated from certain English-language programmes. For an Arabic-language Egyptian graduate that last condition usually fails, so VisaScreen is the route.' },
          ],
        },
      ],
    },
    {
      id: 'immigration',
      title: 'The immigration step',
      steps: [
        {
          n: '28',
          title: 'The categories in play',
          body: ['This is not legal advice, and the employer\'s attorney files the paperwork. What matters for you is knowing which category is being used and what depends on you.'],
          list: [
            { t: 'EB-3', d: 'The standard route for a staff nurse with a bachelor\'s degree. Nurses are on Schedule A, Group I, so the employer files an uncertified ETA-9089 with the I-140 and USCIS adjudicates the labour certification itself.' },
            { t: 'EB-2', d: 'Where the position requires a master\'s degree, or the nurse holds one. Rare for staff nurse roles.' },
            { t: 'H-1B', d: 'Temporary, capped, lottery-based, and a staff nurse role is not automatically a specialty occupation. Employers often will not use it for nurses.' },
            { t: 'TN', d: 'Canadian and Mexican citizens only. Not available on an Egyptian passport.' },
          ],
          facts: [{ k: 'Schedule A', v: 'Group I, no normal labour market test', checked: '7 December 2026', src: [S.uscisEb3, S.uscisPolicyE, S.dolEta] }],
        },
        {
          n: '29',
          title: 'Who does what, and the wait',
          list: [
            { t: 'The employer', d: 'Obtains a prevailing wage determination, files the uncertified ETA-9089 with Form I-140, pays the I-140 fee and any premium processing, and provides the permanent full-time offer and notice of filing.' },
            { t: 'You', d: 'Pass the NCLEX, obtain VisaScreen, complete DS-260 through the National Visa Center, submit civil documents, attend the panel physician examination, and attend the interview at the U.S. Embassy in Cairo.' },
          ],
          facts: [
            { k: 'Where the wait is published', v: 'The monthly Visa Bulletin, by country and category', checked: '7 December 2026', src: [S.visaBulletin, S.travelStateEb] },
          ],
          gap: 'The dates in the next step move every month, and USCIS decides each month whether the filing chart may be used instead of the final action chart. Read the bulletin for the month you are in before planning around a date.',
        },
        {
          n: '30',
          title: 'The queue, which decides the plan',
          table: {
            head: ['Category', 'Final action date', 'Date for filing'],
            rows: [
              ['EB-3, professionals and skilled workers', '15 June 2024', '1 August 2024'],
              ['EB-3, Other Workers', '1 June 2022', '1 July 2022'],
            ],
          },
          body: [
            'Egypt is not listed as a separate country on the bulletin, so an Egyptian applicant falls in the column headed "All Chargeability Areas Except Those Listed". Those are the figures above, on the December 2026 bulletin, read on 8 December 2026.',
            'A visa number can be issued only to an applicant whose priority date, the date the employer petition was accepted, falls before the printed date. In December 2026 the line stood at 15 June 2024, so a petition filed in 2027 joins behind everyone already waiting, and the line moves forward and backward month by month.',
          ],
          facts: [
            { k: 'EB-3 for Egypt, December 2026', v: 'Final action 15 June 2024; filing 1 August 2024', checked: '8 December 2026', src: [S.visaBulletinDec] },
            { k: 'What the licence takes', v: '9 to 18 months, and the visa wait starts after it', checked: '8 December 2026' },
            { k: 'What the visa takes', v: 'Years, on the December 2026 bulletin. It is a queue, not a processing time', checked: '8 December 2026', src: [S.visaBulletinDec] },
          ],
          gap: 'The dates move every month, and USCIS decides each month whether the filing chart may be used instead of the final action chart. Read the bulletin for the month you are in before planning around a date.',
        },
        {
          n: '31',
          title: 'What to start now, and what is years out',
          list: [
            { t: 'Start now: the Egyptian licence and the credential evaluation', d: 'They are what tell you whether a U.S. board will accept your education at all. Where a board wants the CES report dated within one year, order it when the board application is close rather than years ahead.' },
            { t: 'Start now, but time it: the English test', d: 'Scores are valid two years, so take it when the board application is in sight, not first.' },
            { t: 'Finishable: the NCLEX and the licence', d: 'The exam result does not expire, and the queue does not waste it. A licence has to be renewed while you wait, which is a fee and some continuing education, not another application.' },
            { t: 'Years out: the immigrant visa', d: 'Nothing on this path puts a nurse to work in the United States within a year. The licence is 9 to 18 months; the visa is the years after that.' },
          ],
          body: [
            'The Gulf route has no queue. The Saudi pathway on this site is employer-led and begins when a hospital hires you. The United States route ends in a line that is years long whatever your qualifications. A nurse who reads both and still chooses the United States is making a real choice; a nurse who was never told is being misled.',
          ],
        },
      ],
    },
    {
      id: 'licence',
      title: 'The licence at the end, and renewal',
      steps: [
        {
          n: '32',
          title: 'A state licence number and a registration to renew',
          body: [
            'What arrives is a state licence number and a registration, not a federal nursing licence. Anyone can verify it through Nursys, and employers will.',
          ],
          facts: [
            { k: 'New York', v: 'The licence is valid for life unless revoked, but the registration is renewed every three years to practise; six-digit licence number, renewal online with a PIN', checked: '7 December 2026', src: [S.nysedFaq, S.nysedPath5] },
            { k: 'Florida', v: 'Two-year cycle by group with continuing education reported into CEBroker; groups expire 30 April 2027, 30 April 2028 and 31 July 2028; retiring costs USD 55 once, and a null-and-void licence means reapplying from scratch', checked: '7 December 2026', src: [S.flRenew] },
            { k: 'Other states', v: 'Each board sets its own cycle, hours and fee; not verified here', checked: '7 December 2026' },
          ],
          gap: 'The universal trap is that a lapsed registration cannot be renewed cheaply, and in Florida a null-and-void licence cannot be reactivated at all.',
        },
      ],
    },
    {
      id: 'money',
      title: 'Every fee and duration, in one table',
      steps: [
        {
          n: '33',
          title: 'What this path costs, stage by stage',
          table: {
            head: ['Step', 'Cost', 'Realistic duration'],
            rows: [
              ['State board application', 'USD 40 Georgia to USD 750 California; USD 143 New York', '1 to 8 weeks'],
              ['TruMerit CES Professional Report', 'USD 485, plus USD 125 if the board wants the English report, plus USD 175 per extra recipient', '7 business days at TruMerit; 1 to 4 months in practice'],
              ['TruMerit CVS for New York, the alternative', 'USD 425', 'Same shape as the CES'],
              ['English test', 'IELTS in Egypt: EGP 10,200 on computer. TOEFL, PTE and OET are priced at booking', 'Test date plus 3 to 13 days for results'],
              ['NCLEX registration', 'USD 350 today at an international centre, USD 500 from 1 February 2027', 'Authorization averages 90 days after eligibility'],
              ['Retake', 'Another USD 350', 'Earliest 45 test-free days later'],
              ['VisaScreen', 'USD 740', '3.5 business days at TruMerit once documents arrive'],
              ['Immigration', 'Employer pays the I-140: USD 715 paper or USD 665 online, plus a USD 600 asylum programme fee and USD 2,965 under Public Law 119-21 for an EB-3 filing. You pay USD 345 for the immigrant visa, plus the medical examination and travel', 'Years. The EB-3 line for Egypt stood at 15 June 2024 in December 2026'],
              ['Licence issue and renewal', 'State fee, then renewal fees', 'After the NCLEX pass, and after an SSN where the board requires one'],
            ],
          },
          facts: [
            { k: 'Immigration fees', v: 'I-140 USD 715 paper or USD 665 online, plus a USD 600 asylum programme fee and USD 2,965 under Public Law 119-21; immigrant visa USD 345 per person', checked: '8 December 2026', src: [S.uscisG1055, S.dosFees] },
            { k: 'End to end', v: '9 to 18 months to a licence for someone starting from zero, then a visa wait of years', checked: '8 December 2026', src: [S.trumeritFee, S.nclexFees, S.hrsa], note: 'Arithmetic on the published service times, not a promise by any body. The two things that break it: a document rejected by TruMerit, each rejection restarting a round trip to Egypt, and no NCLEX seat before the authorization expires.' }],
        },
      ],
    },
    {
      id: 'stuck',
      title: 'Rejection reasons, grouped by stage',
      steps: [
        {
          n: '34',
          title: 'What actually goes wrong',
          list: [
            { t: 'State board', d: 'Applying to a board that needs an SSN you do not have; choosing a board whose English requirement you cannot meet after paying for the evaluation; a board that does not accept the evaluation you bought; an application left to go stale.' },
            { t: 'TruMerit', d: 'Transcript sent by you; transcript translated by the wrong party; licence validation not sent by the authority or signed too long ago; the wrong secondary school document; the Academic Report instead of the Professional; an application that expired.' },
            { t: 'English', d: 'Below the board threshold or below the federal one; an at-home test; a score over two years old at the moment it is needed; a new score compared with an old-scale threshold.' },
            { t: 'NCLEX', d: 'Name mismatch; no passport or an expired one; no seat before the authorization expires; a no-show; a duplicate registration.' },
            { t: 'VisaScreen', d: 'A licence that is not current or carries a restriction anywhere in the world; education judged not comparable; an English score that expired between the evaluation and the filing; arriving at the consulate without it.' },
            { t: 'Immigration', d: 'A petition filed in a category the job does not support; a priority date that is not current, which is waiting and not rejection; civil documents that do not match the passport; a medical examination that finds an inadmissibility ground.' },
          ],
        },
      ],
    },
    {
      id: 'documents',
      title: 'The Egyptian documents, and who sends each one',
      steps: [
        {
          n: '35',
          title: 'The licence you may not hold yet',
          body: [
            'Since Law 12 of 2022 and its executive regulations of October 2023, practising nursing in Egypt requires passing a qualification exam run by the Egyptian Health Council, separate from the university degree. As the Council publishes it: 100 multiple-choice questions in three hours, taken online with a webcam, and each round contains three sittings of which one must be passed.',
            'To register you need a bachelor\'s degree from an Egyptian university, or a foreign degree recognised as equivalent by the Supreme Council of Universities, and at least six months of the mandatory internship completed. Registration is submitted by the faculty coordinator or the internship unit, with the data approved by the dean, not by the graduate alone.',
            'This matters here because TruMerit validates every licence you hold, and several boards expect a licence in the country where you were educated. A graduate who has not sat the Egyptian exam has no licence to validate, which changes the document set and, for some boards, eligibility.',
          ],
          facts: [{ k: 'Exam and registration rules', v: 'Egyptian Health Council', checked: '7 December 2026', src: [S.ehc] }],
        },
        {
          n: '36',
          title: 'The document list, with who sends it and whether it carries a seal',
          table: {
            head: ['Document', 'Issued by', 'Goes to', 'Seal or signature'],
            rows: [
              ['Bachelor of Nursing certificate', 'The university faculty of nursing', 'Copy with the board application', 'University seal'],
              ['Official transcript, in English', 'University registrar', 'TruMerit, sent by the university', 'Seal, signature, sealed envelope, direct'],
              ['Transcript Validation Form', 'TruMerit, from your account', 'Back to TruMerit with the transcript', 'Your signature plus the university\'s completion'],
              ['Secondary school certificate', 'Ministry of Education or the issuing school', 'TruMerit, with an English translation', 'Seal, plus a certified statement of accuracy'],
              ['Practice licence', 'Ministry of Health and Population, after the Health Council exam', 'Validation sent to TruMerit by the authority', 'Authority signature, dated within three years'],
              ['Syndicate registration', 'Egyptian Nursing Syndicate', 'Same route, as a second registration where held', 'Seal, if used as a licence validation'],
              ['Licence validation form', 'TruMerit, from your account', 'You send it to the authority, which returns it to TruMerit', 'Authority signature and stamp'],
              ['NY Form 2F', 'NYSED, downloaded', 'Mailed by the university to NYSED', 'University seal and signature'],
              ['NY Form 3F', 'NYSED, downloaded', 'Mailed by the licensing authority to NYSED', 'Authority seal and signature'],
              ['Police certificate, birth certificate', 'Ministry of Interior, civil registry', 'National Visa Center and the consulate', 'Seal'],
              ['Medical examination', 'A panel physician appointed by the embassy', 'The consulate', 'Sealed'],
            ],
          },
          facts: [{ k: 'Forms', v: 'NYSED form library and TruMerit required documents', checked: '7 December 2026', src: [S.nysedForms, S.trumeritRequired] }],
        },
        {
          n: '37',
          title: 'The attestation question, split into the two questions it really is',
          body: [
            'One question is what the U.S. Embassy in Cairo offers. The other is what the U.S. nursing route asks for. They are different questions and the answer to the first is not the answer to the second.',
            'What the Embassy offers, in its own terms: notarial services by appointment, for U.S. and foreign citizens alike. It cannot authenticate U.S. documents. What it can do is certify the seals and signatures of officials of the Egyptian Ministry of Foreign Affairs. For an Egyptian document going to the United States it describes a chain in that direction: translated by the issuing ministry, authenticated by the Egyptian Ministry of Foreign Affairs, then brought to the Embassy for authentication. It also says remote online notarisation cannot be used for authenticating the Ministry\'s signatures on Egyptian certificates, and that those must be done at the Embassy in Cairo.',
            'What the U.S. nursing route asks for is a different thing. TruMerit\'s published requirement is primary-source verification: the document comes from the issuing institution, in English, directly. NCSBN\'s own manual for internationally educated nurses, which sets out the licensure steps in order, contains no embassy, ministry or apostille step anywhere in it.',
            'So the honest answer is the one the two pages together give: the Embassy offers a Ministry of Foreign Affairs seal certification that some applicants need for other purposes, and the nursing route does not ask for it. Anyone selling an attestation package for the nursing documents is selling something this route does not ask for. That is worth saying plainly, because the Saudi path has trained everyone here to expect the opposite.',
            'There is one place on this route where a Foreign Ministry authentication is genuinely required, and it is on the Egyptian side rather than the American one. The Ministry of Health licensing portal, for a degree earned outside Egypt, asks for the graduation and internship certificates authenticated by the Foreign Ministry, with the Supreme Council of Universities equivalency and an official translation. That is the Egyptian licence asking, not TruMerit.',
          ],
          facts: [
            { k: 'What TruMerit requires', v: 'Primary-source verification, not attested copies', checked: '7 December 2026', src: [S.trumeritDocs] },
            { k: 'What the Cairo Embassy can and cannot do', v: 'Cannot authenticate U.S. documents; can certify the seals and signatures of Egyptian Ministry of Foreign Affairs officials, by appointment', checked: '7 December 2026', src: [S.usEmbassyNotarials] },
            { k: 'What the licensure steps contain', v: 'No embassy, ministry or apostille step in NCSBN\'s manual for internationally educated nurses', checked: '7 December 2026', src: [S.ncsbnIenManual] },
            { k: 'Where a Foreign Ministry authentication is asked for', v: 'In the Ministry of Health licence list, for a degree earned outside Egypt: graduation and internship certificates authenticated by the Foreign Ministry, plus the Supreme Council of Universities equivalency and a translation', checked: '8 December 2026', src: [S.mohpLicence] },
          ],
        },
        {
          n: '38',
          title: 'What the Egyptian documents actually require',
          body: [
            'Two different things are being asked for, and mixing them up is where the months go. The U.S. side asks for direct verification, not a stamp. TruMerit requires licences, registrations and university diplomas to be sent to it directly by the issuing authority, with that authority signature dated within the last three years. Your job is to get the Egyptian authority to answer TruMerit, not to carry paper to a window.',
            'The Egyptian side publishes its own list, and the Ministry publishes it too. The licensing portal at rlicense.mohp.gov.eg, run by the Ministry of Health central administration for non-governmental therapeutic institutions and licensing, lists what a first licence needs and takes the appointment. What follows is that list in English, item for item and in the Ministry order. The original is on the linked page, checked 8 December 2026, so where a wording matters read it there rather than here.',
          ],
          list: [
            { t: 'Three recent photographs, and for nursing one in the nursing uniform', d: 'The Ministry spells the nursing photograph out as its own item: a photograph in the nursing uniform, not an ordinary portrait.' },
            { t: 'A copy of a valid national identity card' },
            { t: 'The original graduation certificate, with the private-university equivalency where one applies' },
            { t: 'The original internship certificate', d: 'The Ministry exempts pharmacists and veterinarians from this one; nursing is not exempt.' },
            { t: 'A valid criminal record certificate addressed to the Ministry of Health' },
            { t: 'Conscription status for men, original and copy' },
            { t: 'The Health Council exam result' },
            { t: 'The syndicate receipt' },
            { t: 'The birth certificate' },
            { t: 'Second list, from the Nursing Syndicate: registration', d: 'Copy of the qualification with the original for inspection, a criminal record certificate addressed to the Ministry of Health, national identity copy with the original, two recent photographs in uniform, the syndicate fee, Egyptian nationality, and good conduct.' },
            { t: 'Second list, from the Nursing Syndicate: the Ministry licence', d: 'The syndicate fee receipt, the original qualification, the original criminal record certificate addressed to the Ministry, the identity copy with the original, six photographs in uniform, the original birth certificate, and a marriage certificate for married applicants.' },
            { t: 'Where the two lists disagree, carry the larger set', d: 'The syndicate asks for six photographs and a marriage certificate; the Ministry list says three photographs and does not mention a marriage certificate. The Ministry list is what the licensing office works from and the syndicate list is what the syndicate hands out, so take both sets of paper rather than choosing between them.' },
          ],
          facts: [
            { k: 'Direct verification', v: 'Sent to TruMerit by the issuing authority, with the authority signature dated within the last three years', checked: '8 December 2026', src: [S.trumeritCes] },
            { k: 'The Ministry list', v: 'Published on the licensing portal, which also takes the booking', checked: '8 December 2026', src: [S.mohpLicence] },
            { k: 'The second list', v: 'Published by the statutory Nursing Syndicate', checked: '8 December 2026', src: [S.egyptSyndicate] },
            { k: 'Order of the Egyptian steps', v: 'The Health Council exam result, then the syndicate receipt, then the Ministry licence', checked: '8 December 2026', src: [S.mohpLicence, S.egyptSyndicate] },
          ],
          gap: 'The licence fee and the turnaround are published nowhere: not on the Ministry portal, not on the syndicate page. A visit to the licensing office therefore has a cost that cannot be looked up in advance, and this page will not print a number it cannot source.',
        },
      ],
    },
    {
      id: 'forms',
      title: 'The forms register',
      steps: [
        {
          n: '39',
          title: 'What you download, and what is generated inside an account',
          list: [
            { t: 'New York', d: 'RN Applicant Checklist (PDF, reference only); Online Form 1 for licensure, USD 143; Online Form 5 for a limited permit, USD 35; Form 2F, completed and mailed by the university; Form 3F, completed and mailed by the licensing authority; Form 5CS for a limited permit supervisor.' },
            { t: 'Florida', d: 'Nursing Examination Application (PDF, mailed with a cashier\'s check or money order, USD 110); Licensure Information for Applicants Educated Outside the US, which carries the approved evaluators and the English scores.' },
            { t: 'California', d: 'Online RN Initial Exam Application Instructions; fee schedule; Breakdown of International Nursing Educational Program; International Diploma Verification; International License Verification; programme questionnaire. All completed by the school or the authority, not by you.' },
            { t: 'Illinois', d: 'Social Security Number Affidavit, one page, signed: the only thing standing between an applicant with no SSN and an Illinois application; plus the RN examination instruction sheet.' },
            { t: 'TruMerit, behind a login', d: 'The Transcript Validation Form and the licence validation form are generated inside your account after you order. A template can only ever be a practice copy, never a substitute.' },
            { t: 'Federal', d: 'Form I-140 and Form ETA-9089 are the employer\'s to file. DS-260 is completed online in the Consular Electronic Application Center.' },
          ],
          facts: [{ k: 'Sources', v: 'Each board\'s form library, TruMerit, USCIS and the State Department', checked: '7 December 2026', src: [S.nysedForms, S.flApp, S.caFees, S.ilAffidavit, S.trumeritRequired, S.uscisI140, S.dolEta, S.travelStateEb] }],
        },
      ],
    },
    {
      id: 'notices',
      title: 'Notices worth reading before you pay anyone',
      steps: [
        {
          n: '40',
          title: 'The official warnings',
          list: [
            { t: 'The fee rises on 1 February 2027', d: 'Registration goes to USD 350 in the United States and Australia; registrations completed before that date pay the current fee.' },
            { t: 'NCSBN scam alert', d: 'Callers and emails spoof NCSBN numbers, claim to be NCSBN staff or law enforcement, and say a licence is about to be suspended. NCSBN states it will never call asking for personal information.' },
            { t: 'Exam integrity', d: 'NCSBN may cancel or withhold results for a testing irregularity, falsified identification, misconduct, or results it believes invalid, and publishes a route to report suspicious behaviour at a centre.' },
            { t: 'VisaScreen is not a visa and not a licence', d: 'Both USCIS and TruMerit say the certificate is one requirement among several and does not authorise practice.' },
            { t: 'HRSA\'s own caveat', d: 'Holding a certificate that meets the English standard does not establish eligibility to enter the United States or authorise practice.' },
            { t: 'Virginia', d: 'The board states it is currently not accepting requests for approval to provide English language proficiency exams or international credential evaluations.' },
            { t: 'Florida fingerprinting', d: 'House Bill 975 of 2024 requires electronic fingerprinting, and an application cannot be approved until it is done.' },
            { t: 'USCIS anti-scam guidance', d: 'The federal page on notarios, fake agents and fee scams.' },
          ],
          facts: [{ k: 'Sources', v: 'As listed, read 7 December 2026', src: [S.nclexFeeChange, S.ncsbnScam, S.nclexBulletin, S.uscisHealth, S.hrsa, S.vaIntl, S.flRenew, S.uscisScams] }],
        },
      ],
    },
    {
      id: 'gaps',
      title: 'What is not confirmed here, and why',
      steps: [
        {
          n: '41',
          title: 'Every open item, with the kind of gap it is',
          intro:
            'Two kinds of gap are mixed together on this path: something the source does not publish, and something the reader of the source missed. They are labelled separately because they mean different things for how much you should trust the rest.',
          table: {
            head: ['Item', 'Kind of gap', 'Status'],
            rows: [
              ['Test centres outside the U.S.', 'A reading error in the research file', 'Fixed: India, Jordan and Türkiye are all on the lists'],
              ['Texas board SSN rule', 'Closed 8 December 2026', 'The board publishes both the rule and the workaround: no SSN needed to apply or test, and the fingerprint check has a mail route with service code 11G64G, ORI TX923672Z, USD 10 plus USD 29.75'],
              ['Illinois and Maryland SSN rules', 'A reading error', 'Fixed: Illinois publishes an SSN affidavit; Maryland returns applications without a number'],
              ['The other 30-plus boards', 'Coverage gap', '12 boards verified. Do not read this as a 50-state survey'],
              ['English test fees in Egypt', 'Partly closed 8 December 2026', 'IELTS is published at EGP 10,200. TOEFL, PTE and OET show no Egypt price outside a booking flow, so this page prints no number for them'],
              ['Egyptian licence issuance and validation procedure', 'Closed except the fee, 8 December 2026', 'The Ministry licensing portal publishes the document list and the booking flow, and the syndicate publishes a second list. The licence fee and the turnaround are published nowhere, so the cost of the visit cannot be looked up'],
              ['TruMerit per-state requirement mapping', 'Partly a reading error', 'The page exists; its content does not render to a fetch'],
              ['I-140 and immigrant visa fee amounts', 'Closed 8 December 2026', 'USD 345 per person for the immigrant visa; I-140 USD 715 paper or USD 665 online, plus the asylum programme fee and USD 2,965 under Public Law 119-21 for an EB-3 filing'],
              ['Authorization to Test validity per board', 'Closed as a rule, partly published', 'The board sets the window, 90 days on average, and it cannot be extended. Texas publishes 75 days, North Carolina 180; New York and Florida publish no number'],
              ['Renewal cycles beyond New York and Florida', 'Coverage gap', 'Published per board, not compiled'],
              ['Whether the Syndicate or the Ministry of Health is the validating authority TruMerit expects', 'Narrowed 8 December 2026', 'TruMerit asks the issuing authority: the Ministry for the practice licence, the university for the diploma. Whether a syndicate registration counts as a licence validation is not stated'],
              ['The NCLEX program code list', 'A reading error', 'Fixed: it is a PDF updated November 2026, linked from the registration page'],
              ['The Egypt EB-3 cut-off date', 'Closed 8 December 2026', 'December 2026 bulletin: EB-3 final action 15 June 2024, filing 1 August 2024'],
              ['Indian visa processing time', 'Source gap', 'Not stated on the embassy pages'],
            ],
          },
          body: [
            'What this means for the rest of the page: every fee, exam rule, board rule and form link above came off the page cited, on 7 or 8 December 2026. The two errors the research found were failures to read a source it already held, not invented facts, and both are corrected here rather than quietly dropped.',
          ],
        },
      ],
    },
  ],
  sources: [
    S.nysedFaq, S.nysedPath5, S.nysedForms, S.flEdu, S.flApp, S.flRenew, S.ncbon, S.miGuide, S.gaGuide,
    S.ilAffidavit, S.ilRnEx, S.ohSample, S.vaIntl, S.caInstructions, S.caFees, S.arIntl, S.ndIntl, S.mdIntl, S.mdEnglish,
    S.trumeritFee, S.trumeritCes, S.trumeritDocs, S.trumeritRequired, S.trumeritVisa, S.trumeritRns, S.trumeritState,
    S.hrsa, S.nclexFees, S.nclexFeeChange, S.nclexReg, S.nclexCodes, S.nclexBulletin, S.nclexLocations, S.nclexId,
    S.ncsbnList, S.ncsbnAnyCentre, S.ncsbnScam,
    S.uscisHealth, S.uscisEb3, S.uscisPolicyE, S.uscisI140, S.uscisScams, S.dolEta, S.travelStateEb, S.visaBulletin, S.ofac,
    S.ehc, S.visa, S.visaFees, S.indianEvisa,
    S.txExam, S.txNoSsn, S.ncsbnAtt, S.bcIelts, S.visaBulletinDec, S.dosFees, S.uscisG1055, S.egyptSyndicate, S.mohpLicence,
  ],
};
