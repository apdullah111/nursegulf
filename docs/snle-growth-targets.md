# Where the Gulf bank should grow, in order

Measured 2026-12-08 from `public/bank` at `7952636`: 1,659 Gulf items, 1,498 of them four-option
MCQ. Section weights are the commission's, from [`snle-blueprint-fidelity.md`](snle-blueprint-fidelity.md).
Sub-area counts come from each item's own `topic` field through the ordered regex table in
`scripts/blueprint-map.mjs`; the method and its limits are at the end, and they matter more than any
single number here.

This file replaces the version measured at 1,443 items. That bank no longer exists.

## Section balance

| Section | Items | Share | Official weight | Distance | Band |
| --- | --- | --- | --- | --- | --- |
| Adult Nursing | 638 | 38.5% | 40% | -25 short | 35-45 |
| Maternal-Child | 519 | 31.3% | 30% | +21 over | 25-35 |
| Fundamentals | 338 | 20.4% | 20% | +6 over | 15-25 |
| Management and Leadership | 164 | 9.9% | 10% | -2 short | 5-15 |

All four are inside the published +/-5 band, and every one is within 1.3 points of its weight. The
section-level job is done: nothing here needs adding for balance. Adult could absorb 197 items on its
own before it reached 45%, so the ceiling that shaped the last round of growth is no longer binding.

## The sub-areas, ordered by what a candidate feels

"Short per paper" is how many items the sub-area is short in one 200-item exam if the exam split its
section evenly across the sub-areas the blueprint names: 16 Adult, 12 Maternal-Child, 10
Fundamentals, 4 Management. Negative means the sub-area already carries more than an even share.

| # | Sub-area | Section | Items | Per paper | Short per paper |
| --- | --- | --- | --- | --- | --- |
| 1 | Critical care | Adult | 3 | 0.4 | 15.6 |
| 2 | Community | Adult | 16 | 1.9 | 14.1 |
| 3 | Surgical | Adult | 33 | 4.0 | 12.0 |
| 4 | Basic sciences | Fundamentals | 35 | 4.2 | 5.8 |
| 5 | Pharmacology | Fundamentals | 44 | 5.3 | 4.7 |
| 6 | Gynaecology | Maternal-Child | 62 | 7.5 | 4.5 |
| 7 | Mental and psychiatric | Adult | 100 | 12.1 | 3.9 |
| 8 | Physical assessment | Fundamentals | 55 | 6.6 | 3.4 |
| 9 | Paediatric surgical | Maternal-Child | 73 | 8.8 | 3.2 |
| 10 | Paediatric medical | Maternal-Child | 74 | 8.9 | 3.1 |
| 11 | Research and EBP | Management | 16 | 1.9 | 2.1 |
| 12 | Neonatal | Maternal-Child | 83 | 10.0 | 2.0 |
| 13 | Quality and safety | Management | 21 | 2.5 | 1.5 |
| 14 | Nursing informatics | Management | 24 | 2.9 | 1.1 |
| - | Medical nursing | Adult | 486 | 58.6 | -42.6 |
| - | Maternity | Maternal-Child | 227 | 27.4 | -15.4 |
| - | Fundamentals of nursing | Fundamentals | 204 | 24.6 | -14.6 |
| - | Teams and interprofessional | Management | 43 | 5.2 | -1.2 |
| - | Resources and coordination | Management | 60 | 7.2 | -3.2 |

## The three holes are all in Adult

Critical care, community and surgical are not three separate problems. They are one: Adult Nursing
carries 486 items of medical nursing and 152 across the other three named sub-areas. A reader working
through Adult gets internal medicine, over and over, with almost nothing on intensive care, the
community, or the ward after surgery.

Filling all three to an even share means adding about 347 Adult items - 130 critical care, 117
community, 100 surgical. That alone would take Adult to 49% of the bank, out of band. Held at 45%, the
same three holes cost 347 Adult items plus 183 items outside Adult, about 530 in total. That is the
honest price, and it is why this file orders the work rather than promising the total.

Order of work: **critical care first**, because the ICU simulator and the drug library are being built
alongside it, so an item written now can point at that material instead of being written twice. Then
community, then surgical.

## What the numbers do not say

- **"Medical nursing 486" is a bucket, not a claim.** Every Adult item whose topic is a body system or
  a condition - endocrine 20, gastrointestinal 20, respiratory 18, neurological 15, cardiac 14,
  musculoskeletal 11, renal 10, oncology 9, and a long tail - lands there, because the blueprint names
  no sub-area for it. The bucket being large does not mean the bank covers internal medicine well; it
  means the taxonomy has nowhere else to put those items.
- **Critical care could be 3 or 15 depending on the definition.** Three items carry a critical-care
  topic in the table above. Fifteen Adult items carry a topic naming shock, sepsis, arrest, burns,
  status epilepticus, anaphylaxis or deterioration. Thirteen mention ICU-level care somewhere in the
  stem. Under every one of those counts the sub-area is far below an even share of 133, and the
  practical gap is the same: the bank tests recognising critical illness on a ward, not caring for a
  critically ill patient. The writer's work list is [`critical-care-target.md`](critical-care-target.md).
- **Basic sciences and pharmacology are two numbers, not one.** As counted, the topic table puts 35
  items in basic sciences and 44 in pharmacology. Ten of those 44 (gulf-1401 to gulf-1410:
  pharmacokinetics, pharmacodynamics, onset and duration, half-life, steady state, therapeutic window)
  are basic-science content that the writer labelled basic sciences. Move those ten and the same pair
  reads 45 and 34. Both readings are right for their own convention: the table measures how items are
  filed, the label measures what they test. Neither is a correction of the other, and the next person
  to count will hit the same fork, so here are both numbers rather than one.
- **No sub-section weights are published.** The even split across named sub-areas is this file's
  assumption, not the commission's. The published section weights are the only binding target.

## Method and its limits

The map is built by matching each item's `topic` field against an ordered table of blueprint
sub-areas, and nothing else: `node scripts/blueprint-map.mjs` prints it. The table is ordered, so a
topic that matches two families takes the first match; the order is in the script. Where a topic is
not one of those (a body system, a condition, a case name), the item falls to its section's leftover
bucket and is counted there, which is why the leftover topics are listed above rather than hidden.
Because matching is on the topic alone, an item filed under `sepsis_wound` or `shock` counts as
medical nursing, not critical care: the topic table measures how items were filed, not what they are
about. No keyword matching over stems: an earlier version of this file used that and it
was wrong in both directions, filing 31 basic-sciences items as pharmacology and physical assessment,
and filing COPD and DKA as critical care because their stems contain the word "monitoring".

Limits worth stating: one item, one bucket, so a question that is both medical and critical care counts
once; the topic field is written by whoever wrote the item, so the map is only as good as those
labels; and a count is not a quality judgement - an item written badly into a thin sub-area moves the
number and does not fill the hole.
