#!/usr/bin/env python3
"""NurseGulf interview-bank audit.

Reads the rendered text of every interview page in the site sitemap and reports,
per page:

  questions   - questions the page actually renders
  answered    - of those, the ones followed by a written answer
  cited       - of those, the ones whose answer carries a citation object
  none        - questions with neither an answer nor a citation

What counts as what, so the number stops moving:

  question    A block that puts a question to the reader. Two shapes occur on the
              site and both are counted:
                (a) a list item whose text contains a question mark - the question
                    is the text up to the first '?', the answer is what follows;
                (b) a heading (h3) that ends with '?' or begins with a step number
                    and a question - the answer is the next paragraph.
              Navigation links, "How they hire" bullets and profile prose are not
              questions and are not counted: a list item counts only if it holds a
              '?' and at least one of the two halves is real prose.

  answered    The answer half of the block is at least ANSWER_MIN characters of
              text. Anything shorter is a label, not an answer.

  cited       The answer carries a citation object. Citation objects live in the
              content data, not in the rendered page (the page does not print them),
              so they are read from interview/bank.json: an item is cited when it
              has a `source` object with a url. A page's cited count is the number
              of its bank items that carry one, capped at its answered count.
              A page with no bank items is therefore cited 0 however much prose it
              renders - which is the point of the audit: prose answers exist that
              carry no citation at all.

  none        answered questions minus cited ones. These are the questions a reader
              can be given an answer to but no evidence for.

Usage:
  python3 audit.py                 # audit the live site, write out.json + out.csv
  python3 audit.py --base URL      # audit another host
  python3 audit.py --quiet         # summary line only

Exit status is 0 when the run completes, 1 when the sitemap cannot be read.
"""

import argparse
import csv
import json
import re
import sys
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser

ANSWER_MIN = 100
UA = "NurseGulf-interview-audit/1.0 (+https://apdullah111.github.io/nursegulf/)"
SITEMAP = "/sitemap.xml"
BANK = "/interview/bank.json"

BLOCK_TAGS = {"li", "h3", "p", "h2", "h1", "h4"}


def get(url, tries=3, timeout=30):
    last = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("could not read %s: %s" % (url, last))


