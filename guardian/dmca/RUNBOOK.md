# Copyright and DMCA notices

**Provenance.** This is a reconstruction, written 23 December 2026 by the site guardian. The
original was at `/home/sandbox/nursegulf/boundary/DMCA-RUNBOOK.md`; that workspace was rebuilt and
the file was lost, and no copy exists on `main`, `source`, `cf-root` or `guardian`, or in the
user's memory. What is written here comes from three things and nothing else: the wording and steps
of the gmail wake subscription that watches for these notices, the repository as it stands on
23 December 2026 (its asset layout and `credits/assets.json`), and the escalation rules main stated
on 23 December 2026. It is not the original text. Read it as a reconstruction, and check anything
load-bearing against the owner's own word before acting.

## What is watched, and where the mail lands

A gmail wake subscription watches for GitHub mail about a copyright claim, a DMCA takedown notice,
or repository content disabled or blocked for copyright. GitHub's mail for `apdullah111/nursegulf`
arrives at **apdullahhassan8@gmail.com**: verified 23 December 2026, six `notifications@github.com`
messages in that mailbox, none in `nursegulf.eg@gmail.com`. If that changes, the watch is looking in
the wrong place and the subscription needs the other account named.

## The rules, in order

1. **Escalation.** A notice reaches main, main tells Abdullah, and nothing happens to the site
   before he answers. He is the owner and the decision is his.
2. **Nothing is sent in reply.** No acknowledgement, no counter-notice, no argument, no admission,
   from the site address or from his. A reply to a legal notice is representation and it needs his
   word on the exact words.
3. **Nothing is deleted unilaterally, including a single image.** If something has to come down in
   a hurry, that is a question to him with the reason and the deadline attached, not an action
   taken and reported afterwards.
4. **Keep the notice and its metadata intact**: the mail, its headers, the timestamp, exactly what
   it names. The record is the defence, and the mailbox is the only place it exists.
5. **The honest state of the exposure.** The image assets are the risk. The site is live. The
   boundary rules the owner set are on record, and they are his to restate.

## What to do when a notice arrives, the same day

1. **Read the message and its thread.** Decide what it is: a copyright or DMCA notice, a
   counter-notice, or ordinary GitHub mail the filter let through. If anything is ambiguous (which
   files, which repository, whether it is really a notice), say so and ask main rather than
   deciding.
2. **Record the facts before anything else**: sender, received time with its zone, message id,
   thread id, and every path the notice names, verbatim.
3. **Derive the variants for each named path.** Same directory, same basename, suffixed `-320`,
   `-640` and `-960`, `.webp`. On 23 December 2026 the tree held 1,213 such variant files, most of
   them under `interview/photos/` and `interview/logos/`.
4. **Confirm each path independently** against the repository and the served site: does the file
   exist, at the size the notice describes, with those variants, and which pages reference it.
5. **Check provenance in `credits/assets.json`** (498 entries on 23 December 2026: `source_url`,
   `source_label`, `licence`, `decision`, `checked_at`, `page_path`). That register is what turns
   "where did this image come from" into a record.
6. **Report to main the same day**, as loudly as the channel allows: the sender and received time,
   the message and thread ids, the exact paths with their variants, the pages that reference them,
   whether the claim checks out against the repository, and the deadline if the notice gives one.
7. **Take no action on the site.** No removal, no edit, no reply. Removal happens only after
   Abdullah answers, and a confirmation to GitHub is a reply like any other: it needs his word on
   the exact words.

## Where this file lives

`guardian/dmca/RUNBOOK.md` on the `guardian` branch, and the gmail subscription's prompt points
here. If this path ever changes, change both in the same step so the steps and the runbook cannot
drift apart again.
