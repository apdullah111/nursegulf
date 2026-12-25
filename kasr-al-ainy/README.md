Kasr Al Ainy Hospitals — Cairo University, one collection.

From the repo root:  node kasr-al-ainy/merge.mjs

Merges the collection into public/interview/bank.json by id (it already exists with 50 questions, and the
object carries those 50 items unchanged), copies the photograph variants and the logo, merges the credit
rows, and exits non-zero if anything it claims is missing. Checks the folder's images before writing.
