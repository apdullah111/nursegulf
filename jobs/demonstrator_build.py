#!/usr/bin/env python3
"""Track 2 (المعيدين): demonstrator and teaching posts at universities, nursing colleges.

Reads each university's own careers site and keeps the entry academic grades
(demonstrator, lecturer, teaching assistant, clinical instructor, instructor).
Professorial grades are a different job and are not taken.

Usage: python3 jobs/demonstrator_build.py
"""
import html
import json
import os
import re
import ssl
import time
import urllib.request
from datetime import datetime, timezone, date

UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

CACHE = '/downloads/nursegulf/cache/squ_detail.json'
CACHE_HOURS = 12
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'demonstrator', 'index.json')

SQU_BASE = 'https://careers.squ.edu.om/'
SQU_LIST = SQU_BASE + 'JobListing.aspx?lang=e'

TITLES = [
    'Professor/Associate Professor/Assistant Professor',
    'Associate Professor / Assistant Professor',
    'Professor / Associate Professor',
    'Assistant Language Lecturer',
    'Senior Instructor',
    'Clinical Instructor',
    'Associate Professor',
    'Assistant Professor',
    'Demonstrator',
    'Lecturer',
    'Instructor',
    'Professor',
    'Trainer',
]
# entry academic grades: the posts a graduate applies to
ENTRY = {'Demonstrator', 'Lecturer', 'Teaching Assistant', 'Clinical Instructor',
         'Instructor', 'Senior Instructor'}
# grades taken per college. Nursing: every entry grade. Medicine & Health Sciences:
# the posts a nurse can hold (clinical instructor, lecturer, instructor); the pure
# basic-science demonstratorships (anatomy, pathology) are not for a nursing graduate.
COLLEGE_GRADES = {
    'College of Nursing': ENTRY,
    'College of Medicine & Health Sciences': {'Clinical Instructor', 'Lecturer',
                                              'Instructor', 'Senior Instructor',
                                              'Teaching Assistant'},
}


def get(url, tries=2):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA,
                                                       'Accept-Language': 'en,ar;q=0.8'})
            with urllib.request.urlopen(req, timeout=25, context=CTX) as r:
                return r.read().decode('utf-8', 'ignore')
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2)
    raise last


def text(s):
    s = re.sub(r'(?is)<(script|style|noscript)[^>]*>.*?</\1>', ' ', s)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', s)))


def parse_squ_detail(raw):
    """Turn one SQU detail page into fields. Everything comes from the page text."""
    t = raw[raw.find('Job Position Details'):] if 'Job Position Details' in raw else raw
    t = t.split('Apply for this position')[0]
    m = re.match(r'Job Position Details\s+(.*?)\s+Opening Date\s+([0-9-]+)\s+Closing Date\s+([0-9-]+)', t)
    if not m:
        return None
    head, opening, closing = m.group(1), m.group(2), m.group(3)
    nat = 'Only for Omani Nationals' in head
    head = head.replace('Only for Omani Nationals', '').strip()
    job = dept = college = ''
    for title in TITLES:
        if head.startswith(title + ' '):
            job = title
            rest = head[len(title):].strip()
            break
    else:
        return None
    if ' , ' in rest:
        dept, college = rest.split(' , ', 1)
    else:
        college = rest
    spec = ''
    ms = re.search(r'Specialization\s+(.*?)\s+Minimum Experience', t)
    if ms:
        spec = ms.group(1).strip()
    qual = ''
    mq = re.search(r'Minimum Qualification\s+(.*?)\s+Apply for this position', t)
    if mq:
        qual = mq.group(1).strip()
    return {
        'job': job, 'department': dept.strip(), 'college': college.strip(),
        'specialization': spec, 'national_only': nat,
        'opening': opening, 'closing': closing, 'qualification': qual,
    }


def iso(d):
    try:
        return datetime.strptime(d, '%d-%m-%Y').date().isoformat()
    except ValueError:
        return ''


def load_cache():
    if os.path.exists(CACHE):
        try:
            return json.load(open(CACHE, encoding='utf-8'))
        except Exception:  # noqa: BLE001
            return {}
    return {}


def squ():
    listing = get(SQU_LIST)
    jpids = []
    for j in re.findall(r"JobPositionDetails\.aspx\?jpid=(\d+)'", listing):
        if j not in jpids:
            jpids.append(j)
    cache = load_cache()
    now = time.time()
    fetched = 0
    for j in jpids:
        hit = cache.get(j)
        if hit and now - hit.get('at', 0) < CACHE_HOURS * 3600:
            continue
        url = SQU_BASE + 'JobPositionDetails.aspx?jpid=' + j
        try:
            raw = text(get(url))
        except Exception as e:  # noqa: BLE001
            cache[j] = {'at': now, 'error': type(e).__name__}
            continue
        cache[j] = {'at': now, 'raw': raw}
        fetched += 1
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)

    today = date.today().isoformat()
    rows, dropped_past, seen = [], 0, 0
    for j in jpids:
        raw = cache.get(j, {}).get('raw')
        if not raw:
            continue
        f = parse_squ_detail(raw)
        if not f:
            continue
        seen += 1
        if f['job'] not in COLLEGE_GRADES.get(f['college'], ()):
            continue
        deadline = iso(f['closing'])
        if deadline and deadline < today:
            dropped_past += 1
            continue
        rows.append({
            'id': 'squ-' + j,
            'track': 'demonstrator',
            'level': f['job'],
            'subject': f['specialization'],
            'title': ', '.join(x for x in [f['job'], f['department'], f['specialization']] if x),
            'employer': 'Sultan Qaboos University',
            'city': '',
            'country': 'OM',
            'url': SQU_BASE + 'JobPositionDetails.aspx?jpid=' + j,
            'posted': iso(f['opening']),
            'deadline': deadline,
            'source': 'Sultan Qaboos University careers',
            'sector': f['college'],
            'department': f['department'],
            'eligibility': 'Omani nationals only' if f['national_only'] else 'Open',
            'qualification': f['qualification'],
        })
    print(f'squ: {len(jpids)} adverts on the board, {seen} read, '
          f'{len(rows)} entry-grade rows a nurse can hold, {dropped_past} past their closing date, '
          f'{fetched} pages fetched this run')
    return rows


def main():
    rows = squ()
    rows.sort(key=lambda r: (r['deadline'] or '9999', r['title']))
    doc = {
        'generated_at': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'track': 'demonstrator',
        'count': len(rows),
        'note': ('Demonstrator, lecturer, teaching-assistant and clinical-instructor posts at Gulf '
                 'universities, read from each university\'s own careers site. In nursing colleges every '
                 'entry grade is taken; in a college of medicine and health sciences only the grades a '
                 'nurse can hold (clinical instructor, lecturer, instructor). Professorial grades and '
                 'basic-science demonstratorships are not listed. Every row opens on the employer\'s own '
                 'advert. Where a post is restricted to nationals, the row says so in eligibility.'),
        'sources': [
            {
                'source': 'Sultan Qaboos University careers',
                'country': 'OM',
                'url': SQU_LIST,
                'rows': len(rows),
                'terms': ('no terms page reachable on 10 December 2026: the careers site publishes no '
                          'robots.txt and no terms link, and the university site returned 503 on every '
                          'page tried that day; the only legal text on the board is a bare copyright '
                          'line in the footer. Recheck the university terms when the site is back.'),
            },
        ],
        'jobs': rows,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + '.tmp'
    json.dump(doc, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    os.replace(tmp, OUT)
    print(f'wrote {OUT}: {len(rows)} rows')


if __name__ == '__main__':
    main()
