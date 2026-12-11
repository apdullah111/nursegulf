#!/usr/bin/env node
/**
 * Every pathway page declares which section is its ordered procedure, and the page carries it.
 *
 * The fault this exists for: the plan builder followed a page's sections, so the SNLE plan came
 * out as 27 rows - the reference document with numbers in front of it. The spine has to be the
 * one section that is a sequence, and a page added later with no declaration would quietly bring
 * the 27-row route back. So: every page declares planProcedure; a page that names a section must
 * actually have that section, and that section must carry steps; a page may say 'none', and then
 * the plan for its destination must take its spine from another page.
 *
 * It reads the source, because the pages are TypeScript and this runs before any build.
 */
import fs from 'node:fs';

const FILES = ['src/pathways.tsx', 'src/pathways-egypt.ts', 'src/pathways-snle.ts', 'src/pathways-us.ts'];
const pages = [];
for (const f of FILES) {
  const src = fs.readFileSync(f, 'utf8');
  /* each page object starts at "const <name>: Page = {" or "export const <name>: Page = {" */
  const re = /(?:export )?const (\w+): Page = \{([\s\S]*?)\n\};/g;
  for (const m of src.matchAll(re)) {
    const body = m[2];
    const id = (body.match(/\n  id: '([^']+)'/) || [])[1] || m[1];
    const decl = (body.match(/\n  planProcedure: (.+?),?\n/) || [])[1];
    const norm = decl ? decl.trim().replace(/,$/, '').replace(/^'none'$/, 'none') : null;
    pages.push({ file: f, name: m[1], id, body, decl: norm });
  }
}

const problems = [];
if (!pages.length) problems.push('no pathway page found at all - the reader of this check found nothing to check');
for (const p of pages) {
  if (!p.decl) { problems.push(`${p.id}: no planProcedure declared, so a plan built from it would follow every section`); continue; }
  if (p.decl === 'none') continue;
  const hasSteps = (id) => new RegExp(`\\n      id: '${id}',[\\s\\S]*?steps: \\[`).test(p.body);
  const section = (p.decl.match(/section: '([^']+)'/) || [])[1];
  const listed = (p.decl.match(/sections: \[([^\]]+)\]/) || [])[1];
  if (section && listed) { problems.push(`${p.id}: declares both a section and a list of sections`); continue; }
  if (section && !hasSteps(section)) problems.push(`${p.id}: declares section '${section}' but no such section with steps exists on the page`);
  if (listed) {
    const ids = listed.split(',').map((x) => x.trim().replace(/['"]/g, '')).filter(Boolean);
    if (ids.length < 2) problems.push(`${p.id}: lists fewer than two sections as its procedure`);
    for (const id of ids) if (!hasSteps(id)) problems.push(`${p.id}: lists section '${id}' but no such section with steps exists on the page`);
  }
  if (!section && !listed) problems.push(`${p.id}: planProcedure is neither 'none', a section, nor a list of sections`);
}

if (problems.length) {
  console.error('plan-procedure: refusing the build');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
const sequenced = pages.filter((p) => p.decl && p.decl !== 'none');
const label = (d) => {
  const section = (d.match(/section: '([^']+)'/) || [])[1];
  if (section) return `section:${section}`;
  const listed = (d.match(/sections: \[([^\]]+)\]/) || [])[1];
  return listed ? `sections:${listed.split(',').length}` : 'unknown';
};
console.log(`plan-procedure: ${pages.length} page(s), ${sequenced.length} with an ordered procedure (${sequenced.map((p) => `${p.id}:${label(p.decl)}`).join(', ')})`);
