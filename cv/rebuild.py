#!/usr/bin/env python3
"""Rebuild CV requirement records for the countries whose advert text we can read.

Key: country|norm(employer)|norm(title)|norm(city), so a refresh does not orphan a record when a
posting URL changes. Advert text is stored beside the record so a rebuild needs no re-crawl.
An item is assigned only where the advert says it.
"""
import json,re,os,sys,subprocess,unicodedata,html,urllib.parse,datetime,time

ROOT=os.environ.get('NG_JOBS','/tmp/ng/repo/jobs')
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/ng/repo/cv'
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

def get(u,as_json=False):
    cmd=['curl','-sSL','-m','30','-A',UA]
    if as_json: cmd+=['-H','Accept: application/json']
    p=subprocess.run(cmd+['-w','\n@@%{http_code}',u],capture_output=True,text=True)
    b=p.stdout or ''
    code=b.rsplit('@@',1)[-1].strip() if '@@' in b else '000'
    return code, b.rsplit('@@',1)[0]

def strip_html(h):
    h=re.sub(r'<(script|style)[^>]*>.*?</\1>',' ',h or '',flags=re.S|re.I)
    h=re.sub(r'<br\s*/?>|</p>|</li>|</div>','\n',h,flags=re.I)
    h=html.unescape(re.sub(r'<[^>]+>',' ',h))
    h=re.sub(r'[ \t\u00a0]+',' ',h)
    return re.sub(r'\n\s*\n+','\n',h).strip()

def norm(s):
    s=unicodedata.normalize('NFKD',s or '')
    s=''.join(c for c in s if not unicodedata.combining(c))
    s=re.sub(r'[^a-z0-9]+',' ',s.lower())
    return re.sub(r'\s+',' ',s).strip()

def key_of(r):
    return '|'.join([r['country'],norm(r['employer']),norm(r['title']),norm(r.get('city') or '')])

def oracle_text(u):
    m=re.search(r'https://([^/]+)/hcmUI/CandidateExperience/[^/]+/sites/([^/]+)/job/(\d+)',u)
    if not m: return None
    host,site,rid=m.group(1),m.group(2),m.group(3)
    f=f'ById;Id="{rid}",siteNumber={site}'
    q=('https://%s/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder='%host)+urllib.parse.quote(f,safe=';=,"')
    c,b=get(q,as_json=True)
    if c!='200': return None
    try: it=(json.loads(b).get('items') or [{}])[0]
    except Exception: return None
    parts=[it.get('ExternalDescriptionStr'),it.get('ExternalResponsibilitiesStr'),it.get('ExternalQualificationsStr'),it.get('ShortDescriptionStr')]
    body=strip_html('\n'.join(x for x in parts if x))
    locs=' '.join(l.get('LocationName','') for l in (it.get('workLocation') or []))
    meta=' '.join(str(x) for x in [it.get('Title'),it.get('Category'),it.get('JobSchedule'),it.get('JobShift'),locs] if x)
    return body,meta

def cxs_url(u):
    pr=urllib.parse.urlsplit(u); segs=[x for x in pr.path.split('/') if x]
    if segs and re.fullmatch(r'[a-z]{2}-[A-Z]{2}',segs[0]): segs=segs[1:]
    if segs and segs[0]=='recruiting': tenant,site,rest=segs[1],segs[2],segs[3:]
    else: tenant,site,rest=pr.netloc.split('.')[0],segs[0],segs[1:]
    return f'https://{pr.netloc}/wday/cxs/{tenant}/{site}/'+'/'.join(rest)

def workday_text(u):
    c,b=get(cxs_url(u),as_json=True)
    if c!='200': return None
    try: d=json.loads(b)
    except Exception: return None
    ji=d.get('jobPostingInfo') or {}
    return strip_html(ji.get('jobDescription') or ''),''

ITEMS=[('reg_nmc_uk',r'\bNMC\b|nursing and midwifery council|\bPIN\b'),
 ('lang_english',r'\benglish\b'),('lang_arabic',r'\barabic\b'),
 ('reg_snb_sg',r'singapore nursing board|\bSNB\b'),
 ('reg_doh_ae',r'\bDoH\b|department of health|haad'),('reg_dha_ae',r'\bDHA\b|dubai health authority'),
 ('edu_bsn',r'\bBSN\b|bachelor of (?:science in )?nursing|bsc nursing|degree in nursing'),
 ('edu_diploma',r'diploma in nursing|nursing diploma'),('edu_postbasic',r'post[- ]basic|postgraduate diploma'),
 ('edu_masters',r"master'?s degree|\bMSc\b|\bMSN\b"),
 ('cert_iv',r'\bIV\b|intravenous|cannulation|venepuncture'),('cert_bls',r'\bBLS\b|basic life support'),
 ('cert_acls',r'\bACLS\b|advanced (?:cardiac )?life support'),('cert_pals',r'\bPALS\b|paediatric advanced life support'),
 ('cert_ils',r'\bILS\b|immediate life support'),('cert_infection',r'infection (?:control|prevention)'),
 ('sk_wound',r'wound care|wound management|dressing'),('sk_medication',r'medication|medicines management|drug administration'),
 ('sk_triage',r'triage'),('sk_ventilator',r'ventilat'),
 ('sk_emr',r'\bEMR\b|\bEPIC\b|cerner|electronic (?:medical|patient) record'),
 ('soft_shift',r'shift (?:work|pattern|rotation)|rotating shifts|night shift'),
 ('cl_primary',r'primary care|general practice'),('cl_mental',r'mental health|psychiatr'),
 ('cl_community',r'community nursing|community (?:health|care|nurse)|district nurs'),
 ('cl_paeds',r'paediatric|pediatric'),('cl_theatre',r'theatre|operating (?:department|room)|scrub'),
 ('cl_periop_other',r'recovery|anaesthe|anesthe|perioperative'),
 ('cl_ed',r'emergency department|accident and emergency|\bA&E\b|\bED\b'),
 ('cl_midwifery',r'midwif|maternity|obstetric|labour ward'),
 ('cl_aged',r'elderly|geriatric|aged care|older (?:people|adults)|care of the elderly'),
 ('cl_icu',r'\bICU\b|intensive care|critical care|\bITU\b'),('cl_nicu',r'\bNICU\b|neonatal'),
 ('cl_dialysis',r'dialysis|renal'),('cl_cardiac',r'cardiac|cardiology|coronary'),
 ('cl_oncology',r'oncology|chemotherapy|cancer'),('cl_ortho',r'orthopaed|orthoped')]
