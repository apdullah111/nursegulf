/* Before a timed paper starts, one question: can this page read the answer keys right now?

   On 17 December a quick mock ran to completion on a session whose access token had expired two
   minutes before the attempt began. Nothing at the start looked at the session, so the paper
   started, every key request came back refused, and twenty questions were handed in with nothing
   able to mark them. The reader was told the site could not mark anything.

   The account layer keeps a session object after its token has run out, and its click gate lets the
   click through because a session exists. So the check here is not "is there a session object" but
   "will the project answer for this token": the expiry is read, a stale token is asked to refresh
   once, and one authenticated read settles it. Only an explicit auth refusal counts as an ended
   session. A phone with no signal has a token that is still good, and must not be told its session
   ended.
 */
import { waitForAuthBundle } from './bank';

export type SessionVerdict = 'ok' | 'signed-out' | 'ended';

const api = (): any => (typeof window === 'undefined' ? null : (window as any).NurseGulfAuth);

/** A moment in seconds, from a session that may not have one. */
const expired = (session: any): boolean => {
  const at = Number(session && session.expires_at);
  return Number.isFinite(at) && at > 0 && at * 1000 <= Date.now();
};

export async function checkAttemptSession(): Promise<SessionVerdict> {
  /* The account bundle is a separate download, and a reader who presses Start in the first second of
     a cold load has no session object yet. Reading that as "signed out" would put a sign-in card in
     front of a signed-in reader, so this is the same bounded wait the key path uses. */
  await waitForAuthBundle();
  const auth = api();
  if (!auth || typeof auth.getSession !== 'function') return 'signed-out';
  const session = auth.getSession();
  if (!session || !session.access_token) return 'signed-out';

  if (expired(session)) {
    /* One ask for a fresh token. The layer refreshes in the background while the refresh token
       lives; when it does not, a paper started now is a paper that cannot be marked at the end. */
    try { await auth.client?.auth?.refreshSession?.(); } catch { /* the re-read below decides */ }
    const again = auth.getSession();
    if (!again || !again.access_token || expired(again)) return 'ended';
  }

  /* A token can be refused while it still looks current: revoked on another device, the account
     deleted, the project's key rotated. One authenticated read answers that, and it is the same
     account the key requests are made with, so a session that passes here is one that can fetch a
     key. A network failure is not a refusal: offline, the token is in hand and current, and the
     attempt may start. */
  try {
    const got = await auth.client?.auth?.getUser?.();
    const status = Number(got?.error?.status ?? got?.error?.statusCode ?? 0);
    if (got && got.error && (status === 401 || status === 403)) return 'ended';
  } catch { /* offline: the token is in hand and current */ }
  return 'ok';
}
