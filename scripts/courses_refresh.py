#!/usr/bin/env python3
"""Daily provenance pass over courses/index.json.

What this job does, and what it deliberately does not do:

* It re-resolves every row's source URL and records the outcome. "ok" means the
  URL answered; it does NOT mean the contact hours or the certificate wording
  were read again. That is why a row's own `last_checked` is left alone: it is
  the date the row's facts were read, and only a person re-reading the page can
  move it.
* It re-stamps `generated_at` (when this file was built) and writes a
  `verification` block (when the links were last re-resolved, and how each one
  answered). Those two answer different questions, and collapsing them is how a
  feed ends up looking fresh while nothing behind it was checked.
* A host that refuses an automated request (403, 406, 429) has not told us the
  course is gone. Those rows keep their state.
* A page that answers 404 or 410 is a settled fact: the host answered and said the
  page is not there. The row leaves the feed and is written to the feed's `retired`
  list with the reason, the code and the date of its last successful check - it is
  never silently dropped, and it is never deleted from the record.
* A row that could not be READ at all - a timeout, a reset, a broken TLS handshake, a
  server that answers 5xx - is retired only after RETIRE_AFTER_UNREADABLE consecutive
  sweeps could not read it, and that number is 3: two failures is a bad afternoon, three
  is a pattern. Until then the row stays in the feed and in needs_review, so a gate can
  see it. A host that REFUSES an automated request (403, 406, 429, 451) never counts
  toward retirement at all: a 403 is a statement about the client, not about the course,
  and nothing may be retired on one without a real browser reading the page first.
* A sweep that reaches almost nothing writes nothing and fails, so a bad
  network day cannot look like a fresh feed.
* A LOGIN WALL ON A ROW THAT ALREADY SAYS AN ACCOUNT IS REQUIRED IS NOT A FAULT
  (main, 22 Dec 2026). A redirect whose Location is an authentication host, on a
  row whose account_required is true, is the row doing its job: the reader was
  told to expect a login. Those rows are counted, named and printed on every run,
  never passed silently. The exemption keys on the row's OWN claim, so a row that
  declares account_required false and answers with a login wall stays a finding -
  that is the one case worth a person's attention.
* Every row that answers has its link_status and link_checked rewritten from this
  sweep, exempt or not. The feed-level verification block and the row used to
  disagree: on 22 Dec the aggregate knew five rows answered 302 while the rows
  still printed a twelve-day-old 200. A card that renders the row is printing the
  row, so the row is what gets written.

A BOUNDED RE-READ OF THE OLDEST ROWS (23 Dec 2026). Every row's link is probed on every sweep,
so `link_checked` is already today for the whole feed; what goes stale is `last_checked`, the date
the row's own facts were read, because only a person reading the page could move it. The tail was
eleven to sixteen days deep with nothing catching it. Each sweep now re-reads the N oldest rows by
`last_checked` (default 8, `--recheck-oldest`), oldest first, and moves `last_checked` for a row
only when the re-read actually confirms it: the page answers 200, its visible text still carries
the row's title, and every fact the row declares in a form that appears on a page (a duration in
hours, a free price, a credit expiry date) is still there. A row that fails any of those keeps its
date and is recorded in the feed's `recheck` block with the reason, so a skip is a stated fact and
not a silent one. What moved is named on the row itself: `last_checked_by` is "person" unless this
pass moved it, and then it says what was confirmed.

Usage:
    python3 scripts/courses_refresh.py --file courses/index.json
    python3 scripts/courses_refresh.py --file courses/index.json --limit 5 --dry-run
    python3 scripts/courses_refresh.py --file courses/index.json --recheck-oldest 0   # probe only
"""
import argparse
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/122.0 Safari/537.36")
BLOCKED = {403, 406, 429, 451}
GONE = {404, 410}
# How many consecutive sweeps must fail to READ a row before it is retired. Stated here,
# not in a comment, because it is the rule: 3. A refusal (403/406/429/451) never counts.
RETIRE_AFTER_UNREADABLE = 3
# Where a login wall sends a reader. Narrow on purpose: the host has to BE an
# authentication host, not merely contain the word, and the response has to be a
# redirect - a 200 that happens to render a login form is not this shape and is
# not exempted.
AUTH_HOST_PREFIXES = ("login.", "signin.", "sign-in.", "accounts.", "auth.", "sso.", "id.")
REDIRECTS = {301, 302, 303, 307, 308}


# prune_expired.py sits beside this file; scripts/ is sys.path[0] when this runs.
import prune_expired


