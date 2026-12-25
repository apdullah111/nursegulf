# deployledger.py can emit a fault verdict from refs it has no reason to trust

Filed 25 December 2026, 03:20 EET, from the deploy lane. Not urgent. Do not fix at 4am.

## What happened

During the 03:08 publish, `ledger-served-rows.py` read both hosts correctly: pages.dev
BUILD-ID CORROBORATED against build_commit 201d10fea, github.io CORROBORATED against
0ba73320b, both naming source b682cd8a52c6.

`guardian/instruments/deployledger.py` then ran against `/tmp/ngrepo`, whose
`origin/main` and `origin/cf-root` were still at 71c02c13 and 32d6aa72 - tips from
before that publish - and wrote two ledger rows, 167 and 168, saying:

    BUILD-ID MISMATCH: the host built source b682cd8a52c6, origin/cf-root 32d6aa72 public/
    carries deploy-source f6f525cefd11 - the build on the host is not the one the branch names

    STAMP WITHHELD: ... origin/main builds index-RGO9kvpn.js 852f2531 - they disagree

Both sentences are wrong about the site. The hosts were serving the source the publisher
had just stamped; the instrument was reading branches two publishes old. The caps and the
word "MISMATCH" are what make this worth fixing: after the fact, a reader of the ledger
cannot tell a stale-ref artefact from a real divergence.

The second-reading design is good and should stay - the instrument marked both rows
PROVISIONAL and scheduled a re-read at 01:27:24Z, which is exactly the recovery that
makes one bad reading survivable.

## The defect, stated

A verdict about the served site is only as current as the refs it compares against. This
instrument does not fetch, does not record the age of the refs it used, and does not
refuse when they are older than the publish it is being asked to record.

## The shape of the fix

Before it judges, do one of these, and prefer the first:

1. Fetch `origin/main` and `origin/cf-root` itself before reading, with the deploy key, the
   same refspec form the other instruments use.
2. If it cannot fetch, refuse to emit a verdict at all when its refs are older than the
   build the host claims: write a row whose verdict is `CANNOT JUDGE - REFS STALE`, naming
   both the ref tip and its commit time and the host's declared build time, and write no
   MISMATCH/WITHHELD verdict at all.

The vocabulary rule this comes from, learned the hard way this week: when an instrument
cannot see what it measures, it says so in words that cannot be read as a result.
"Cannot judge, refs stale" is a different sentence from "the hosts disagree", and the
ledger must keep them apart.

## The check that proves it

Construct the red case: point the instrument at a tree whose refs are one publish behind
and confirm it says CANNOT JUDGE rather than MISMATCH. Then point it at current refs and
confirm it still says CORROBORATED for a healthy pair. A fix that only ever produces the
green sentence has not been tested.
