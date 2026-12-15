# Where an item comes from

Every item in the bank has to be able to answer one question: **what is the tested fact, and where
was it read?** An item that cannot answer it does not go in. Size is not a reason to bend this.

## Three tiers, and only three

| Tier | How it is recorded | What it means |
| --- | --- | --- |
| 1. Grounded in a published open source | the `source` block below | The tested fact and the correct answer come from one cited source anyone can open; the sentence stating it is ours. The item is written for this bank; the fact is not. |
| 2. Copied from this repository's other bank | `copied_from`, `copied_at`, `copied_reason`, source topic in `tags` | Verbatim reuse of an item we already wrote, with its id recorded so the original can be traced and never silently edited through the copy. |
| 3. Written to the blueprint | the batch-level `disclaimer` only | An original item written to a named sub-section with no single cited sentence behind it. This is what the 1,300 oldest items are. It is honest, and it is the tier we are trying to stop adding. |

New items are tier 1. Copies are tier 2 and only ever from our own items. Tier 3 is legacy: do not
add to it. If a fact cannot be grounded, either find a source that grounds it or write about a
different fact.

## The source block

Seven fields. One page per item is the normal case and carries a single `source` object. A grid
item (bowtie) whose keyed cells genuinely need more than one page carries a `sources` array
instead, each entry the same seven fields. A single-source block is not a lesser block.

```json
"source": {
  "title": "Nursing Health Promotion, section 2.2 Health, Wellness, and Disease Prevention (WisTech Open / Open RN, Chippewa Valley Technical College)",
  "url": "https://wtcs.pressbooks.pub/healthpromo/chapter/2-2-health-wellness-and-disease-prevention/",
  "section": "Health Promotion and Disease Prevention",
  "licence": "CC BY 4.0",
  "noncommercial": false,
  "grounds": "Primary prevention is described as preventing illness and injury before they occur by encouraging healthy behaviours; secondary prevention as detecting disease early, and tertiary prevention as limiting disability once disease is present.",
  "adaptation": "Nothing is quoted. The item tests the distinction between the three levels of prevention, which the cited section sets out in that order. The section does not name the client's condition, so the stem's condition is the item's own."
}
```

A grid item carried by two pages:

```json
"sources": [
  { "title": "...", "url": "...", "section": "...", "licence": "CC BY 4.0",
    "noncommercial": false, "grounds": "...", "adaptation": "This source carries the monitoring
    parameters and the complication; see the second entry for the fluid figure." },
  { "title": "...", "url": "...", "section": "...", "licence": "Public domain (US federal)",
    "noncommercial": false, "grounds": "...", "adaptation": "This source carries the weight-based
    fluid figure, which the first does not give." }
]
```

- `title`: document, section and publisher, enough that a person can find it without the URL.
- `url`: a page that opens. Not a search result, not a PDF behind a login, not a citation without a
  link.
- `section`: the heading, table or page inside the document, specific enough that a reader can go
  straight to it.
- `licence`: the licence or open-access terms exactly as the source states them. For NCBI Bookshelf,
  name the book and shelf id.
- `noncommercial`: a boolean, and it is computed over every source in the block. An item with any
  noncommercial source cannot sit behind a paid tier. The gate tests this boolean and never parses
  the `licence` string, because a licence string is prose and prose drifts. A territorial licence
  that does not cover this bank's audience counts as noncommercial for this purpose.
- `grounds`: names the sentence, the row or the table entry the tested fact comes from, and states
  that fact in our own words, naming the source. Nothing is pasted, whatever the licence: not a
  sentence from a public-domain federal document, not one from a CC BY-NC review, not one from
  anything. A value is a fact and is reproduced exactly - `180 mg`, `45`, `Stage 1`, `8 x 10^9/L` -
  inside our own sentence, because a paraphrased figure drifts and cannot be checked; the prose
  around the value is ours. The grounds must be specific enough that it could not be true of a
  different chapter: if it would still read correctly against another source, it is too vague to
  check.
  - Value carried exactly, sentence ours: the source's fluid figure is 30 mL/kg crystalloid for
    hypotension or a lactate above 4 mmol/L.
  - Concept only, so entirely ours: the chapter describes warm shock as the stage in which cardiac
    output is increased and systemic vascular resistance is decreased, with skin that is warm to the
    touch.
