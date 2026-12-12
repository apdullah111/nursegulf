#!/usr/bin/env python3
"""Re-check the NurseGulf events feed.

For every row in events/index.json:

  * fetch the row's own source URL (redirects followed, browser-ish UA)
  * a source that answers 404 or 410 is a hard failure: the row points at a
    page that no longer exists, so the job must go red and a human fixes it
  * a 403, 429, 5xx or network error is a warning: the source may be
    bot-blocking the runner, which says nothing about the row
  * drop rows whose end date (or start date, when there is no end) is before
    today in Africa/Cairo
  * stamp last_checked = today on every row that passed

Then rewrite the file with a fresh generated_at. Rows keep their original
order so the diff only shows what actually changed.

Exit codes: 0 clean, 1 at least one hard failure (the file is still written,
so the pruned feed ships and the red job carries the problem).

Usage:
    python3 events_recheck.py --file events/index.json
    python3 events_recheck.py --file events/index.json --check
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

try:
    from zoneinfo import ZoneInfo

    TZ = ZoneInfo("Africa/Cairo")
except Exception:  # pragma: no cover - tzdata missing on a bare runner
    TZ = dt.timezone(dt.timedelta(hours=2))

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
)
TIMEOUT = 25
HARD_FAIL = {404, 410}


def today() -> dt.date:
    return dt.datetime.now(TZ).date()


def parse_day(value: str | None) -> dt.date | None:
    """Read a YYYY-MM-DD (or full ISO timestamp) date, else None."""
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if len(text) < 10:
        return None
    try:
        return dt.date.fromisoformat(text[:10])
    except ValueError:
        return None


def check_source(url: str) -> tuple[str, int | None, str]:
    """Return (url, status, note). status None means the request never landed."""
    if not url:
        return url, None, "no url on the row"
    last: str = "not attempted"
    for attempt in range(2):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*"})
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
                return url, resp.status, "ok"
        except urllib.error.HTTPError as exc:
            return url, exc.code, f"http {exc.code}"
        except Exception as exc:  # DNS, TLS, timeout, dropped connection
            last = f"{type(exc).__name__}: {exc}"
            if attempt == 0:
                time.sleep(2)
    return url, None, last


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="events/index.json")
    ap.add_argument("--check", action="store_true", help="report only, write nothing")
    ap.add_argument("--workers", type=int, default=6)
    args = ap.parse_args()

    with open(args.file, encoding="utf-8") as fh:
        feed = json.load(fh)

    rows = feed.get("events") or []
    day = today()

    kept, expired = [], []
    for row in rows:
        start = parse_day(row.get("starts"))
        end = parse_day(row.get("ends")) or start
        if end is not None and end < day:
            expired.append(row)
        else:
            kept.append(row)

    urls = []
    for row in kept:
        url = row.get("url") or ""
        if url:
            urls.append(url)
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        results = list(pool.map(check_source, urls))
    by_url = {url: (status, note) for url, status, note in results}

    hard, soft = [], []
    for row in kept:
        url = row.get("url") or ""
        if not url:
            hard.append((row.get("id") or row.get("title") or "?", "", "no url on the row"))
            continue
        status, note = by_url.get(url, (None, "not checked"))
        if status is not None and status in HARD_FAIL:
            hard.append((row.get("id") or row.get("title"), url, note))
        elif status is None or status >= 400:
            soft.append((row.get("id") or row.get("title"), url, note))
        else:
            row["last_checked"] = day.isoformat()

    stamp = dt.datetime.now(TZ).replace(microsecond=0).isoformat()

    print(f"rows in feed      {len(rows)}")
    print(f"expired, dropped  {len(expired)}")
    for row in expired:
        print(f"  - {row.get('id') or row.get('title')} (ends {row.get('ends') or row.get('starts')})")
    print(f"kept              {len(kept)}")
    print(f"sources ok        {len(kept) - len(hard) - len(soft)}")
    for row_id, url, note in soft:
        print(f"  ! warning: {row_id} -> {note} {url}")
    for row_id, url, note in hard:
        print(f"  x FAILED: {row_id} -> {note} {url}")

    if args.check:
        print("check only, nothing written")
        return 1 if hard else 0

    feed["events"] = kept
    feed["generated_at"] = stamp
    feed["written_by"] = "feeds-refresh.yml (refresh-events job)"
    with open(args.file, "w", encoding="utf-8") as fh:
        json.dump(feed, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print(f"wrote {args.file} with {len(kept)} rows, generated_at {stamp}")
    return 1 if hard else 0


if __name__ == "__main__":
    sys.exit(main())
