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
  supportEmail: 'nursegulf@mailfence.com',

  /* Verification codes are ON. The site is static and cannot send email, so the
   * code is generated in the database, read by the administrator and sent by
   * hand from the NurseGulf mailbox. The browser asks for a code and submits
   * one; it can never read the table. See supabase/admin-queries.sql for the
   * administrator's side. */
  emailCodesEnabled: true,
  /* Password recovery would also need an email that arrives on its own, so it
   * stays off. While it is false the "Forgot your password?" link is hidden
   * instead of leading to a step that cannot send anything. */
  passwordRecoveryEnabled: false,

  /* How long "Ask for a new code" stays disabled, in seconds. Long, because a
   * person has to read the request and send the code by hand. The database
   * refuses a second code within 60 seconds of the last one anyway. */
  resendSeconds: 300,
  /* Digits in the emailed code. Supabase sends 6 by default; change both
   * sides together if you change the project setting. */
  codeLength: 6
};
