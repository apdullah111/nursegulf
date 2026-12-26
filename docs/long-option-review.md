# The bank's second answer key: the correct option is the longest one

Read this before anyone claims the guessing problem is solved. The option shuffle fixed where the
correct answer sits. It did not fix which option looks right.

## What is true, measured over the whole bank

Single-answer items only, n = 2,716. For each item, `ratio_to_mean` is the correct option's
character length divided by the mean character length of its distractors; `ratio_to_longest` is the
same divided by the longest distractor. Anyone can recompute both from `public/bank/batch-*.json`
with those two definitions and get these numbers.

| correct option length vs the MEAN distractor | items | share |
|---|---|---|
| under 1.1x | 213 | 7.8% |
| 1.1 to 1.3x | 328 | 12.1% |
| 1.3 to 1.5x | 469 | 17.3% |
| 1.5 to 2x | 1,175 | 43.3% |
| 2x or more | 531 | 19.6% |

Median 1.63x.

| correct option length vs the LONGEST distractor | items | share |
|---|---|---|
| under 1.1x | 465 | 17.1% |
| 1.1 to 1.3x | 522 | 19.2% |
| 1.3 to 1.5x | 603 | 22.2% |
| 1.5 to 2x | 921 | 33.9% |
| over 2x | 205 | 7.5% |

Median 1.42x. The correct option is strictly the longest option in 2,408 items (88.7%), and longer
than every distractor by more than 1.5x in 1,098.

So a student who ignores the question and picks the longest option scores about 89% of the
single-answer bank. Shuffling positions does nothing about that, because it is a property of how the
items were written, not of where they sit.

## The worst of it, as a list

`docs/long-option-review.csv` holds the 531 items whose correct option is at least twice the mean
length of its distractors - 462 mcq, 64 case_study, 4 cloze, 1 highlight, sorted worst first. Every
one of those 531 also has the correct option longer than its longest distractor, so these are the
items where the tell is strongest. Columns: id, file, item_type, ratio_to_mean, ratio_to_longest,
correct_index, correct_length, distractor_lengths, option_lengths, correct_option.

The list is for a person to work through by hand. Nothing in it has been changed: no option was
trimmed, padded, merged or reflowed, here or anywhere else in the bank.

## Why the fix is not a rewrite

Making the distractors as long and as specific as the correct option means writing thousands of new
clinical statements. A distractor that reads plausibly and is subtly wrong teaches a nursing student
something false, which is worse than a question that is too easy. So the bank keeps its items and
this document keeps the number.

## One more tell, on the review screen

The correct-answer explanation is longer than the mean wrong-option reason in 2,853 of 2,920 items
(97.7%). Wrong-option reasons run a median 1.54x the length of the option they explain, and 708 of
them are more than three times as long as their option. A student only sees these after answering, so
it is not a guessing cue, but it does show which explanation the writer cared about. Worth knowing
for whoever writes the next thousand items.

## Where this ended, and why it ended there

The pass that closed this tell ran in batches of twenty from 26 December 2026, worst
key-advantage first. Measured on the tree at tip 3ea04954a: the case-study aggregate fell from
56.4% random tie / 57.0% earliest tie to 9.9% / 10.3% against a 30% ceiling, and unique-longest
case studies fell from 131 to 18. Item type `mcq` now reads 18.1% / 17.6%, below the 25% chance
baseline, so a candidate who picks the longest is no better than a guess on that population.

It stopped at eighteen on purpose, and the reason is that the remaining gap is smaller than the
noise a rewrite would introduce. In all eighteen the key is only one or two characters longer than
its longest distractor and every option is already a complete statement, so the only available
change is padding. A cosmetic edit that moves a number is worse than a measured, named remainder:
those eighteen are left alone deliberately, not missed.

Four shapes remain outside this rule because it only judges four-option single-answer items: 264
`sata`, 15 `bowtie`, and most of the 35 `matrix` and 57 `highlight` items. Measured at the same tip,
none of them carries an exploitable length tell. A guesser who picks the longest options scores
66.0% on `sata` against 61.1% for random selection at the same count, 54.8% on `highlight` against
49.0%, 51.1% on `bowtie` against 66.7%, and a fixed-column guesser scores 47.2% on `matrix` rows
against roughly 46% chance. What those formats do hand over is structural: `sata` says how many to
select, `bowtie` gives two per bucket of three, `highlight` gives three of six. That is the format
speaking, not the item, and it is not fixable by editing options.

## Equalise pass: nclex track, batch one (26 Dec 2026)

The pass that follows the second-longest cue works from the rank the key sits at, not from the
ratio above, and equalises the four option lengths toward each other instead of pushing a distractor
past the key. Batch one, twenty items, all from the 16-20 character spread band.

Named as cannot-equalise, with the four lengths as they stood and why no edit improves it:

- nclex-0649 (batch-26, pharm), option lengths 81 / 70 / 61 / 75, key at 75. Two distractors would
  have to sit above 75 for the key to stop being the second-longest, and the 61-character one can
  only reach that by padding; shortening the key below 70 drops "with the new potassium", which is
  the finding that makes it correct. Left as it stands.
