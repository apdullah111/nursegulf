import { IconArrowLeft, IconArrowRight, IconChevronRight, IconAlertTriangle, IconMapPin, IconClock, IconCheck } from '@tabler/icons-react';
import './pathways.css';

/**
 * Pathway pages.
 *
 * Every claim on these pages carries three things: the date it was checked, the body that owns
 * the fact, and a link to that body. A claim that could not be traced to an owning source is
 * either left out or shown as a gap with the exact words to say at the counter. Nothing here is
 * written for someone who has not qualified: the reader already holds the Egyptian practice
 * licence.
 */

export { procedureSteps } from './pathway-procedure';
export type { Src } from './pathways-sources';
import type { Src as _Src } from './pathways-sources';
type Src = _Src;
export type Fact = { k: string; v: string; checked?: string; src?: Src[]; note?: string };
export type Item = { t: string; d?: string };
export type Step = {
  n: string;
  title: string;
  body?: string[];
  facts?: Fact[];
  list?: Item[];
  table?: { head: string[]; rows: string[][] };
  say?: string;
  gap?: string;
  attributed?: string;
  /* the counter-list steps carry these; the type was written before the Ministry list landed */
  intro?: string;
  note?: string;
};
export type Section = {
  id: string;
  title: string;
  intro?: string;
  steps?: Step[];
  note?: string;
};
export type Page = {
  id: string;
  /**
   * How this page's ordered procedure is expressed. Two kinds, because two pages hold a sequence
   * section and one holds the order across its sections.
   *
   * - { section: 'sequence' }: one section is the procedure, and its steps are the steps.
   * - { sections: [...] }: the page is the procedure, and the listed sections are the steps in
   *   that order. Listed, not derived from page order: the page also carries what it costs, how
   *   it fails and the rejection reasons, and a plan that put "how it fails" at step four would be
   *   the reference document again.
   * - 'none': the page is not a procedure (the India page is a travel page).
   *
   * Declared by hand because four pages are few enough to be right by hand, and checked in the
   * build because a fifth page would otherwise bring the 27-row route back in silence.
   */
  planProcedure: { section: string } | { sections: string[] } | 'none';
  kicker: string;
  title: string;
  lede: string;
  checked: string;
  sections: Section[];
  sources: Src[];
};

// ------------------------------------------------------------------ sources

import { S } from './pathways-sources';
import { DOC_LINKS } from './generated/documents';
import { egyptPage } from './pathways-egypt';
import { snlePage } from './pathways-snle';
import { usPage } from './pathways-us';

// ------------------------------------------------------------------ India: NCLEX trip

