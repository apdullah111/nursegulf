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
