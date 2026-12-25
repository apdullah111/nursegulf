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
