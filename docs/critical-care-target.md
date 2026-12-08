# Critical care: the first growth target

A work list for whoever writes the items. It says what to write and what to rest it on; it does not
contain a question. Written 2026-12-08 against `public/bank` at `7952636`.

## Why this sub-area, and how thin it is

The blueprint names five Adult sub-areas: medical, surgical, critical care, community, mental and
psychiatric. Critical care is the emptiest of them by every count available.

| Count | Items | What it measures |
| --- | --- | --- |
| Topic in the sub-area table | 3 | Items whose own `topic` field says critical care |
| Topic names a critical-family subject | 15 | Shock, sepsis, arrest, burns, status epilepticus, anaphylaxis, deterioration |
| Stem mentions ICU-level care | 13 | Ventilation, inotropes, lines, sedation, mean arterial pressure |

An even share of the Adult section would be 133 items. The bank tests recognising critical illness on a
ward; it barely tests caring for a critically ill patient. That is the gap, and it is 15 items wide
before anything is added.

## What the bank already has

Do not write these again; the list is here so a new item does not land on top of one.

| Item | Topic | Tests |
| --- | --- | --- |
| gulf-0017 | critical_care | The one item in the sub-area proper |
| gulf-0118 | shock | Shock recognition |
| gulf-0516 | sepsis_wound | Sepsis in a wound |
| gulf-0537 | pneumonia_deterioration | Pneumonia going wrong |
| gulf-0603 | sepsis_recognition | Recognising sepsis |
| gulf-0683 | hypovolaemic_shock | Hypovolaemic shock |
| gulf-0685 | status_epilepticus | Status epilepticus |
| gulf-0804 | anaphylaxis_adrenaline | Adrenaline in anaphylaxis |
| gulf-0921 | minor_burn | Minor burn |
| gulf-1052 | sepsis_early_signs | Early sepsis signs |
| gulf-1092 | burn_cooling_first_aid | Burn cooling |
| gulf-1172 | hypovolaemic_shock_early | Early hypovolaemic shock |
| gulf-1230 | anaphylaxis_first_action | First action in anaphylaxis |
| gulf-1250 | sepsis_six_actions | The sepsis actions |
| gulf-0692 | diverticulitis_diet | Filed as critical care; it is a diet item |

Four items outside Adult touch the same ground and should be read before writing more: gulf-0580
(neonatal sepsis), gulf-0681 (ICU transfer priority), gulf-1243 (escalating deterioration) and
gulf-0705 (clean versus aseptic technique).

## What is being built alongside, and how to use it

The ICU simulator and the drug library in `src/sim` are the reason this sub-area goes first. An item
written now can be built on the same sources, so the same fact is not researched twice and the bank and
the simulator cannot drift apart.

The simulator carries three scenarios: septic, bleed, and bradycardia (`src/sim/scenario.ts`). The drug
library carries four drugs and one fluid (`src/sim/pharmacology.ts`): noradrenaline, adrenaline,
propofol, atropine, and balanced crystalloid. Its sources are the ones an item can reuse:

| Source | Where it lives | What it covers |
| --- | --- | --- |
| Norepinephrine bitartrate prescribing information | DailyMed, NLM | Indication, titration, extravasation, the label's own numbers |
| Adrenalin (epinephrine) injection prescribing information | DailyMed, NLM | Arrest and anaphylaxis dosing, the biphasic rate response |
| Surviving Sepsis Campaign 2021 | SSC / SCCM, PMC8486643 | The hour-1 bundle, 30 mL/kg crystalloid, vasopressor first-line, lactate |

The deterioration model already leans on the third of those: it treats 30 mL/kg of crystalloid within
the first three hours as the resuscitation target (`src/sim/deterioration.ts`). An item testing that
number and the simulator teaching it should cite the same sentence in the same guideline.

**Alignment is not citation.** Writing about noradrenaline because the drug library does is not a
source. Every item still needs its own `source` block, a grounds naming the sentence or table the fact
comes from, and the licence treatment the standard asks for. The DailyMed labels are US federal
prescribing information and the SSC guideline is open access; check each one's terms before quoting
anything, and paraphrase by default.

## The target: 40 items

Forty takes the sub-area from 3 to 43, about 2.6 items per 200-item paper, and moves Adult from 38.5%
to 39.9%, still inside its band. It is the largest tranche that can be added without pulling non-Adult
items alongside it to hold the section share.

| # | Group | Items | What the item should test | Pairs with |
| --- | --- | --- | --- | --- |
| 1 | Sepsis and septic shock | 8 | Recognition from vitals and lactate, the hour-1 actions, fluid volume and timing, when a vasopressor starts, what a normal blood pressure does not rule out | Septic scenario, crystalloid, noradrenaline, SSC 2021 |
| 2 | Shock states | 8 | Telling hypovolaemic, cardiogenic, obstructive and distributive shock apart, and the first action for each | Bleed scenario, crystalloid |
| 3 | Respiratory failure and ventilation | 7 | Oxygen delivery devices and targets, ABG interpretation, when to escalate, ventilator basics, ventilator-associated pneumonia prevention | Septic and bradycardia scenarios |
| 4 | Cardiac arrest and peri-arrest | 6 | The arrest sequence, shockable and non-shockable rhythms, reversible causes, post-arrest care, when compressions stop | Bradycardia scenario, adrenaline, atropine |
| 5 | Sedation, analgesia and delirium | 4 | Sedation holds and light sedation, analgesia first, delirium recognition and non-drug measures | Propofol |
| 6 | Lines, devices and monitoring | 4 | Arterial and central lines, what each measures, site care, the complications that show up first | Noradrenaline extravasation |
| 7 | Deterioration and escalation | 3 | Early warning scores, the handover that gets a review, transfer decisions | gulf-1243, gulf-0681 |

## Rules that apply to all forty

- Four options, one best answer. The SNLE paper is four-option, single best answer.
- One tested fact per item, from a named sentence in a named source. No item from a sentence another
  item already uses.
- Paraphrase the grounds; never reproduce a source's wording as a stem or an explanation.
- Nothing that reads as a past exam question, and nothing implying the bank is endorsed by SCFHS or
  NCSBN.
- Run the gates and the two audit commands in [`item-provenance.md`](item-provenance.md) before the
  batch ships, then re-count the section shares.