- `adaptation`: one line on what the item did with the source, what the source does not cover, and -
  in a multi-source block - which keyed element each source carries. Not "both sources support the
  item": the split, named.

## Acceptable sources

- Open textbooks with a licence that permits reuse with attribution: Open RN / WisTech Open
  (CC BY 4.0), OpenStax, and equivalent open educational resources.
- US federal material - CDC, MedlinePlus, NIH, AHRQ - is public domain and needs no flag. It is the
  cheapest permissive source we have.
- WHO and NHS are not on that list. WHO material is usually CC BY-NC-SA and would carry the flag, and
  its regional offices publish under their own terms; NHS content sits under a UK licence written for
  a UK audience. Either is usable only with the licence checked against
  [`docs/bank-question-standard.md`](bank-question-standard.md), and expect it to be flagged.
- NCBI Bookshelf, including StatPearls, cited with the book and shelf id.
- Peer-reviewed open-access articles, cited with the DOI.
- Our own items, as tier 2, through `copied_from`.

## Not acceptable, ever

- A commercial question bank, a test-prep book, or a real exam paper, as a source or as a
  paraphrase. Not the wording and not the answer key.
- An item that reproduces a published question rather than a published fact. We write the question;
  the source supplies the fact.
- A paywalled textbook quoted without a licence that covers it.
- A `grounds` that does not name where the tested fact comes from, or a `url` that does not open.
- Two items from the same sentence with the same answer. One sentence, one tested fact.
- An item that describes itself as a past exam question, or implies the bank is endorsed by, or
  affiliated with, SCFHS or NCSBN. The batch disclaimer says the opposite and it stays that way.

## Checks before an item goes in

1. Every `source.url` opens, and each `grounds` names the sentence, row or entry the fact comes from.
2. The correct option is stated by what the grounds names, and every wrong option is wrong against it. Where a block has two sources, each keyed cell is carried by the entry whose adaptation claims it.
3. Four options, one best answer. The SNLE paper is four options, single best answer, and the mock
   pool only draws four-option items, so anything else is coverage that cannot appear in a paper.
4. The item has `explanation_correct` and one reason per wrong option, like every other item.
5. Run the gates: `node scripts/check-bank-explanations.mjs`, `node scripts/check-reasons.mjs`,
   `node scripts/bank-counts.mjs`. A batch that fails a gate does not ship.
6. Re-count the section shares afterwards. Adding to a section already at its ceiling pushes it out
   of band; [`snle-growth-targets.md`](snle-growth-targets.md) holds the current shares and what each
   section can absorb before it leaves its band.
## Auditing a bulk edit

A bulk edit over many items raises two questions. These two commands answer them; both run from the
repository root against `public/bank`. Run the first one after any edit that touches a `source` block.

**Did every non-free item keep its flag?** Prints the sourced-item count and names any item whose
licence is non-free but whose `noncommercial` is not `true`.

```sh
node -e "const fs=require('fs'),d='public/bank',idx=JSON.parse(fs.readFileSync(d+'/index.json','utf8'));let n=0,bad=[];for(const f of idx.files){if(f==='_fixtures.json')continue;for(const i of JSON.parse(fs.readFileSync(d+'/'+f,'utf8')).items||[]){if(!i.source)continue;n++;if(/BY-NC|NC-ND|NC-SA|NonCommercial/i.test(i.source.licence||'')&&i.source.noncommercial!==true)bad.push(i.id)}}console.log(n+' sourced items; non-free without the flag: '+bad.length+(bad.length?' '+bad.join(' '):''))"
```

A pass is `non-free without the flag: 0`. The regex reads the licence string, so it only catches the
licences it names; an item whose licence field is missing or written another way needs the second
check as well, and a public-domain determination always outranks a family match.

**Did any grounds change that should not have?** Hash each item's `grounds` before the edit and again
after; `diff` names the ids whose text moved.

