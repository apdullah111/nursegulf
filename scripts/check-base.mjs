#!/usr/bin/env node
/**
 * Refuses a build whose page points at a base path the host does not serve.
 *
 * WHY THIS EXISTS. On 23 December 2026 a build-config carry put source's '/nursegulf/' base into
 * cf-root, which Cloudflare serves at the root. The build succeeded, the host published it, and every
 * asset URL in the page 404'd - the site was broken for seven minutes on its primary host. Nothing in
 * the chain asked whether the page a build had just written could resolve its own assets.
 *
 * So this runs immediately after `vite build`, before the prerenderer multiplies the page across every
 * route, and it compares the built page's own references with the base this tree resolves through
 * scripts/host-base.mjs. It is deliberately a check on the BUILT BYTES rather than on the config: a
 * config that says one thing and a build that does another is exactly the shape that shipped.
 *
 * It fails closed. A page it cannot read, or one carrying no absolute references at all, is a refusal
 * with the reason named - "I could not see" is never a pass.
 *
 * usage: node scripts/check-base.mjs [--dist dist]
 */
import fs from 'node:fs';
import path from 'node:path';
import { hostBaseInfo, hostBaseMarker } from './host-base.mjs';

const args = process.argv.slice(2);
const distAt = args.indexOf('--dist');
const DIST = path.resolve(distAt >= 0 ? args[distAt + 1] : 'dist');
const PAGE = path.join(DIST, 'index.html');

const { base, from } = hostBaseInfo();
const marker = hostBaseMarker().pathname;

/* --self-test: six cases against a temp dist, asserting the EXIT CODE rather than the words. A check
   whose red case has never been seen red is not a check, and this one's first red case passed. */
if (process.argv.includes('--self-test')) {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-base-'));
  const page = (html) => {
    fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
  };
  const exitOf = (env) => {
    try {
      execFileSync(process.execPath, [process.argv[1], '--dist', path.join(root, 'dist')], {
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
      });
      return 0;
    } catch (e) {
      return e.status;
    }
  };
  const ok =
    '<link rel="stylesheet" href="BASEassets/index-abc.css"><script type="module" src="BASEassets/index-abc.js"></script>';
  const cases = [
    ['root page on the root host', () => page(ok.replaceAll('BASE', '/')), { SITE_BASE: '/' }, 0],
    ['subpath page on the root host', () => page(ok.replaceAll('BASE', '/nursegulf/')), { SITE_BASE: '/' }, 1],
    ['subpath page on the subpath host', () => page(ok.replaceAll('BASE', '/nursegulf/')), { SITE_BASE: '/nursegulf/' }, 0],
    ['root page on the subpath host', () => page(ok.replaceAll('BASE', '/')), { SITE_BASE: '/nursegulf/' }, 1],
    ['no page at all', () => fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true }), { SITE_BASE: '/' }, 1],
    ['page with no absolute references', () => page('<p>hello</p>'), { SITE_BASE: '/' }, 1],
  ];
  let bad = 0;
  for (const [name, setup, env, want] of cases) {
    setup();
    const got = exitOf(env);
    if (got !== want) bad++;
    console.log(`  ${got === want ? 'ok   ' : 'WRONG'}  ${name}: exit ${got}, wanted ${want}`);
  }
  fs.rmSync(root, { recursive: true, force: true });
  console.log(bad ? `check-base self-test: ${bad} case(s) disagree` : 'check-base self-test: all 6 cases agree');
  process.exit(bad ? 1 : 0);
}

if (!fs.existsSync(PAGE)) {
  console.error(`check-base: REFUSED - ${PAGE} does not exist, so there is no built page to check.`);
  process.exit(1);
}
const html = fs.readFileSync(PAGE, 'utf8');

/* Every absolute reference the page makes: href, src and the modulepreload/content forms. Relative
   and data: references are not this check's business; an absolute one is a claim about the base. */
const refs = [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]);
if (refs.length < 2) {
  console.error(
    `check-base: REFUSED - the built page carries ${refs.length} absolute reference(s), which is too few ` +
      `to judge the base by. Expected the entry script and its stylesheet at least.`
  );
  process.exit(1);
}

/* THE TRAP THIS CHECK FELL INTO ON ITS FIRST RUN, kept because it is the whole difficulty: every
   absolute reference starts with "/", so "does it start with the base" is TRUE for a page built with
   "/nursegulf/" on a host that resolves "/" - the check passed the exact page it exists to refuse. So a
   reference is wrong if it starts with a base that is a MORE SPECIFIC path than the one this tree
   resolves. */
const CANDIDATE_BASES = ['/', '/nursegulf/'];
const tooSpecific = CANDIDATE_BASES.filter((b) => b !== base && b.length > base.length);
const wrong = refs.filter((r) => !r.startsWith(base) || tooSpecific.some((b) => r.startsWith(b)));
if (wrong.length) {
  const shown = wrong.slice(0, 8).map((r) => `    ${r}`).join('\n');
  console.error(
    `check-base: REFUSED - ${wrong.length} of ${refs.length} reference(s) in the built page do not start ` +
      `with the base this tree resolves to.\n\n  base:  ${base}\n  from:  ${from}\n  marker: ${marker} ` +
      `${fs.existsSync(marker) ? '(present)' : '(absent)'}\n\n${shown}` +
      (wrong.length > 8 ? `\n    ... ${wrong.length - 8} more` : '') +
      `\n\n  A page whose references do not resolve is a page with no stylesheet and no script. Fix the ` +
      `base where it is decided (scripts/host-base.mjs: SITE_BASE, deploy/host-base, or the fallback), ` +
      `not here.`
  );
  process.exit(1);
}

/* The base is not the only way to get this wrong: a page can carry the right prefix on the wrong
   number of references. The entry script must be there, at the base, or the page renders nothing. */
const entry = refs.find(
  (r) => r.startsWith(`${base}assets/index-`) && /^[A-Za-z0-9_-]+\.js$/.test(r.slice(`${base}assets/index-`.length))
);
if (!entry) {
  console.error(
    `check-base: REFUSED - the built page carries no entry script under "${base}". References found:\n` +
      refs.slice(0, 8).map((r) => `    ${r}`).join('\n')
  );
  process.exit(1);
}

console.log(`check-base ok: ${refs.length} reference(s), all under "${base}" (${from}); entry ${entry}`);
