# Interview answer keys: the shape, so it is not rediscovered

- The bank's own keys (`correct`, in public/interview/bank.json before the build strips them) use
  two of four positions: 188 keyed items in 7 collections, 64 at A, 124 at B, none at C or D. The
  `general` set is 24 of 24 at A. Per collection: dar-al-fouad {A 12, B 38}, kasr-al-ainy {A 15, B 35},
  kfmc {B 4}, hadi-clinic {A 1, B 19}, taiba {A 5, B 15}, new-mowasat {A 7, B 13}. Measured 2026-12-10.
- Position is therefore a fact about the author, not the question. The page deals a display order
  when the bank loads (`dealOrders`, src/interview-shuffle.mjs, with a per-collection salt in
  src/interview-deal-salts.json) and grades by the option's text, with the key's index only used to
  find that text in the bank's own order (`applyInterviewKey`, src/interview.ts).
- Never grade, export or serve the stored order as if it were a display order.
- `ng_reveal(p_item)` returns `{c, w, j}` (index in the stored order, why, judgment) for any signed-in
  caller and applies no per-user check beyond that. It carries no option text and no collection column.
- scripts/check-option-dealing.mjs asserts the spread against the real keys on every build; when a
  keyed collection grows and it fails, run scripts/find-deal-salts.mjs.
