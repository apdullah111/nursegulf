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

  /* Activation codes are OFF. The site is static and cannot send email, so a
   * code has to be generated in the database, read by the administrator and
   * sent by hand from the NurseGulf mailbox: too slow to be part of signing up.
   * They come back when the domain is accepted and a real sender exists. No
   * page asks for one while this is false. See supabase/admin-queries.sql for
   * the administrator's side, kept for that day. */
  emailCodesEnabled: false,
  /* Password recovery would also need an email that arrives on its own, so it
   * stays off. While it is false the "Forgot your password?" link is hidden
   * instead of leading to a step that cannot send anything. */
  passwordRecoveryEnabled: false
};
