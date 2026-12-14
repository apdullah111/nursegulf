/* Sub-area map: the item's own topic field decides, via an explicit table. No text guessing.
   Anything whose topic is not a named blueprint sub-area falls to that section's leftover bucket
   and is counted separately, so the map never invents coverage. */
import fs from 'fs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';
const dir = process.argv[2] || BANK_INPUT;
const idx = JSON.parse(fs.readFileSync(process.argv[2] ? dir + '/index.json' : BANK_SERVED + '/index.json', 'utf8'));
let items = [];
for (const f of batchNames(dir)) { if (f === '_fixtures.json') continue; items.push(...(JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8')).items || [])); }
const g = items.filter((x) => x.track === 'gulf');
const W = { adult: 40, maternal_child: 30, fundamentals: 20, management: 10 };
const RULES = {
  adult: [
    ['mental / psychiatric', /psych|mental|substance|suicid|dementia|delirium|grief|self_harm/],
    ['community', /communit|public_health|population|home_health|school_nursing|occupational|epidem|district|primary_care/],
    ['critical care', /critical|icu|intensive|ventilat/],
    ['surgical', /surg|postop|post_operative|perioperative|preop|stoma|ileostom|colostom|wound_dehiscence|appendic|cholecyst|hernia|fracture|amputat|drain|orif|laparotom|theatre/],
  ],
  maternal_child: [
    ['gynecology', /gynec|contracept|menopaus|cervical|ovarian|endometri|fibroid|infertil|sexual_health|breast|mammogra|menstrual|hpv/],
    ['neonatal', /neonat|newborn|preterm|nicu|jaundice|apgar|phototherap/],
    ['pediatric surgical', /paediatric_surgical|pediatric_surgical|pyloric|intussusception|hirschsprung|cleft|circumcision|gastroschisis|omphalocele|anorectal|undescended|cryptorchid|hydrocele|torsion|malformation/],
    ['pediatric medical', /paediatric_medical|pediatric_medical|^pediatric$|^paediatric$|child|infant|croup|bronchiolitis|febrile|immunis|weaning|dehydration/],
  ],
  fundamentals: [
    ['pharmacology', /pharmac|medication|drug|insulin|dosage|prescription/],
    ['basic sciences', /acid_base|electrolyte|infection_control|fluid_balance|nutrition|immun|anatomy|physiolog|microbiolog|pathophysiolog|pharmacokinetic/],
    ['physical assessment', /physical_assessment|vital_signs|assessment|auscultation|neurological_obs/],
  ],
  management: [
    ['nursing informatics', /informatic|ehr|electronic_record|telehealth|digital/],
    ['research / EBP', /research|ebp|evidence/],
    ['quality and safety', /quality|safety|incident|governance|adverse/],
    ['teams and interprofessional', /delegat|leader|conflict|sbar|handover|team|prioritis|supervis|ethic|legal/],
  ],
};
const DEFAULT = { adult: 'medical nursing', maternal_child: 'maternity', fundamentals: 'fundamentals of nursing', management: 'resources and coordination' };
const out = {};
for (const sec of Object.keys(W)) {
  const list = g.filter((x) => x.section === sec);
  const counts = {}; const leftovers = {};
  for (const it of list) {
    const t = (it.topic || '').toLowerCase();
    let hit = null;
    for (const [name, re] of RULES[sec]) if (re.test(t)) { hit = name; break; }
    const area = hit || DEFAULT[sec];
    counts[area] = (counts[area] || 0) + 1;
    if (!hit) leftovers[it.topic || '(no topic)'] = (leftovers[it.topic || '(no topic)'] || 0) + 1;
  }
  out[sec] = { items: list.length, share: +(100 * list.length / g.length).toFixed(1), counts, topLeftover: Object.entries(leftovers).sort((a, b) => b[1] - a[1]).slice(0, 8) };
}
console.log(JSON.stringify({ total: g.length, sections: out }, null, 1));
