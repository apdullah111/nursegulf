#!/usr/bin/env python3
"""England teaching track: English-teaching posts from the Department for Education's own board.

Source: Teaching Vacancies, https://teaching-vacancies.service.gov.uk, public API /api/v1/jobs.
Licence, read 10 December 2026 at /pages/terms-and-conditions: "You are free to reuse job listing
data under the terms of the Open Government Licence for public sector information", with one
condition - we must not charge any fee or commission for contacting, interviewing or hiring a
respondent through reused Teaching Vacancies data. So: attribution stays visible wherever these
rows appear, and nothing from this file may sit behind a paid tier or any paid surface.

What each row carries: the advert's own title, the school or college as the employer, the town or
city, the closing date the board publishes, the date it was posted, and the URL of the advert on
teaching-vacancies.service.gov.uk. No advert prose is copied; the description field the API returns
is not stored.
"""
import json,os,re,subprocess,sys,datetime,html

API='https://teaching-vacancies.service.gov.uk/api/v1/jobs'
OUT=os.environ.get('TEACHING_OUT','/tmp/ng/repo/jobs/teaching/index.json')
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36'
ATTRIBUTION=('Contains public sector information licensed under the Open Government Licence v3.0. '
             'Source: Teaching Vacancies, Department for Education.')
# A teaching post is English-teaching when the advert's own title says so. Nothing is inferred from
# the description: a science teacher who mentions English in passing is not an English post.
ENGLISH=re.compile(r'(teacher of english|english teacher|teacher[^|]{0,25}english|english[^|]{0,25}teacher|'
                   r'lecturer[^|]{0,25}english|english lecturer|esol|efl\b|tefl|functional skills english)',
                   re.I)
EXCLUDE=re.compile(r'teaching assistant|cover supervisor|hlta|higher level teaching',re.I)

def get(u):
    p=subprocess.run(['curl','-sS','-m','25','-A',UA,'-H','Accept: application/json',u],
                     capture_output=True,text=True)
    return json.loads(p.stdout)

def main():
    today=datetime.date.today().isoformat()
    by={}
    page=1; pages=None
    while True:
        d=get(f'{API}?page={page}&per_page=100')
        for j in d.get('data') or []:
            u=j.get('url')
            if u: by[u]=j
        pages=(d.get('meta') or {}).get('totalPages') or 1
        if page>=pages: break
        page+=1
    rows=[]
    for u,j in by.items():
        t=html.unescape((j.get('title') or '').strip())
        if not t or not ENGLISH.search(t) or EXCLUDE.search(t): continue
        closes=(j.get('validThrough') or '')[:10] or None
        if closes and closes<today: continue          # past its own closing date: out
        org=(j.get('hiringOrganization') or {}).get('name') or ''
        loc=(j.get('jobLocation') or {}).get('address') or {}
        city=loc.get('addressLocality') or ''
        rows.append({
            'id':'gb-tv-'+re.sub(r'[^a-z0-9]+','-',u.rstrip('/').split('/')[-1].lower())[:40],
            'track':'teaching',
            'subject':'english',
            'title':t,
            'employer':html.unescape(org.strip()),
            'city':html.unescape(city.strip()),
            'country':'GB',
            'url':u,
            'posted':(j.get('datePosted') or '')[:10] or None,
            'deadline':closes,
            'source':'Teaching Vacancies (Department for Education)',
            'sector':'education',
        })
    rows.sort(key=lambda r:(r['deadline'] or '9999', r['employer'], r['title']))
    doc={'generated_at':datetime.datetime.utcnow().isoformat()+'Z',
         'track':'teaching','country':'GB','subject':'english',
         'source':'Teaching Vacancies, Department for Education',
         'source_url':'https://teaching-vacancies.service.gov.uk/',
         'licence':'Open Government Licence v3.0',
         'attribution':ATTRIBUTION,
         'paid_surface_forbidden':True,
         'note':('English-teaching posts advertised on the Department for Education\'s own board. '
                 'Each row links to the advert itself. Contains public sector information licensed '
                 'under the Open Government Licence v3.0.'),
         'count':len(rows),'jobs':rows}
    os.makedirs(os.path.dirname(OUT),exist_ok=True)
    json.dump(doc,open(OUT,'w'),ensure_ascii=False,indent=1)
    print(f'teaching rows {len(rows)} of {len(by)} distinct adverts fetched ({page} pages)',file=sys.stderr)

if __name__=='__main__': main()
