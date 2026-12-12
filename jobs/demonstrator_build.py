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
# A cold cache is 196 advert pages, which is more than one command may take, so the
# builder refreshes a slice per run instead of everything at once: entries are refetched
# when they are older than MAX_AGE_DAYS, when their closing date is within SOON_DAYS, or
# when they fall in today's rotating fifth. MAX_FETCH caps the work in any single run.
MAX_AGE_DAYS = 6
SOON_DAYS = 2
ROTATE = 5
MAX_FETCH = 80
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'demonstrator', 'index.json')

DMU_LIST = 'https://qa.dmu.ae/careers'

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
    today = date.today()
    slice_no = today.toordinal() % ROTATE
    for idx, j in enumerate(jpids):
        hit = cache.get(j)
        if hit:
            age_days = (now - hit.get('at', 0)) / 86400.0
            closing = (parse_squ_detail(hit.get('raw') or '') or {}).get('closing') or ''
            soon = False
            if closing:
                try:
                    soon = (datetime.strptime(closing, '%d-%m-%Y').date() - today).days <= SOON_DAYS
                except ValueError:
                    soon = False
            if age_days < MAX_AGE_DAYS and not soon and idx % ROTATE != slice_no:
                continue
        if fetched >= MAX_FETCH:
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
    stale = sum(1 for j in jpids if not cache.get(j, {}).get('raw'))
    print(f'squ: {len(jpids)} adverts on the board, {seen} read, '
          f'{len(rows)} entry-grade rows a nurse can hold, {dropped_past} past their closing date, '
          f'{fetched} pages fetched this run' + (f', {stale} still unread (next run picks them up)' if stale else ''))
    return rows


def dmu():
    """Dubai Medical University's own careers board. Its robots.txt allows the
    careers pages by name ("public and are meant to be read and indexed")."""
    listing = get(DMU_LIST)
    links = []
    for u in re.findall(r'href="(https://qa\.dmu\.ae/careers/jobs/[^"]+)"', listing):
        if u not in links:
            links.append(u)
    teach = re.compile(r'(clinical instructor|lecturer|teaching assistant|demonstrator|instructor)', re.I)
    nursing = re.compile(r'(nurs|midwif)', re.I)
    rows = []
    for u in links:
        try:
            page = text(get(u))
        except Exception:  # noqa: BLE001
            continue
        m = re.search(r'^(.*?)\s*\|\s*Dubai Medical University', page)
        title = m.group(1).strip() if m else ''
        def field(label):
            f = re.search(label + r'\s*:\s*(.*?)\s*(?:Category|Department|Location|Open|Job ID)\s*:', page)
            return f.group(1).strip() if f else ''
        dept = field('Department')
        cat = field('Category')
        opening = closing = ''
        mo = re.search(r'Open\s*:\s*([0-9]{1,2} [A-Za-z]{3} [0-9]{4})\s*to\s*([0-9]{1,2} [A-Za-z]{3} [0-9]{4})', page)
        if mo:
            opening = datetime.strptime(mo.group(1), '%d %b %Y').date().isoformat()
            closing = datetime.strptime(mo.group(2), '%d %b %Y').date().isoformat()
        if not title or not teach.search(title) or not nursing.search(title + ' ' + dept + ' ' + cat):
            continue
        rows.append({
            'id': 'dmu-' + u.rstrip('/').rsplit('/', 1)[-1][:8],
            'track': 'demonstrator',
            'level': title,
            'subject': dept,
            'title': ', '.join(x for x in [title, dept] if x),
            'employer': 'Dubai Medical University',
            'city': 'Dubai',
            'country': 'AE',
            'url': u,
            'posted': opening,
            'deadline': closing,
            'source': 'Dubai Medical University careers',
            'sector': cat,
            'department': dept,
            'eligibility': 'Open',
            'qualification': '',
        })
    print(f'dmu: {len(links)} posts open on the board, {len(rows)} nursing teaching rows')
    return rows


def _carry_previous(new_rows):
    """A board that was only partly read has not closed anything. squ() reads 80 adverts a run out
    of 196, so a run that happens to read 80 non-entry-grade adverts produces zero rows and would
    wipe a board that still holds open posts. Carry the previous generation's still-open rows for
    any board this run did not fully read. 2026-12-12: a rebuild produced 0 rows and would have
    emptied the track; that is the same partial-stage trap the jobs feed closed the same morning."""
    try:
        prev = json.load(open(OUT, encoding='utf-8'))
    except Exception:
        return new_rows, 0
    today = datetime.now(timezone.utc).date().isoformat()
    have = {r.get('url') for r in new_rows}
    carried = [r for r in (prev.get('jobs') or [])
               if r.get('url') and r['url'] not in have
               and (not r.get('deadline') or r['deadline'] >= today)]
    return new_rows + carried, len(carried)


def main():
    rows = squ() + dmu()
    rows, carried = _carry_previous(rows)
    if carried:
        print(f'carried {carried} still-open rows from the previous generation (a board was not read in full this run)')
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
            {
                'source': 'Dubai Medical University careers',
                'country': 'AE',
                'url': DMU_LIST,
                'rows': sum(1 for r in rows if r['country'] == 'AE'),
                'terms': ('read 10 December 2026: its robots.txt names the careers pages as public and '
                          'meant to be read and indexed (applicant pages are disallowed and are not '
                          'touched). No separate terms page found; qa.dmu.ae/terms serves a shell.'),
            },
            {
                'source': 'United Arab Emirates University careers',
                'country': 'AE',
                'url': 'https://jobs.uaeu.ac.ae/',
                'rows': 0,
                'terms': ('read 12 December 2026 at uaeu.ac.ae/en/website/terms_of_use.shtml: copying or '
                          'downloading any data is permitted only for educational and administrative '
                          'purposes within the University, or for personal and non-commercial use, and any '
                          'other purpose needs written permission from the appropriate University unit. '
                          'That is a prohibition on republication, so no row is taken. The board itself is '
                          'readable - 105 current vacancies on 12 December - and none of them is a nursing '
                          'post, so this university is both out on terms and empty of nursing today.'),
            },
            {
                'source': 'Higher Colleges of Technology careers',
                'country': 'AE',
                'url': 'https://hct.ac.ae/en/careers/',
                'rows': 0,
                'terms': ('read 12 December 2026 at hct.ac.ae/en/website-information/terms-of-use/: no part '
                          'of the site or its content may be copied, reproduced, republished or stored in a '
                          'retrieval system, and copying or downloading data is permitted only for '
                          'educational and administrative purposes within HCT, or for personal and '
                          'non-commercial use, with written permission needed for anything else. Out on '
                          'terms. Its Oracle board (iaavey.fa.ocs.oraclecloud.com, site CX_1) listed 51 '
                          'requisitions on 12 December, one of them Faculty - Health Sciences (Nursing) '
                          'posted 9 April 2026, which is exactly the post this track wants and cannot take.'),
            },
            {
                'source': 'University of Doha for Science and Technology careers',
                'country': 'QA',
                'url': 'https://www.udst.edu.qa/open-vacancies',
                'rows': 0,
                'terms': ('read 12 December 2026 at udst.edu.qa/terms-conditions: material may be '
                          'downloaded, viewed and printed for personal non-commercial use, and no other use '
                          'is permitted without prior written consent. Out on terms. Its academic board is '
                          'an iCIMS tenant (academiccareers-udst.icims.com) whose listing renders only in a '
                          'browser, so nothing was taken from it either way.'),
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
