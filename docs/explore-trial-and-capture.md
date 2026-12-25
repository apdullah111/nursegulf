# Explore mode, the trial, and screenshots

Design only, 9 December 2026. Nothing here is built. The card requirement that arrived with these
three was refused by the owner's agent before it reached this file: no card number, no CVV, and no
card form that posts to a NurseGulf backend. Section 2 says what replaces it.

---

## 1. Explore mode

### The shape

Not a wall. A visitor sees the whole site: every section, every page, the real prices, the real
counts. What changes is what a click does. The content is visible; the door is closed.

Three states, decided by the account, not by the page:

| State | Who | What opens |
| --- | --- | --- |
| `visitor` | not signed in, or signed in with no plan | free-forever surfaces open; Gulf Ready surfaces render but every action asks for the trial |
| `trial` | inside the seven days | everything open, with the days left shown once a session |
| `entitled` | subscription or lifetime code | everything open, no prompts |

### The free-forever list is explicit, in one place

The risk in explore mode is not that it is too closed. It is that a gate written later quietly
locks something the owner promised stays free. So the free surfaces are named once, in
`FREE_FOREVER`, and the gate reads that list rather than inferring:

    bank practice and the practice loop     books
    documents                               jobs
    scholarships                            courses
    events                                  the hospital directory
    interview study and test modes          pathways

A surface not on that list is premium by default, which is the safe direction: a new premium page
fails closed, and a new free page fails loudly in the test below rather than silently.

`scripts/explore-test.mjs` walks `FREE_FOREVER` and asserts `can()` is true for `visitor` on every
entry, so the day somebody adds a gate that catches `/jobs/`, the build stops.

### What a click does

One module, `src/access.ts`, exports `useAccess()` and `can(action)`. Components ask it; there is no
route guard anywhere, because a route guard turns explore mode into a wall and also breaks the
prerender.

- **Action buttons** (start a mock, open a report, resume) stay focusable and say what they are.
  They are not `disabled`, which hides them from keyboard and screen-reader users and reads as
  broken. They carry `aria-disabled="true"` and on activation open one small sheet: what the
  feature does, the price, and two buttons, `Start the 7-day trial` and `See what is included`.
- **Content links** keep their `href`, so crawlers and the sitemap still see the section, and the
  click is intercepted for a `visitor`. The link is not removed: the owner wants people to see the
  product exists.
- **One prompt per session.** The sheet is remembered in `sessionStorage` so a visitor browsing
  twelve items is asked once, not twelve times. The counter is per surface, not per item.

### What explore mode must never do

- Hide a section, a price or a count. If the point is that people see what they are buying, blurring
  it defeats the exercise.
- Put a modal over the free surfaces. Ever. That is the failure the `FREE_FOREVER` test exists for.
- Ask for an account before the visitor has seen anything worth having.

---

## 2. The trial, and the card

### A trial is not a subscription

No recurring charge is scheduled at signup. The record holds:

    trial_started_at, trial_ends_at,
    card_token, card_last4, card_brand, card_expiry_month, card_expiry_year,
    provider ('paymob'), provider_customer_ref

That is the whole card footprint. No PAN, no CVV, no full expiry in the clear beyond the month and
year the provider itself returns, no cardholder name beyond what the provider echoes.

When the trial ends the account drops to `visitor` unless the person chose a term and paid. There is
no silent conversion, and the email that says so goes out on day six.

### The card never touches our origin

Two supported routes, both of them Paymob's, both of them keeping the card off our page:

- **Unified Checkout** (redirect): we create an intention, the browser leaves for Paymob's page,
  Paymob returns the result to a callback.
- **Pixel** (embedded): Paymob's own iframe, so the fields are in their document, not ours.

Either way the card number is entered into a document served by Paymob. Our page never has the
input, so our JavaScript cannot read it and our database cannot receive it. The build check refuses
a card-shaped input on our own origin:

    scripts/no-card-form-test.mjs   fails on any <input> whose name or autocomplete is card-like
                                    (cc-number, cardnumber, cvv, cvc, cc-csc, exp-date) in src/ or public/

That check is the enforcement. It is not a promise in a document that nobody reads at 2am.

### Verifying a card without charging it

Paymob's saved-card documentation lists three card integration ID types for creating a token:
**Verification**, Normal 3DS, and Auth. The Verification type is the one this needs: it creates the
token without a sale. The callback returns exactly the fields above, including `masked_pan`,
`card_subtype`, `expiry_month` and `expiry_year`.

If the account is not enabled for the Verification type, the fallback is an Auth of a nominal amount
followed by a void. That is a second-best: it shows a hold on the customer's statement for a few
days and it needs the Auth/Cap feature switched on.

