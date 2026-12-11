// @ts-nocheck - node-side harness; the app tsconfig has no node types.
import { snlePage } from '../src/pathways-snle';
import { procedureSteps } from '../src/pathway-procedure';
import { composePlan, encodeAnswers, decodeAnswers } from '../src/plan';
import fs from 'fs';
const jobs = JSON.parse(fs.readFileSync('public/jobs/index.json','utf8'));
const saudi = (jobs.countries||[]).find((c:any)=>/saudi/i.test(c.name||''));
/* the same reader the page uses, so the test cannot drift from what a reader sees */
const steps = procedureSteps(snlePage as any);
const answers = { stage:'student' as const, path:'snle' as const, aim:'licence' as const };
const r = composePlan(answers, {
  pathway: { id:'snle', title: snlePage.title, checked: snlePage.checked, steps },
  jobsByPath: { snle: saudi?.count ?? 0 },
  practiceByPath: { snle: { label:'the Saudi SNLE bank', href:'/practice/' } },
  gulfCoursesHref: '/courses/',
});
console.log('query:', encodeAnswers(answers), '| roundtrip:', JSON.stringify(decodeAnswers('?'+encodeAnswers(answers))));
if ('refusal' in r) { console.log('REFUSAL', r.refusal); process.exit(0); }
console.log('TITLE:', r.plan.title);
console.log('FROM:', r.plan.composedFrom.page, r.plan.composedFrom.checked);
console.log('STEPS:', r.plan.steps.length);
for (const s of r.plan.steps) console.log(`${s.n}. [${s.kind}] ${s.title} -> ${s.href||'(no link)'}${s.gap?' GAP: '+s.gap.slice(0,60):''}`);
console.log('STANDING:', r.plan.standing);
const bad = composePlan({stage:'licensed',path:'nclex',aim:'job'}, { jobsByPath:{nclex:0}, practiceByPath:{} });
console.log('NO-PATHWAY CASE:', 'refusal' in bad ? bad.refusal : 'PRODUCED A PLAN (wrong)');
