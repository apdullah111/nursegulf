# Bank question standard

What an item in this bank has to be, written down so the next writer applies it without
having to be told. Each rule carries the reason it exists, because a rule without its reason
gets "fixed" back to the shape that caused the problem.

Last revised 2026-12-08, second revision: the citation rule, the licence gate, and the three key-point shapes.

## 1. The answer cannot be found by position

A candidate who taps the first option, or clicks the first three phrases, must score at chance.

- Options are permuted from the item id, so the same item lands the same way on every machine.
- For multi-select formats the giveaway is the correct set being the first k options in order;
  it must not exceed chance.
- The order inside a format is chosen to spread the key across positions, not left to the draw.
  A shuffle that ran is not a shuffle that worked: 32 already-shuffled cloze items still put
  31 of 62 keys first, which is why `scripts/check-option-positions.mjs` fails the build rather
  than printing a report someone has to notice.

## 2. A multi-select stem says how many answers it wants

- Highlight and bowtie stems name the number: "the three findings", "the two actions, the two
  parameters to monitor and the two complications". For a bowtie the number is per column.
- SATA is exempt by name. "Select all that apply" is the NCLEX convention and withholding the
  count is the point of it; on the real exam, not knowing how many answers there are is part of
  what is being tested. Highlight and bowtie are this bank's own interactions rather than an
  exam format, and nothing about them is served by hiding the count: a learner who highlights
  two of three and is marked wholly wrong has been tested on guessing, not on nursing.
- Enforced by `scripts/check-bank-stem-counts.mjs`. A bare digit elsewhere in the stem does not
  satisfy it; the number has to sit next to the thing it counts.

## 3. How cautious a triage, monitoring or escalation answer should be

Approved 2026-12-08, after four matrix disagreements in which the bank chose the more cautious
cell than a nurse would. Caution is a lean, not a slip, and it costs beds and delays rather
than safety, so it needs a rule rather than a correction per item.

1. A matrix cell is keyed to the action or finding a competent nurse would take at the bedside
   with the information the stem gives, not to the most defensive option in the column. If two
   cells are both defensible, the key is the one the source states as the expected action.
2. The more cautious cell wins only when the stem itself makes the risk explicit: an unstable
   or deteriorating observation, a red flag in the history, or a trend rather than a single
   reading. Caution is a consequence of the stem, not a tie-breaker.
3. If the only argument for the keyed cell is that it is safer than an equally correct
   alternative, the item is testing temperament rather than nursing. That is a stem problem,
   not a key problem: put the finding in the stem that makes the cautious answer necessary, or
   make the alternative wrong by the stem's own criterion.
4. A decoy that is merely less cautious is a bad decoy. It should be wrong for a reason the
   stem supplies, not because the bank prefers the other one.
5. Where the bank has chosen the more cautious cell and the stem does not carry the finding
   that requires it, the stem gets the finding and the key stays. Do not re-key to the less
   cautious cell on the strength of a lean.

## 4. Every item says where its fact came from

Seven fields: `title`, `url`, `section`, `licence`, `noncommercial`, `grounds`, `adaptation`.
The six descriptive fields came first; `noncommercial` is the machine-readable half of the
licence gate below and every source block carries it.

**Cite the fact, quote nothing.** `grounds` states, in our own words, the fact the item tests.
Do not paste a sentence from the source, from any source, whatever its licence: not from a
public-domain federal document, not from a CC BY-NC review, not from anything. A paraphrase of
a fact is the one thing no licence can reach. A bank that quotes has to reason about a licence
on every one of 3,400 items forever, and the verbatim evidence is not worth owning that. Keep
`title`, `url`, `section` and `licence` exact, because those are the audit trail that makes a
paraphrase checkable.

**The licence gate.** `noncommercial` is `true` for any licence that forbids commercial use,
whether NC, NC-ND or NC-SA. It is a boolean on the source object, and the gate tests
`source.noncommercial`; nothing parses the licence string, because a string can be spelled
several ways and a boolean cannot. An item carrying `noncommercial: true` is excluded from anything the
site charges for until it is re-sourced from a permissive source. Tonight that costs nothing;
the day a paid tier exists it is the difference between a product and a problem.

