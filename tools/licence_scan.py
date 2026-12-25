#!/usr/bin/env python3
"""Licence-language scan over every page the sitemap publishes.

WHAT IT MEASURES: whether a page serves restriction language in its own text. It finds
restriction language; it does not judge whether a short quotation is licensed.

HOW TO RUN:  python3 tools/licence_scan.py [--sitemap URL] [--limit N] [--json PATH] [--workers N]

OUTPUT: one line per hit - page, the phrase matched, and the sentence around it.
Ignore clinical false positives: "animal reproduction studies", patient-permission
scenario lines, and a citation that merely carries its source's terms at the end.
"""
import argparse, json, re, sys, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

PHRASES = [
    r"\(c\)", r"all rights reserved", r"duplication or distribution prohibited",
    r"may not be reproduced", r"not open access", r"reproduction prohibited",
    r"without permission",
]
FALSE_POSITIVES = [
    r"animal reproduction studies", r"reproduction studies",
]

class Follow308(urllib.request.HTTPRedirectHandler):
    """Python <3.11 does not follow 308; Cloudflare Pages answers .html with one."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, 301, msg, headers, newurl)
    http_error_308 = urllib.request.HTTPRedirectHandler.http_error_302

OPENER = urllib.request.build_opener(Follow308)

def get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; nursegulf-licence-scan)"})
    with OPENER.open(req, timeout=timeout) as r:
        return r.status, r.read().decode("utf-8", "replace")

def visible(html):
    b = re.sub(r"<script.*?</script>", " ", html, flags=re.S | re.I)
    b = re.sub(r"<style.*?</style>", " ", b, flags=re.S | re.I)
    b = re.sub(r"<[^>]+>", " ", b)
    return re.sub(r"\s+", " ", b).strip()

def sentences(text):
    return re.split(r"(?<=[.!?])\s+", text)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sitemap", default="https://nursegulf.pages.dev/sitemap.xml")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--json", default="")
    ap.add_argument("--workers", type=int, default=10)
    a = ap.parse_args()
    try:
        _, xml = get(a.sitemap)
    except Exception as e:
        print("CHECK FAILED  could not read the sitemap: %s: %s" % (type(e).__name__, e)); return 2
    urls = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml)
    if not urls:
        print("CHECK FAILED  sitemap parsed to zero URLs"); return 2
    if a.limit: urls = urls[:a.limit]
    hits, failed = [], []
    def one(u):
        try:
            return u, get(u)[1]
        except Exception as e:
            return u, None
    with ThreadPoolExecutor(max_workers=max(1, a.workers)) as ex:
      for u, html in ex.map(one, urls):
        if html is None:
            failed.append((u, "fetch")); continue
        txt = visible(html)
        for phrase in PHRASES:
            for m in re.finditer(phrase, txt, re.I):
                s = txt[max(0, m.start() - 160): m.end() + 160]
                if any(re.search(fp, s, re.I) for fp in FALSE_POSITIVES):
                    continue
                sent = next((x for x in sentences(txt) if re.search(phrase, x, re.I)), s)
                hits.append({"page": u, "phrase": phrase, "sentence": sent[:400]})
    for h in hits:
        print("%s\n  phrase: %s\n  text:   %s" % (h["page"], h["phrase"], h["sentence"]))
    print("SUMMARY pages=%d hits=%d fetch_failed=%d" % (len(urls), len(hits), len(failed)))
    if a.json:
        json.dump({"pages": len(urls), "hits": hits, "failed": failed}, open(a.json, "w"), indent=1)
    if failed and len(failed) == len(urls):
        print("CHECK FAILED  every page fetch failed"); return 2
    return 0

if __name__ == "__main__":
    sys.exit(main())