class Blocks(HTMLParser):
    """Collects the text of each block element in document order."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []          # [(tag, text)]
        self._stack = []          # open block tags
        self._buf = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self._skip += 1
            return
        if tag in BLOCK_TAGS:
            self._flush()
            self._stack.append(tag)

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"):
            self._skip = max(0, self._skip - 1)
            return
        if tag in BLOCK_TAGS and self._stack:
            self._flush()
            # close down to the matching tag if it is open
            if tag in self._stack:
                while self._stack and self._stack[-1] != tag:
                    self._stack.pop()
                if self._stack:
                    self._stack.pop()

    def handle_data(self, data):
        if self._skip:
            return
        self._buf.append(data)

    def _flush(self):
        if not self._stack:
            self._buf = []
            return
        text = re.sub(r"\s+", " ", "".join(self._buf)).strip()
        if text:
            self.blocks.append((self._stack[-1], text))
        self._buf = []

    def close(self):
        self._flush()
        super().close()


def split_question(text):
    """Returns (question, answer) for a block that asks one, else None."""
    i = text.find("?")
    if i < 0:
        return None
    q = text[: i + 1].strip()
    a = text[i + 1 :].strip()
    if len(q) < 8:
        return None
    return q, a


def is_question_heading(text):
    if text.endswith("?"):
        return True
    return bool(re.match(r"^\d{1,2}\s*\S", text))


def audit_page(url):
    html = get(url)
    p = Blocks()
    p.feed(html)
    p.close()

    questions = 0
    answered = 0
    detail = []

    blocks = p.blocks
    for idx, (tag, text) in enumerate(blocks):
        if tag == "li":
            qa = split_question(text)
            if not qa:
                continue
            q, a = qa
            questions += 1
            ok = len(a) >= ANSWER_MIN
            answered += 1 if ok else 0
            detail.append({"kind": "li", "q": q[:120], "answer_chars": len(a), "answered": ok})
        elif tag == "h3" and is_question_heading(text):
            # heading questions carry their answer in the next paragraph
            nxt = ""
            for tag2, text2 in blocks[idx + 1 : idx + 3]:
                if tag2 == "p":
                    nxt = text2
                    break
            questions += 1
            ok = len(nxt) >= ANSWER_MIN
            answered += 1 if ok else 0
            detail.append({"kind": "h3", "q": text[:120], "answer_chars": len(nxt), "answered": ok})

    return {"questions": questions, "answered": answered, "items": detail}


def bank_citations(base):
    """collection id -> (items, items with a source object carrying a url)"""
    data = json.loads(get(base + BANK))
    out = {}
    for c in data.get("collections", []):
        items = c.get("items") or []
        cited = sum(
            1
            for it in items
            if isinstance(it.get("source"), dict) and it["source"].get("url")
        )
        out[c.get("id")] = {"items": len(items), "cited": cited}
    return out, data.get("updated")


def sitemap_urls(base):
    xml = get(base + SITEMAP)
    locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml)
    urls = []
    for loc in locs:
        m = re.search(r"/interview/([^/]+)/?$", loc)
        if not m:
            continue
        slug = m.group(1)
        if slug:
            urls.append((slug, loc.rstrip("/") + "/"))
    # de-duplicate, keep sitemap order
    seen = set()
    out = []
    for slug, url in urls:
        if slug in seen:
            continue
        seen.add(slug)
        out.append((slug, url))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://nursegulf.pages.dev")
    ap.add_argument("--out", default="audit")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()
    base = args.base.rstrip("/")

    try:
        pages = sitemap_urls(base)
    except RuntimeError as e:
        print("FAILED: %s" % e, file=sys.stderr)
        return 1
    if not pages:
        print("FAILED: sitemap carried no interview pages", file=sys.stderr)
        return 1

    try:
        bank, bank_updated = bank_citations(base)
    except Exception as e:  # bank is optional; the audit still stands without it
        print("warning: bank.json unreadable (%s); cited counts will be 0" % e, file=sys.stderr)
        bank, bank_updated = {}, None

    rows = []
    for slug, url in pages:
        try:
            page = audit_page(url)
        except RuntimeError as e:
            rows.append({"page": slug, "url": url, "questions": None, "answered": None,
                         "cited": None, "none": None, "error": str(e)})
            continue
        b = bank.get(slug, {"items": 0, "cited": 0})
        cited = min(b["cited"], page["answered"])
        rows.append({
            "page": slug,
            "url": url,
            "questions": page["questions"],
            "answered": page["answered"],
            "cited": cited,
            "none": page["answered"] - cited,
            "bank_items": b["items"],
            "unanswered": page["questions"] - page["answered"],
        })

    ok = [r for r in rows if r.get("questions") is not None]
    totals = {
        "pages": len(rows),
        "pages_read": len(ok),
        "questions": sum(r["questions"] for r in ok),
        "answered": sum(r["answered"] for r in ok),
        "cited": sum(r["cited"] for r in ok),
        "none": sum(r["none"] for r in ok),
        "pages_with_questions": sum(1 for r in ok if r["questions"] > 0),
        "pages_without_questions": [r["page"] for r in ok if r["questions"] == 0],
        "pages_without_answers": [r["page"] for r in ok if r["answered"] == 0],
        "pages_without_citations": [r["page"] for r in ok if r["cited"] == 0],
        "bank_updated": bank_updated,
        "base": base,
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    out_json = args.out + ".json"
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump({"totals": totals, "pages": rows}, f, indent=2, ensure_ascii=False)
        f.write("\n")
    with open(args.out + ".csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["page", "url", "questions", "answered", "cited", "none", "bank_items", "unanswered"])
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k) for k in w.fieldnames})

    if not args.quiet:
        print("%-34s %5s %5s %5s %5s" % ("page", "q", "ans", "cited", "none"))
        for r in rows:
            print("%-34s %5s %5s %5s %5s" % (r["page"], r["questions"], r["answered"], r["cited"], r["none"]))
    print("")
    print("pages %d, read %d, questions %d, answered %d, cited %d, none %d"
          % (totals["pages"], totals["pages_read"], totals["questions"],
             totals["answered"], totals["cited"], totals["none"]))
    print("pages with no questions: %s" % (", ".join(totals["pages_without_questions"]) or "none"))
    print("pages with no answers:   %s" % (", ".join(totals["pages_without_answers"]) or "none"))
    print("wrote %s and %s" % (out_json, args.out + ".csv"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
