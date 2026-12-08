# Where an item comes from

Every item in the bank has to be able to answer one question: **what is the tested fact, and where
was it read?** An item that cannot answer it does not go in. Size is not a reason to bend this.

## Three tiers, and only three

| Tier | How it is recorded | What it means |
| --- | --- | --- |
| 1. Grounded in a published open source | the `source` block below | The tested fact and the correct answer come from one cited sentence of a source anyone can open. The item is written for this bank; the fact is not. |
| 2. Copied from this repository's other bank | `copied_from`, `copied_at`, `copied_reason`, source topic in `tags` | Verbatim reuse of an item we already wrote, with its id recorded so the original can be traced and never silently edited through the copy. |
| 3. Written to the blueprint | the batch-level `disclaimer` only | An original item written to a named sub-section with no single cited sentence behind it. This is what the 1,300 oldest items are. It is honest, and it is the tier we are trying to stop adding. |

New items are tier 1. Copies are tier 2 and only ever from our own items. Tier 3 is legacy: do not
add to it. If a fact cannot be grounded, either find a source that grounds it or write about a
different fact.

## The source block

Exactly this shape, all seven fields, no free-form prose in place of a field:

```json
"source": {
  "title": "Nursing Health Promotion, section 2.2 Health, Wellness, and Disease Prevention (WisTech Open / Open RN, Chippewa Valley Technical College)",
  "url": "https://wtcs.pressbooks.pub/healthpromo/chapter/2-2-health-wellness-and-disease-prevention/",
  "section": "Health Promotion and Disease Prevention",
  "licence": "CC BY 4.0",
  "grounds": "Primary Prevention: Preventing illness and injury before they occur by encouraging healthy behaviors ...",
  "adaptation": "Item written for this bank; the tested fact and the correct answer come from the cited sentence."
}
```

- `title`: document, section and publisher, enough that a person can find it without the URL.
- `url`: a page that opens. Not a search result, not a PDF behind a login, not a citation without a
  link.
- `section`: the heading or page inside the document.
- `licence`: the licence or the open-access terms. For NCBI Bookshelf, name the book and shelf id.
- `grounds`: **the sentence itself**, quoted, containing the fact the item tests. Not a summary of
  the chapter. If the grounds sentence does not contain the fact, the citation is decoration.
- `adaptation`: one line saying the item was written for this bank and that the fact, not the
  wording, came from the source.

## Acceptable sources

- Open textbooks with a licence that permits reuse with attribution: Open RN / WisTech Open
  (CC BY 4.0), OpenStax, WHO, CDC, NHS, and equivalent government or intergovernmental guidance.
- NCBI Bookshelf, including StatPearls, cited with the book and shelf id.
- Peer-reviewed open-access articles, cited with the DOI.
- Our own items, as tier 2, through `copied_from`.

## Not acceptable, ever

- A commercial question bank, a test-prep book, or a real exam paper, as a source or as a
  paraphrase. Not the wording and not the answer key.
- An item that reproduces a published question rather than a published fact. We write the question;
  the source supplies the fact.
- A paywalled textbook quoted without a licence that covers it.
- A `grounds` sentence that does not contain the fact being tested, or a `url` that does not open.
- Two items from the same sentence with the same answer. One sentence, one tested fact.
- An item that describes itself as a past exam question, or implies the bank is endorsed by, or
  affiliated with, SCFHS or NCSBN. The batch disclaimer says the opposite and it stays that way.

## Checks before an item goes in

1. `source.url` opens and contains the `grounds` sentence.
2. The correct option is stated by that sentence, and every wrong option is wrong against it.
3. Four options, one best answer. The SNLE paper is four options, single best answer, and the mock
   pool only draws four-option items, so anything else is coverage that cannot appear in a paper.
4. The item has `explanation_correct` and one reason per wrong option, like every other item.
5. Run the gates: `node scripts/check-bank-explanations.mjs`, `node scripts/check-reasons.mjs`,
   `node scripts/bank-counts.mjs`. A batch that fails a gate does not ship.
6. Re-count the section shares afterwards. Adding to a section already at its ceiling pushes it out
   of band; see [`snle-growth-targets.md`](snle-growth-targets.md) for the Adult ceiling rule.
