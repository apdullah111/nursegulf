/* Resuming an attempt that was interrupted on its scheduled break.

   The stored attempt carries an absolute breakEndsAt while the break is running, but a breakRemainingMs
   only when the candidate left through the mock screen (leaveExam measures it). A reload stores the
   deadline and nothing else. The old resume arithmetic rebuilt the deadline as `now + breakRemainingMs`,
   which for the reload case is `now + 0`: the break looked expired the instant it mounted, the shell
   ended it, and the candidate landed in the next section with a full clock and the break unspent.

   So: a break resumes on its stored deadline when that deadline is still ahead, on the measured time
   left when one was stored, and on its stored (already past) deadline otherwise - which keeps the
   behaviour that was already right, where a break whose time has genuinely run out goes straight to
   the next section with a full clock.

   breakUsed is deliberately not part of this: a break resumed by the phase must not be marked used,
   because breakUsed true at the start of a break is exactly what makes a deliberate skip and a resume
   indistinguishable. */
export type StoredBreak = {
  phase?: 'exam' | 'break';
  breakEndsAt?: number;
  breakRemainingMs?: number;
};

export function breakEndsAtOnResume(saved: StoredBreak, now: number): number | undefined {
  if (saved.phase !== 'break') return saved.breakEndsAt;
  if (saved.breakRemainingMs != null) return now + saved.breakRemainingMs;
  return saved.breakEndsAt;
}

/* What the result screen says about a paper that ended on its clock.

   The numbers it used to print were the current block's, described as the paper's: a two-block quick
   mock told a candidate "The paper's time limit was 12 minutes" about a paper of two twelve-minute
   blocks, and gave an expiry moment that was the block's clock rather than the paper's. So on a
   multi-block paper the sentence names the block that ran out and stops there - that length is a
   fact, the paper's total is not the number the clock was given - and the expiry moment is given
   only where the deadline in the result really is the paper's own. */
const limitWords = (ms: number) => {
  const m = ms / 60000;
  const shown = Number.isInteger(m) ? String(m) : m.toFixed(1);
  return `${shown} ${shown === '1' ? 'minute' : 'minutes'}`;
};

const moment = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export type TimeoutResult = { limitMs?: number; deadline?: number; part?: number; blocks?: number };

export function timeoutSentence(result: TimeoutResult): string {
  const blocks = result.blocks ?? 1;
  const hasLimit = typeof result.limitMs === 'number' && result.limitMs > 0;
  if (blocks > 1) {
    const block = (result.part ?? 0) + 1;
    return 'Time ran out.' + (hasLimit ? ` Block ${block} of ${blocks} ran out of its ${limitWords(result.limitMs as number)}.` : '');
  }
  let out = 'Time ran out.';
  if (hasLimit) out += ` The paper's time limit was ${limitWords(result.limitMs as number)}.`;
  if (typeof result.deadline === 'number') out += ` It expired on ${moment(result.deadline)}.`;
  return out;
}