```sh
node -e "const fs=require('fs'),c=require('crypto'),d='public/bank',idx=JSON.parse(fs.readFileSync(d+'/index.json','utf8')),out=[];for(const f of idx.files){if(f==='_fixtures.json')continue;for(const i of JSON.parse(fs.readFileSync(d+'/'+f,'utf8')).items||[]){if(i.source&&i.source.grounds)out.push(i.id+'\t'+c.createHash('sha256').update(i.source.grounds).digest('hex').slice(0,16))}}out.sort();fs.writeFileSync(process.argv[1],out.join('\n')+'\n');console.log(out.length+' grounds hashed to '+process.argv[1])" /tmp/grounds-before.txt
# make the edit
node -e "const fs=require('fs'),c=require('crypto'),d='public/bank',idx=JSON.parse(fs.readFileSync(d+'/index.json','utf8')),out=[];for(const f of idx.files){if(f==='_fixtures.json')continue;for(const i of JSON.parse(fs.readFileSync(d+'/'+f,'utf8')).items||[]){if(i.source&&i.source.grounds)out.push(i.id+'\t'+c.createHash('sha256').update(i.source.grounds).digest('hex').slice(0,16))}}out.sort();fs.writeFileSync(process.argv[1],out.join('\n')+'\n');console.log(out.length+' grounds hashed to '+process.argv[1])" /tmp/grounds-after.txt
diff /tmp/grounds-before.txt /tmp/grounds-after.txt
```

Read the diff against the edit you meant to make: every id in it should be one you touched, and every
id you touched should be in it. An empty diff after an edit that was supposed to change grounds means
the edit did not land. This check catches a changed sentence and a lost sentence; it cannot tell you
whether the new sentence is still a paraphrase rather than a copy, which is the judgement the licence
rules ask for.

## Commercial use, measured 14 December 2026

Of the 361 tier-1 items in the tree (356 in the served bank at 3,313 items), **85 draw on at least
one noncommercial source** and **276 draw only on sources that permit commercial use**. The 85 are
almost all maternal-child: 80 there, of which 70 are paediatric surgical and 16 more are neonatal
surgical conditions or newborn assessment; the remaining 5 are fundamentals (3), psychosocial (1)
and basic care (1). By track, 83 are gulf and 2 nclex. The noncommercial sources are 22 StatPearls
chapters on NCBI Bookshelf (CC BY-NC-ND 4.0), one WITS/WTCS chapter (CC BY-NC-SA 3.0) and one
article (CC BY-NC 4.0).

The consequence for a paid tier: it would have to exclude 85 of the 361 grounded items, and the
paediatric surgical set goes with them - which is one of the growth areas this bank deliberately
built. The other 2,957 items are tier 3, written to the blueprint with no third-party text behind
them, so they carry no licence question at all.

How far the `noncommercial` field can be trusted: it is **reliable where set and incomplete where
not**. No item contradicts its own licence, and `scripts/check-licences.mjs` refuses an NC licence
without the flag, so an NC item cannot be unflagged without the build failing - a count of NC items
is therefore trustworthy. But 206 of the 361 leave the field unset, all of them CC BY 4.0 (204) or
US federal public domain (2), so a count of commercially usable items read off the boolean alone
sees only the 70 that were explicitly set to false. Count from the licence strings, not the flag,
and treat the flag as the gate it is.

## What the reader is told

The tiers above say where an item comes from; they do not say what a reader sees. Two fixed
sentences do that, and both are defined once in code rather than written into each item.

- **A grounded item** carries `PRACTICE_CREDIT_SENTENCE`, defined in `src/credits-practice.mjs`:
  "NurseGulf question developed with reference to this source." The wording is fixed and it never
  says *adapted*, because adaptation is the one thing CC BY-NC-ND does not permit and 22 of the
  source pages are under it. The bank's own section label is never printed; the page's own title is.
- **A tier-3 item** carries `IN_HOUSE_LINE` from `src/practiceCredit.tsx`: "Written in-house to the
  SNLE blueprint. This question has no external source." It is a statement about the item, never a
  citation-shaped line - no link, no title, no licence - so silence is not left to read as a source.

The sentence lives in one place on purpose. `src/practiceCredit.tsx` renders the card in React and
`scripts/prerender.mjs` writes the same card into the served HTML, importing the same string, because
an attribution that exists only after JavaScript is an attribution a crawler - and a reader whose
script never runs - does not get. Two copies of the rule would drift the moment one changed, and the
drift would be invisible until somebody compared the page with the HTML. If the copy needs to change,
change it in `src/credits-practice.mjs` and nowhere else.
