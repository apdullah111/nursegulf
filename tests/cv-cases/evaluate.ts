/**
 * Run the CV evaluator over a set of CV texts and return what each one produced.
 *
 * The runner (scripts/cv/check-cases.mjs) reads the case files, bundles this module with esbuild
 * and compares the result with expect.json, so every check in the general reading has a case that
 * fails when the check gets weaker. Nothing here touches the browser or the filesystem: it is the
 * same parseCV and readGeneral the page runs, so a type error here is a type error in the site.
 */
import { parseCV } from '../../src/cv/parse';
import { readGeneral } from '../../src/cv/general';

export type CaseFile = { case: string; text: string };

export type Row = {
  case: string;
  name: string;
  phone: string;
  words: number;
  employers: number;
  months: number;
  certs: number;
  fail: string[];
  pass: string[];
};

export function runCases(files: CaseFile[]): Row[] {
  return files.map(({ case: name, text }) => {
    const p = parseCV(text);
    const g = readGeneral(p);
    return {
      case: name,
      name: p.identity.name,
      phone: p.identity.phone,
      words: p.wordCount,
      employers: p.experience.employers.length,
      months: p.experience.months,
      certs: p.certificates.length,
      fail: g.checks.filter((c) => !c.ok).map((c) => c.id),
      pass: g.checks.filter((c) => c.ok).map((c) => c.id),
    };
  });
}