def is_auth_location(location):
    """True when a Location header points at an authentication host."""
    if not location:
        return False
    host = (urllib.parse.urlsplit(location).hostname or "").lower()
    return any(host.startswith(pref) for pref in AUTH_HOST_PREFIXES)


class AuthWall(Exception):
    """Raised when a redirect points at an authentication host. Carries what was seen."""

    def __init__(self, code, location):
        self.code = code
        self.location = location
        super().__init__("%s -> %s" % (code, location))


class RedirectGuard(urllib.request.HTTPRedirectHandler):
    """Follow a redirect, unless it goes to an authentication host.

    NOT FOLLOWED, because following it would answer 200 with a login form and the
    sweep would call that "ok" - the same error as reading a stamp instead of the
    storage. Refusing the hop is what makes the login wall a fact this sweep can
    name, and it is deterministic: it does not depend on the publisher looping,
    blocking, or answering differently on a second request.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if is_auth_location(newurl):
            raise AuthWall(code, newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(RedirectGuard)
# Rows that must answer before a sweep is allowed to commit. 70 rows at the
# time of writing; a sweep that reaches fewer than this is treated as a bad
# network day rather than as news about the feed.
MIN_REACHED_RATIO = 0.6

# ENGLISH ONLY, READ FROM THE ROW'S OWN FIELD. The site is English-only by the owner's rule
# (8 December), and "we could not tell" is not English: a row that declares no language, or any
# language other than English, comes off the feed here rather than on the page. Every row also
# carries card_language for the card's own wording, and a row that declares English in one field
# and another language in the other is not English either, so both are read.
#
# The drop is logged with the provider and the language it declared, every time, because the next
# non-English source has to arrive as a number in this sweep's log and the step summary, not as
# Devanagari on a nurse's listing. Nothing is dropped silently: the count and each provider's
# share are printed, and the rows themselves are recorded in the feed's language_filter block so
# a later reader can see what left and why.
ENGLISH = "English"


def apply_credit_prune(feed, today_date):
    """Drop rows whose credit has expired, and record what went.

    THE RULE WAS PROSE UNTIL 2 JANUARY 2027. The feed has carried `credit_expiry_rule` for weeks and
    named scripts/prune_expired.py as the thing that enforces it; that script did not exist, so two CDC
    modules whose credit expired 2026-12-31 sat on /courses/ on both hosts, from a feed generated that
    morning. The rule is now code that the daily writer calls, and scripts/check-credit-expiry.mjs fails
    a build if an expired row reaches the tree.

    Returns (kept_rows, dropped, malformed). A malformed date is returned rather than guessed at: the
    caller must fail on it, because a row whose expiry cannot be read is a data fault.
    """
    kept, dropped, malformed = prune_expired.prune(feed.get("courses") or [], today_date)
    if dropped:
        for d in dropped:
            print(f"dropped (credit expired {d['credit_expires']}): {d['id']} - {d.get('title')}")
        feed["credit_prune"] = {
            "at": today_date.isoformat(),
            "rule": "a row whose credit_expires is before the run date is dropped: the credit it advertises has expired",
            "dropped": dropped,
        }
    return kept, dropped, malformed


def english_only(rows):
    kept, dropped = [], []
    for row in rows:
        declared = []
        for field in ("language", "card_language"):
            if field in row:
                declared.append((field, str(row.get(field) or "").strip()))
        if declared and all(value.lower() == ENGLISH.lower() for _, value in declared):
            kept.append(row)
        else:
            dropped.append({
                "id": row.get("id"),
                "provider": row.get("provider"),
                "declared": {f: v for f, v in declared} or None,
            })
    return kept, dropped


def report_dropped(dropped, where="courses"):
    if not dropped:
        print(f"{where}: every row declares English; nothing dropped")
        return
    by = {}
    for row in dropped:
        lang = ", ".join(sorted(v or "not declared" for v in (row["declared"] or {}).values())) \
            if row["declared"] else "not declared"
        by[(row["provider"], lang)] = by.get((row["provider"], lang), 0) + 1
    for (provider, lang), n in sorted(by.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        print(f"{where}: dropped {n} row(s) from {provider} - language {lang}")
    print(f"{where}: dropped {len(dropped)} non-English row(s) in total")


def probe(url, timeout):
    """(state, code, location). location is the redirect target when there is one."""
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en",
    })
    try:
        with OPENER.open(req, timeout=timeout) as r:
            return "ok", r.status, None
    except AuthWall as w:
        return "login_wall", w.code, w.location
    except urllib.error.HTTPError as e:
        location = (e.headers or {}).get("Location") if e.headers else None
        if e.code in BLOCKED:
            return "blocked", e.code, location
        if e.code in GONE:
            return "gone", e.code, location
        return "unreachable", e.code, location
    except Exception:
        return "unreachable", None, None



def page_text(url, timeout):
    """(visible text, code) for a page, or (None, code) when it did not answer 200.

    Deliberately small: the body is capped, scripts and styles are dropped, and the
    result is whitespace-normalised, because the only questions asked of it are
    "does the row's title still appear" and "is a declared fact still there".
    """
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en",
    })
    try:
        with OPENER.open(req, timeout=timeout) as r:
            raw = r.read(400000)
            code = r.status
    except AuthWall as w:
        return None, w.code
    except urllib.error.HTTPError as e:
        return None, e.code
    except Exception:
        return None, None
    text = raw.decode("utf-8", "replace")
    text = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", text)
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    text = text.replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", '"')
    return re.sub(r"\s+", " ", text), code


def norm(s):
    """Lowercase, diacritics folded, punctuation to single spaces.

    Folding matters: a page renders "Calmette-Guerin" as "Calmette-Guérin" and a
    title check that cannot see through the accent keeps a row's date forever.
    """
    s = unicodedata.normalize("NFKD", str(s or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def _hours_seen(hay_dots):
    """Every duration the page states in hours or minutes, as floats in hours."""
    seen = []
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|contact hours?)\b", hay_dots):
        try:
            seen.append(float(m.group(1)))
        except ValueError:
            pass
    for m in re.finditer(r"(\d+)\s*(?:minutes?|mins?)\b", hay_dots):
        try:
            seen.append(float(m.group(1)) / 60.0)
        except ValueError:
            pass
    return seen


def _date_present(iso, hay_dots):
    """True when the page states that date, ISO or written, with or without leading zeros."""
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", iso or "")
    if not m:
        return False
    y, mo, d = m.group(1), int(m.group(2)), int(m.group(3))
    months = ["january", "february", "march", "april", "may", "june", "july",
              "august", "september", "october", "november", "december"]
    mon, abbr = months[mo - 1], months[mo - 1][:3]
    forms = [
        r"\b%s\s*%d\s*,?\s*%s" % (mon, d, y),
        r"\b%d\s*%s\s*,?\s*%s" % (d, mon, y),
        r"\b%s\.?\s*%d\s*,?\s*%s" % (abbr, d, y),
        r"\b%d\s*%s\.?\s*,?\s*%s" % (d, abbr, y),
        r"\b0?%d/0?%d/%s" % (mo, d, y),
        r"\b%s-0?%d-0?%d" % (y, mo, d),
    ]
    return any(re.search(f, hay_dots) for f in forms)


def declared_facts(row):
    """The facts this row declares that a page can confirm, as (label, kind, value)."""
    facts = []
    hours = row.get("duration_hours")
    try:
        if hours not in (None, "", 0):
            facts.append(("duration_hours", "hours", float(hours)))
    except (TypeError, ValueError):
        pass
    cost = str(row.get("cost") or "").strip().lower()
    if cost in ("free", "0", "$0", "0.0"):
        facts.append(("cost_free", "free", None))
    exp = str(row.get("credit_expires") or "").strip()[:10]
    if re.match(r"^\d{4}-\d{2}-\d{2}$", exp):
        facts.append(("credit_expires", "date", exp))
    return facts


def fact_present(kind, value, hay_dots):
    """(present, seen) - seen names what the page says when it says something else."""
    if kind == "hours":
        seen = _hours_seen(hay_dots)
        if not seen:
            return False, None
        want = float(value)
        if any(abs(x - want) < 0.01 for x in seen):
            return True, None
        return False, "%.2g hour(s) where the row says %g" % (sorted(seen)[0], want)
    if kind == "free":
        return bool(re.search(r"\b(?:free|no cost|\$\s*0(?:\.00)?)\b", hay_dots)), None
    if kind == "date":
        return _date_present(value, hay_dots), None
    return False, None


def recheck_row(row, timeout):
    """(advanced, kind, reason, confirmed) for one row, reading its page rather than probing it.

    kind is what a person needs to triage the block: "disagrees" is a defect in our own data,
    "not-stated" is a provider page that does not state the fact at all, "no-answer" is a page
    that would not load, "title-missing" is a page that no longer presents the course. The last
    three are limits, not errors, and they must not be worked like a disagreement.
    """
    text, code = page_text(row.get("url") or "", timeout)
    if text is None:
        return False, "no-answer", "page did not answer 200 (code %s)" % code, []
    hay = norm(text)
    hay_dots = re.sub(r"[^a-z0-9./]+", " ", text.lower())
    hay_dots = re.sub(r"\s+", " ", hay_dots)
    tokens = [t for t in norm(row.get("title") or "").split() if len(t) >= 4 and not t.isdigit()]
    if not tokens:
        return False, "title-missing", "row has no title to look for", []
    missing = [t for t in tokens if t not in hay]
    if missing:
        return False, "title-missing", "title no longer on the page: missing %s" % ", ".join(missing[:4]), []
    confirmed, absent, differs = [], [], []
    for label, kind, value in declared_facts(row):
        present, seen = fact_present(kind, value, hay_dots)
        if present:
            confirmed.append(label)
        elif seen:
            differs.append("%s: page states %s" % (label, seen))
        else:
            absent.append(label)
    if differs:
        return False, "disagrees", "page disagrees with the row - " + "; ".join(differs), confirmed
    if absent:
        return False, "not-stated", "page does not state %s" % ", ".join(absent), confirmed
    return True, "confirmed", "title and %d declared fact(s) still on the page" % len(confirmed), confirmed


def recheck_oldest(feed, n, today, timeout, delay, dry):
    """Re-read the n oldest rows. Returns the block written to feed['recheck']."""
    rows = feed.get("courses") or []
    if n <= 0:
        return None
    order = sorted(rows, key=lambda r: (str(r.get("last_checked") or ""), str(r.get("id") or "")))
    picked = [r for r in order if str(r.get("last_checked") or "")[:10] != today][:n]
    advanced, kept = [], []
    for row in picked:
        ok, kind, reason, confirmed = recheck_row(row, timeout)
        if ok:
            row["last_checked"] = today
            row["last_checked_by"] = "auto: page re-read, " + (
                "title and " + ", ".join(confirmed) if confirmed else "title")
            advanced.append({"id": row.get("id"), "last_checked": today,
                             "confirmed": confirmed, "what": row["last_checked_by"]})
            print("recheck   advanced  %s - %s" % (row.get("id"), reason))
        else:
            kept.append({"id": row.get("id"), "kind": kind, "reason": reason,
                         "last_checked": row.get("last_checked")})
            print("recheck   kept-date %s - %s" % (row.get("id"), reason))
        time.sleep(delay)
    by_kind = {}
    for k in kept:
        by_kind[k["kind"]] = by_kind.get(k["kind"], 0) + 1
    print("recheck: %d row(s) re-read, %d advanced, %d kept their date (%s)%s"
          % (len(picked), len(advanced), len(kept),
             ", ".join("%s %d" % (k, by_kind[k]) for k in sorted(by_kind)) or "none",
             " (dry run, not written)" if dry else ""))
    return {"at": None, "checked": len(picked), "advanced": advanced, "kept": kept}


def retirement_decision(row, state, today):
    """(decision, kind, streak) for one row after one sweep.

    The whole retirement rule, in one testable place:
      * "gone" - the host answered 404/410, so the page is not there: retire now, kind "gone".
      * "unreachable" - the row could not be READ (timeout, reset, TLS failure, 5xx): count it,
        and retire on the RETIRE_AFTER_UNREADABLE-th consecutive sweep, kind "unreadable".
      * "blocked" - the host refused the client (403/406/429/451): never counts, never retires.
      * anything that answered (ok, login_wall) resets the count.
    """
    if state == "gone":
        return "retire", "gone", 0
    if state == "unreachable":
        streak = int(row.get("unreadable_streak") or 0) + 1
        if streak >= RETIRE_AFTER_UNREADABLE:
            return "retire", "unreadable", streak
        return "keep", None, streak
    return "keep", None, 0


def self_test_retire():
    """Both planted cases, because a rule that cannot be shown not to fire early is not a rule."""
    fails = 0

    def check(desc, got, want):
        nonlocal fails
        if got != want:
            print("FAIL %s: got %r, wanted %r" % (desc, got, want))
            fails += 1
        else:
            print("ok   %s" % desc)

    row = {}
    for i in (1, 2):
        decision, kind, streak = retirement_decision(row, "unreachable", "2026-12-27")
        row["unreadable_streak"] = streak
        check("unreadable sweep %d keeps the row" % i, decision, "keep")
    decision, kind, streak = retirement_decision(row, "unreachable", "2026-12-27")
    check("the third consecutive unreadable sweep retires it", (decision, kind),
          ("retire", "unreadable"))
    check("a 404 retires on the first sweep",
          retirement_decision({}, "gone", "2026-12-27")[:2], ("retire", "gone"))
    row = {}
    for _ in range(6):
        decision, kind, streak = retirement_decision(row, "blocked", "2026-12-27")
        row["unreadable_streak"] = streak
    check("a 403 never retires a row, however many sweeps", decision, "keep")
    check("an answer resets the streak",
          retirement_decision({"unreadable_streak": 2}, "ok", "2026-12-27")[2], 0)
    check("a login wall on a declared account resets the streak",
          retirement_decision({"unreadable_streak": 2}, "login_wall", "2026-12-27")[2], 0)
    print("retire self-test: %s" % ("PASS" if not fails else "FAIL"))
    return 0 if not fails else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="courses/index.json")
    ap.add_argument("--timeout", type=int, default=15)
    ap.add_argument("--limit", type=int, default=0, help="only probe the first N rows (testing)")
    ap.add_argument("--delay", type=float, default=0.3, help="seconds between requests")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--self-test-retire", action="store_true",
                    help="run the retirement rule's planted cases and exit; no network")
    ap.add_argument("--credit-only", action="store_true",
                    help="apply the credit-expiry prune to the feed and write it; no network")
    ap.add_argument("--filter-only", action="store_true",
                    help="apply the English-only rule to the feed and write it; no network")
    ap.add_argument("--recheck-oldest", type=int, default=8,
                    help="re-read the N rows with the oldest last_checked (0 disables)")
    args = ap.parse_args()
    if args.self_test_retire:
        return self_test_retire()

    feed = json.load(open(args.file, encoding="utf-8"))
    now = datetime.now(ZoneInfo("Africa/Cairo")).replace(microsecond=0).isoformat()
    if args.credit_only:
        today_date = datetime.now(ZoneInfo("Africa/Cairo")).date()
        kept_rows, credit_dropped, credit_malformed = apply_credit_prune(feed, today_date)
        if credit_malformed:
            for m in credit_malformed:
                print(f"refusing to commit: {m['id']} carries credit_expires={m['credit_expires']!r}, which is not a date",
                      file=sys.stderr)
            return 1
        if not credit_dropped:
            print("--credit-only: nothing expired; nothing written.")
            return 0
        feed["courses"] = kept_rows
        feed["generated_at"] = now
        feed["written_by"] = "scripts/courses_refresh.py --credit-only (credit-expiry prune)"
        with open(args.file, "w", encoding="utf-8") as f:
            json.dump(feed, f, ensure_ascii=False, indent=1)
            f.write("\n")
        print(f"wrote {args.file}: {len(feed['courses'])} rows, dropped {len(credit_dropped)} expired")
        return 0

    kept, dropped = english_only(feed["courses"])
    report_dropped(dropped)
    today_date = datetime.now(ZoneInfo("Africa/Cairo")).date()
    feed["courses"] = kept
    kept, credit_dropped, credit_malformed = apply_credit_prune(feed, today_date)
    if credit_malformed:
        for m in credit_malformed:
            print(f"refusing to commit: {m['id']} carries credit_expires={m['credit_expires']!r}, which is not a date",
                  file=sys.stderr)
        return 1
    feed["courses"] = kept

    if args.filter_only:
        if not dropped:
            print("--filter-only: nothing to drop; nothing written.")
            return 0
        feed["generated_at"] = now
        feed["written_by"] = "scripts/courses_refresh.py --filter-only (English-only rule)"
        feed["language_filter"] = {
            "at": now,
            "rule": "a row stays only when every language field it declares is English",
            "dropped": dropped,
        }
        with open(args.file, "w", encoding="utf-8") as f:
            json.dump(feed, f, ensure_ascii=False, indent=1)
            f.write("\n")
        print(f"wrote {args.file}: {len(feed['courses'])} rows, generated_at {now}")
        return 0

    rows = feed["courses"]
    if args.limit:
        rows = rows[: args.limit]

    counts = {"ok": 0, "blocked": 0, "gone": 0, "unreachable": 0, "login_wall": 0}
    gone, unreachable, login_walled, retired_rows = [], [], [], []
    today = datetime.now(ZoneInfo("Africa/Cairo")).strftime("%Y-%m-%d")
    for row in rows:
        state, code, location = probe(row["url"], args.timeout)
        if state == "login_wall" and not row.get("account_required"):
            # The row promised an open link and delivered a paywall. Not exempt:
            # this is the finding the exemption exists to keep visible.
            state = "unreachable"
        counts[state] += 1
        decision, kind, streak = retirement_decision(row, state, today)
        row["unreadable_streak"] = streak
        if decision == "retire":
            # The reason and the last successful check go ON the record before the row leaves, so
            # anyone reading it later sees why it went rather than a row that quietly vanished.
            retired_rows.append({
                "id": row["id"],
                "title": row.get("title"),
                "url": row["url"],
                "kind": kind,
                "reason": ("the page answered %s and is no longer there" % code if kind == "gone"
                           else "%d consecutive sweeps could not read it (last answer: %s)"
                                % (streak, code if code is not None else "no answer at all")),
                "last_checked": row.get("last_checked"),
                "last_code": code,
                "retired_at": today,
            })
            print(f"{'retired':12s} {kind:10s} {row['id']}")
            continue
        if state == "gone":
            gone.append({"id": row["id"], "url": row["url"], "status": code})
        elif state == "unreachable":
            unreachable.append({"id": row["id"], "url": row["url"], "status": code})
        elif state == "login_wall":
            login_walled.append({"id": row["id"], "url": row["url"], "status": code,
                                 "location": location})
        # The row is written from this sweep, exempt or not. A row that gave no
        # answer at all keeps both fields: a fresh link_checked over a stale
        # link_status is the same lie as a stale date, just wearing a new one.
        if code is not None:
            row["link_status"] = code
            row["link_checked"] = today
        print(f"{state:12s} {str(code or ''):>4s}  {row['id']}")
        time.sleep(args.delay)

    if retired_rows:
        feed["retired"] = (feed.get("retired") or []) + retired_rows
        retired_ids = {r["id"] for r in retired_rows}
        feed["courses"] = [r for r in feed["courses"] if r["id"] not in retired_ids]
        print("retired %d row(s) from the feed: %s"
              % (len(retired_ids), ", ".join(sorted(retired_ids))))

    # The bounded re-read of the oldest rows, before anything is written, so the dates it moves
    # land in the same commit as the link answers. It never fails the sweep: a page that cannot be
    # read is a kept date with a stated reason, which is the honest outcome and not a reason to
    # lose a whole run.
    recheck = None
    if not args.limit:
        recheck = recheck_oldest(feed, args.recheck_oldest, today, args.timeout, args.delay,
                                 args.dry_run)
        if recheck:
            recheck["at"] = now

    # A login wall reached the server, so it counts as reached: a day when every
    # provider gates its articles must not read as a dead network.
    reached = counts["ok"] + counts["blocked"] + counts["login_wall"]
    summary = {
        "at": now,
        "rows": len(rows),
        "ok": counts["ok"],
        "blocked": counts["blocked"],
        "gone": counts["gone"],
        "unreachable": counts["unreachable"],
        "login_wall": counts["login_wall"],
        "retired": len(retired_rows),
        "note": ("ok means the source URL answered. It does not mean the contact hours or the "
                 "certificate wording were re-read; a row's own last_checked carries that date. "
                 "login_wall means the URL redirected to an authentication host on a row that "
                 "declares account_required true: counted and named, never silent."),
    }
    print(json.dumps(summary, indent=1))

    if args.limit:
        print("--limit set: nothing written.")
        return 0
    if reached < MIN_REACHED_RATIO * len(rows):
        print(f"refusing to commit: only {reached} of {len(rows)} rows answered", file=sys.stderr)
        return 1
    if args.dry_run:
        print("--dry-run set: nothing written.")
        return 0

    feed["generated_at"] = now
    feed["written_by"] = "feeds-refresh.yml (refresh-courses job)"
    feed["verification"] = summary
    if recheck:
        feed["recheck"] = recheck
    if dropped:
        feed["language_filter"] = {
            "at": now,
            "rule": "a row stays only when every language field it declares is English",
            "dropped": dropped,
        }
    if gone or unreachable or login_walled:
        feed["needs_review"] = {"at": now, "gone": gone, "unreachable": unreachable}
        if login_walled:
            feed["needs_review"]["login_walled"] = login_walled
    else:
        feed.pop("needs_review", None)
    with open(args.file, "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {args.file}: {len(feed['courses'])} rows, generated_at {now}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
