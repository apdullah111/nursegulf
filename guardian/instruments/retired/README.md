# Retired instruments

Files here are kept, not deleted. A retired instrument that has been deleted cannot be read when
someone asks why a number stopped being reported, and that question always comes.

## cvpick.py

Retired 30 December 2026.

It compared a loaded, rendered CV picker against the same host's jobs feed, and it read NOT-RUN every
day because nothing drove it: it takes its input from a browser read rather than from a bundle, and no
step in any lane produced that input. A check that always reads NOT-RUN is worse than no check, because
it trains people to skip the line - the blank was permanent rather than informative.

The substitute is the CV served check, which answers the same question from the served page instead of
a rendered picker. It lives in the guardian's instrument set rather than in this repository, so this
note does not give it a path here; whoever brings it into this tree adds one.
