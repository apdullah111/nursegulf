/**
 * Run the CV evaluator over a set of CV texts and return what each one produced.
 *
 * The runner (scripts/cv/check-cases.mjs) reads the case files, bundles this module with esbuild
 * and compares the result with expect.json, so every check in the general reading has a case that
 * fails when the check gets weaker. Nothing here touches the browser or the filesystem: it is the
 * same parseCV and readGeneral the page runs, so a type error here is a type error in the site.
 *
 * THE CLOCK IS PINNED HERE, AND ONLY HERE (1 January 2027). A CV line that ends "Present" counts its
 * months up to the day the code runs (src/cv/parse.ts, nowMonth()), which is right for a reader and
 * wrong for an expectation: on 1 January 2027 fp11-training-word-in-title and fn17-dates-apostrophe
 * both counted 42 months against an expectation of 41, check-cases.mjs exited 1, and every build:site
 * - the nightly's and Cloudflare's - went red on the first of the month, which is why pages.dev sat
 * on the 31 December deploy while its branch carried newer feeds. The site keeps the real clock; this
 * suite pins December 2026, the month its expectations were written in, so a case that ends "Present"
 * measures the same span on every run. Do not repin it to "today": that is the thing that expired.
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

/** The month every case is evaluated in: December 2026 (month is 0-based). */
export const CASE_MONTH = { y: 2026, m: 11 };

const CASE_INSTANT = new Date(CASE_MONTH.y, CASE_MONTH.m, 15, 12, 0, 0).getTime();

/**
 * Run fn with Date frozen at CASE_MONTH. parse.ts reads the clock only through nowMonth(), so this
 * is the whole seam: nothing else in the bundle asks what day it is.
 */
function atCaseMonth<T>(fn: () => T): T {
  const Real = globalThis.Date;
  class PinnedDate extends Real {
    constructor(...args: any[]) {
      if (args.length === 0) super(CASE_INSTANT);
      else super(...(args as [number, number, number]));
    }
    static now(): number {
      return CASE_INSTANT;
    }
  }
  globalThis.Date = PinnedDate as unknown as DateConstructor;
  try {
    return fn();
  } finally {
    globalThis.Date = Real;
  }
}

export function runCases(files: CaseFile[]): Row[] {
  return atCaseMonth(() =>
    files.map(({ case: name, text }) => {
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
    }),
  );
}
