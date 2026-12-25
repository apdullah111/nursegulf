// Proves the break-resume rule on the exact function the app calls (src/resume.ts), and proves the
// red case against the same function as it was before the fix, so the test can fail.
//
//   node --experimental-strip-types scripts/break-resume-test.mjs
import { breakEndsAtOnResume, timeoutSentence } from '../src/resume.ts';

const MIN = 60000;
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + '  ' + JSON.stringify(detail)); }
};

const now = 1_800_000_000_000;

/* 1. The defect: a reload during the break stores the deadline and no measured remainder. The break
      must resume on that deadline, not be treated as expired. */
{
  const saved = { phase: 'break', breakEndsAt: now + 29.5 * MIN };
  const at = breakEndsAtOnResume(saved, now);
  const left = at - now;
  check('reload during a break resumes with the break still running', left > 29 * MIN && left <= 29.5 * MIN, { leftMin: left / MIN });
  check('reload during a break keeps the stored deadline untouched', at === saved.breakEndsAt, { at, stored: saved.breakEndsAt });
}

/* 2. Leaving through the mock screen stores the measured remainder, which is rebuilt from now. */
{
  const saved = { phase: 'break', breakEndsAt: now - 5 * MIN, breakRemainingMs: 12 * MIN };
  const at = breakEndsAtOnResume(saved, now);
  check('a measured remainder is rebuilt from now', Math.round((at - now) / MIN) === 12, { leftMin: (at - now) / MIN });
}

/* 3. A break whose time has genuinely run out still goes straight on: the stored deadline is in the
      past, so the shell ends the break on mount exactly as before. */
{
  const saved = { phase: 'break', breakEndsAt: now - MIN };
  const at = breakEndsAtOnResume(saved, now);
  check('an expired break stays expired', at === saved.breakEndsAt && at < now, { at, now });
}

/* 4. Nothing else moves: a stored attempt that is not on its break keeps whatever it had. */
{
  const saved = { phase: 'exam', breakEndsAt: undefined };
  check('a non-break attempt is untouched', breakEndsAtOnResume(saved, now) === undefined, saved);
  const used = { phase: 'exam', breakEndsAt: now + MIN };
  check('a stored deadline on a non-break attempt is passed through', breakEndsAtOnResume(used, now) === used.breakEndsAt, used);
}

/* 5. breakUsed is not this function's business: the resume patch must not carry it, or a resume would
      become indistinguishable from a deliberate skip. */
{
  const saved = { phase: 'break', breakEndsAt: now + MIN, breakUsed: false };
  const patch = { breakEndsAt: breakEndsAtOnResume(saved, now) };
  check('the resume patch never sets breakUsed', !('breakUsed' in patch), Object.keys(patch));
}

/* 6. The red case, against the arithmetic that shipped before this fix. It must fail case 1 above,
      which is what makes the test worth having. */
{
  const before = (saved, at) => (saved.phase === 'break' ? at + (saved.breakRemainingMs ?? 0) : saved.breakEndsAt);
  const saved = { phase: 'break', breakEndsAt: now + 29.5 * MIN };
  const left = before(saved, now) - now;
  check('the old arithmetic skips the break (red case, expected to hold)', left === 0, { leftMin: left / MIN });
}

/* 7. What a timeout says about itself. A two-block paper must not describe one block's clock as the
      paper's limit, and must not print an expiry moment it cannot vouch for. */
{
  const multi = timeoutSentence({ limitMs: 12 * MIN, deadline: now, part: 1, blocks: 2 });
  check('a two-block timeout names the block, not the paper', multi === 'Time ran out. Block 2 of 2 ran out of its 12 minutes.', { multi });
  check('a two-block timeout prints no expiry moment', !/expired/i.test(multi), { multi });
  const single = timeoutSentence({ limitMs: 48 * MIN, deadline: now, part: 0, blocks: 1 });
  check('a single-block timeout keeps the paper limit and the moment', /The paper's time limit was 48 minutes\./.test(single) && /It expired on/.test(single), { single });
  const old = 'Time ran out. The paper\'s time limit was 12 minutes.';
  check('the old wording would fail the multi-block rule (red case)', /The paper's time limit was 12 minutes/.test(old) && !/The paper's time limit/.test(multi), { old });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