**Say what you checked.** Every source block records, in `adaptation`, which parts the writer
verified by hand and how. The build does not fetch cited URLs: `check-sources` walks the book
snapshots and nothing else, so whether a citation actually says what the block claims is the
writer's check and not the build's. Write that down instead of leaving it implied.

**Permissive first.** Look for a permissive source before an NC one: CC BY, CC BY-SA, public
domain, a US federal agency or MedlinePlus, government guidance, an open textbook. Fall back to
NC only when nothing permissive covers the fact, and record in `adaptation` that the search was
made, what it turned up and what it did not - the reason travels with the flag, so the debt can
be re-examined later instead of just being counted.

**A permissive-looking licence can be territorial.** NICE publishes under a UK Open content
licence: free to reuse inside the United Kingdom, and international use other than personal
research is subject to a fee and a licensing agreement. The audience here is Egypt and the Gulf,
so NICE is not available to us however good the document is - and it is usually the best-written
source on its subject, which is exactly why the jurisdiction has to be part of the licence check
rather than an afterthought.

**A book's bibliography does not import its sources' licences.** A CC BY chapter that cites a
paywalled review or an NC guideline licenses its own words, not the things it cites. Grounds are
written from the chapter's own text.

An item touched for any reason gets a source block before it is done, whatever the reason was.
That is how the debt below stops growing without a project to pay it down.

### Coverage, counted 2026-12-08

3,393 items, 290 with a source block, 3,103 without (91.5%). Counted on the tree that carries
this document and patch 145, and no other patch of mine: the bank on the served branch is
3,393 items and 289 sourced before 145.

| format | items | sourced | not sourced |
|---|---|---|---|
| mcq | 2,718 | 289 | 2,429 |
| sata | 264 | 0 | 264 |
| case_study | 242 | 0 | 242 |
| cloze | 62 | 0 | 62 |
| highlight | 57 | 1 | 56 |
| matrix | 35 | 0 | 35 |
| bowtie | 15 | 0 | 15 |

The formats a blind reader found problems in are close to 100% unsourced, which is the same
fact seen twice: an item with nothing behind it is an item nobody can check, including us.

The site may not claim the bank is sourced while this table says otherwise. As checked on
2026-12-08 the practice and home pages make no such claim; the interview section says every
item says where it came from, and that sentence must not migrate to the practice bank while
the coverage above stands. The claim and the data move together.

## 5. An item may not be written around a bad key

When a stem rewrite, a count, or a format fix runs into a key that cannot be stated honestly,
the item goes back for a ruling rather than being edited to fit. Recording the disagreement is
acceptable; quietly matching the stem to a wrong key is not.

## 6. A key point teaches the discrimination, not the topic

Found by a 100-item stratified read on 2026-12-08: mcq 40, sata 15, case_study 15, highlight 10,
matrix 10, cloze 5, bowtie 5. Deterministic sample (sorted by id, fixed stride), weighted toward
the formats a word-scan cannot read. Case studies were read at key-point level only, which is a
limit of that sample and not a clearance.

One hard hit in 100, plus one item of the third shape below, which is not counted in that rate
because nothing in it is false.

1. **The key point contradicts the keyed answer.** gulf-1476 names a decoy as the action;
   gulf-1146 named a course the key rejects; nclex-1511 listed low fluid intake as a moisture
   risk factor while the item marks "drinking little during the day" wrong.
2. **The key point names a decoy as though it were an answer.** The same three items seen from
   the other side: the sentence a reader carries away points at an option the item scores wrong.
3. **The key point addresses the topic instead of the discrimination.** gulf-1479 asks which
   tool standardises mental-status assessment, against Norton, Braden and Morse. Its key point
   reads "Mental status tools: GCS, NIHSS, MMSE." Nothing in it is false, and a reader who
   learned only that sentence could not choose Glasgow over Braden.

The rule: a key point must let a reader who read only it choose the keyed answer over the decoys
it sits beside.

Coverage is not divergence. A key point that summarises a whole column is fine as long as every
item it names is true of the item: nclex-0158 naming the single room and the dedicated
equipment, nclex-1328 naming levothyroxine and bisphosphonates, nclex-1422 naming airway risk and
new chest pain. Counting those as defects would inflate the rate with items that teach something
correct.
