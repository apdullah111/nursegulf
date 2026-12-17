/* The paper did not start, and this says why and what to do about it.

   It sits at the control that was pressed, not at the top of the page: the reader who just pressed
   Start is looking at the card they pressed. Signed out it asks for an account. A session that has
   ended asks for the sign-in, not a second account: the account is there and the token is not.

   This is the second half of one decision. The account layer's click gate already stops a visitor
   with no account at all; this covers the session that is still on the page and no longer answers,
   which the gate cannot see because a session object exists. */
import React from 'react';
import { openAccountCard } from './accountCard';

export type StartGate = 'signed-out' | 'ended' | null;

export function StartGateCard({ kind, onClear }: { kind: StartGate; onClear?: () => void }) {
  if (!kind) return null;
  const ended = kind === 'ended';
  return (
    <div className="card pad" role="alert" style={{ marginBottom: 18 }} data-start-gate={kind}>
      <h3>{ended ? 'Your session has ended, so this paper was not started.' : 'Sign in to start a mock exam.'}</h3>
      <p className="sub" style={{ margin: '6px 0 0' }}>
        {ended
          ? 'This browser is signed out of your account, and a mock is marked with your account, so a paper started now could not be marked at the end. Sign in and start it again: nothing has been used up.'
          : 'Sitting a mock needs an account. It is free, and it is what keeps your score and your progress.'}
      </p>
      <div className="actions" style={{ marginTop: 14 }}>
        <button type="button" className="btn p" data-auth-open="" onClick={() => openAccountCard('signin')}>Sign in</button>
        {!ended && (
          <button type="button" className="btn s" data-auth-open="" onClick={() => openAccountCard('signup')}>Create an account</button>
        )}
        {onClear && (
          <button type="button" className="btn s" onClick={onClear}>Not now</button>
        )}
      </div>
    </div>
  );
}
