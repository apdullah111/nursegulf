# The account emails, and the phone number at signup

Written 9 December 2026. Two things: what the site asks a new account for, and every message it
can send that person. Read this with `supabase/templates/` open; the markup there is the copy.

Both switches are on since 10 December 2026 (section 5). The sender is the project's own SMTP: the
NurseGulf mailbox, `nursegulf.eg@gmail.com`, sending as `NurseGulf`. What is not yet turned on is
Supabase's own "Confirm email" switch - that goes on when the bundle that shows the code screen is
published, not before.

## 1. The signup form

What a person sees, in order: Full name, Email, Phone number, Password, the privacy line, Create
account.

- **Phone number is required.** The form will not submit without it, and it is checked for a real
  shape before anything is sent (`^\+[1-9]\d{7,14}$`).
- **Country code: Egypt by default, changeable.** The picker sits inside the phone field, in front
  of the digits, and lists 35 countries, Egypt first, then the Gulf and the rest of the Arab world,
  then the places nurses actually emigrate to. A number typed in full international form (`+44 …`)
  is used exactly as typed and the picker is ignored, so nobody whose country is missing is stuck.
  The trunk zero is dropped: `01012345678` with Egypt selected becomes `+201012345678`, and
  `0512345678` with Saudi Arabia selected becomes `+966512345678`. Before this change any number
  starting with 0 was assumed Egyptian, which silently turned a Gulf number into an Egyptian one.
- **What the number is for: reaching the person about their account.** Nothing else. It is not a
  sign-in, it is not a second factor, it never receives a code, and it does not appear anywhere
  public. Sign-in stays email and password, and turning the number into a login is a separate
  decision for the owner, not something this change quietly starts.
- **Where it is stored.** `public.profiles.phone`, one row per account, copied at signup from the
  signup metadata by the `ng_profile_on_signup` trigger (`supabase/migrations/0001_profiles.sql`).
  Row level security: the row is readable and writable only by the account it belongs to, and not
  at all by anyone signed out. The administrator reads it through the dashboard.
- **On the profile surface.** There is no profile page. The account menu behind the name chip
  shows the name, the email, the phone number the account holds, and Sign out. The number is shown
  back so a person can see what the site has on them, which is what the privacy note promises.
- **Can it be edited?** Not yet. The column is writable by its owner under the existing policy, but
  there is no control for it, because a number that can be replaced by typing a new one is not a
  number you can reach anybody on. Changing it needs the new number confirmed before it replaces
  the old, and that step is not built. Until it is, the account menu shows the number and support
  changes it.
- The privacy line under the fields already names the phone and is unchanged.

## 2. The emails

Three, and only the first two can be sent by the site as it is built. Each one: short, plain,
product named once, the thing the person needs at the top, no logo, no image, no button, one line
of small print. They are written to read like a person wrote them, which mostly means short
sentences and no throat-clearing.

### a. The code, on signup — `supabase/templates/confirmation.html`

Sent when email confirmation is on and someone creates an account.
**Subject:** `Your NurseGulf code is {{ .Token }}` (the code in the subject line, so it can be read
from the inbox list without opening the message).

> Welcome to NurseGulf.
>
> Your code is **{{ .Token }}**
>
> Enter it on the page where you signed up. The code works once and expires in one hour.
>
> If you did not create this account, ignore this email.

This email is also the welcome. Two emails for one signup is one too many, and the greeting is the
first line, so the third message below has nothing to add on day one.

### b. The reset code — `supabase/templates/recovery.html`

Sent when someone asks for a password reset. **A code, not a link** (owner's decision, 10 December
2026): the ordinary case is a phone, with the site in one browser and the mailbox in another, and a
link has to be opened in the browser the reset started in.
**Subject:** `Your NurseGulf reset code is {{ .Token }}`

> We got a request to reset the password on your NurseGulf account.
>
> Your code
>
> **{{ .Token }}**
>
> Enter it on the NurseGulf page where you asked to reset, then choose a new password. The code
> works once and expires in one hour.
>
> Team NurseGulf
> Nourhan Adel
> Content
>
> If you did not ask for this, ignore this email. Your password has not changed.

### c. The welcome — `supabase/templates/welcome.html`

**Subject:** `Welcome to NurseGulf`

> Your account is ready.
>
> Your answers and progress are saved to it, so they follow you to any device you sign in on.
>
> Start with Practice for a set of questions at your own pace, or take a Mock when you want the
> exam conditions. Anything you get wrong is kept in Mistakes until you get it right.
>
> [Open NurseGulf]({{ .SiteURL }})

