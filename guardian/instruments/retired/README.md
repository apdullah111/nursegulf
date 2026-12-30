# Retired instruments

Files here are kept, not deleted. A retired instrument that has been deleted cannot be read when
someone asks why a number stopped being reported, and that question always comes.

## cvpick.py

Retired 30 December 2026.

It compared a loaded, rendered CV picker against the same host's jobs feed, and it read NOT-RUN every
day because nothing drove it: it takes its input from a browser read rather than from a bundle, and no
step in any lane produced that input. A check that always reads NOT-RUN is worse than no check, because
it trains people to skip the line - the blank was permanent rather than informative.

The substitute is the CV served check, `guardian/instruments/cvserved.js`, which answers the same
question from the served page instead of a rendered picker. It arrived in this tree on 30 December 2026
with the rest of the guardian's instruments; before that it lived only on the guardian's box.

## cvpicker-read.js

Retired 30 December 2026, with its pair.

It was the browser reader that produced cvpick.py's input: it read a loaded, rendered CV picker and
handed the result over as JSON. With cvpick.py retired it is a reader with no consumer, so it retires
in the same change rather than sitting in instruments/ looking like something that still runs.

Kept for the same reason as everything else here: the pair is the record of how the question was asked
before cvserved.js answered it from the served page.
