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
   * This is NOT the lifetime activation code. That one is sixteen characters,
   * is minted by the owner at /admin/, and needs no mailbox: the redeem module
   * (auth/ng-redeem.js) is loaded by index.html and always live. */
  emailCodesEnabled: false,
  /* Email confirmation. OFF means what happens today: an account is created and usable in the
   * same breath, with no email and no code, so nothing about signing up depends on a mailbox.
   * Turn it on only when the sender is live and a code has actually arrived at a real address,
   * because with it on a signup that never gets the code never gets an account. The templates
   * it sends are in docs/account-emails.md and supabase/templates/. */
  emailConfirmationEnabled: false,
  /* Password recovery by email, same rule: it needs a mailer that arrives on its own, so it
   * stays off and the "Forgot your password?" link stays hidden until one exists. */
  passwordRecoveryEnabled: false
};