**Not sent, and it cannot be sent from this site as it stands.** The site is a static bundle in the
browser; the only mailer attached to it is Supabase's auth mail, which sends the code and the reset
link and nothing else. A third email needs a server-side sender: a Supabase edge function called
once after the code is confirmed, or an Auth send-email hook. Sending it from the browser instead
would mean a mail key sitting in a public page. The copy is written and kept so the day that
function exists there is nothing left to decide.

## 3. What the person sees at each step

With both switches on:

1. **Create account.** Name, email, phone with the country picker, password, privacy line.
2. **Check your email.** The dialog says which address the code went to. One large field, a
   Confirm button, and one quiet line of status that reads "Code sent" and then "Code resent". The
   field takes six to eight digits and sends nothing until Confirm is pressed: the code length is a
   project setting (it was 8 and is being set to 6), and a box that took only six would lock
   everyone out the day that setting drifted back.

   **The code keeps itself coming, without ever cancelling the one already sent.** Three automatic
   sends at 60, 120 and 180 seconds after the screen opens, then it stops. The rule that matters
   more than the count: an automatic send never fires while the person is typing or has just tried
   a code, because a new code makes the old one dead, and the old one is the one they are reading
   out of their inbox. Typing pauses the clock; the minute starts again a minute after the last
   keystroke. A wrong code is the exception and earns a fresh one straight away, since the one they
   have is known to be wrong. Nothing at all is sent while the tab is hidden, so an abandoned tab
   cannot spend the sending quota real signups need. After 24 hours without a signup the three
   come back. "Nothing yet? Check your spam folder, or Send a new code" stays as a quiet fallback
   with its own three, for the person whose first email went to spam and who has nothing to lose by
   asking again. The spam line is there because a mailbox provider sending on the site's behalf
   lands in spam often enough that a person who never looks has no way to know a code exists. Two
   tabs on the same address share one counter through `localStorage`, so neither can cancel the
   other's code.
3. **You are in.** The usual welcome screen, then the practice item they were trying to reach
   opens by itself.
4. **Sign in.** Email and password. A wrong password says the two do not match; an account that
   never confirmed goes to the code screen rather than to an address to write to.
5. **Forgot your password.** Email field, "Send the code", then "Check your email": one field for
   the six-digit code, one quiet line saying it works once and expires in one hour, a "Send a new
   code" line and "Back to sign in". The same screen whether or not the address has an account, so
   it cannot be used to find out who is registered.
6. **The code, then the password.** The code is checked on the spot; a wrong one is a sentence under
   the field and nothing else, an expired one says to ask for a new one. A good one opens "Choose a
   new password": the new password twice, then the account is signed in.

With the switches off: step 1 creates the account and signs the person in on the spot; there is
no step 2; "Forgot your password?" is hidden and the reset screen still says to write to the
support address. That is the behaviour to go back to by flipping the two flags if the sender ever
fails, and it is why they are flags and not deletions.

### How fast the code arrives

The number that matters is from pressing Create account to the code landing in the inbox. Only part
of that is ours, and only part of it can be measured before the sender is live:

| Leg | Where it is spent | Measured? |
| --- | --- | --- |
| Press Create account → the code screen | the browser, one request to Supabase | yes: under 300 ms against the stubbed client in `tests/auth-harness/` |
| Supabase accepting the signup and handing the message to SMTP | the Supabase project | no: needs the live project |
| SMTP to the inbox | the mailbox lane's sender | no: needs a real send |

The harness runs a stubbed auth client with no mail server in it, so the last two legs cannot be
timed there, and no number is claimed for them. The one honest way to get the whole figure is to
create an account on the live site with the confirmation switch on and time it at the inbox. If
that figure is slow, the fix is on the sending side: SPF, DKIM and DMARC on the sending domain, and
a warm-up period for a new mailbox. That is the mailbox lane's, not this patch's.

## 4. What the Supabase project has to say

These are settings, not code, and they live in the dashboard. They must agree with the sentences
in the templates.

| Setting | Where | Value the copy assumes |
| --- | --- | --- |
| Sender name / address | Authentication → Emails → SMTP Settings | `NurseGulf` / the sending mailbox |
| Confirm signup template | Authentication → Emails → Templates | subject and body from `confirmation.html` |
| Reset password template | Authentication → Emails → Templates | subject and body from `recovery.html` |
| Email OTP expiration | Authentication → Rate Limits | 3600 seconds (the templates say "one hour") |
| Email OTP length | Authentication → Providers → Email | 6, which is what the copy says; the code field accepts 6 to 8 either way |
| Site URL / redirect allow-list | Authentication → URL Configuration | the live site origin, plus its directory |
| Email rate limit | Authentication → Rate Limits | 30/hour once custom SMTP is on; raise as signups grow |