**One correction to the requirement as it was stated.** "A card that verifies even with no balance
on it" is not something any provider can deliver. Verification *is* an authorization: the issuer has
to approve it, and an issuer declines a card with nothing available. What can be delivered is a
verification that charges nothing and leaves nothing behind, which is what a person actually means
when they ask for it. A zero-balance card will be declined, and the trial will have to be entered
another way for that person.

### What Paymob actually requires to onboard him

Paymob's own integration checklist runs in order: account creation, paperwork validation, contract
finalisation, risk approvals, integration cycle, test and validation, technical approval, live
credentials. Nothing goes live before the end.

The paperwork it validates is not spelled out on that page. The usual Egyptian set, and what every
gateway in this market asks for, is:

- commercial register (السجل التجاري), current
- tax card (البطاقة الضريبية)
- the owner's national ID, front and back
- a bank account in the business's name, with the IBAN
- a website with prices, contact details and policies visible

**This is the honest answer to the question he needs answered before he counts on it:** if NurseGulf
is not a registered company, the commercial register and tax card are the blockers, and they take
weeks, not days. One third-party comparison site lists Paymob among the gateways that accept
freelancers or do not require a commercial register, but Paymob's own documentation does not say
that anywhere and its checklist does require paperwork validation. Treat the individual route as
unconfirmed until Paymob says so in writing. The question to put to them, in one message: can an
individual seller in Egypt open a merchant account with card tokenisation and no commercial
register, and what replaces the register.

Two more things to ask them in the same message, because both change the build: whether the
**Verification** card integration type can be enabled on the account, and whether **saved cards /
tokenisation** is available at his volume.

### Until Paymob approves

The trial cannot be card-gated. The options, in order of honesty:

1. **No-card trial, seven days, one per verified email.** Weaker against abuse and he should know
   it, but it ships the day the site ships.
2. **Manual codes**, which already exist: the lifetime mint path can issue a seven-day entitlement
   code with no new machinery.
3. **Wait for Paymob.** Correct, and it costs whatever the calendar costs.

---

## 3. Screenshots

### The part that is real prevention

Small, and worth saying first. On a page we control we can stop the ordinary routes:

- text selection, copy, cut and drag on question surfaces
- the context menu
- print stylesheets that blank the question area while leaving the report printable
- Ctrl/Cmd+P and Ctrl/Cmd+S detection, with the print stylesheet as the actual backstop rather
  than the keystroke, because a keystroke check is a courtesy and a stylesheet is a wall

That stops the casual collector with a laptop. It does not stop the next thing.

### The part that is not prevention at all

- **A phone camera.** Nothing in a web page can see or stop it. Not a keystroke check, not a
  `visibilitychange` heuristic, not a CSS rule.
- **The OS screenshot tool.** Same. It runs outside the browser.
- **DevTools.** The text is in the DOM; a determined person reads it from there. Obfuscation costs
  them minutes and costs us accessibility.
- **A second monitor, a virtual machine, a screen recorder.** All of it.

So the design does not pretend. What it does instead is make a leak traceable, and make bulk
collection slow enough to be obvious.

### Attribution: the watermark is the product

Every question surface carries a per-account watermark, drawn on the pixels rather than hidden in
the DOM:

- a repeating diagonal tile at low opacity across the question area, carrying the account's short
  tag (`NG-7F3K-2`) and the account email in small type
- the same tag printed in the question header, so a cropped screenshot still carries it
- the tag derived from the account id, stable for the life of the account, and printed in every
  report and receipt so a person recognises their own

The point is not that a screenshot becomes impossible. It is that a screenshot posted in a Telegram
group carries the account that took it, and that account can be closed. That is the only control
that actually works, and it is worth more than every CSS rule in this document.

### Where the line sits

- Question and exam surfaces: watermarked, copy and print blocked.
- The Gulf Ready report: watermarked, and **printable on purpose**, because the owner asked for a
  report people keep. Print is disabled for questions, enabled for the report, and the difference is
  a class on the container rather than a global rule.
- Accessibility: `user-select: none` is applied to question text only. Screen readers read the DOM
  and are unaffected by it; a person who needs to select text to read it is helped by the print
  route on the report and by the app's own type controls on questions.

### The other half of the defence, which is not cosmetic

Rate limits on question fetches per account per hour, a cap on how many distinct items one account
can open in a day, and an alert when an account trips it. A person collecting a bank of 3,300 items
by hand has to open 3,300 items, and that pattern is visible. The watermark says who; the rate limit
says when to look.