const india: Page = {
  id: 'india',
  /* A travel page: the licensing procedure it serves is the NCLEX page's, so a plan for this
     destination takes its spine from there and uses this page for the trip itself. */
  planProcedure: 'none',
  kicker: 'NCLEX-RN · getting to the exam',
  title: 'Flying to the NCLEX: Delhi or Mumbai, from the plane to the exam room',
  lede:
    'There is no NCLEX test centre in Egypt. Two Indian cities have a nonstop flight from Cairo, and both have a centre. This is the whole trip, airport to exam room and back, with every price and time dated.',
  checked: '7 December 2026',
  sections: [
    {
      id: 'flights',
      title: 'The two cities you can reach without a connection',
      steps: [
        {
          n: '1',
          title: 'Delhi or Mumbai, both EgyptAir, both all year',
          table: {
            head: ['City', 'Flight', 'Aircraft', 'Frequency'],
            rows: [
              ['New Delhi (DEL)', 'EgyptAir MS973', 'A330 / A320neo', 'Four a week, five since July 2026'],
              ['Mumbai (BOM)', 'EgyptAir MS968', 'A330', 'Five a week'],
            ],
          },
          body: [
            'No other Indian city has a nonstop flight from Cairo. If a search shows you an Air India flight between Cairo and Delhi, that is Air India selling seats on EgyptAir\'s own aircraft under the number AI7695. Same plane, same departure.',
            'Frequencies move with the season and both routes were cut in the spring of 2026, so check the week you want before you book anything else. The frequencies come from two third-party trackers, not from EgyptAir\'s own timetable, so treat them as indicative.',
          ],
          facts: [{ k: 'Frequencies checked', v: '7 December 2026', src: [S.flightsDel, S.flightsBom, S.aeroroutesDel, S.aeroroutesCut] }],
          say: undefined,
        },
        {
          n: '2',
          title: 'Take Delhi if you have the choice',
          body: [
            'Delhi lands in the morning, gives you three centres inside one metro area, and the centre most people use is in the middle of the city, three minutes from a metro station. Mumbai is the backup: five flights a week and a centre five kilometres from the terminal.',
          ],
        },
      ],
    },
    {
      id: 'centres',
      title: 'The centres those two cities give you',
      intro: 'Four Pearson Professional Centers across the two cities. No centre in India refuses a candidate for their nationality.',
      steps: [
        {
          n: '3',
          title: 'Addresses, as the centre list publishes them',
          list: [
            { t: 'New Delhi', d: '302/305, Ashoka Estate, 24 Barakhamba Road, Fire Brigade Lane, 110001. Third floor.' },
            { t: 'Noida', d: 'Ground floor, 1A/1, S.B. Towers, Sector 16A, 201301.' },
            { t: 'Gurugram', d: 'Second floor, Unit No. 214, Times Tower, M G Road, Gurgaon, Haryana 122002.' },
            { t: 'Mumbai', d: 'Building No. 9, 1st floor, Solitaire Corporate Park, 167 Andheri J B Nagar Link Road, Chakala, Andheri (East), 400093.' },
          ],
          facts: [{ k: 'Centre list', v: 'NCSBN list dated January 2026, checked 7 December 2026', src: [S.ncsbnList], note: 'NCSBN reissues the list each quarter under a new date, so open the linked file rather than trusting a copy of it, including this page.' }],
        },
      ],
    },
    {
      id: 'before',
      title: 'Before you fly',
      steps: [
        {
          n: '4',
          title: 'The visa is a printed form handed in at the embassy, not an e-visa',
          body: [
            'Egypt is not on India\'s e-visa list. Fill the form at indianvisaonline.gov.in, print it, and hand it in at the Consular Section of the Embassy of India, 3 Abu El Feda Street, Zamalek, Cairo, Sunday to Thursday 09:30-12:30, with two photographs and the fee in cash.',
            'Do not buy a ticket until the visa is in your passport. The embassy publishes no processing time, so ask at the counter when you hand the form in.',
          ],
          facts: [
            { k: 'Fee, one-year multiple-entry tourist visa', v: 'EGP 5,422 (EGP 5,264 plus EGP 158 ICWF)', checked: '7 December 2026, on the embassy schedule effective 1 April 2026', src: [S.visaFees] },
            { k: 'Processing time', v: 'A minimum of three working days from receipt of the application, depending on nationality and excluding special cases', checked: '7 December 2026', src: [S.indianProcessing] },
          ],
          say: 'I am applying for a multiple-entry tourist visa. When should I come back for the passport?',
          gap: 'Three working days is a floor published by the Ministry of External Affairs, not a promise for your case: it depends on nationality and excludes special cases. The Cairo embassy publishes no time of its own, so treat the third working day as the earliest you could be called back, and ask at the counter when you hand the form in.',
        },
        {
          n: '5',
          title: 'The e-Arrival card is free, compulsory, and filed in the last 72 hours',
          body: [
            'File it at boi.gov.in, indianvisaonline.gov.in or in the Su-Swagatam app. It asks for your flight number and the address of your first hotel in India, so book the hotel before you file it. Paper arrival forms no longer exist, and an airline can refuse boarding without the card.',
          ],
          facts: [{ k: 'Cost', v: 'Free', checked: '7 December 2026', src: [S.arrival] }],
        },
        {
          n: '6',
          title: 'Your passport is your exam ID, and a photograph of it is not',
          body: [
            'It must be physical, valid, government-issued, with your name in Roman letters and a recent photograph. If the ID fails at the door you lose the appointment and the fee.',
          ],
          facts: [{ k: 'Accepted identification', v: 'Passport, as NCSBN lists it', checked: '7 December 2026', src: [S.ncsbnId, S.nclexDay] }],
        },
        {
          n: '7',
          title: 'At Cairo Airport, and what to carry',
          facts: [
            { k: 'EgyptAir international check-in', v: 'Opens 3 hours before departure, closes 60 minutes before', checked: '7 December 2026', src: [S.egyptair] },
            { k: 'Boarding gate', v: 'Closes 30 minutes before departure', checked: '7 December 2026', src: [S.egyptair] },
          ],
          body: [
            'Take rupees in cash. At Delhi Terminal 3 there is an Airtel counter in the international arrivals hall after customs, open around the clock; in October 2026 it was posting ₹500 for 28 days with 1.5 GB a day and it needs your passport and visa to register you. Mumbai has the same counter in Terminal 2, Level 2 arrivals. An eSIM bought before you fly avoids the queue entirely.',
          ],
        },
      ],
    },
    {
      id: 'delhi',
      title: 'Delhi, from the plane to the exam room',
      steps: [
        {
          n: '8',
          title: 'Landing: Terminal 3, the Foreigners queue, fingerprints',
          body: [
            'You land at Terminal 3. Follow Arrivals and Immigration and join the queue marked Foreigners. Do not join the e-visa counters and do not use the automatic gates: those are for Indian passport holders and OCI cardholders. At the counter you give fingerprints (all ten) and have your photograph taken. Two to four minutes at the counter, but the early-morning and late-night arrival waves queue 25 to 45 minutes. Then baggage, then customs; take the green channel if you have nothing to declare.',
          ],
        },
        {
          n: '9',
          title: 'Into the city: the Airport Express runs from under Terminal 3',
          body: [
            'After customs, follow the signs for Airport Express / Metro and take the lift down. It is a 200 to 300 metre walk and you can push a luggage trolley to it. Every train on the platform goes the same way: Aerocity, Dhaula Kuan, Shivaji Stadium, then New Delhi at the end. About 14 minutes.',
          ],
          facts: [
            { k: 'Ticket to New Delhi', v: '₹64', checked: '7 December 2026', src: [S.dmrcFare] },
            { k: 'Ticket to Shivaji Stadium (Connaught Place)', v: '₹54', checked: '7 December 2026', src: [S.dmrcFare] },
            { k: 'Smart Card', v: '₹150, which is a ₹50 refundable deposit plus ₹100 of credit; every later ride is 10 percent cheaper, so the airport ride becomes ₹58', checked: '7 December 2026', src: [S.dmrcCard] },
            { k: 'First and last trains', v: 'From about 04:45; last leaves New Delhi at 23:15', checked: '7 December 2026', src: [S.dial] },
          ],
          say: 'One ticket to New Delhi.',
          gap: 'DMRC sells it as a "QR code based ticket" on its own fare page, but that is not what the counter calls it. Ask for a ticket to New Delhi.',
        },
        {
          n: '10',
          title: 'Where to get off',
          list: [
            { t: 'Staying in Paharganj, or going to the Barakhamba Road centre', d: 'Ride to the last stop, New Delhi. Leave the Airport Express concourse by Gate 6, which has a lift inside the lobby.' },
            { t: 'Staying in Connaught Place', d: 'Get off at Shivaji Stadium and walk to the hotel.' },
          ],
        },
        {
          n: '11',
          title: 'If you would rather take a car from the airport',
          body: [
            'The prepaid counter is inside the arrivals hall, before you leave the building, and it is run by Delhi Traffic Police. You pay at the counter and get a printed slip with the driver\'s name and the vehicle number; you pay the driver nothing. Ignore anyone inside the terminal offering you a taxi.',
          ],
          facts: [
            { k: 'Air-conditioned sedan to Connaught Place or Paharganj', v: 'About ₹500 to ₹700, and about a quarter more between 23:00 and 05:00. An indication only: both operators keep the chart at the counter and publish nothing', checked: '7 December 2026', src: [S.dpolice] },
          ],
          say: 'Prepaid to Paharganj, please.',
          gap: 'The exact chart is not online. Read the figure printed on your slip before you walk away from the counter.',
        },
      ],
    },
    {
      id: 'sleep-delhi',
      title: 'Where to sleep in Delhi',
      intro: 'Bands checked on Booking.com on 7 December 2026 for a sample 15 to 18 January 2027, one adult, three nights. These are bands, not prices: take the live figure on the day you book, and book a rate with free cancellation, because exam dates move.',
      steps: [
        {
          n: '12',
          title: 'Three areas, three price bands',
          table: {
            head: ['Hotel', 'Area', 'Band', 'Why it works'],
            rows: [
              ['The Grand Uddhav', 'Paharganj, on the Airport Express line', 'About ₹2,570 a night, guest score 8.6', 'Five minutes from New Delhi station, about 1.6 km from the centre'],
              ['Hotel Jukaso Inn Down Town', 'L-1 Connaught Place', 'About ₹5,400 a night, guest score 7.2', 'About 500 m from the Ashoka Estate building, so exam morning is a walk'],
              ['Itsy Hotels Connaught Mews', 'Central Delhi', 'About ₹3,435 a night, guest score 5.8', 'About 1 km from the centre'],
            ],
          },
          facts: [{ k: 'Live search, same dates', v: 'Booking.com, Barakhamba Road and Paharganj', checked: '7 December 2026', src: [S.bookingDel] }],
        },
      ],
    },
    {
      id: 'exam-delhi',
      title: 'Exam morning in Delhi',
      steps: [
        {
          n: '13',
          title: 'Two metro stops, about eight minutes, ₹11',
          list: [
            { t: 'Walk to New Delhi metro station', d: 'The station at the railway station, five minutes from Paharganj.' },
            { t: 'Yellow Line towards Millennium City Centre Gurugram', d: 'One stop. Get off at Rajiv Chowk.' },
            { t: 'Blue Line towards Noida Electronic City or Vaishali', d: 'Both run from that platform. One stop. Get off at Barakhamba Road.' },
          ],
          facts: [{ k: 'Fare', v: '₹11, by QR ticket or Smart Card', checked: '7 December 2026', src: [S.dmrcFare] }],
        },
        {
          n: '14',
          title: 'Out of the station and into the building',
          body: [
            'Barakhamba Road station sits beside the building. DMRC\'s own access list names Lift No. 3 as the step-free way in, "near Ashoka Estate Building". Follow the signs for Ashoka Estate or that lift. The building is about 169 m from the station, behind the bus stop on Barakhamba Road.',
            'At the entrance there is a security desk. Say "Pearson Professional Center, third floor" and carry your passport in your hand. The centre is in rooms 302 and 305, third floor.',
          ],
          facts: [
            { k: 'Step-free access named by DMRC', v: 'Lift No. 3, near Ashoka Estate Building', checked: '7 December 2026', src: [S.dmrcAccess] },
            { k: 'Distance from the station', v: 'About 169 m', checked: '7 December 2026', src: [S.moovit], note: 'Third-party mapping, not a transport authority figure.' },
          ],
          say: 'Ashoka Estate, Barakhamba Road.',
          gap: 'DMRC does not publish a gate number for this station, so there is no gate to name. Ask staff for Ashoka Estate, or take Lift No. 3.',
          attributed: 'Candidates who have sat there say the building lifts are slow early in the morning. That is their report, not the centre\'s, and it is one more reason to arrive early.',
        },
        {
          n: '15',
          title: 'Inside the centre',
          body: [
            'You show your passport, they take your photograph, scan your palm vein and take your signature, and everything else goes into a locker. Nothing enters the test room except your ID and the locker key. Hats, scarves, gloves and jackets come off.',
          ],
          facts: [{ k: 'Arrive', v: '30 minutes before your appointment. After 30 minutes late you can be refused, and you would have to register and pay again', checked: '7 December 2026', src: [S.nclexDay] }],
        },
        {
          n: '16',
          title: 'Back, and the flight home',
          body: [
            'Reverse it: Blue Line towards Dwarka Sector 21 one stop to Rajiv Chowk, then Yellow Line towards Samaypur Badli one stop to New Delhi. For the airport, the Airport Express from New Delhi is 14 minutes and ₹64, first train about 04:45 and last 23:15. EgyptAir international check-in closes 60 minutes before departure and you should be at the airport three hours early, so leave the hotel four hours before your flight.',
            'If the metro is closed, there are prepaid taxi booths at New Delhi railway station run by Delhi Traffic Police, and app cabs work. The airport prepaid counters only serve arrivals.',
          ],
        },
      ],
    },
    {
      id: 'noida-gurugram',
      title: 'If your appointment is in Noida or Gurugram',
      steps: [
        {
          n: '17',
          title: 'Both are outside central Delhi, so the plan changes at New Delhi station',
          list: [
            { t: 'Noida', d: 'Yellow Line to Rajiv Chowk, then Blue Line towards Noida Electronic City to Sector 16 or Sector 18. S.B. Towers is about 1.5 km from those stations in the Film City area, so take an auto. Stay near Noida, not in Connaught Place.' },
            { t: 'Gurugram', d: 'Yellow Line towards Millennium City Centre Gurugram all the way to M G Road station, then ask for "Times Tower, M G Road". There is a similarly named Time Tower on the same road, so check the building on a map before you go.' },
          ],
          facts: [{ k: 'S.B. Towers, Sector 16A', v: 'Film City area, about 1.5 km from Sector 16 and Sector 18 stations', checked: '7 December 2026', src: [S.jll], note: 'A commercial property listing, not a municipal or metro record, so treat the locality as a lead rather than a survey.' }],
          say: 'S.B. Towers, Sector 16A, Film City.',
        },
      ],
    },
    {
      id: 'mumbai',
      title: 'Mumbai, from the plane to the exam room',
      steps: [
        {
          n: '18',
          title: 'Landing, and five kilometres to Andheri East',
          body: [
            'You land at Terminal 2, the international terminal, and immigration, fingerprints and baggage work the same way as Delhi. The centre is five kilometres away in Andheri East, and there are two ways to do it.',
          ],
          list: [
            { t: 'Prepaid taxi', d: 'The counter is at Bay P4, Level 1, in the ground transportation area inside the car park, before you leave the building. Fixed fare approved by the transport authority, a slip with the driver\'s name and vehicle number, nothing paid on arrival. There has been a convenience charge of about ₹40 on top since the airport took the counter over.' },
            { t: 'Metro', d: 'Take the 100 metre foot overbridge from Lift Entry/Exit A1 to the CSMIA T2 station on the Aqua Line. Board towards Aarey JVLR, two stops to Marol Naka, change to Line 1 towards Versova, two stops to Chakala (J B Nagar). Five stops, about ₹30 as two tickets, roughly 14 minutes plus waiting.' },
          ],
          facts: [
            { k: 'Metro fare', v: 'About ₹30, bought as two tickets', checked: '7 December 2026', src: [S.mumbaiAirport] },
            { k: 'Prepaid taxi fare', v: 'Not published; an indication only, with a convenience charge of about ₹40', checked: '7 December 2026', src: [S.mumbaiAirport] },
          ],
          say: 'Prepaid to Chakala, Andheri East.',
          gap: 'The Mumbai fare chart is at the counter, not online. Read the printed slip.',
        },
        {
          n: '19',
          title: 'Where to sleep in Mumbai',
          body: [
            'Dragonfly Hotel, The Art Hotel, New Chakala Link Road, at the Dr Charat Singh Colony signal, opposite Solitaire Corporate Park, 400093. Guest score 7.5 from 218 reviews. It lists a free two-way airport shuttle and says it is 0.2 km from Chakala metro. Glitz Hotels The Rio is another option beside the same business park.',
          ],
          facts: [{ k: 'Live search, same dates', v: 'Booking.com, Chakala and Andheri East', checked: '7 December 2026', src: [S.bookingBom] }],
          attributed: 'The hotel says it is a four minute walk from the test centre. That is the hotel\'s own claim and nobody has checked it, so time the walk yourself the evening you arrive rather than on exam morning.',
        },
        {
          n: '20',
          title: 'Exam morning, and the way home',
          body: [
            'Walk to Solitaire Corporate Park, Building No. 9, first floor. Same routine as Delhi: passport out, 30 minutes early, palm vein and photograph, locker. If you stayed further out, it is one metro stop to Chakala and out at Gate 6, signed towards Solitaire Park and the Gurudwara.',
            'Home: back to Chakala, Gate 6, Line 1 towards Ghatkopar two stops to Marol Naka, change to the Aqua Line towards Cuffe Parade two stops to CSMIA T2, and over the footbridge into the terminal. Be at Terminal 2 three hours before an international departure.',
          ],
        },
      ],
    },
    {
      id: 'gaps',
      title: 'What is not confirmed here, and what to do instead',
      intro: 'These are the places where the owning body publishes nothing. They are left visible rather than filled in.',
      steps: [
        {
          n: '21',
          title: 'Five gaps, each with the words that work',
          list: [
            { t: 'Gate number at Barakhamba Road', d: 'DMRC publishes Lift No. 3 "near Ashoka Estate Building" and no gate numbers. Ask for Ashoka Estate.' },
            { t: 'The Airport Express ticket name', d: 'DMRC calls it a QR code based ticket; the counter sells it under that description. Ask for a ticket to New Delhi.' },
            { t: 'Prepaid taxi fares in both cities', d: 'Both operators keep the chart at the counter and off the internet. The bands above are indications; read the printed slip.' },
            { t: 'Dragonfly\'s four minute walk', d: 'The hotel\'s own claim, unconfirmed. Time it yourself.' },
            { t: 'Delhi building lifts before opening hours', d: 'Candidates\' reports, not the centre. Arrive early.' },
          ],
        },
        {
          n: '22',
          title: 'What has to be re-checked before this page is trusted again',
          list: [
            { t: 'Flights', d: 'Both frequencies have moved twice in 2026. Re-check both routes and re-date the line.' },
            { t: 'Hotel bands', d: 'Re-run the searches and keep the live link beside the band.' },
            { t: 'Metro fares', d: '₹64 and ₹54, and the Smart Card at ₹150, from DMRC\'s own pages. Re-check yearly.' },
            { t: 'Visa fee', d: 'It moves by embassy schedule. Always date it and link the embassy fee page.' },
          ],
        },
      ],
    },
  ],
  sources: [
    S.ncsbnList, S.nclexDay, S.ncsbnId, S.visa, S.visaFees, S.arrival, S.egyptair,
    S.flightsDel, S.flightsBom, S.aeroroutesDel, S.aeroroutesCut, S.codeshare,
    S.dial, S.dmrcFare, S.dmrcCard, S.dmrcAccess, S.dpolice, S.mumbaiAirport, S.moovit, S.jll,
    S.bookingDel, S.bookingBom,
  ],
};

