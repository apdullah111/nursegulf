#!/usr/bin/env python3
"""ivcount.py - interview sets: what each page renders against what the manifest and the hero claim.

Reads the live manifest (/interview/bank.json) and every collection page, and counts, per page:
  items in the manifest, question blocks rendered, explanation blocks rendered, the hero count text,
  and whether a "Test yourself" link exists.
Flags any page whose intro promises the reasoning but renders no explanation blocks.

usage: python3 ivcount.py [--json out.json]
"""
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BANK = "https://nursegulf.pages.dev/interview/bank.json"
PAGE = "https://nursegulf.pages.dev/interview/%s/"


def get(u):
    r = urllib.request.Request(u, headers={"User-Agent": "nursegulf-guardian", "cache-control": "no-cache"})
    with urllib.request.urlopen(r, timeout=45) as f:
        return f.read().decode("utf-8", "replace")


def strip(html):
    html = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", html)
    return re.sub(r"(?s)<[^>]+>", "\n", html)


def one(cid):
    try:
        html = get(PAGE % cid)
    except Exception as e:
        return {"id": cid, "error": str(e)[:80]}
    text = strip(html)
    q = len(re.findall(r'(?i)class="[^"]*iv-q\b', html)) or len(re.findall(r"(?i)class=\"[^\"]*iv-question", html))
    exp = len(re.findall(r'(?i)class="[^"]*iv-exp', html))
    hero = re.search(r"(?i)(\d+)\s+(?:questions|reported questions|questions reported)", text)
    test = "Test yourself" in html or "test yourself" in text.lower()
    return {"id": cid, "q_blocks": q, "exp_blocks": exp, "hero": hero.group(0) if hero else None, "test_link": test}


def main():
    bank = json.loads(get(BANK))
    cols = bank.get("collections", [])
    ids = [c["id"] for c in cols]
    with ThreadPoolExecutor(max_workers=12) as ex:
        pages = list(ex.map(one, ids))
    bad = [p for p in pages if p.get("error")]
    no_exp = [p for p in pages if not p.get("error") and p.get("q_blocks", 0) and not p.get("exp_blocks", 0)]
    total_q = sum(p.get("q_blocks", 0) for p in pages if not p.get("error"))
    total_exp = sum(p.get("exp_blocks", 0) for p in pages if not p.get("error"))
    manifest_items = sum(len(c.get("items") or []) for c in cols)
    out = {
        "collections": len(cols),
        "pages_read": len(pages) - len(bad),
        "errors": bad[:5],
        "manifest_items": manifest_items,
        "question_blocks_rendered": total_q,
        "explanation_blocks_rendered": total_exp,
        "pages_with_questions_but_no_explanations": len(no_exp),
        "no_explanation_examples": [(p["id"], p["q_blocks"], p.get("hero"), p.get("test_link")) for p in no_exp[:10]],
        "pages_without_test_link": sum(1 for p in pages if not p.get("error") and not p.get("test_link")),
    }
    print(json.dumps(out, indent=2))
    if "--json" in sys.argv:
        open(sys.argv[sys.argv.index("--json") + 1], "w").write(json.dumps({"summary": out, "pages": pages}, indent=2))


if __name__ == "__main__":
    sys.exit(main())
