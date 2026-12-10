/* NurseGulf accounts - public configuration.
 *
 * These two values are the project URL and the PUBLISHABLE (anon) key.
 * They are designed to be public: they only identify the project, and every
 * table is protected by row level security. NEVER put the service_role /
 * secret key here or anywhere else in this repository - it bypasses RLS.
 *
 * Fill these in from Supabase: Project Settings -> API.
 */
window.NURSEGULF_AUTH = {
  supabaseUrl: 'https://nqvloooqjaxdhyasmlvr.supabase.co',
  supabaseAnonKey: 'sb_publishable_A4FwNJlfVmdBnalGgp3dFg_RgB_J8Ax',

  brandName: 'NurseGulf',
  supportEmail: 'nursegulf.eg@gmail.com',

  /* The six-digit signup verification codes are OFF. The site is static and
   * cannot send email, so a code has to be generated in the database, read by
   * the administrator and sent by hand from the NurseGulf mailbox: too slow to
   * be part of signing up. They come back when the domain is accepted and a real
   * sender exists. No page asks for one while this is false. See
   * supabase/admin-queries.sql for the administrator's side, kept for that day.
   *
   * This is NOT the lifetime activation code. That one is sixteen characters and was minted by the
   * owner at /admin/. Since 10 December 2026 it unlocks nothing: the site is free and its module,
   * auth/ng-redeem.js, is no longer loaded by any page. */
  emailCodesEnabled: false,
  /* Email confirmation. OFF in this publish, and turned on by a second one-line change only
   * after the bundle is live AND the project's "Confirm email" switch is on. The two have to
   * move together: with this on and the switch off, a signup waits on a code screen for an email
   * nothing will send; with the switch on and this off, a signup gets no session and cannot sign
   * in. When both are on, an account is created and then confirmed with a six-digit code sent to
   * the address, so the address on an account is one somebody can actually read. The sender is
   * the project's own SMTP (the NurseGulf mailbox), the template is in
   * supabase/templates/confirmation.html, and the code lives one hour. */
  /* ON from 10 December 2026, and the project's Confirm email switch follows this line, never
   * the other way round: this ships first, the dashboard switch is turned on once both hosts
   * serve this file. To undo it in a hurry, turn the project switch off first and this line
   * false second - see docs/account-emails.md, "The two switches". */
  emailConfirmationEnabled: true,
  /* Password recovery. ON for the same reason and on the same sender: "Forgot your password?"
   * sends a six-digit code, the person enters it here, and then sets a new password twice. A
   * code, not a link, so the reset works from a phone that cannot open a link in the same
   * browser. */
  passwordRecoveryEnabled: true
};