If the expiry is changed from one hour, the two sentences that mention one hour change with it.

## 5. The two switches

`public/auth/config.js`, both **on** since 10 December 2026 (owner's decision: an account is the
only thing the site asks for, and the address on it has to be one somebody can read):

- `emailConfirmationEnabled` — true. Signup sends the six-digit code and the account is confirmed
  with it.
- `passwordRecoveryEnabled` — true. It controls the "Forgot your password?" link and the two reset
  screens.

They are read once, at load. The server side must agree: Supabase's "Confirm email" switch has to
be on for the signup code to be required, and it is turned on at publish time rather than before,
because a bundle that does not yet know about the code screen would leave new signups unable to
sign in.

## 6. Not done

- The welcome email is not wired to a send, for the reason above.
- The phone number cannot be changed by the person yet.
- The other Supabase templates (magic link, change email, reauthentication, invite) are unused by
  the site and were left alone.
- The reset code is tested end to end against the live project (a code asked for, received at the
  mailbox, entered, and a new password set). The signup code is tested against the stubbed client
  only, because Supabase's "Confirm email" switch is off until the new bundle is published: with it
  on and an old bundle live, a new signup could not sign in.
- Time to inbox is not measured. Only the browser half is (see above); the sending half needs the
  live sender.
- The screen says "Six-digit code" while the field takes six to eight. That matches the project
  setting the mailbox lane is applying; if the setting ever goes back to eight, the words are the
  part that would need changing, not the box.

## 7. The sign-off, on every message

Every message NurseGulf sends ends with the same line, on its own line, and then a named person:

    Team NurseGulf
    Nourhan Adel
    Content

All four templates carry it: the code email, the reset link, the welcome, and the lifetime
activation. In the markup it is the last line of the message and the small print sits under it as
the legal footer, so the sentence a person reads last is the sign-off. A new template is not
finished until it has one.

**One name, not a list.** A company line invites nothing; a name invites a reply, and that is the
point of it. So the signatory is a single person, her role under her name, and nothing else: no
credentials, no degrees, no years of experience, no clinical titles, and never a photograph. The
owner's rule is that the site invents no qualification and puts no real face to an invented name.

**Who signs is computed, never chosen.** `public/team/roster.js` holds the only copy of the pool,
and `ngSignatory()` returns the woman for a given week: one name per calendar week, cycling the
pool in order, derived from the date alone. The same week therefore always gives the same name, on
the team page and on a letter, with no stored state to drift. Two letters to the same person in the
same week come from the same signatory. The team page shows the week's signatory as its first
woman, so a letter is never signed by somebody the page does not show.

The lifetime activation is signed this way, by substitution. The three auth templates carry a fixed
name and role instead, because Supabase's mailer cannot compute a week; refresh that name when the
roster turns. Either way the name and role must match `roster.js` exactly.

**Replies must land somewhere a person reads.** The letters are sent from `nursegulf.eg@gmail.com`
and the reply-to is set to that same mailbox, so a reply reaches a person rather than a void. Any
future sender - an edge function, a provider - has to keep that true: if the From address is ever
something other than a monitored mailbox, set Reply-To to `nursegulf.eg@gmail.com` explicitly.

## 8. The lifetime activation email — `supabase/templates/lifetime.html`

The one email that is not a signup email: it tells a person that lifetime access has been granted,
and it carries the sixteen-character code that turns it on. It is sent by hand today, from the
NurseGulf mailbox, one per person, with a code minted for that person at `/admin/`.

- **Subject:** `Lifetime access to NurseGulf, activated`
- **Two substitutions and nothing else:** the person's name, and the code on its own line.
- **What it promises** is the site as it is: the practice banks, the interview bank, the books and
  documents, the jobs feed, the scholarships feed, the hospital directory. Every one of those is a
  live page; if a benefit is ever added to or removed from the site, the list in this letter changes
  with it, because a letter that promises something the site does not do is worse than no letter.
- **The activation address** it names has to resolve and has to have the redeem box on it. That is
  `public/redeem/index.html`, which opens the same dialog the account menu opens and takes the code
  straight from the link.
- **Why it is not automated:** the site is a static bundle with no server-side sender. The day one
  exists, it calls `public.ng_mint_lifetime_code()` and sends this body; nothing in the words changes.
