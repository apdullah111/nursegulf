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
  supportEmail: 'apdullahhassan8@gmail.com',

  /* Email codes are OFF for now. The Supabase project has "Confirm email"
   * turned off, so a signup comes back already signed in and the code screen
   * is skipped. The code screen, the resend clock and the two email templates
   * in supabase/email-templates stay in the repo. To switch codes back on:
   * turn "Confirm email" on in Supabase, set up a mailer, then set both flags
   * below to true. No other change is needed: signup shows the code screen
   * only when Supabase returns no session. */
  emailCodesEnabled: false,
  /* Password recovery sends a code by email, so it is off until codes are on.
   * While it is false the "Forgot your password?" link is hidden instead of
   * leading to a step that cannot send anything. */
  passwordRecoveryEnabled: false,

  /* How long the "send a new code" button stays disabled, in seconds. */
  resendSeconds: 45,
  /* Digits in the emailed code. Supabase sends 6 by default; change both
   * sides together if you change the project setting. */
  codeLength: 6
};