ITEMS=[(k,re.compile(p,re.I)) for k,p in ITEMS]
SPEC=[('theatre',r'theatre|operating (?:department|room)|scrub'),('periop_other',r'recovery|anaesthe|anesthe|perioperative'),
 ('icu',r'\bICU\b|intensive care|critical care|\bITU\b'),('ed',r'emergency department|\bA&E\b|\bED\b'),
 ('maternity',r'midwif|maternity|obstetric'),('paeds',r'paediatric|pediatric'),('mental',r'mental health|psychiatr'),
 ('community',r'community nursing|district nurs'),('primary',r'primary care|general practice'),
 ('aged',r'elderly|geriatric|aged care'),('oncology',r'oncology|chemotherapy'),('renal',r'dialysis|renal')]
SPEC=[(k,re.compile(p,re.I)) for k,p in SPEC]
LEVEL_SPEC=re.compile(r'\b(specialist|advanced nurse practitioner|clinical nurse specialist|ANP|CNS)\b',re.I)
LEVEL_ADV=re.compile(r'\b(senior|sister|charge nurse|manager|lead|director|head of|supervisor)\b',re.I)

def record_for(r,text):
    items=[k for k,rx in ITEMS if rx.search(text)]
    spec='general'
    for k,rx in SPEC:
        if rx.search(r['title']+' '+text): spec=k; break
    level='specialist' if LEVEL_SPEC.search(r['title']) else ('advanced' if LEVEL_ADV.search(r['title']) else 'entry')
    m=re.search(r'(\d+)\s*\+?\s*(?:years?|yrs?)',text,re.I)
    return {'key':key_of(r),'id':r['id'],'title':r['title'],'employer':r['employer'],'city':r.get('city') or '',
            'url':r['url'],'posted':r.get('posted'),'spec':spec,'level':level,
            'years':int(m.group(1)) if m else None,'items':items,'chars':len(text),
            'text_source':'advert body'}

def main():
    made={}
    for cc in ('GB','OM'):
        rows=json.load(open(os.path.join(ROOT,'countries',cc+'.json')))['jobs']
        recs=[];miss=[]
        for r in rows:
            u=r['url']
            d0=os.path.join(OUT,'text',cc)
            slug0=re.sub(r'[^a-z0-9]+','-',key_of(r).lower())[:110]
            cached=os.path.join(d0,slug0+'.txt')
            if os.path.exists(cached):
                text=open(cached).read()
                if text: recs.append(record_for(r,text))
                else: miss.append(r['id'])
                continue
            text=None; tsrc='advert body'
            if 'oraclecloud.com' in u: res=oracle_text(u)
            elif 'myworkdayjobs.com' in u or 'myworkdaysite.com' in u: res=workday_text(u)
            else: res=None
            if res:
                body,meta=res
                text=body or meta
                if not body and meta: tsrc='requisition fields only (board publishes no advert body)'
            if not text: miss.append(r['id']); continue
            rec=record_for(r,text); rec['text_source']=tsrc
            d=os.path.join(OUT,'text',cc); os.makedirs(d,exist_ok=True)
            open(os.path.join(d,re.sub(r'[^a-z0-9]+','-',rec['key'].lower())[:110]+'.txt'),'w').write(text)
            recs.append(rec); time.sleep(0.1)
        bykey={}
        for rec in recs:
            if rec['key'] in bykey:
                k=bykey[rec['key']]
                if rec['chars']>k['chars']:
                    rec.setdefault('also',[]).extend(k.get('also',[])+[{'id':k['id'],'url':k['url'],'posted':k['posted']}])
                    bykey[rec['key']]=rec
                else:
                    k.setdefault('also',[]).append({'id':rec['id'],'url':rec['url'],'posted':rec['posted']})
            else: bykey[rec['key']]=rec
        recs=list(bykey.values())
        made[cc]=recs
        print(cc,'feed',len(rows),'records',len(recs),'no_text',len(miss),miss[:5])
        os.makedirs(OUT,exist_ok=True)
        json.dump({'built_at':datetime.datetime.utcnow().isoformat()+'Z','country':cc,
          'source':"advert pages on the employers' own boards, fetched today",
          'full_text':True,
          'note':'Requirement records extracted from the posting read in full. A posting with no record here cannot be ranked.',
          'postings':recs},open(os.path.join(OUT,f'req-{cc}.json'),'w'),ensure_ascii=False,indent=1)
    for cc,recs in made.items():
        feed={key_of(r) for r in json.load(open(os.path.join(ROOT,'countries',cc+'.json')))['jobs']}
        keys={r['key'] for r in recs}
        print(cc,'matched',len(feed&keys),'feed',len(feed),'records',len(keys))

if __name__=='__main__': main()
