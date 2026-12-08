# The SNLE paper, and how the bank measures against it

Measured 2026-12-08 from `public/bank` at source `a820446`, after batch-105. Every official number
below is from the commission's own document, read in full; every bank number is counted from the
shipped data, not from the code that generates it. Where SCFHS publishes nothing, this file says so
instead of filling the space with an estimate.

## The official exam

Source: SCFHS, *Saudi Nursing Licensure Examination (SNLE), Examination Content Guideline*,
September 2025 edition,
https://scfhs.org.sa/sites/default/files/2025-09/SNLE%20Applicant%20Guide%20.pdf
(15 pages). A second file in the same folder, `SNLE%20Applicant%20Guide%20_0.pdf`, is byte
identical (md5 5d4200559c765901a36d92f537784585). No 2026-dated edition is hosted; the 2024
editions carry the same 40/30/20/10 weights.

| Fact | Official | Page |
| --- | --- | --- |
| Questions | 200 MCQ, may include up to 10% pilot (unscored) | 2 |
| Blocks | 2 blocks of 100, 120 minutes each, 30-minute break between | 2, 9 |
| Item format | single best answer only: "four options from which the candidate will choose one best answer" | 2 |
| Options per item | exactly 4 | 2 |
| Sections | Nursing Fundamentals 20%, Adult Nursing 40%, Maternal-Child Nursing 30%, Nursing Management and Leadership 10% | 3 |
| Tolerance | "distributions of the examination may differ up to +/-5% in each level" | 3 |
| Cognitive level | recall items and scenario items (interpretation, analysis, decision-making, reasoning, problem-solving), no percentages | 2 |
| Pass score | 500 on the 200-800 scale, set April 2017 by a 14-nurse panel | 11 |

At 200 items the sections are 80 / 60 / 40 / 20, with bands of 70-90 / 50-70 / 30-50 / 10-30.

Sub-sections named in the blueprint, without weights:

- Nursing Fundamentals: fundamentals of nursing, physical assessment, pharmacology, basic sciences.
- Adult Nursing: medical, surgical, critical care, community, mental/psychiatric.
- Maternal-Child Nursing: maternity, gynecology, neonatal, pediatric medical, pediatric surgical.
- Nursing Management and Leadership: resources to support and coordinate patient care; quality and
  safe patient care at the frontline; nursing teams and interprofessional relations; nursing
  informatics for safe and legal delivery of patient care; research and evidence based practice.

Seven cross-cutting competencies are named (professionalism, patient centred, evidence based
practice and research, leadership and management, quality and safety, health education and
promotion, communication and information technology), with no weights.

### What SCFHS does not publish

- No cognitive-level percentages. The guide describes recall and scenario items and stops there.
- No competency weights.
- No sub-section weights. The 2024 edition is section-level only as well.
- No stem or option length guidance.
- No public sample items. The guide points to an SNLE practice examination you apply for through
  the SCFHS website, sampled from the real item bank; it is not posted publicly.

Anything that compares the bank's recall share or its stem lengths to "the official figure" is
comparing it to nothing. Those two numbers are recorded below as observations, not as pass marks.

## The bank against it

3,197 items: Gulf 1,443, NCLEX 1,754. 43 case sets (8 Gulf, 35 NCLEX).

### Section mix

| Section | Blueprint | Band at 200 | Gulf practice (1,443) | Share | Mock pool (1,279) | Share |
| --- | --- | --- | --- | --- | --- | --- |
| Adult | 40% | 35-45% | 649 | 45.0% | 574 | 44.9% |
| Maternal-child | 30% | 25-35% | 408 | 28.3% | 359 | 28.1% |
| Fundamentals | 20% | 15-25% | 254 | 17.6% | 223 | 17.4% |
| Management | 10% | 5-15% | 132 | 9.1% | 123 | 9.6% |

Adult sits at the top of its band. The 86 mental-health copies in batch-105 are what put it there,
and the community, informatics and pediatric items in batch-102 to 104 are what keep it inside:
before those landed, the same copies would have taken Adult to 45.3%.

### Format mix, Gulf practice (1,443)

The official mix is 100% four-option single best answer.

