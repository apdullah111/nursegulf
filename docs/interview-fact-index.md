# Interview bank: facts that more than one item tests

Written 2026-12-08 against `public/interview/bank.json` at 45b6f8a, 292 items in 25 blocks.

The nine hospital blocks were written separately, so the same fact was sometimes written more than
once. Nothing here is wrong, sourced or duplicated by accident of copying: each item was written to
stand on its own in its own block. The problem this index exists to prevent is a candidate meeting the
same fact twice in one sitting, and a mixed mock drawn across blocks drawing one fact three times.

Nothing in the bank has been merged or deleted to build this. The rule from here is: check a new fact
against this index before writing it, and where a fact is already covered, write a different one, or
vary the angle (first action in one place, danger sign in another).

## How this was built, and what it does not claim

Two passes, and both are named because the index is only as good as they are:

1. A similarity pass over all 292 items - prompt wording, option wording and why wording - which
   produced 19 candidate clusters. Every cluster was then read and kept or split by hand: the pass
   merged post-operative atrial fibrillation with sternal precautions, and merged burns VTE risk with
   catheter urosepsis, so an unread cluster is not a fact.
2. The reading passes over the risk classes (85 items: transfusion, insulin and hypoglycaemia,
   potassium, sedation and airway, sepsis timing) and over the 96 placeholder items, which found
   families the wording pass cannot see because the words differ.

It is not complete. Blocks outside those reading passes have not been read end to end, so a fact
appearing in two of them under different wording may be missing here. Treat a miss as a miss, not as
a licence.

## The index

| # | Fact | Items | Blocks | How it was found |
| --- | --- | --- | --- | --- |
| 1 | Transfusion reaction: stop first, saline, return the unit | g07, aln-18, kasr-09, myf-26 | general, al-nas, kasr-al-ainy, magdi-yacoub | reading + wording |
| 2 | Pre-transfusion bedside check by two staff | myf-25, daf-43 | magdi-yacoub, dar-al-fouad | wording (0.67) |
| 3 | Hypoglycaemia: oral carbohydrate and recheck, or treat per protocol | g23, clp-30, kasr-03, aln-49 | general, cleopatra, kasr-al-ainy, al-nas | reading |
| 4 | High-alert medicines and the independent second check | myf-17, aln-19, daf-a5, kasr-42, clp-43 | magdi-yacoub, al-nas, dar-al-fouad, kasr-al-ainy, cleopatra | reading |
| 5 | Anaphylaxis: intramuscular adrenaline first | g08, kasr-04, clp-29, aln-48 | general, kasr-al-ainy, cleopatra, al-nas | reading |
| 6 | Sepsis: the first hour (cultures, lactate, fluids, antibiotics) | g24, kasr-05, daf-29 | general, kasr-al-ainy, dar-al-fouad | reading |
| 7 | Neutropenic sepsis is an emergency at 38C | clp-05, clp-35 | cleopatra | wording + reading |
| 8 | Post-operative atrial fibrillation after cardiac surgery | aln-45, daf-13 | al-nas, dar-al-fouad | wording (same stem, same why) |
| 9 | Discharge teaching after cardiac surgery, sternal precautions | aln-46, daf-32 | al-nas, dar-al-fouad | wording |
| 10 | Chest drain output after cardiac surgery means escalation | aln-03, daf-11 | al-nas, dar-al-fouad | wording |
| 11 | Pressure injury prevention | daf-44, clp-50, kasr-12 | dar-al-fouad, cleopatra, kasr-al-ainy | wording (3 blocks) |
| 12 | Ventilator-associated pneumonia bundle | daf-27, kasr-20 | dar-al-fouad, kasr-al-ainy | reading |
| 13 | Central line care and the CLABSI bundle | daf-g2, clp-08 | dar-al-fouad, cleopatra | reading |
| 14 | Patient identification repeated at every decision point | aln-17, daf-39 | al-nas, dar-al-fouad | reading |
| 15 | Hand hygiene: the moment most often missed is the surroundings | aln-22, clp-40 | al-nas, cleopatra | wording (0.89) |
| 16 | The WHO five moments themselves | daf-a2, kasr-16 | dar-al-fouad, kasr-al-ainy | wording |
| 17 | Needlestick: wash without squeezing, report at once | myf-23, aln-26, kasr-17 | magdi-yacoub, al-nas, kasr-al-ainy | wording + reading |
| 18 | Rapid response team: call on the criteria, before the arrest | sgh-a2, kasr-39 | saudi-german, kasr-al-ainy | wording |
| 19 | COPD oxygen target 88-92% | sgh-g1, kasr-26 | saudi-german, kasr-al-ainy | wording |
| 20 | Consent and teaching through a qualified interpreter | daf-48, clp-38 | dar-al-fouad, cleopatra | wording |
| 21 | Refusal of treatment: explore, explain, document, escalate | myf-27, clp-48 | magdi-yacoub, cleopatra | wording |
| 22 | Medication reconciliation | myf-18, daf-38 | magdi-yacoub, dar-al-fouad | wording |
| 23 | New stoma: accept the pace, involve the stoma nurse | aln-09, clp-13 | al-nas, cleopatra | wording |
| 24 | Liver transplant: fever and confusion escalate now | aln-04, daf-16 | al-nas, dar-al-fouad | wording |
| 25 | Contact precautions for a resistant organism in a side room | aln-27, daf-49 | al-nas, dar-al-fouad | wording |
| 26 | Deteriorating-patient score: act and document the escalation | aln-25, clp-42 | al-nas, cleopatra | wording |
| 27 | Warfarin discharge teaching | myf-09, clp-32 | magdi-yacoub, cleopatra | reading |

Twenty-seven facts, sixty-six items. The three heaviest are high-alert medicines (5), transfusion
reaction (4) and hypoglycaemia (4), all of them facts a candidate should meet once per sitting.

## What to do with it

- New item: check the fact here first. If it is listed, write something else, or write a different
  angle on the same fact and add the item to the row.
- The mixed mock, when it is built, draws from this index: one item per fact per sitting.
- Nothing is deleted. A block that carries a duplicate keeps it; the duplicate only stops being drawn
  twice in one sitting.
