/* One way into the account card, shared by every entry point: the nav, the answer gate, the primary
   button on a practice item, and the refusal that meets a Start that cannot open a paper.

   Signed out, that button used to sit disabled while its label promised "Sign in to answer", so the
   one path from wanting to answer a question to having an account dead-ended on a press that did
   nothing. The account bundle arms itself on load, so a press that lands before it is here asks it
   to load and then opens the card. */

export function openAccountCard(mode: 'signin' | 'signup') {
  const a = (window as any).NurseGulfAuth;
  if (a && a.open) { a.open(mode); return; }
  const load = (window as any).__ngLoadAuth;
  if (load) load().then(() => { const b = (window as any).NurseGulfAuth; if (b && b.open) b.open(mode); });
}
