# The interview-bank audit

`scripts/interview-audit.py` reads the rendered text of every interview page in the live sitemap and
counts, per page, four things: how many questions the page actually renders, how many of those carry a
written answer, how many answers carry a citation object, and how many have neither. It is the number
the interview lane is judged on, so it lives here rather than in somebody's scratch directory.

Why it exists: on 15 December 2026 a narrower check reported "48 pages with no reasoning" and that
figure was passed on as fact. The audit measured the same site at **57 pages with 1,676 answered
questions**, and the difference was the check counting a different thing than its name promised. A
number that cannot be reproduced is not a measurement.

## Running it

    python3 scripts/interview-audit.py                     # the live site, pages.dev
    python3 scripts/interview-audit.py --base https://apdullah111.github.io/nursegulf
    python3 scripts/interview-audit.py --base http://localhost:4173 --quiet

It needs only the Python 3 standard library and takes about four seconds for the whole site. It writes
`audit.json` and `audit.csv` beside the working directory unless `--out` names another prefix. **Those
two files are a run, not source**: do not commit them. Re-run it to get the current numbers rather than
trusting a stored copy.

## What counts as what

The definitions live in the script's own docstring, because they are the thing that stops the number
moving: a question is a block that puts a question to the reader (a list item holding a `?` with real
prose on one side, or an `h3` that ends in `?` or opens with a step number and a question); an answer
is the other half at `ANSWER_MIN` characters or more; a citation is a `source` object with a url in
`interview/bank.json`, which the page does not print. Navigation links, "How they hire" bullets and
profile prose are not questions.

Read the definitions before changing them. A number that moves because its definition moved is the
fault this file exists to stop.
