"""Per-host pacing for the boards whose robots.txt asks for it.

One request per host per interval, shared across every worker, so a crawl-delay is honoured however
many threads are fetching. A board that publishes a crawl-delay and gets ignored is a board whose
complaint would be justified, so the delay lives here rather than in each stage.
"""
import threading, time, urllib.parse
HOST_DELAY = {
    'search.jobs.wa.gov.au': 5.0,   # robots.txt: Crawl-delay: 5
    'www.jobbank.gc.ca': 5.0,       # robots.txt: Crawl-delay: 5
    'jobs-uk-koeln.onlyfy.jobs': 1.0,
}
_lock = threading.Lock()
_last = {}
def pace(u):
    try: h = urllib.parse.urlsplit(u).netloc.lower()
    except Exception: return
    d = HOST_DELAY.get(h)
    if not d: return
    with _lock:
        t = _last.get(h); now = time.time()
        if t is not None and now - t < d:
            time.sleep(d - (now - t))
        _last[h] = time.time()
