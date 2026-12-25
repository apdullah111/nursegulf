import { S } from './pathways-sources';
import type { Page } from './pathways';

/**
 * The Egyptian leg. Written for a nurse who already holds, or is about to hold, the Egyptian
 * practice licence: the Health Council exam, the Ministry licence, the syndicate card, the
 * academic record, and the two separate verifications that a foreign body asks for.
 *
 * The one thing this page must never blur: the faculty sends the academic record, the Ministry of
 * Health's licensing directorate validates the licence. Neither office can do the other's half.
 */
export const egyptPage: Page = {
  id: 'egypt',
  planProcedure: { section: 'sequence' },
  kicker: 'Egypt · before either route',
  title: 'The Egyptian paperwork: the licence, the record, and the two verifications',
  lede:
    'Since Law 12 of 2022 the Health Council exam is a precondition of the licence itself, not an optional test. This is the order the Egyptian offices actually run it in, what each one needs in your hand, and which office sends which verification abroad.',
  checked: '7 December 2026',
  sections: [
    {
      id: 'sequence',
      title: 'The sequence',
      intro:
        'Seven steps, in the order the bodies run them. Two timing traps sit inside the table, and both cost a term when they are missed.',
      steps: [
        {
          n: '1',
          title: 'Who does what, in order',
          table: {
            head: ['Step', 'Who', 'Where', 'What you come out with'],
            rows: [
              ['1', 'You, with the faculty internship coordinator', 'Faculty, mandatory training unit', 'Your data file sent to the Health Council'],
              ['2', 'You', 'Any Aman, Amwal, Talqa, Smart Pay, Basata or Geidea outlet, or their apps', 'Payment receipt'],
              ['3', 'You', 'Remote, on your own laptop with a camera', 'Mock, simulation, then the real exam'],
              ['4', 'Health Council', 'Portal', 'Exam result'],
              ['5', 'You', 'Nursing Syndicate branch', 'Syndicate registration receipt and membership card'],
              ['6', 'You, by appointment', 'Ministry of Health, General Administration for Medical Licensing', 'The practice licence itself'],
              ['7', 'You, only for use abroad', 'Faculty, then university, then Foreign Ministry, then the destination embassy', 'An authenticated paper set'],
            ],
          },
        },
        {
          n: '2',
          title: 'The two traps',
          list: [
            { t: 'The exam can be sat after six months of the internship, but the licence needs the completed internship certificate', d: 'So passing the exam is not the end of the internship paperwork.' },
            { t: 'The Ministry will not issue the licence without the syndicate fee receipt', d: 'The card is a prerequisite document, not something to sort out afterwards.' },
          ],
          facts: [
            { k: 'Why the exam comes first', v: 'Law 12 of 2022, article 3: the licence requires passing the Health Council exam, and the licence runs five years, renewable for a similar period', checked: '7 December 2026', src: [S.ehcLaw] },
          ],
        },
      ],
    },
    {
      id: 'exam',
      title: 'The qualification exam for practice',
      steps: [
        {
          n: '3',
          title: 'You do not register yourself; the faculty does',
          body: [
            'Registration is filed by the faculty coordinator or the faculty\'s mandatory training unit, with the data approved by the dean, before the deadline for that round. It is sent once, and you and the training unit are supposed to check it before it goes. If something is wrong, the data is excluded from the current round and resubmitted in the next one.',
          ],
          facts: [{ k: 'Who files', v: 'Faculty coordinator or mandatory training unit, approved by the dean', checked: '7 December 2026', src: [S.ehcNursing] }],
          say: 'I am from the batch of [year]. I want to confirm that my details were sent to the Health Council for the next round.',
          gap: 'The person named at faculty level varies. Kafrelsheikh\'s faculty told graduates to contact the academic internship coordinator by a date, for a specific round; yours may use a different title. Ask the faculty which office holds your file.',
        },
        {
          n: '4',
          title: 'The eleven fields the file needs, and the two you cannot supply late',
          list: [
            { t: 'Full four-part name, in Arabic', d: 'Written exactly as on the national ID card.' },
            { t: 'Full four-part name, in English', d: 'The same name written in Latin letters.' },
            { t: 'National ID number', d: 'The 14-digit number.' },
            { t: 'University' },
            { t: 'Total score' },
            { t: 'Email', d: 'The Council prefers a personal address over the university one.' },
            { t: 'Mobile number' },
            { t: 'Payment code' },
            { t: 'Status code' },
            { t: 'Internship start date' },
            { t: 'Nationality' },
          ],
          facts: [{ k: 'Where this list comes from', v: 'The Council\'s own submission rules', checked: '7 December 2026', src: [S.ehcNursing] }],
          body: [
            'The payment code and the status code both have to be in the file before the faculty sends it. That means paying before the coordinator\'s deadline, not after it.',
          ],
        },
        {
          n: '5',
          title: 'Who is eligible',
          body: [
            'A bachelor\'s degree from an Egyptian government, private or national university, or an international university branch in Egypt accredited by the Supreme Council of Universities, or an equivalent foreign degree that the Supreme Council has equated. And at least six months of the mandatory internship completed successfully.',
            'The Supreme Council of Universities therefore enters the file only for private-university, foreign or non-Egyptian degrees, through an equivalency certificate.',
          ],
          facts: [{ k: 'Eligibility', v: 'Bachelor\'s degree as described, plus six months of internship', checked: '7 December 2026', src: [S.ehcNursing] }],
        },
        {
          n: '6',
          title: 'It is sat remotely, on your own laptop, proctored',
          list: [
            { t: 'Device', d: 'A laptop, or a desktop with a USB camera.' },
            { t: 'Photo first', d: 'Upload a suitable personal photo on a white background before any exam.' },
            { t: 'Room', d: 'Sit alone, in proper dress, somewhere away from other people.' },
            { t: 'Timing', d: 'Log in at least 20 minutes before the appointment.' },
            { t: 'Nothing else open', d: 'No other browser, site or device, and no external headphones. A violation cancels the exam.' },
          ],
          facts: [{ k: 'Entry rules', v: 'The Council\'s nursing page', checked: '7 December 2026', src: [S.ehcNursing] }],
          gap: 'The Council\'s general FAQ still describes national exams as held at "venues equipped for examination", which reads as a physical venue. The nursing page, which is newer and specific, describes remote entry from a personal laptop. Treat the nursing page as controlling for nursing and confirm with your coordinator before the day.',
        },
        {
          n: '7',
          title: 'Format, attempts and the rule that catches people out',
          body: [
            'One hundred multiple-choice questions, a maximum of three hours, in three forms: a mock that is open all day and repeatable, a simulation that is timed and follows the real proctoring rules, and the real exam.',
            'The Council\'s page describes three real attempts in a round and says the last score is the one counted, with pass or fail and no mark. Sitting again after passing therefore risks the pass.',
          ],
          facts: [
            { k: 'Format', v: '100 MCQs, maximum three hours, pass or fail', checked: '7 December 2026', src: [S.ehcNursing] },
            { k: 'Attempts and duration are round-specific', v: 'Tanta\'s notice for the September 2026 round gave two real attempts and two hours, with the real exams on 14 and 16 September', checked: '7 December 2026', src: [S.tantaNotice] },
          ],
          gap: 'Attempt count and duration disagree between the Council\'s page and a faculty notice for a specific round. Read your own round\'s notice, and do not sit a second attempt on the assumption that the last score replaces the first.',
        },
        {
          n: '8',
          title: 'What it costs, and how long the result takes',
          facts: [
            { k: 'Fee', v: '200 EGP for Egyptians, paid per round, through Aman, Amwal, Talqa, Smart Pay, Basata or Geidea: choose government services and payments, then Egyptian Health Council, then enter the national ID as the payment code', checked: 'Documented for 2024 rounds', src: [S.sohagExamFee] },
            { k: 'Result turnaround', v: 'Not published anywhere official', src: [S.ehcNursing] },
          ],
          gap: 'The Council publishes no fee. 200 EGP is documented at faculty level and in the press for the first rounds in 2024; the only 2026 repetition of that figure is a commercial prep site, which is not a source. Ask your coordinator for the round\'s figure rather than budgeting from 2024.',
          body: [
            'What is documented is only that the Ministry\'s licensing office wants "the exam result according to the Health Council\'s decision" inside the licence file, which implies a printable result you carry. Whether that is a formal certificate or a portal printout, and how many days it takes, is in the open gaps below.',
          ],
        },
      ],
    },
    {
      id: 'licence',
      title: 'The licence and the syndicate card are two different things',
      steps: [
        {
          n: '9',
          title: 'One is the legal right to practise, the other is a membership card',
          list: [
            { t: 'The practice licence', d: 'Issued by the Ministry of Health and Population through its licensing directorate. It is the legal right to practise, valid five years and renewable.' },
            { t: 'The syndicate membership card', d: 'Membership of the General Nursing Syndicate: the card that records the nurse in the syndicate\'s register and serves as a professional identity document.' },
          ],
          facts: [
            { k: 'Licence validity', v: 'Five years, renewable for a similar period', checked: '7 December 2026', src: [S.ehcLaw] },

          ],
          body: [
            'The practical order is card first, licence second. The Ministry\'s document list for the licence includes the syndicate fee payment receipt, and a copy of the syndicate card appears in its second-copy list. The card is a prerequisite document, never an alternative to the licence.',
            'One provenance note on that list: the Ministry publishes no page of its own for it, and what is on this page reached me through a press report of the Ministry\'s July 2026 announcement. It is the best account available, and it is not the Ministry speaking in its own voice, so use it as a checklist to confirm at the counter rather than as a quotation.',
          ],
          gap: 'The syndicate\'s own requirements and fees are published by the syndicate. It publishes no requirements page we could verify, so nothing on this page is quoted from it. Ask at your branch for the current document list and the current fee.',
        },
        {
          n: '10',
          title: 'Booking the licence appointment, and what to bring',
          body: [
            'The Ministry opened an electronic appointment system: enter national ID, phone, name, specialisation and graduation year, pick an open day, confirm. Repeat bookings for the same national ID on the same day are refused. Then attend in person between 9am and 3pm with the originals.',
          ],
          facts: [
            { k: 'Booking', v: 'Announced July 2026 at rlicense.mohp.gov.eg', checked: '7 December 2026', src: [S.mohpBooking, S.mohpList], note: 'The booking site did not respond to a check on 7 December 2026, so its current form is unverified.' },
            { k: 'Issuing office', v: 'Ministry of Health and Population, General Administration for Medical Licensing', checked: '7 December 2026', src: [S.mohpList], note: 'The Ministry has no page of its own for this: the document list and the issuing office reached me through a press report of its July 2026 announcement, so confirm both at the counter.' },
          ],
          list: [
            { t: 'Three recent photographs', d: 'For nursing, in nursing uniform.' },
            { t: 'Valid national ID copy', d: '' },
            { t: 'Original graduation certificate', d: 'Plus private-university equivalency where it applies.' },
            { t: 'Original internship certificate', d: 'The completed internship, not the six-month mark.' },
            { t: 'Police record', d: 'The criminal record certificate, addressed to the Ministry of Health.' },
            { t: 'Conscription status, for men', d: 'Original plus copy.' },
            { t: 'The Health Council exam result', d: 'According to the Council\'s decision.' },
            { t: 'Syndicate fee receipt', d: '' },
            { t: 'Birth certificate', d: '' },
          ],
          say: 'I am applying for a nursing practice licence and I have the online booking. Can I collect it today?',
          gap: 'The office address. Faculty guides still print pre-move addresses, and the Ministry itself has referred to its headquarters in the New Administrative Capital. Use the address printed on your appointment confirmation, not a guide or a blog.',
        },
        {
          n: '11',
          title: 'Fees on this leg, and the one nobody publishes',
          facts: [
            { k: 'Foreign Ministry attestation, ordinary', v: '115 EGP per document; commercial 410 EGP', checked: '7 December 2026', src: [S.mfaAuth] },
            { k: 'Ministry licence fee', v: 'No official figure published', src: [S.mohpList] },
          ],
          gap: 'The licence fee has no official published figure. The only number in circulation comes from a blog and is not usable. The Ministry takes card payment at the counter, so take a card and expect to pay on the day. The syndicate registration fee is published by the syndicate, and its site was not reachable when I checked, so no figure for it is printed here.',
        },
      ],
    },
    {
      id: 'academic',
      title: 'The academic record',
      steps: [
        {
          n: '12',
          title: 'Which office issues which document',
          table: {
            head: ['Document', 'Issuing office', 'Notes'],
            rows: [
              ['Graduation certificate', 'Faculty Graduate Affairs, signed by the dean after the university council\'s grant decision', 'The faculty issues it; the university administration authenticates it'],
              ['Provisional certificate', 'Same office, usually quicker', 'Accepted by the Ministry in place of the final certificate in some lists'],
              ['Transcript, or grades statement', 'Graduate Affairs or Student Affairs, per university', 'The English version is a separate paid document, not a translation you arrange'],
              ['Internship completion certificate', 'Graduate Affairs, from the training hospital\'s monthly evaluations', 'Must be completed before it is issued'],
              ['Equivalency certificate', 'Supreme Council of Universities', 'Only for private-university, foreign or non-Egyptian degrees'],
            ],
          },
          facts: [{ k: 'Issuing practice', v: 'Graduate Affairs issues graduation, grade and internship certificates after the internship, checked against the hospital\'s monthly evaluations', checked: '7 December 2026', src: [S.sohagGrad] }],
        },
        {
          n: '13',
          title: 'English versions are priced by each university, not nationally',
          body: [
            'There is no national tariff, which is why no guide can give you one number. Published examples, all from official university pages:',
          ],
          table: {
            head: ['University', 'Document', 'Fee'],
            rows: [
              ['British University in Egypt', 'Statement of success, in English', '125 EGP'],
              ['British University in Egypt', 'Enrolment certificate, in English', '115 EGP'],
              ['British University in Egypt', 'Status statement, in English', '125 EGP'],
              ['October 6 University', 'Grades statement (transcript)', '200 EGP'],
              ['October 6 University', 'Grades statement, English', '500 EGP'],
              ['Zagazig, Faculty of Nursing guide', 'Internship, provisional and grade certificates', '14, 14 and 30.5 EGP plus stamps'],
            ],
          },
          facts: [
            { k: 'British University in Egypt fees', v: 'As above', checked: '7 December 2026', src: [S.bueFees] },
            { k: 'October 6 University fees', v: 'As above', checked: '7 December 2026', src: [S.o6uFees] },
            { k: 'Zagazig figures', v: 'Nine years old, shown only to give the shape of the charge: a small fee plus stamps', checked: '2017 guide', src: [S.zagazigGuide] },
          ],
          gap: 'Processing time is published by no university. Cairo and Damanhour route requests and payment online without stating a turnaround, so the honest answer is "ask your own Graduate Affairs office"; anything else is a guess.',
        },
        {
          n: '14',
          title: 'The attestation chain, and when you do not need it',
          body: [
            'Government university certificate: faculty stamp, then the university secretary-general, then the Foreign Ministry\'s attestation office, then the destination embassy. Private university: the Ministry of Higher Education takes the place of the university secretary-general. Equivalency certificate: the Supreme Council of Universities.',
            'Translation is attested after the original, by the same office that attested the original, with a joint stamp.',
            'A document issued outside Egypt has to be certified first, either by the nearest Egyptian mission or by that country\'s embassy in Egypt, before a Foreign Ministry office will attest it.',
          ],
          facts: [
            { k: 'Chain and fees', v: '115 EGP ordinary per document, 410 EGP commercial', checked: '7 December 2026', src: [S.mfaAuth] },
            { k: 'What the published procedure covers', v: 'University certificates, school certificates, civil documents, labour contracts, and health-ministry birth and death certificates', checked: '7 December 2026', src: [S.mfaAuth] },
          ],
          gap: 'The Foreign Ministry publishes no step for a nursing licence: its health-ministry section covers birth and death certificates only. How a nursing licence is legalised is therefore not published, and nobody should tell you the chain for a university certificate applies to it unchanged. For a TruMerit submission you need none of this: that is money and weeks spent for nothing, and the section below says why.',
        },
      ],
    },
    {
      id: 'verifications',
      title: 'Two verifications, two senders',
      intro:
        'A foreign application verifies two separate things, and two different offices answer them. Getting them the wrong way round is the expensive mistake, because a verifier rejects a document from the wrong sender without telling you until weeks later.',
      steps: [
        {
          n: '15',
          title: 'The verifier says it twice, in its own words',
          body: [
            'Education: transcripts must be sent directly to TruMerit from the schools or organisations authorised to store those documents, and copies from the applicant are refused.',
            'Licence: licences must be sent directly to TruMerit from the licensing authorities or organisations authorised to store those documents, and the validation signature must be dated within the last three years.',
            'Both are driven by a form you sign but do not send: you sign the first page, send the form to the institution, and the institution completes it and sends it on.',
          ],
          facts: [
            { k: 'Academic record', v: 'Sent by the school or the body that stores the record, never by you', checked: '7 December 2026', src: [S.trumeritDocs] },
            { k: 'Licence', v: 'Sent by the licensing authority that issued it; validation dated within three years', checked: '7 December 2026', src: [S.trumeritLicence, S.trumeritCes] },
            { k: 'Electronic route', v: 'Licensing authorities can submit through the Credential Transfer Portal', checked: '7 December 2026', src: [S.trumeritCtp] },
          ],
        },
        {
          n: '16',
          title: 'Your faculty sends the record. The licensing directorate validates the licence.',
          list: [
            { t: 'Academic half', d: 'Your faculty\'s Graduate Affairs office completes the transcript form and sends it, or issues a letter on college letterhead with the same information if it will not sign a foreign form. The verifier accepts that fallback in writing.' },
            { t: 'Licence half', d: 'Ministry of Health and Population, General Administration for Medical Licensing, the office that issued the licence, validates it and sends the validation itself.' },
            { t: 'Not the syndicate', d: 'The syndicate card proves membership of a professional body. It is not a licence and it is not the document a verifier checks against the register.' },
          ],
          facts: [
            { k: 'Fallback when an institution will not sign a foreign form', v: 'Same information on the institution\'s own letterhead is accepted', checked: '7 December 2026', src: [S.trumeritDocs] },
            { k: 'One faculty that sends electronically', v: 'The British University in Egypt registered with CGFNS through TruMerit and sends records on behalf of graduates', checked: '7 December 2026', src: [S.bueCgfns], note: 'One private university. Whether your faculty posts paper, emails a scan or uses the portal is not published anywhere; ask them.' },
          ],
          say: 'I need a letter confirming my details on faculty letterhead, and I need the faculty to send it to the verifying body itself, not me.',
          gap: 'There is no Egyptian document with the standing official name "verification letter". What exists are the transcript, the degree certificate, the internship certificate, and either the verifier\'s own form completed by the faculty or a faculty letterhead letter. The two phrases in circulation translate as "verification letter" and "details confirmation letter"; both are descriptive, not official.',
        },
        {
          n: '17',
          title: 'The two sentences that send people to the wrong office',
          body: [
            'If you are told to get your licence verified by your college, that is the wrong office: the faculty did not issue the licence and cannot validate it, and a verifier will reject what it sends.',
            'If you are told the syndicate validates your licence, that is also wrong: the syndicate keeps the membership register, not the licensing register.',
            'Both mistakes cost the weeks between one application cycle and the next, because the rejection arrives after the document has been sent and reviewed.',
          ],
        },
        {
          n: '18',
          title: 'When the Foreign Ministry stamp and the embassy do apply',
          body: [
            'Only when a foreign authority asks for legalised paper: a visa file, or a Gulf regulator that wants attested hard copies. Then the order is fixed: faculty stamp, university secretary-general, Foreign Ministry attestation office at 115 EGP ordinary, then the destination embassy.',
            'A TruMerit submission is not that. It asks for direct submission from the institution and says nothing about legalisation, so adding a stamp and an embassy visit to a document being posted to TruMerit buys nothing.',
          ],
          facts: [{ k: 'Order and fee', v: 'Faculty, university secretary-general, Foreign Ministry, embassy; 115 EGP ordinary', checked: '7 December 2026', src: [S.mfaAuth] }],
        },
      ],
    },
    {
      id: 'in-person',
      title: 'What has to be done in person, and what is now online',
      steps: [
        {
          n: '19',
          title: 'In person',
          table: {
            head: ['Task', 'Office', 'Notes'],
            rows: [
              ['Licence application and collection', 'General Administration for Medical Licensing, Ministry of Health, by booked appointment', 'Originals inspected, photos, card payment, 9am to 3pm'],
              ['Syndicate registration and card', 'Nursing Syndicate branch', 'Photos in uniform; the card is a physical membership card'],
              ['Final certificate collection', 'Faculty Graduate Affairs', 'Even where the request is online, pickup is at the faculty'],
              ['Police record, if you have not been fingerprinted', 'Criminal Evidence Department', 'The online route needs prior fingerprint registration'],
              ['Foreign Ministry attestation', 'Foreign Ministry attestation office', 'Or by post through Egyptian Post'],
              ['Destination embassy legalisation', 'Embassy of the destination country', 'After the Foreign Ministry stamp, and only if asked for'],
            ],
          },
        },
        {
          n: '20',
          title: 'Online',
          list: [
            { t: 'The Health Council exam itself', d: 'Remote and proctored, from your own laptop. This is the most useful fact on this page for planning: no travel for the exam.' },
            { t: 'Exam fee payment', d: 'Any collection company outlet or app, keyed on the national ID.' },
            { t: 'Licence appointment booking', d: 'Announced July 2026; the booking site was unverified on 7 December 2026.' },
            { t: 'University document requests', d: 'Cairo, Damanhour, the British University in Egypt and others run their own portals with online payment.' },
            { t: 'Police record', d: 'The Interior Ministry offers the sheet online if your ten fingerprints are already registered, delivered only to you in person after an ID check.' },
          ],
          facts: [
            { k: 'University portals', v: 'Cairo and Damanhour publish online document services without a stated turnaround', checked: '7 December 2026', src: [S.cuNursing, S.dmuDocs] },
          ],
          gap: 'The police record route is reported in the press only; the official page was not read on 7 December 2026. Treat the 72-hour figure and the three-month validity you may read elsewhere as unconfirmed.',
        },
      ],
    },
    {
      id: 'gaps',
      title: 'What is not confirmed here',
      intro: 'Left visible rather than smoothed over. Each one is a question with an office that can answer it.',
      steps: [
        {
          n: '21',
          title: 'The open list',
          list: [
            { t: 'The Health Council exam result', d: 'No published turnaround, and no statement of whether you receive a certificate or a portal printout.' },
            { t: 'The 2026 exam fee', d: '200 EGP is documented for 2024 rounds only; the 2026 repetition comes from a commercial prep site.' },
            { t: 'The Ministry licence fee', d: 'No official figure anywhere. The only number in circulation is from a blog.' },
            { t: 'Whether nursing is selectable in the Ministry booking system', d: 'The announcement\'s profession list omits nursing while its document list covers nursing. One phone call to the licensing directorate settles it.' },
            { t: 'The licence validation letter', d: 'The section above settles who must issue it, but no Egyptian page describes it as a paid service, its counter, or its fee.' },
            { t: 'The name of a faculty verification letter', d: 'The two phrases in circulation translate as "verification letter" and "details confirmation letter"; both are descriptive and neither has an official source.' },
            { t: 'Which officer signs a foreign form at an Egyptian faculty', d: 'Not published, and it varies by faculty.' },
            { t: 'Exam duration and attempt count', d: 'Three hours and three attempts on the Council page, two hours and two attempts on a faculty notice for one round.' },
            { t: 'The syndicate\'s requirements and fee', d: 'Published by the syndicate, whose site was not reachable on 7 December 2026. Ask at your branch for both.' },
          ],
        },
      ],
    },
  ],
  sources: [
    S.ehcLaw, S.ehcNursing, S.ehcFaq, S.sohagExamFee, S.tantaNotice, S.kfsNotice,
    S.mohpBooking, S.mohpList, S.mohpCapital, S.mfaAuth,
    S.trumeritDocs, S.trumeritLicence, S.trumeritCes, S.trumeritCtp,
    S.sohagGrad, S.bueFees, S.o6uFees, S.zagazigGuide, S.bueCgfns, S.cuNursing, S.dmuDocs,
  ],
};
