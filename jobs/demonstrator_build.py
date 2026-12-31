#!/usr/bin/env python3
"""Track 2 (المعيدين): demonstrator and teaching posts at universities, nursing colleges.

THIS FILE IS THE ONLY DEMONSTRATOR BUILDER. The 320-line copy that sat here on 12 December was a
reduced version that produced 17 rows against the served file's 44; the full builder was recovered
from history (3ed6cabcb) and is what runs. If a copy lacks egypt/united_states/canada/australia/
germany_teaching/britain/britain_boards/ireland, it is not this file.

Reads each university's own careers site and keeps the entry academic grades
(demonstrator, lecturer, teaching assistant, clinical instructor, instructor).
Professorial grades are a different job and are not taken.

Usage: python3 jobs/demonstrator_build.py

Hang test, so one board cannot stop the track (2026-12-31):
  DEMO_SQU_URL='https://10.255.255.1/JobListing.aspx' DEMO_BOARD_TIMEOUT=6 \
    python3 jobs/demonstrator_build.py
  Expect exit 0, the file written, and boards_not_swept naming squ as unread with the date its
  carried rows were last read. A normal run afterwards must fetch or cache every board.
"""
import html
import json
import os
import re
import ssl
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone, date, timedelta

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
# The listing URL the builder used to call carries ?lang=e and hangs past 30 seconds, while the
# site's own front door redirects to JobListing.aspx and answers in about four seconds (measured
# 2026-12-31: 734,614 bytes, "Job Listing" and "Position" text present). A hanging URL was being
# read as a slow board for two nights. DEMO_SQU_URL exists so the hang can be reproduced on purpose
# when testing that one board cannot stop the whole track (see DEMO_BOARD_TIMEOUT).
SQU_LIST = os.environ.get('DEMO_SQU_URL') or (SQU_BASE + 'JobListing.aspx')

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
        # The requisition carries a contract type inside the subject line - "(عقد عمل خاص)", a
        # private employment contract - and it was riding into the title, where a card would read
        # it as part of the post. A contract type is a separate fact: it goes in its own field and
        # never into the subject (owner, 2026-12-11, on the guardian's read of the edge).
        spec = f['specialization'] or ''
        contract = ''
        mc = re.search(r'\(([^)]*[\u0600-\u06FF][^)]*)\)\s*$', spec)
        if mc:
            contract = mc.group(1).strip()
            spec = spec[:mc.start()].strip()
            if re.search(r'عقد\s*عمل\s*خاص', contract):
                contract = 'Private contract (عقد عمل خاص)'
        rows.append({
            'id': 'squ-' + j,
            'track': 'demonstrator',
            'level': f['job'],
            'subject': spec,
            'contract': contract,
            'title': ', '.join(x for x in [f['job'], f['department'], spec] if x),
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


# ---------------- Egypt: the faculties' own announcements ----------------
# Egyptian academic posts are announced on the faculty's or the university's own page, in Arabic,
# usually for a 15-day window, and almost never on a job board. Two consequences the rows keep:
# the title is the page's own heading in its own language, and a page older than EG_MAX_DAYS is
# dropped as closed rather than carried as an open post.
#
# robots.txt read on 11 December 2026: rst.edu.eg, ar.mti.edu.eg, www.nub.edu.eg, www.asu.edu.eg
# and www.gtni.edu.eg allow these paths; www.svnu.edu.eg and aun.edu.eg answer 404 for robots.txt,
# which is no file rather than a prohibition. Two are OUT on their own terms or unreadable:
# horus.edu.eg answers "Disallow: /" for every agent, and mu.menofia.edu.eg did not answer at all.
EG_MAX_DAYS = 150
EG_DIRECT = [
    ('Al Ryada University for Science and Technology', 'https://rst.edu.eg/teaching-assistants-faculty-of-nursing/'),
    ('Al Ryada University for Science and Technology', 'https://rst.edu.eg/lecturer-associate-professor-faculty-of-nursing/'),
    ('Modern University for Technology and Information', 'https://ar.mti.edu.eg/634963'),
    ('Nahda University in Beni Suef', 'https://www.nub.edu.eg/ar/jobs/%d8%a5%d8%b9%d9%84%d8%a7%d9%86-%d8%b9%d9%86-%d9%88%d8%b8%d8%a7%d8%a6%d9%81-%d8%b4%d8%a7%d8%ba%d8%b1%d8%a9-%d8%a8%d9%83%d9%84%d9%8a%d8%a9-%d8%a7%d9%84%d8%aa%d9%85%d8%b1%d9%8a%d8%b6-%d8%ac%d8%a7%d9%85/'),
    ('Ain Shams University', 'https://www.asu.edu.eg/ASNU/ar/1865/news/the-faculty-of-nursing-announces-vacant-jobs'),
]
# Read and not used: www.svnu.edu.eg/news/547-09062026.html answers 4 KB with no title and no
# readable text (a script shell), so nothing about that announcement can be read honestly.
EG_LISTINGS = [
    ('German University in Egypt? GTNI', 'https://www.gtni.edu.eg/ar/vacancies'),
    ('Assiut University', 'https://aun.edu.eg/main/index.php/jobs_announce'),
]
EG_NURSING = re.compile(r'(تمريض|nursing)', re.I)
EG_GRADE = re.compile(r'(معيد|معيدين|هيئة معاونة|مدرس مساعد|teaching assistant|demonstrator|assistant lecturer|clinical instructor)', re.I)
EG_GRADE_LABEL = [('معيد', 'Demonstrator'), ('مدرس مساعد', 'Assistant Lecturer'),
                  ('هيئة معاونة', 'Assistant Lecturer'), ('teaching assistant', 'Teaching Assistant'),
                  ('demonstrator', 'Demonstrator'), ('assistant lecturer', 'Assistant Lecturer'),
                  ('clinical instructor', 'Clinical Instructor')]
EG_QUAL = re.compile(r'(بكالوريوس[^.]{0,40}|ماجستير[^.]{0,40}|دكتوراه[^.]{0,40}|bachelor[^.]{0,40}|master[^.]{0,40}|ph\.?d[^.]{0,40})', re.I)


def eg_date(url, page):
    """The date the announcement carries, from its URL slug or its own text, or None."""
    m = re.search(r'/([0-9]{2})-([0-9]{2})-([0-9]{4})', url) or re.search(r'([0-9]{2})-([0-9]{2})-([0-9]{4})\.html', url)
    if m:
        try: return date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
        except ValueError: pass
    m = re.search(r'([0-9]{2})([0-9]{2})([0-9]{4})', url)
    if m:
        try: return date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
        except ValueError: pass
    # A date only counts beside the announcement itself. Searching the whole page for any date
    # read a 2021 footer date on Ain Shams' nursing announcement and dropped a live vacancy as
    # closed - a true measurement of the wrong object, in miniature.
    for m in re.finditer(r'(?:إعلان|التقديم|اعلان|vacanc|advertis)[^.]{0,120}?([0-9]{1,2} [A-Za-z]{3,9} 20[0-9]{2})', page, re.I):
        for f in ('%d %B %Y', '%d %b %Y'):
            try: return datetime.strptime(m.group(1), f).date().isoformat()
            except ValueError: continue
    return None


def eg_row(employer, url):
    try: raw = get(url)
    except Exception: return None
    body = text(raw)
    if not EG_NURSING.search(body): return None
    # The heading, not the browser title: Ain Shams' <title> is "ASU | News", which is a card that
    # tells a reader nothing. The first heading that names the post or the faculty wins, and a page
    # with no such heading produces no row rather than a card with a site name on it.
    title = ''
    for rx in (r'(?is)<h1[^>]*>(.*?)</h1>', r'(?is)<h2[^>]*>(.*?)</h2>', r'(?is)<title[^>]*>(.*?)</title>'):
        for m in re.finditer(rx, raw):
            cand = text(m.group(1)).strip()
            if len(cand) >= 12 and (EG_NURSING.search(cand) or EG_GRADE.search(cand)):
                title = cand
                break
        if title: break
    if not title: return None
    grade = next((lbl for ar, lbl in EG_GRADE_LABEL if re.search(ar, title, re.I)), None)
    if not grade:
        if not EG_GRADE.search(body): return None
        grade = next((lbl for ar, lbl in EG_GRADE_LABEL if re.search(ar, body, re.I)), 'Teaching Assistant')
    posted = eg_date(url, body)
    deadline = None
    # The announcement's own date, where the page carries one, and any application window it states.
    # Ain Shams' nursing announcement is dated 2021-02-22 and Nahda's says applications run from
    # 1/6/2025 for two weeks: both were being carried as open posts. A date the page states is the
    # only thing that can close a row (owner, 2026-12-11).
    m = re.search(r'تفاصيل الخبر\s*([0-9]{4}-[0-9]{2}-[0-9]{2})', body)
    if m and not posted:
        posted = m.group(1)
    w = re.search(r'اعتبار[ًا]? من\s*([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})[^.]{0,40}?لمدة\s*([^\s.]{2,12})', body)
    if w:
        try:
            start = date(int(w.group(3)), int(w.group(2)), int(w.group(1)))
            if not posted: posted = start.isoformat()
            days = 14 if re.search(r'أسبوعين|اسبوعين', w.group(4)) else (7 if re.search(r'أسبوع|اسبوع', w.group(4)) else 30)
            deadline = (start + timedelta(days=days)).isoformat()
        except Exception:
            pass
    if deadline and deadline < date.today().isoformat():
        print(f'eg: dropped, application window closed {deadline}: {url[:90]}')
        return None
    # The most recent date the page states is the best evidence of when it was published or when its
    # window closed. A page whose newest date is old is an archive, whatever its heading says.
    _all = []
    for mm in re.finditer(r'([0-9]{4})-([0-9]{2})-([0-9]{2})', body):
        try: _all.append(date(int(mm.group(1)), int(mm.group(2)), int(mm.group(3))))
        except ValueError: pass
    for mm in re.finditer(r'([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})', body):
        try: _all.append(date(int(mm.group(3)), int(mm.group(2)), int(mm.group(1))))
        except ValueError: pass
    if _all:
        newest = max(_all)
        if (date.today() - newest).days > EG_MAX_DAYS:
            print(f'eg: dropped, newest date on the page is {newest}: {url[:90]}')
            return None
        if not posted:
            posted = newest.isoformat()
    if posted and (date.today() - date.fromisoformat(posted)).days > EG_MAX_DAYS:
        print(f'eg: dropped as closed ({posted}): {url[:90]}')
        return None
    if not posted:
        # A date is required on this track (owner, 2026-12-11): an undated announcement cannot be
        # told from one that closed a year ago. The page is named in the log instead of shipped.
        print(f'eg: held out, no date on the page: {url[:90]}')
        return None
    q = EG_QUAL.search(body)
    # The card carries one line of text and no caption, so the row carries both: an English gloss in
    # 'title' and the announcement's own heading, unaltered, in 'title_native' (owner, 2026-12-11).
    # The gloss names only what the page states - the grade and the faculty - because a richer
    # translation would be a guess at the post's department, which is the invention this feed refuses.
    native = title
    dept_out = ''
    if re.search(r'[\u0600-\u06FF]', title):
        # The gloss translates what the heading says, not what I detected elsewhere on the page: a
        # heading that names only "vacant posts" stays "vacant posts" even when the body names the
        # grade, because a card that promises a demonstrator post and opens on a mixed announcement
        # is the wrong-post failure this track exists to avoid.
        n = re.search(r'([0-9]+|[\u0660-\u0669]+)', title)
        posts = ''
        if n:
            digits = n.group(1).translate(str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789'))
            posts = ' (%s %s)' % (digits, 'post' if digits == '1' else 'posts')
        head_grade = next((lbl for ar, lbl in EG_GRADE_LABEL if re.search(ar, title, re.I)), None)
        # The department the announcement names, glossed only where the Arabic phrase has one
        # settled English form. Anything else stays empty rather than guessed.
        for ar, en in (('إدارة التمريض', 'Nursing Administration'), ('التمريض الباطني', 'Medical-Surgical Nursing'),
                       ('تمريض صحة المجتمع', 'Community Health Nursing'), ('تمريض الأمومة', 'Maternal Nursing')):
            if ar in title:
                dept_out = en
                break
        title = ('%s, Faculty of Nursing%s' % (head_grade, posts)) if head_grade else ('Vacant posts, Faculty of Nursing%s' % posts)
    return {
        'id': 'eg-' + re.sub(r'[^a-z0-9]+', '-', url.lower()).strip('-')[-60:],
        'track': 'demonstrator',
        'level': grade,
        'subject': '',
        'title': title[:180],
        'title_native': native[:180] if native != title else '',
        'employer': employer,
        'city': '',
        'country': 'EG',
        'url': url,
        'posted': posted,
        'deadline': deadline,
        'source': employer + ' (own announcement)',
        'sector': 'College of Nursing',
        'department': dept_out,
        'eligibility': 'Open',
        'qualification': q.group(1).strip() if q else '',
    }


def egypt():
    rows = []
    for employer, url in EG_DIRECT:
        r = eg_row(employer, url)
        if r: rows.append(r)
    for employer, listing in EG_LISTINGS:
        try: raw = get(listing)
        except Exception:
            print(f'eg: {employer} listing did not answer: {listing}')
            continue
        links = []
        for href, label in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', raw, re.S | re.I):
            lab = text(label)
            if not EG_GRADE.search(lab) or not (EG_NURSING.search(lab) or 'وظائف' in lab):
                continue
            u = href if href.startswith('http') else urllib.parse.urljoin(listing, href)
            if u not in links: links.append(u)
        kept = 0
        for u in links[:10]:
            r = eg_row(employer, u)
            if r: rows.append(r); kept += 1
        print(f'eg: {employer} listing had {len(links)} candidate links, {kept} kept')
    print(f'egypt: {len(rows)} rows from {len(EG_DIRECT)} direct announcements and {len(EG_LISTINGS)} listings')
    return rows


# ---------------- United States: the universities' own PeopleAdmin boards ----------------
# Aggregators are out on their terms (Inside Higher Ed prohibits scraping on the material;
# HigherEdJobs' and the Chronicle's terms pages answer as script shells, which is unread and so
# not used). These are the universities' own applicant portals, the same board family the feed
# already reads for hospitals.
US_SITES = [
    ('Rutgers University', 'https://jobs.rutgers.edu', 'New Brunswick, NJ'),
    ('Western Carolina University', 'https://jobs.wcu.edu', 'Cullowhee, NC'),
    ('University of North Carolina at Charlotte', 'https://jobs.charlotte.edu', 'Charlotte, NC'),
    ('Old Dominion University', 'https://jobs.odu.edu', 'Norfolk, VA'),
    ('Missouri State University', 'https://jobs.missouristate.edu', 'Springfield, MO'),
    ('Villanova University', 'https://jobs.villanova.edu', 'Villanova, PA'),
]
US_GRADE = re.compile(r'(teaching assistant|clinical instructor|clinical faculty|lecturer|instructor|'
                      r'demonstrator|adjunct|part[- ]time teaching|visiting (?:instructor|lecturer|clinical))', re.I)
US_NURS = re.compile(r'(nurs|midwif)', re.I)
US_DATE = re.compile(r'(?:Posting Date|Open Date|Posted)[^0-9]{0,40}([0-9]{1,2}/[0-9]{1,2}/[0-9]{4})', re.I)
US_CLOSE = re.compile(r'(?:Closing Date|Close Date|Apply By)[^0-9]{0,40}([0-9]{1,2}/[0-9]{1,2}/[0-9]{4})', re.I)


def _us_date(s):
    try:
        m, d, y = (int(x) for x in s.split('/'))
        return date(y, m, d).isoformat()
    except Exception:
        return None


def peopleadmin(employer, base, city, country='US'):
    """One university's applicant portal: search nursing, keep the entry academic grades."""
    rows = []
    for page in range(1, 4):
        u = base + '/postings/search?query=nursing' + ('' if page == 1 else '&page=%d' % page)
        try:
            raw = get(u)
        except Exception:
            print(f'us: {employer} search page {page} did not answer')
            break
        blocks = raw.split("job-item job-item-posting")[1:]
        if not blocks:
            break
        added = 0
        for b in blocks:
            m = re.search(r'<a href="(/postings/[0-9]+)"[^>]*>(.*?)</a>', b, re.S)
            if not m:
                continue
            href, title = m.group(1), text(m.group(2)).strip()
            cells = [text(c).strip() for c in re.findall(r'class="tbody-cell[^"]*"[^>]*>(.*?)</div>', b, re.S)]
            dept = cells[1] if len(cells) > 1 else ''
            kind = cells[2] if len(cells) > 2 else ''
            snip = re.search(r"class='job-description'>(.*?)</div>", b, re.S)
            desc = text(snip.group(1)).strip() if snip else ''
            if not US_GRADE.search(title):
                continue
            if not US_NURS.search(title + ' ' + dept + ' ' + desc):
                continue
            # Not a nursing academic post at all: an American Heart Association instructor course
            # advertised on a nursing school's portal.
            if re.search(r'(cpr|bls|acls|first aid|heart ?saver)\s+instructor', title, re.I):
                continue
            url = base + href
            posted = deadline = None
            apply_route = False
            try:
                detail = get(url)
                dt = text(detail)
                mp, mc = US_DATE.search(dt), US_CLOSE.search(dt)
                posted = _us_date(mp.group(1)) if mp else None
                deadline = _us_date(mc.group(1)) if mc else None
                apply_route = bool(re.search(r'(apply for this job|/postings/[0-9]+/apply|begin application)', detail, re.I))
                # Some PeopleAdmin skins put the department only on the advert, not in the search row.
                if not dept:
                    md = re.search(r'Department\s+(.{3,80}?)\s+(?:Salary Range|Position Summary|Classification Title)', dt)
                    if md: dept = md.group(1).strip()
                if not kind:
                    mk = re.search(r'Classification Title\s+(\S+)', dt)
                    if mk: kind = mk.group(1).strip()
            except Exception:
                pass
            if deadline and deadline < date.today().isoformat():
                continue
            # A date in the future is a term start, not a posting date, and a standing adjunct pool
            # posted years ago with no closing date is an expression of interest rather than a
            # vacancy (owner, 2026-12-11: Villanova's College of Nursing adjunct pool is dated 2014).
            if posted and posted > date.today().isoformat():
                posted = None
            # A rolling pool is the American form of the entry academic post, so it is kept - but
            # only when it is a route a reader can take today: an application form on the
            # university's own portal and a real department. A stale page that merely mentions
            # adjunct faculty is an archive (Villanova's College of Nursing pool is dated 2014) and
            # stays out. Pools carry no closing date and are marked as such (owner, 2026-12-11).
            pool = bool(POOLISH.search(title))
            if not deadline:
                if posted and (date.today() - date.fromisoformat(posted)).days > 365:
                    continue
                if not apply_route:
                    continue
                if not (dept or re.search(r'(school|college|department) of nursing', dt, re.I)):
                    continue
                pool = True
            rows.append({
                'id': country.lower() + '-' + base.split('//')[1].split('.')[0] + '-' + href.rsplit('/', 1)[-1],
                'track': 'demonstrator',
                'pool': pool,
                'level': ('Adjunct' if re.search(r'adjunct|part[- ]time', title, re.I)
                          else next((g for g in ('Teaching Assistant', 'Clinical Instructor', 'Lecturer',
                                                 'Instructor', 'Demonstrator', 'Visiting')
                                     if re.search(g, title, re.I)), 'Instructor')),
                'subject': dept,
                'title': title[:180],
                'title_native': '',
                'employer': employer,
                'city': city,
                'country': country,
                'url': url,
                'posted': posted,
                'deadline': deadline,
                'source': employer + ' applicant portal',
                # One stable value: 'Faculty'. The classification regex used to catch the word
                # "Working" out of "Classification Title ... Working Title ..." and put it in the
                # sector, which is a field a filter can reasonably read (owner, 2026-12-11).
                'sector': 'Faculty',
                'department': dept,
                'eligibility': 'Open',
                'qualification': '',
            })
            added += 1
        print(f'us: {employer} page {page}: {len(blocks)} postings on the board, {added} kept')
        if added == 0:
            break
    return rows


def united_states():
    rows = []
    for employer, base, city in US_SITES:
        rows += peopleadmin(employer, base, city)
    print(f'us: {len(rows)} rows from {len(US_SITES)} universities')
    return rows


# ---------------- Canada: college and polytechnic applicant portals ----------------
# The same PeopleAdmin family the US universities use. UCalgary answers 403 to a plain fetch and
# Douglas College's portal did not answer at all, so both are out for now.
CA_SITES = [
    ('Lethbridge Polytechnic', 'https://lethpolytech.peopleadmin.ca', 'Lethbridge, AB'),
    ('College of New Caledonia', 'https://cnc.peopleadmin.ca', 'Prince George, BC'),
    ('North Island College', 'https://careers.nic.bc.ca', 'Courtenay, BC'),
]


def canada():
    rows = []
    for employer, base, city in CA_SITES:
        rows += peopleadmin(employer, base, city, 'CA')
    print(f'ca: {len(rows)} rows from {len(CA_SITES)} colleges')
    return rows



# The owner's order, given by the user himself (2026-12-11): the tab lists countries in this
# sequence, not in the order they were built. A country with no rows is simply absent.
COUNTRY_ORDER = ['US', 'CA', 'GB', 'DE', 'AU', 'IE', 'SA', 'AE', 'QA', 'OM', 'EG']
_RANK = {c: i for i, c in enumerate(COUNTRY_ORDER)}


def _sort_key(r):
    """His country order first, then dated posts above open pools, then by closing date."""
    return (_RANK.get(r['country'], 99),
            1 if r.get('pool') else 0,
            r['deadline'] or '9999',
            r['title'])


def _sources(rows):
    """The destination list is built from the rows, never typed (owner, 2026-12-11).

    A country appears because a row exists for it, so a tab can never list a country and open
    empty: that was the fault of a section promising a track it could not fill.
    """
    seen = {}
    for r in rows:
        k = (r['country'], r['source'])
        e = seen.setdefault(k, {'source': r['source'], 'country': r['country'], 'rows': 0})
        e['rows'] += 1
    return sorted(seen.values(), key=lambda e: (-e['rows'], e['country']))


# ---------------- Australia: university Workday tenants ----------------
# The same CXS endpoint the nursing feed already reads for UK employers, pointed at universities.
AU_WORKDAY = [
    ('University of Queensland', 'uq.wd3.myworkdayjobs.com', 'uq', 'uqcareers', 'Brisbane, QLD'),
    ('Murdoch University', 'murdoch.wd3.myworkdayjobs.com', 'murdoch', 'MurdochCareers', 'Perth, WA'),
    ('Flinders University', 'flinders.wd3.myworkdayjobs.com', 'flinders', 'flinders_employment', 'Adelaide, SA'),
]
AU_GRADE = re.compile(r'(clinical educator|clinical instructor|lecturer|instructor|teaching assistant|'
                      r'demonstrator|clinical teaching fellow|associate lecturer|tutor)', re.I)
POOLISH = re.compile(r'(casual|register|pool|talent|expression of interest|sessional|garner)', re.I)


def workday_university(employer, host, tenant, site, city, country):
    rows = []
    for off in (0, 20, 40):
        body = json.dumps({'appliedFacets': {}, 'limit': 20, 'offset': off, 'searchText': 'nursing'})
        cmd = ['curl', '-sS', '-m', '25', '-A', UA, '-H', 'Content-Type: application/json',
               '-H', 'Accept: application/json', '-H', 'Origin: https://' + host, '-d', body,
               'https://' + host + '/wday/cxs/' + tenant + '/' + site + '/jobs']
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, timeout=40).stdout
            j = json.loads(out)
        except Exception:
            print(f'{country}: {employer} page {off} did not answer')
            break
        ps = j.get('jobPostings') or []
        for p2 in ps:
            title = (p2.get('title') or '').strip()
            if not re.search(r'(nurs|midwif)', title, re.I):
                continue
            if re.search(r'professor', title, re.I):
                continue
            # Veterinary nursing is not nursing (owner, 2026-12-11): two Murdoch/UQ animal-care
            # rows were riding in on the word 'nursing'.
            if re.search(r'veterinar|animal care|vet nurse|equine', title, re.I):
                continue
            if not AU_GRADE.search(title) and not (POOLISH.search(title) and re.search(r'nurs', title, re.I)):
                continue
            path = p2.get('externalPath') or ''
            if not path:
                continue
            posted = None
            m = re.search(r'Posted (\d+)\+?\s*Days? Ago', p2.get('postedOn') or '', re.I)
            if m:
                posted = (date.today() - timedelta(days=int(m.group(1)))).isoformat()
            elif re.search(r'Posted Today', p2.get('postedOn') or '', re.I):
                posted = date.today().isoformat()
            loc = (p2.get('locationsText') or '').strip()
            # "2 Locations" is a count, not a place: on a card it printed as the city and left two
            # empty separators beside it (owner, 2026-12-11).
            loc = ' '.join(x.strip() for x in loc.split('|') if x.strip())
            if re.fullmatch(r'\d+\s+Locations?', loc, re.I):
                loc = ''
            rows.append({
                'id': country.lower() + '-wd-' + re.sub(r'[^a-z0-9]+', '-', (tenant + '-' + path).lower())[-70:],
                'track': 'demonstrator',
                'level': ('Casual register' if POOLISH.search(title) else
                          next((g for g in ('Clinical Educator', 'Clinical Instructor', 'Lecturer',
                                            'Associate Lecturer', 'Instructor', 'Tutor', 'Demonstrator')
                                if re.search(g, title, re.I)), 'Instructor')),
                'subject': '',
                'title': title[:180],
                'title_native': '',
                'employer': employer,
                'city': loc.split(',')[0].strip() or city,
                'country': country,
                'url': 'https://' + host + '/en-US/' + site + path,
                'posted': posted,
                'deadline': None,
                'source': employer + ' careers',
                'sector': 'Faculty',
                'department': '',
                'eligibility': 'Open',
                'qualification': '',
                'pool': bool(POOLISH.search(title)),
            })
        if len(ps) < 20:
            break
    print(f'{country}: {employer} {len(rows)} rows')
    return rows


def australia():
    rows = []
    for employer, host, tenant, site, city in AU_WORKDAY:
        rows += workday_university(employer, host, tenant, site, city, 'AU')
    return rows


# ---------------- Germany: Praxisanleitung from the hospital boards we already read ----------------
# The German entry teaching grade is Praxisanleitung, a hospital-based practical-instructor post.
# Its language bar is the same as the ward jobs this feed already carries in German, so it is as
# usable as what is there. Faculty grades (Pflegepädagoge, Dozent) need a master's and often a
# German teaching qualification; they are kept only when the row itself says so.
DE_TEACH = re.compile(r'(praxisanleit|pflegepädagog|pflegepaedagog|berufspädagog|berufspaedagog|'
                      r'lehrer für pflege|lehrerin für pflege|dozent)', re.I)


def germany_teaching():
    f = '/tmp/ng/repo/jobs/countries/DE.json'
    try:
        feed = json.load(open(f, encoding='utf8')).get('jobs') or []
    except Exception:
        print('de: DE.json not readable')
        return []
    rows = []
    for r in feed:
        t = r.get('title') or ''
        if not DE_TEACH.search(t):
            continue
        faculty = bool(re.search(r'pflegepädagog|pflegepaedagog|berufspädagog|dozent', t, re.I))
        rows.append({
            'id': 'de-teach-' + r['id'],
            'track': 'demonstrator',
            'level': 'Pflegepädagoge/Dozent' if faculty else 'Praxisanleitung',
            'subject': '',
            'title': t[:180],
            'title_native': '',
            'employer': r.get('employer') or '',
            'city': r.get('city') or '',
            'country': 'DE',
            'url': r.get('url'),
            'posted': r.get('posted'),
            'deadline': r.get('deadline'),
            'source': r.get('source') or r.get('employer') or 'hospital board',
            'sector': 'Clinical education',
            'department': '',
            'eligibility': 'Open',
            'qualification': '',
            'pool': False,
        })
    print(f'de: {len(rows)} teaching rows from the German boards already read')
    return rows


# ---------------- Britain: a university's own vacancy pages, enumerated from its sitemap ----------------
# jobs.ac.uk is out on its terms: "You must not reproduce any part of the Company's Website or its
# material unless the Company have granted you permission to do so" - the same prohibition as
# Inside Higher Ed, so it is a discovery index we cannot use. Instead each university's own
# vacancy pages, enumerated from its own sitemap, and each row is the employer's own advert.
GB_SITEMAP_SITES = [
    ('University of Derby', 'https://www.derby.ac.uk/sitemap.xml', '/jobs/current-vacancies/', 'Derby'),
]
GB_GRADE = re.compile(r'(lecturer|senior lecturer|teaching fellow|clinical skills|skills (?:tutor|educator)|'
                      r'practice educator|practice learning|instructor|tutor)', re.I)
GB_CLOSE = re.compile(r'Closing date\s*(?:[A-Za-z]+\s*)?([0-9]{1,2}\s+[A-Za-z]+\s+[0-9]{4})', re.I)


def britain():
    rows = []
    for employer, sitemap, prefix, city in GB_SITEMAP_SITES:
        try:
            sm = get(sitemap)
        except Exception:
            print(f'gb: {employer} sitemap did not answer')
            continue
        urls = [u for u in re.findall(r'<loc>([^<]+)</loc>', sm) if prefix in u and u.rstrip('/') != sitemap]
        kept = 0
        for u in urls:
            try:
                page = get(u)
            except Exception:
                continue
            body = text(page)
            mt = re.search(r'(?is)<title[^>]*>(.*?)</title>', page)
            title = re.sub(r'\s*[-|]\s*(Current vacancies|University of Derby).*$', '',
                           text(mt.group(1)).strip()) if mt else ''
            if not title or not GB_GRADE.search(title):
                continue
            if not re.search(r'(nurs|midwif)', title + ' ' + body[:4000], re.I):
                continue
            mc = GB_CLOSE.search(body)
            deadline = None
            if mc:
                for f in ('%d %B %Y', '%d %b %Y'):
                    try:
                        deadline = datetime.strptime(mc.group(1), f).date().isoformat(); break
                    except ValueError:
                        continue
            if deadline and deadline < date.today().isoformat():
                continue
            if not re.search(r'apply now|apply for this job', body, re.I):
                continue
            rows.append({
                'id': 'gb-' + re.sub(r'[^a-z0-9]+', '-', u.rstrip('/').rsplit('/', 1)[-1])[:60],
                'track': 'demonstrator',
                'level': next((g for g in ('Senior Lecturer', 'Lecturer', 'Teaching Fellow', 'Clinical Skills',
                                           'Practice Educator', 'Instructor', 'Tutor')
                               if re.search(g, title, re.I)), 'Lecturer'),
                'subject': '',
                'title': title[:180],
                'title_native': '',
                'employer': employer,
                'city': city,
                'country': 'GB',
                'url': u,
                'posted': None,
                'deadline': deadline,
                'source': employer + ' current vacancies',
                'sector': 'Faculty',
                'department': '',
                'eligibility': 'Open',
                'qualification': '',
                'pool': False,
            })
            kept += 1
        print(f'gb: {employer} {len(urls)} vacancy pages in the sitemap, {kept} nursing teaching rows')
    return rows



# ---------------- Ireland: the universities' own CoreHR applicant portals ----------------
# Irish universities publish vacancies on CoreHR e-recruit portals, which are public and
# server-rendered: a keyword search returns the live adverts with their own closing dates, and each
# advert has its own URL (erq_jobspec_version_4.jobspec?p_id=<id>). Read 11 December 2026:
# jobs.tcd.ie, ucc.ie, ucd.ie, universityofgalway.ie and dcu.ie all point at these portals; no
# aggregator is used. What the search returns is what the university currently advertises, so a
# closed post leaves the list by itself.
IE_COREHR = [
    ('University College Cork', 'uccrecruit', '5023', 'Cork'),
    ('University College Dublin', 'ucdrecruit', '1', 'Dublin'),
    ('University of Galway', 'nuigrecruit', '1', 'Galway'),
    ('Trinity College Dublin', 'trrecruit', '1', 'Dublin'),
    ('Dublin City University', 'dcurecruit', '1', 'Dublin'),
]
IE_GRADE = re.compile(r'(lecturer|assistant professor|teaching fellow|clinical instructor|tutor|'
                      r'practice educator|clinical skills)', re.I)
# Professorial grades are a different job (owner, 11 Dec) - but "Lecturer/Assistant Professor" is
# the Irish entry grade and stays. A studentship is not an employment post. A research assistant,
# administrator or technician in a nursing school is not a teaching post. Veterinary nursing is not
# nursing, and a staff-nurse post on a university's books is a clinical job, not a faculty one.
IE_PROF = re.compile(r'(\bprofessor\b|\bchair of\b)', re.I)
IE_OUT = re.compile(r'(studentship|\bphd\b|research (assistant|fellow|administrator|nurse)|post-?doc|'
                    r'technician|veterinar|registered (general |psychiatric )?nurse|staff nurse|'
                    r'clinical nurse manager)', re.I)
IE_CLOSE = re.compile(r'(\d{1,2}-[A-Za-z]{3}-\d{4})')
IE_SUBJECT = re.compile(r'((?:[A-Z][a-z]+\s+){0,3}(?:Nursing|Midwifery)(?:\s+(?:Nursing|Studies))?)')


def corehr_post(host, path, fields):
    body = urllib.parse.urlencode(fields).encode()
    req = urllib.request.Request('https://my.corehr.com/pls/' + host + path, data=body,
                                 headers={'User-Agent': UA,
                                          'Content-Type': 'application/x-www-form-urlencoded'})
    with urllib.request.urlopen(req, timeout=40, context=CTX) as r:
        return r.read().decode('utf-8', 'replace')


def corehr_search(host, comp, kw='nursing'):
    """The live advert list for one university: id, title and the closing date it states."""
    page = corehr_post(host, '/erq_search_version_4.start_search_with_params',
                       [('p_company', comp), ('p_internal_external', 'E'), ('p_keywords', kw),
                        ('p_force_type', 'E'), ('p_display_in_irish', 'N'),
                        ('p_url', 'erq_search_version_4.search_form'),
                        ('p_url_method', 'ERECRUIT')])
    # The advert's title is the text of the anchor that calls viewTheJobSpec('id'), so the id and
    # the title are read from the same tag rather than from whichever link comes next.
    hits = [(m.start(), m.group(1)) for m in re.finditer(r"viewTheJobSpec\('(\d+)'\)", page)]
    titles = {}
    for m in re.finditer(r"<a[^>]*viewTheJobSpec\('(\d+)'\)[^>]*>(.*?)</a>", page, re.S):
        t2 = text(re.sub(r'<[^>]+>', ' ', m.group(2))).strip()
        if t2 and m.group(1) not in titles:
            titles[m.group(1)] = t2
    seen, out = set(), []
    for i, (pos, rid) in enumerate(hits):
        if rid in seen:
            continue
        seen.add(rid)
        end = hits[i + 1][0] if i + 1 < len(hits) else len(page)
        chunk = page[pos:end]
        mc = IE_CLOSE.search(text(re.sub(r'<[^>]+>', ' ', chunk)))
        deadline = None
        if mc:
            try:
                deadline = datetime.strptime(mc.group(1), '%d-%b-%Y').date().isoformat()
            except ValueError:
                deadline = None
        out.append({'id': rid, 'title': titles.get(rid, ''), 'deadline': deadline})
    return out


def corehr_advert(host, comp, rid):
    """The advert itself, fetched the way a visitor's browser reaches it."""
    return corehr_post(host, '/erq_jobspec_version_4.display_form',
                       [('p_company', comp), ('p_internal_external', 'E'), ('p_display_in_irish', 'N'),
                        ('p_applicant_no', ''), ('p_recruitment_id', rid), ('p_process_type', ''),
                        ('p_form_profile_detail', ''), ('p_display_apply_ind', 'Y')])


def ireland():
    rows = []
    today = date.today().isoformat()
    for employer, host, comp, city in IE_COREHR:
        try:
            found = corehr_search(host, comp)
        except Exception as e:
            print(f'ie: {employer} search did not answer ({e.__class__.__name__})')
            continue
        kept = 0
        for h in found:
            title = h['title']
            # The grade has to be in the advertised title: a nursing school also advertises
            # administrators, research staff and clinical posts, and those are not teaching jobs.
            if not title or not IE_GRADE.search(title):
                continue
            if IE_OUT.search(title) or (IE_PROF.search(title) and not re.search(r'assistant professor', title, re.I)):
                continue
            if h['deadline'] and h['deadline'] < today:
                continue
            url = 'https://my.corehr.com/pls/' + host + '/erq_jobspec_version_4.jobspec?p_id=' + h['id']
            # The advert has to still open and still carry the post: the search list alone is a
            # summary, and a summary is not the advert. Some portals give a generic title
            # ("Lecturer - Contract Type A"), so the discipline is read from the advert itself.
            try:
                page = corehr_advert(host, comp, h['id'])
            except Exception:
                print(f'ie: {employer} {h["id"]} advert did not answer, skipped')
                continue
            body = text(re.sub(r'(?is)<(script|style).*?</\1>', ' ', page))
            if re.search(r'no longer|not found|has closed|does not exist', body, re.I):
                continue
            head = title.split(' - ')[0].split(',')[0].strip()
            if head.lower()[:30] not in body.lower():
                print(f'ie: {employer} {h["id"]} advert does not carry the title, skipped')
                continue
            if not re.search(r'(nurs|midwif)', title + ' ' + body, re.I):
                continue
            # A generic advertised title ("Lecturer - Contract Type A") is only kept when the advert
            # itself says it is a lecturing post: the school's clinical and research posts share the
            # same page furniture, and one of them requires a nursing registration without being a
            # teaching job.
            if not re.search(r'(nurs|midwif)', title, re.I) and not re.search(r'lectur', body, re.I):
                continue
            ms = IE_SUBJECT.search(title) or IE_SUBJECT.search(body)
            md = re.search(r'(School of [A-Z][A-Za-z&, ]{2,60})', title) or \
                re.search(r'(School of [A-Z][A-Za-z&, ]{2,60})', body)
            rows.append({
                'id': 'ie-' + host + '-' + h['id'],
                'track': 'demonstrator',
                'level': next((g for g in ('Lecturer/Assistant Professor', 'Lecturer', 'Teaching Fellow',
                                           'Clinical Instructor', 'Practice Educator', 'Tutor')
                               if re.search(g, title, re.I)), 'Lecturer'),
                'subject': (ms.group(1).strip() if ms else ''),
                'title': title[:180],
                'title_native': '',
                'employer': employer,
                'city': city,
                'country': 'IE',
                'url': url,
                'posted': None,
                'deadline': h['deadline'],
                'source': employer + ' vacancies',
                'sector': 'Faculty',
                'department': (re.split(r'\s+(?:is|in|at|offers|was)\s+', re.sub(
                    r',?\s*(Permanent|Temporary|Fixed.?Term|Full.?Time|Part.?Time|Contract).*$', '',
                    md.group(1)))[0].strip() if md else ''),
                'eligibility': 'Open',
                'qualification': '',
                'pool': False,
            })
            kept += 1
        print(f'ie: {employer} {len(found)} nursing results on the portal, {kept} teaching rows')
    return rows


# ---------------- Britain, part two: the universities' own vacancy boards (Stonefish) ----------------
# Most UK universities run their vacancies on jobs.<university>.ac.uk, which is a plain server-
# rendered board: the front page lists every live vacancy and each advert has its own page with its
# own closing date. Read on 11 December 2026. Boards with no nursing teaching post that day are
# listed anyway, because an empty board is a fact and the board is read, not guessed at.
GB_BOARDS = [
    ('University of Chester', 'https://jobs.chester.ac.uk/', 'Chester'),
    ('University of Worcester', 'https://jobs.worc.ac.uk/', 'Worcester'),
    ('University of Central Lancashire', 'https://jobs.uclan.ac.uk/', 'Preston'),
    ('University of Surrey', 'https://jobs.surrey.ac.uk/', 'Guildford'),
    ('Middlesex University', 'https://jobs.mdx.ac.uk/', 'London'),
    ('University of Kent', 'https://jobs.kent.ac.uk/', 'Canterbury'),
]
# "Closing Date 23.59 hours GMT on Thursday 17 December 2026": the time sits between the label and
# the date, so the date is read from the text after the label rather than right beside it.
GB_CLOSE2 = re.compile(r'Closing Date(.{0,140})', re.I | re.S)
GB_DATE = re.compile(r'(\d{1,2}[./]\d{1,2}[./]\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})')
GB_CLOSED = re.compile(r'(vacancy (?:has )?(?:now )?closed|no longer accepting|this post has closed)', re.I)


def _gb_date(s):
    for f in ('%d.%m.%Y', '%d/%m/%Y', '%d %B %Y', '%d %b %Y'):
        try:
            return datetime.strptime(s.strip(), f).date().isoformat()
        except ValueError:
            continue
    return None


def britain_boards():
    rows = []
    today = date.today().isoformat()
    for employer, board, home_city in GB_BOARDS:
        try:
            home = get(board)
        except Exception:
            print(f'gb2: {employer} board did not answer')
            continue
        links = []
        for a in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', home, re.S | re.I):
            href = html.unescape(a.group(1))
            label = text(re.sub(r'<[^>]+>', ' ', a.group(2))).strip()
            if not label or not re.search(r'(nurs|midwif)', label, re.I):
                continue
            if not GB_GRADE.search(label) or re.search(r'veterinar|animal', label, re.I):
                continue
            if re.search(r'professor', label, re.I):
                continue
            links.append((urllib.parse.urljoin(board, href), label))
        kept = 0
        for url, label in links:
            try:
                page = get(url)
            except Exception:
                continue
            body = text(re.sub(r'(?is)<(script|style).*?</\1>', ' ', page))
            if GB_CLOSED.search(body):
                continue
            mc = GB_CLOSE2.search(body)
            mdate = GB_DATE.search(mc.group(1)) if mc else None
            deadline = _gb_date(mdate.group(1)) if mdate else None
            if not deadline or deadline < today:
                continue
            mloc = re.search(r'Location\s+([A-Z][A-Za-z ,.&\'-]{2,40})', body)
            mdep = re.search(r'Department/Division\s+([A-Za-z0-9 ,.&/\'-]{3,60})', body)
            rows.append({
                'id': 'gb-' + re.sub(r'[^a-z0-9]+', '-', (employer + '-' + url.split('/')[-1]).lower())[-70:],
                'track': 'demonstrator',
                'level': next((g for g in ('Senior Lecturer', 'Lecturer', 'Teaching Fellow', 'Clinical Skills',
                                           'Practice Educator', 'Instructor', 'Tutor')
                               if re.search(g, label, re.I)), 'Lecturer'),
                'subject': '',
                'title': label[:180],
                'title_native': '',
                'employer': employer,
                # A building is not a city: Chester's advert gives "Marriss House" as its location,
                # which printed where a reader expects a place to go and search from.
                'city': (re.split(r'\s+(?:Salary|Post Type|Contract|Closing)', mloc.group(1))[0]
                         .split(',')[0].strip()
                         if mloc and not re.search(r'(house|campus|centre|center|building|site|park)',
                                                   mloc.group(1), re.I) else home_city),
                'country': 'GB',
                'url': url,
                'posted': None,
                'deadline': deadline,
                'source': employer + ' vacancies',
                'sector': 'Faculty',
                'department': (re.split(r'\s+(?:Location|Salary|Post Type|Contract)', mdep.group(1))[0].strip()
                               if mdep else ''),
                'eligibility': 'Open',
                'qualification': '',
                'pool': False,
            })
            kept += 1
        print(f'gb2: {employer} {len(links)} nursing links on the board, {kept} open teaching rows')
    return rows


# A field cut at a fixed width in the employer's own data reads as a broken word on a phone
# (owner, 2026-12-11: Rutgers' "Entry Baccalaureate Nursing Pr" arrived that way from the portal
# itself). The cut is only detectable when the value lands exactly on a column width and ends in a
# fragment, so those values lose the fragment rather than the whole field: the row keeps a true
# prefix of what the employer published, and never ships a word chopped in half.
COL_WIDTHS = (20, 24, 25, 30, 32, 40, 45, 50, 60, 64, 75, 80, 100, 120)
# Every value this rule changes is logged with its before and after, so a rule that quietly eats a
# real short word is visible in one line rather than discovered on a phone (owner, 2026-12-11).
UNTRUNCATE_LOG = '/downloads/nursegulf/logs/untruncate.log'


def untruncate(value):
    v = (value or '').strip()
    if len(v) in COL_WIDTHS:
        m = re.search(r'^(.*\S)\s+(\S{1,3})$', v)
        if m and not re.search(r'[0-9]$', m.group(2)):
            return m.group(1)
    return v


DEMO_SOURCES = [('squ', squ), ('dmu', dmu), ('egypt', egypt), ('united_states', united_states),
                ('canada', canada), ('australia', australia), ('germany_teaching', germany_teaching),
                ('britain', britain), ('britain_boards', britain_boards), ('ireland', ireland)]

# One run cannot read every board inside a command window: that is why this file stood at 12 December
# while the page promised a daily rebuild (2026-12-21). So each source keeps its own cache and a run
# refreshes sources in order until its budget is spent, then writes the file from every cache it has -
# the previous generation's still-open rows are carried below for anything no source produced. A run
# that refreshes three boards is a section that moved; a run that dies before writing is not.
DEMO_BUDGET = float(os.environ.get('DEMO_BUDGET', '95'))
# One board's fetch may not hold the whole track. Before this, the file was written only after the
# last board, so a single board that hung past the command window meant no file at all: the section
# stood at 30 December for two days while every run was killed before the write (owner, 2026-12-31).
# A board that exceeds this is abandoned, its cache is used, and the file names it as unread.
DEMO_BOARD_TIMEOUT = float(os.environ.get('DEMO_BOARD_TIMEOUT', '45'))
# A board's window is per board, because "slow" is not the same as "hung". squ's listing carries
# 87 detail links and a cold read fetches up to 80 of them at about 0.7s each, so a first read is
# legitimately ~60s and a 45s window would cut a working board; after that its cache and rotation
# make it fast. Measured 2026-12-31.
DEMO_BOARD_TIMEOUTS = {'squ': float(os.environ.get('DEMO_SQU_TIMEOUT', '100'))}


def _board_window(name):
    return DEMO_BOARD_TIMEOUTS.get(name, DEMO_BOARD_TIMEOUT)


class _BoardTimeout(Exception):
    pass


_TIMEOUT = object()


def _fetch_with_timeout(fn, seconds):
    """Run one board's fetch under a wall clock; return _TIMEOUT if it will not finish.

    The thread is a daemon: a board that is hanging on a socket is abandoned rather than waited on,
    and the run carries that board's cache with its real age. Nothing here can raise except the
    board's own exception, which the caller already handles.
    """
    box = {}

    def run():
        try:
            box['value'] = fn()
        except BaseException as e:  # noqa: BLE001 - handed to the caller, never swallowed
            box['error'] = e

    t = threading.Thread(target=run, daemon=True)
    t.start()
    t.join(seconds)
    if t.is_alive():
        return _TIMEOUT
    if 'error' in box:
        raise box['error']
    return box.get('value')
DEMO_MAX_AGE_H = float(os.environ.get('DEMO_MAX_AGE_H', '20'))


def _demo_cache_path(name):
    return os.path.join(os.path.dirname(CACHE), 'demo_' + name + '.json')


def _demo_cache_load(name):
    try:
        d = json.load(open(_demo_cache_path(name), encoding='utf-8'))
        if isinstance(d, dict) and isinstance(d.get('rows'), list):
            return d
    except Exception:
        pass
    return None


def _demo_cache_save(name, rows):
    try:
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        json.dump({'at': time.time(), 'rows': rows}, open(_demo_cache_path(name), 'w', encoding='utf-8'),
                  ensure_ascii=False)
    except Exception as e:
        print(f'demo cache: {name} not saved ({e.__class__.__name__})')


def demo_sources(budget=None):
    """Every source, each one cached, refreshed stalest-first while the budget lasts.

    Order matters as much as the budget. Refreshing in a fixed order meant the boards at the end of
    the list were never reached on a short run: five of them sat at 71.8 hours while the ones at the
    top looked fresh every night, and the file said "carried", which reads as normal (owner,
    2026-12-25). Sorting by cache age means the boards that lost last time are read first this time,
    so every board is reached inside its own window without raising the budget.
    """
    budget = DEMO_BUDGET if budget is None else budget
    t0 = time.time()
    rows, status = [], []
    order = []
    for name, fn in DEMO_SOURCES:
        _c = _demo_cache_load(name)
        _age = ((time.time() - _c['at']) / 3600.0) if _c else 1e9
        order.append((_age, name, fn))
    order.sort(key=lambda x: (-x[0], x[1]))
    for _age0, name, fn in order:
        cached = _demo_cache_load(name)
        age_h = ((time.time() - cached['at']) / 3600.0) if cached else None
        if cached and age_h is not None and age_h < DEMO_MAX_AGE_H:
            rows += cached['rows']
            status.append((name, 'cached', len(cached['rows']), round(age_h, 1)))
            continue
        if time.time() - t0 > budget:
            if cached:
                rows += cached['rows']
                status.append((name, 'carried', len(cached['rows']), round(age_h, 1)))
            else:
                status.append((name, 'not-reached', 0, None))
            continue
        try:
            _window = _board_window(name)
            got = _fetch_with_timeout(fn, _window)
        except Exception as e:
            if cached:
                rows += cached['rows']
                status.append((name, 'failed:' + type(e).__name__, len(cached['rows']), round(age_h, 1)))
            else:
                status.append((name, 'failed:' + type(e).__name__, 0, None))
            continue
        if got is _TIMEOUT:
            # Abandoned on the clock, not on a verdict about the board: the cache stands and the
            # file says which board it could not read and when it was last read.
            if cached:
                rows += cached['rows']
                status.append((name, 'timed-out after %ds' % int(_window),
                               len(cached['rows']), round(age_h, 1)))
            else:
                status.append((name, 'timed-out after %ds' % int(_window), 0, None))
            continue
        _demo_cache_save(name, got)
        rows += got
        status.append((name, 'fetched', len(got), 0.0))
    print('sources: ' + '; '.join(
        f'{n}={s}({k} rows' + (f', {a}h old' if a is not None else '') + ')'
        for n, s, k, a in status), file=sys.stderr)
    return rows, status


def _board_report(status):
    """Per-board age and state, and the boards this run could not see, in words.

    The file has to be able to say "this board was not read" as plainly as it says "these are its
    rows": a carried count that reads as normal is how five boards drifted for three days while the
    page promised a daily rebuild (owner, 2026-12-25).
    """
    boards = []
    stale = []
    for name, state, count, age_h in status:
        boards.append({'board': name, 'state': state, 'rows': count,
                       'age_hours': age_h,
                       'within_window': (age_h is not None and age_h <= DEMO_MAX_AGE_H)})
        if state not in ('fetched', 'cached') or age_h is None or age_h > DEMO_MAX_AGE_H:
            if state.startswith('timed-out') and age_h is not None:
                # Named as unread and dated, not counted as carried: "squ unread, carrying rows
                # from 29 Dec" is a fact a reader can act on; a silent stop is not (owner, 2026-12-31).
                _read_at = (datetime.now(timezone.utc) - timedelta(hours=age_h)).strftime('%d %b %H:%M')
                stale.append('%s (unread: %s; carrying %d rows last read %s)'
                             % (name, state, count, _read_at))
            else:
                stale.append('%s (%s%s)' % (name, state,
                                            '' if age_h is None else ', last read %.1fh ago' % age_h))
    if stale:
        sentence = ('These boards were not read in this run and their rows are the last ones we have: '
                    + '; '.join(stale) + '.')
    else:
        sentence = None
    return boards, sentence


def main():
    rows, _status = demo_sources()
    _boards, _stale_sentence = _board_report(_status)
    changed = []
    # No row leaves this builder with an empty sector (owner, 2026-12-11): whatever reads the file
    # next may filter on it, and an empty value is indistinguishable from an unrecognised one.
    for r in rows:
        if not (r.get('sector') or '').strip():
            r['sector'] = 'Nursing'
        for f in ('department', 'city', 'title', 'employer', 'subject', 'source'):
            if r.get(f):
                before = r[f]
                r[f] = untruncate(before)
                if r[f] != before:
                    changed.append((r.get('id', ''), f, before, r[f]))
    if changed:
        try:
            os.makedirs(os.path.dirname(UNTRUNCATE_LOG), exist_ok=True)
            with open(UNTRUNCATE_LOG, 'a', encoding='utf-8') as fh:
                for rid, f, before, after in changed:
                    fh.write(f'{datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}\t{rid}\t{f}\t'
                             f'{before!r} -> {after!r}\n')
        except Exception as e:
            print(f'log: untruncate log not written ({e.__class__.__name__})')
        for rid, f, before, after in changed:
            print(f'untruncate: {rid} {f}: {before!r} -> {after!r}')
    # A board that was only partly read has not closed anything: squ() reads 80 of 196 adverts a run,
    # so a run that happens to read 80 non-entry-grade adverts produces zero rows and would wipe a
    # board that still holds open posts (2026-12-12: a rebuild produced 0 rows). Carry the previous
    # generation's still-open rows for anything this run did not produce.
    try:
        _prev = json.load(open(OUT, encoding='utf-8')).get('jobs') or []
    except Exception:
        _prev = []
    _today = datetime.now(timezone.utc).date().isoformat()
    _have = {r.get('url') for r in rows}
    _carried = [r for r in _prev if r.get('url') and r['url'] not in _have
                and (not r.get('deadline') or r['deadline'] >= _today)]
    if _carried:
        rows = rows + _carried
        print(f'carried {len(_carried)} still-open rows from the previous generation (a board was not read in full this run)')
    # The track is nursing academic posts: a post a nurse can hold because they are a nurse, not any
    # vacancy in a medical college (owner, 2026-12-12). The rule lives here so that the file main holds
    # is the file the page shows - the carry workflow used to filter it afterwards, which is how the
    # two hosts came to serve 44 rows and 30 rows from one generation. There is no country allowlist:
    # the rule is the subject. A German nursing faculty post shows if one appears.
    NURSING_DEPTS = {'adult health & critical care', 'community & mental health',
                     'fundamentals & administration', 'maternal & child health'}
    # The feed is multilingual, so an English-word test has a hole in every language we collect in.
    # Each word below was read off a real posting in this feed on 2026-12-12, not guessed:
    #   pflege     - "Pflegefachkraft (d/w/m) Intensivstation Herzmedizin", Charite Berlin (DE)
    #   infirmier  - "Infirmier-ere a l'Unite hygiene, prevention et controle de l'infection", CHUV (CH)
    #   infermier  - 30 inPA postings, Italy's public recruitment portal (IT)
    #   mmarid     - "Registered Nurse (Emergency Department) - mmarid/a qanuni", Al Saudi Hospital (JO)
    # Dutch, Polish and Spanish have no post in this feed yet, so no word is added for them: when one
    # appears, read the word the employer used and add it here with that post named.
    NURSING_WORDS = ('nurs', 'midwif', 'pflege', 'infirmier', 'infermier', '\u0645\u0645\u0631\u0636', '\u062a\u0645\u0631\u064a\u0636')
    def _nursing(j):
        hay = ' '.join(str(j.get(k) or '') for k in ('sector', 'department', 'title')).lower()
        if any(w in hay for w in NURSING_WORDS):
            return True
        return str(j.get('sector') or '').strip().lower() in NURSING_DEPTS
    _kept = [r for r in rows if _nursing(r)]
    _dropped = [r for r in rows if not _nursing(r)]
    if _dropped:
        print(f'nursing rule: kept {len(_kept)} of {len(rows)}, dropped {len(_dropped)} non-nursing posts: '
              + '; '.join(f"{r.get('country')} {r.get('title','')[:48]}" for r in _dropped))
    rows = _kept
    rows.sort(key=_sort_key)
    doc = {
        'generated_at': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'track': 'demonstrator',
        # The page groups by country in the owner's order; the order travels with the file rather
        # than being typed into the page (owner, 2026-12-11).
        'country_order': COUNTRY_ORDER,
        # Rows per country, in the same order, so the page can print a count beside each heading
        # without counting the list it was handed (owner, 2026-12-11).
        'country_counts': {c: sum(1 for r in rows if r['country'] == c) for c in COUNTRY_ORDER if any(r['country'] == c for r in rows)},
        'count': len(rows),
        'note': ('Demonstrator, lecturer, teaching-assistant and clinical-instructor posts at Gulf '
                 'universities, read from each university\'s own careers site. In nursing colleges every '
                 'entry grade is taken; in a college of medicine and health sciences only the grades a '
                 'nurse can hold (clinical instructor, lecturer, instructor). Professorial grades and '
                 'basic-science demonstratorships are not listed. Every row opens on the employer\'s own '
                 'advert. Where a post is restricted to nationals, the row says so in eligibility. '
                 'Egyptian faculty posts are announced on the faculty or university page itself, in '
                 'Arabic, often with no closing date published; where the page carries no date the row '
                 'carries none rather than an estimated one.'),
        'sources': _sources(rows),  # noqa: F821  (defined below main's helpers)
        # Per-board sweep state, and a sentence naming any board this run could not read. Additive:
        # 'sources' above stays the destination list the page builds its tabs from.
        'boards': _boards,
        'boards_not_swept': _stale_sentence,
        'sources_terms': [
            {
                'source': 'United Arab Emirates University careers',
                'country': 'AE',
                'url': 'https://jobs.uaeu.ac.ae/',
                'rows': 0,
                'terms': ('read 12 December 2026 at uaeu.ac.ae/en/website/terms_of_use.shtml: copying or '
                          'downloading any data is permitted only for educational and administrative '
                          'purposes within the University, or for personal and non-commercial use, and any '
                          'other purpose needs written permission from the appropriate University unit. A '
                          'prohibition on republication, so no row is taken. The board is readable - 105 '
                          'current vacancies on 12 December - and none of them is a nursing post.'),
            },
            {
                'source': 'Higher Colleges of Technology careers',
                'country': 'AE',
                'url': 'https://hct.ac.ae/en/careers/',
                'rows': 0,
                'terms': ('read 12 December 2026 at hct.ac.ae/en/website-information/terms-of-use/: no part '
                          'of the site or its content may be copied, reproduced, republished or stored in a '
                          'retrieval system, and data may be downloaded only for HCT educational and '
                          'administrative use or personal non-commercial use, with written permission for '
                          'anything else. Out on terms. Its Oracle board (iaavey.fa.ocs.oraclecloud.com, '
                          'site CX_1) held 51 requisitions on 12 December, one of them Faculty - Health '
                          'Sciences (Nursing) posted 9 April 2026: the post this track wants, and cannot take.'),
            },
            {
                'source': 'University of Doha for Science and Technology careers',
                'country': 'QA',
                'url': 'https://www.udst.edu.qa/open-vacancies',
                'rows': 0,
                'terms': ('read 12 December 2026 at udst.edu.qa/terms-conditions: material may be '
                          'downloaded, viewed and printed for personal non-commercial use, and no other use '
                          'is permitted without prior written consent. Out on terms. Its academic board is '
                          'an iCIMS tenant (academiccareers-udst.icims.com) that renders only in a browser.'),
            },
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
        ],
        'jobs': rows,
    }
    # A count map computed before a filter and not recomputed after it is a bug that waits for the
    # day someone renders the counts instead of the rows. Refuse to write a file that disagrees
    # with itself.
    _ccs = sum(doc['country_counts'].values())
    if doc['count'] != len(doc['jobs']) or (_ccs and _ccs != len(doc['jobs'])):
        raise SystemExit(f'demonstrator: refusing to write a file that disagrees with itself - '
                         f'count {doc["count"]}, jobs {len(doc["jobs"])}, country_counts sum {_ccs}')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + '.tmp'
    json.dump(doc, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    os.replace(tmp, OUT)
    print(f'wrote {OUT}: {len(rows)} rows')


if __name__ == '__main__':
    main()