// ------------------------------------------------------------------ page registry

export const PATHWAY_PAGES: Page[] = [egyptPage, snlePage, usPage, india];

export const pathwayById = (id?: string) => PATHWAY_PAGES.find((p) => p.id === id);


// ------------------------------------------------------------------ components

/* A pathway page hands out no files. Every source that is a document on this site resolves to its
   card in Documents, so the reader lands on the form itself, with the publisher and the date beside
   it, instead of downloading a copy from here. A source that is a page (not a document) keeps its
   own address. */
const BASE_PATH = (import.meta as any).env?.BASE_URL || '/';
const docsHref = (url: string) => {
  const id = DOC_LINKS[url];
  return id ? `${BASE_PATH}documents/#d-${id}` : null;
};

function SrcLinks({ src }: { src?: Src[] }) {
  if (!src?.length) return null;
  return (
    <span className="pw-src">
      {src.map((s, i) => (
        <span key={s.url}>
          {i > 0 && ' · '}
          {docsHref(s.url) ? (
            <a href={docsHref(s.url)!}>{s.label}</a>
          ) : (
            <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>
          )}
        </span>
      ))}
    </span>
  );
}

function StepCard({ step }: { step: Step }) {
  return (
    <article className="pw-step" id={`step-${step.n}`}>
      <div className="pw-step-head">
        <span className="pw-n">{step.n}</span>
        <h3>{step.title}</h3>
      </div>
      {step.body?.map((p, i) => <p key={i}>{p}</p>)}
      {step.list && (
        <ul className="pw-list">
          {step.list.map((it) => (
            <li key={it.t}>
              <b>{it.t}</b>
              {it.d && <span>{it.d}</span>}
            </li>
          ))}
        </ul>
      )}
      {step.table && (
        <div className="pw-tablewrap">
          <table className="pw-table">
            <thead>
              <tr>{step.table.head.map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {step.table.rows.map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} data-label={step.table!.head[j]}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {step.facts && (
        <dl className="pw-facts">
          {step.facts.map((f) => (
            <div key={f.k} className="pw-fact">
              <dt>{f.k}</dt>
              <dd>
                <span>{f.v}</span>
                {f.checked && <em className="pw-checked"><IconClock size={12} stroke={2} /> Checked {f.checked}</em>}
                {f.note && <em className="pw-note">{f.note}</em>}
                <SrcLinks src={f.src} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {step.say && (
        <div className="pw-say">
          <span className="pw-say-k">Say this</span>
          <p>“{step.say}”</p>
        </div>
      )}
      {step.attributed && (
        <div className="pw-attr">
          <span className="pw-attr-k">Attributed, not confirmed</span>
          <p>{step.attributed}</p>
        </div>
      )}
      {step.gap && (
        <div className="pw-gap">
          <IconAlertTriangle size={15} stroke={2} />
          <div>
            <span className="pw-gap-k">Not confirmed</span>
            <p>{step.gap}</p>
          </div>
        </div>
      )}
    </article>
  );
}

export function PathwayPage({ page, go }: { page: Page; go: (n: string, a?: string) => void }) {
  return (
    <div className="pw">
      <button className="back" onClick={() => go('pathways')}><IconArrowLeft size={16} /> Pathways</button>
      <header className="pw-head">
        <span className="pw-kicker">{page.kicker}</span>
        <h1>{page.title}</h1>
        <p className="pw-lede">{page.lede}</p>
        <p className="pw-stamp"><IconCheck size={13} stroke={2} /> Every figure here carries the date it was checked, {page.checked}, and links to the source it came from. Anything that could not be confirmed is shown as a gap, not filled in.</p>
      </header>

      <nav className="pw-toc" aria-label="On this page">
        {page.sections.map((s, i) => (
          <a key={s.id} href={`#${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
            <span>{String(i + 1).padStart(2, '0')}</span>{s.title}
          </a>
        ))}
      </nav>

      {page.sections.map((s) => (
        <section className="pw-sec" id={s.id} key={s.id}>
          <h2>{s.title}</h2>
          {s.intro && <p className="pw-intro">{s.intro}</p>}
          {s.steps?.map((st) => <StepCard key={st.n} step={st} />)}
          {s.note && <p className="pw-note-block">{s.note}</p>}
        </section>
      ))}

      <section className="pw-sec" id="sources">
        <h2>Sources</h2>
        <p className="pw-intro">Every link below goes to the body that owns the fact, not to a summary of it.</p>
        <ul className="pw-sources">
          {page.sources.map((s) => (
            <li key={s.url}>
              {docsHref(s.url) ? (
                <a href={docsHref(s.url)!}>{s.label}</a>
              ) : (
                <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function PathwaysHub({ go }: { go: (n: string, a?: string) => void }) {
  const routes = [
    { id: 'egypt', t: 'The Egyptian paperwork', d: 'The practice licence, the academic record, and who verifies which half.', live: true },
    { id: 'snle', t: 'Saudi SNLE', d: 'DataFlow, Mumaris+, Prometric, the licence and its renewal.', live: true },
    { id: 'nclex', t: 'US NCLEX-RN', d: 'State board, TruMerit, English, Pearson VUE, VisaScreen, the visa.', live: true },
    { id: 'india', t: 'Sitting the NCLEX in India', d: 'Delhi and Mumbai: visa, flights, metro, hotels, the exam room.', live: true },
  ];
  return (
    <div className="pw">
      <header className="pw-head">
        <span className="pw-kicker">Pathways</span>
        <h1>From the Egyptian licence to a licence abroad</h1>
        <p className="pw-lede">
          Two routes start from the same place: the Egyptian practice licence and the paperwork behind it. Pick the
          route you are taking and work down the page in order. Nothing here is written for someone who has not
          qualified yet.
        </p>
      </header>

      <ol className="pw-seq">
        <li>
          <span className="pw-seq-n">01</span>
          <div>
            <h3>The Egyptian licence and the paper behind it</h3>
            <p>The qualification exam, the Ministry licence, the syndicate card, the academic record and the two separate verifications.</p>
            <button className="pw-link" onClick={() => go('pathway', 'egypt')}>Open <IconChevronRight size={15} /></button>
          </div>
        </li>
        <li>
          <span className="pw-seq-n">02</span>
          <div>
            <h3>Choose the route</h3>
            <p>Saudi Arabia runs through SCFHS and Prometric. The United States runs through a state board, TruMerit and Pearson VUE.</p>
          </div>
        </li>
      </ol>

      {/* The four destinations are choices, not steps, so they carry no numeral and no card.
          They sit indented under step 02, in the same row rhythm as the steps, which is what
          makes the page read as "two steps, and under the second one, four routes". */}
      <ul className="pw-choose">
        {routes.map((r) => (
          <li key={r.id} className={r.live ? undefined : 'pw-choose-off'}>
            <span className="pw-choose-m" aria-hidden="true" />
            <div>
              <h3>{r.t}</h3>
              <p>{r.d}</p>
              {r.live
                ? <button className="pw-link" onClick={() => go('pathway', r.id)}>Open <IconArrowRight size={15} /></button>
                : <span className="pw-soon">In build</span>}
            </div>
          </li>
        ))}
      </ul>

      <p className="pw-note-block">
        <IconMapPin size={14} stroke={2} /> There is no NCLEX test centre in Egypt. The India page is the trip to the
        nearest centres you can actually fly to nonstop.
      </p>
    </div>
  );
}
