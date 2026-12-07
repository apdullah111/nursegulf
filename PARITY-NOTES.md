# What is observed, and what is ours

The exam shells match two real interfaces. This file records which parts of them were **measured**
against a real screen and which parts were **decided by us**, so nobody later reads an invention as
an observation. If any line below ever reaches a candidate as a claim about the real exam, it is a
claim we cannot support.

## Measured against a real screen

- **NCLEX shell, chrome.** From a Pearson tutorial capture at 1920x993: title bar 47px `#006DAA`,
  tool bar 30px `#80AEE1`, white gap, 200px gutter `#F2F2F2` with no border, 33px footer, title
  21.5px, tool bar text 16px, counter in the title bar, option ring 16px at x261 with the serif
  number at x285 and text at x330, Next 67x25 with the full-height rule at x1826-27. Fill regions
  identical, every ink box within a pixel.
- **SNLE shell.** From a real Prometric item screen at 1280x900: top bar 44px `#4D4C4D`, green
  strip 19px `#8CC63F`, stem panel `#F5F7F8` at x101-1207, option boxes 2px `#3D505A` 41px tall
  16px apart, 3px green rule at y856, bottom bar `#4D4C4D`, 78px rail, Next 67x30 at x1201.
- **Both:** the item is answered with the pointer on a list of options, and Next is the only
  forward control.

## Ours, not observed

- **The clock under five minutes.** We dim it (`.low` under 300000ms). The real client's warning
  rule was never captured. Our behaviour is a reasonable guess, not a copy.
- **Pause and resume.** We invented it, deliberately: the NCLEX shell's exit asks, then either
  keeps the attempt for a resume or names the abandonment. The reasoning is that a pause which
  discards on one tap is indefensible, and a candidate who cannot leave a practice tool is trapped.
  **What the real client does when you pause was never observed.** Do not describe our pause as
  what the real exam does.
- **The exit control itself.** Neither capture shows one. "Pause and exit" in the NCLEX footer,
  "Exit exam" in the SNLE header and the account-free way out exist because a practice tool needs
  them, and they are styled to our standard (contrast at least 4.5:1, target at least 32px) rather
  than to the capture's.
- **Escape to leave.** The general shell binds it; the two matched shells now do too, because
  answering and Next are native buttons and this was the only key without an equivalent.
- **The break.** The SNLE break runs a real countdown from its own deadline and each block carries
  its own deadline. Whether the real client's break counts down, pauses, or warns before it ends
  was not observed.
- **Scoring.** Partial credit rules for bowtie and matrix items are ours.

## Three things that bound what "parity" can mean

- **Phone widths are our own composition.** Both real clients are desktop-only. The 360 and 390
  layouts are ours; a candidate practising on a phone is never looking at the real screen shape.
- **The fonts are ours.** Every remaining measured delta at 1920 is type, not layout: Next interior
  39.5%, the counter 15.8%, the calculator 2.25%. We do not have the client's font files.
- **The score report is our screen.** Finishing lands on the app's own Results page, not the
  client's report.

## Known gap, not yet closed

The NCLEX shell renders every item as a list of options, with a checkbox variant for SATA. The bank
holds 172 cloze, highlight, matrix and bowtie items; inside the shell they are presented as a plain
option list rather than the presentation the candidate will sit. The app's own `ItemView` already
renders those types properly, so closing this is work in the shell's item branch, not new
presentation work.

## Next-gen item types inside the NCLEX driver

The capture we matched shows two item types: a four-option single answer, and a
multiple response. Those keep the measured markup. The bank also serves cloze,
highlight, matrix and bowtie items on the NCLEX track (45, 39, 21 and 15), and a
simulation draws them.

What is observed: the shell around those items. Title bar, tool bar, gutter,
counter, Next and Pause are the same measured chrome, and the item sits in the
same white content panel at the same padding.

What is ours: the presentation of those four item types. We have no capture of a
cloze, highlight, matrix or bowtie inside the Pearson client, so their look here
is adapted from the product's own item view, not measured. Their marks follow the
driver's own 16px ring (border #767676 on white) rather than the product's lighter
one, because inside this shell a candidate should meet one mark, not two.