| Format | Items | Share |
| --- | --- | --- |
| mcq (4 options) | 1,279 | 88.6% |
| sata (5 or 6 options) | 72 | 5.0% |
| case_study (linked screens) | 40 | 2.8% |
| cloze | 18 | 1.2% |
| highlight | 18 | 1.2% |
| matrix | 16 | 1.1% |

164 items, 11.4% of the Gulf bank, are interactions the real paper never shows, and 89 Gulf items
have more than one correct answer. They stay in practice because they teach, and every one of them
carries a "Not exam format" label where a candidate meets it. The exam shell never receives them:
its pool is standalone four-option mcq only, and the Gulf Mock page no longer offers a case set.

Options per single-answer item: 1,279 of 1,279 have exactly 4. Exact match.

### How the full simulation is assembled

The full 200-item simulation is assembled to the blueprint: each section gets its share, varied at
random inside the +/-5% the paper allows, least-seen items first inside each section
(`src/examSet.ts`, used by the Mock screen). 20,000 simulated assemblies on the current pool: 0
outside the band on any section, means 79.94 / 60.09 / 39.96 / 20.01, 422 distinct section
compositions, always 200 items, no duplicates. The same test at 100 and at 20 items, 5,000 runs
each, also 0 out of band. Before this change the 200-item set was a flat random draw from the
pool, which put some section outside its band on 32% of runs.

### Depth

200 items per sitting. 1,279 exam-format items is 6.4 full simulations; Management binds at 123
items for a 20-item share, so 6 clean full simulations before anything repeats.

### Sub-section coverage

Counted by whether an item's stem, topic or key point mentions the area, with one fixed keyword set
before and after the copy. Keyword counts overlap (a post-operative delirium item can mention the
ICU), so read each as "at most this many" and do not add them up.

| Area | Gulf before | Copied | Gulf now |
| --- | --- | --- | --- |
| mental / psychiatric (Adult) | 33 | 86 | 119 |
| gynecology (Maternal-Child) | 7 | 8 | 15 |
| research / EBP (Management) | 6 | 2 | 8 |
| community (Adult) | 18 | 0 | 18 |
| nursing informatics (Management) | 11 | 0 | 11 |
| pediatric surgical (Maternal-Child) | 18 | 0 | 18 |

The three areas that read 0 on 2026-12-08 morning were filled from a person's writing, not by a
model: batch-102 to 104 carry them.

## Named gaps

Still no item will be written for these by an agent. Counts assume an even split inside each
section, because SCFHS publishes no sub-section weights, and a depth of five full simulations:

| Gap | Target | Items now | Still needed |
| --- | --- | --- | --- |
| Community nursing (Adult) | 80 | 18 | 62 |
| Nursing informatics (Management) | 20 | 11 | 9 |
| Pediatric surgical (Maternal-Child) | 60 | 18 | 42 |

## Observations that are not defects

- 59.3% of exam-format stems carry a patient vignette; 40.7% read as knowledge or recall prompts.
  SCFHS publishes no split, so this is a description, not a shortfall.
- Stems: median 16 words, p5 9, p95 30, range 5 to 47. Options: median 8 words, p90 12, max 26.
  Thirteen stems are under eight words. Without an official sample item there is nothing to measure
  these against, and a short stem is a style, not an error.

## Copies

`public/bank/batch-105.json` holds 96 items copied verbatim from this repository's NCLEX items to
fill named SNLE sub-sections: 86 mental health into Adult, 8 gynecology into Maternal-Child, 2
research/EBP into Management. Each copy carries `copied_from` (the source item id) and `copied_at`
(the date), and its original topic in `tags`. The source items keep their own section, ids and
track, so the NCLEX bank is unchanged: 1,754 items, psychosocial 146, 8.3% against its 9% share.

Seven mental-health items were held back. Six had no wrong-option reasons when the copy was made,
and a copied item that fails the shape gate looks like coverage without being any; nclex-1045
became eligible later but copying it would take Adult to 45.01%, over the ceiling. They are
nclex-0019, nclex-0802, nclex-1020, nclex-1045, nclex-1213, nclex-1237, nclex-1346.

Gates after the copy: `check-bank-explanations.mjs` OK over 3,197 items, `check-reasons.mjs`
"items 3197, scored 2783, carrying reasons 2783, failing 0".
