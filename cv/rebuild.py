#!/usr/bin/env python3
"""Rebuild CV requirement records for the countries whose advert text we can read.

Key: country|norm(employer)|norm(title)|norm(city), so a refresh does not orphan a record when a
posting URL changes. Advert text is stored beside the record so a rebuild needs no re-crawl.
An item is assigned only where the advert says it.
"""
import json,re,os,sys,glob,subprocess,unicodedata,html,urllib.parse,datetime,time,collections

ROOT=os.environ.get('NG_JOBS','/tmp/ng/repo/jobs')
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/ng/repo/cv'
TEXT=os.environ.get('NG_CVTEXT','/downloads/nursegulf/cvtext')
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

# A required tenure exists only where the advert binds a number to experience language. UK adverts
# are full of "a global hospital group with over 50 years' experience" and "founded over 50 years
# ago", and the old first-match-anywhere rule read every one of those as a required tenure: 96 of
# the 159 GB records asked for 16, 18, 40, 50 or 60 years, and the same value drives the badge the
# page prints and the order it sorts in. So the number must sit next to experience language, and a
# number attached to the organisation, its history, its estate or its founding is not a requirement.
# No binding, no value: a card that says nothing about experience is honest, "Asks 50y" is not.
YEARW = r'(?:years?|yrs?)'
Y_AFTER = re.compile(r"(?<![\d.,])(\d{1,2})\s*\+?\s*" + YEARW + r"(?:['\u2019]s?)?\s*(?P<tail>[^.;:\n]{0,60})", re.I)
TAIL_OK = re.compile(r'\b(experience|post[\s-]?(?:registration|qualification|qualifying|graduat|grad))', re.I)
Y_BEFORE = re.compile(r'experience\b[^.;:\n]{0,60}?(?:of\s+)?'
                      r'(?:at\s+least\s+|a\s+minimum\s+of\s+|minimum\s+of\s+|minimum\s+|no\s+less\s+than\s+)?'
                      r'(\d{1,2})\s*\+?\s*' + YEARW, re.I)
Y_MIN = re.compile(r'(?:at\s+least|a\s+minimum\s+of|minimum\s+of|minimum|no\s+less\s+than)\s+'
                   r'(\d{1,2})\s*\+?\s*' + YEARW, re.I)
ORG = re.compile(r'(founded|established|since|anniversary|celebrat|heritage|history|estate|'
                 r'group|provider|operating in|part of|about us|ago\b|aged|years of (?:caring|providing|'
                 r'delivering|service|expertise|innovation|experience in))', re.I)
PRE_ORG = re.compile(r'(?:over|more than|almost|nearly|last|past|some)\s+$', re.I)
# an age is not a tenure: "Security Guard (21-40yr old, 2yr Experience)" is a listing of roles
AGE = re.compile(r'^\s*(?:years?|yrs?)?[-\s]*(?:old\b|of age)', re.I)

def years_for(text):
    cands = []
    for m in Y_AFTER.finditer(text):
        if TAIL_OK.search(m.group('tail')): cands.append((m.start(1), int(m.group(1))))
    for rx in (Y_BEFORE, Y_MIN):
        for m in rx.finditer(text):
            cands.append((m.start(1), int(m.group(1))))
    out = []
    for pos, n in cands:
        if n < 1 or n > 45: continue
        win = text[max(0, pos - 70):pos]
        if ORG.search(win) or PRE_ORG.search(win): continue
        if AGE.search(text[pos + len(str(n)):pos + len(str(n)) + 14]): continue
        out.append((pos, n))
    if not out: return None
    out.sort()
    return out[0][1]

def record_for(r,text):
    # A clinical area counts when the advert's own title names it, or when the body returns to it
    # more than once. One mention in a hospital's boilerplate is not a requirement of the post.
    items=[]
    for k,rx in ITEMS:
        if not rx.search(text): continue
        if k.startswith('cl_'):
            if rx.search(r['title']) or len(rx.findall(text))>=2: items.append(k)
        else: items.append(k)
    spec='general'
    for k,rx in SPEC:
        if rx.search(r['title']+' '+text): spec=k; break
    level='specialist' if LEVEL_SPEC.search(r['title']) else ('advanced' if LEVEL_ADV.search(r['title']) else 'entry')
    return {'key':key_of(r),'posting_id':r['id'],'id':r['id'],'title':r['title'],'employer':r['employer'],'city':r.get('city') or '',
            'url':r['url'],'posted':r.get('posted'),'spec':spec,'level':level,
            'years':years_for(text),'items':items,'chars':len(text),
            'text_source':'advert body','cv_indexable':True}

def prune(dirs):
    """A record with no posting behind it is a trap: a page prints it as a requirement table for a
    country whose postings cannot reach it. So the rule is not a one-off cleanup: on every run, a
    record survives only if its posting is in the feed today. A file left with nothing is removed."""
    for out in dirs:
        for f in sorted(glob.glob(os.path.join(out,'req-*.json'))):
            d=json.load(open(f)); cc=d.get('country')
            cf=os.path.join(ROOT,'countries',str(cc)+'.json')
            feedids={j['id'] for j in json.load(open(cf))['jobs']} if os.path.exists(cf) else set()
            before=len(d['postings'])
            keep=[p for p in d['postings'] if p.get('posting_id',p.get('id')) in feedids]
            if not keep:
                os.remove(f); print('prune',cc,before,'-> file removed, no posting behind any record')
            elif len(keep)<before:
                d['postings']=keep; d['pruned_at']=datetime.datetime.utcnow().isoformat()+'Z'
                json.dump(d,open(f,'w'),ensure_ascii=False,indent=1)
                print('prune',cc,before,'->',len(keep))
            else:
                print('prune',cc,before,'-> unchanged')

MIN_SAMPLE=15

def header_for(recs, cc=None):
    """The file's own account of itself, computed from its records (owner, 2026-12-10).

    A header written by hand said "extracted from the posting read in full" over files whose
    postings were title-only, and over files where the advert was read but stated no requirement
    we could assign. Both are the same fault: a claim about work the file does not show. So the
    sentence is built from the records, and the strongest sentence is unreachable unless every
    record actually carries the advert text and at least one requirement item.
    """
    n = len(recs)
    title_only = [r for r in recs if str(r.get('text_source', '')).startswith('title-only')]
    read = [r for r in recs if r not in title_only]
    with_items = [r for r in recs if r.get('items')]
    read_no_items = [r for r in read if not r.get('items')]
    stale = [r for r in recs if 'not re-read' in str(r.get('text_source', ''))]
    body_read = [r for r in read if r.get('cv_indexable', True)]
    full = n > 0 and not title_only and len(with_items) == n
    if n == 0:
        note = ('No postings are recorded for this country, so there is nothing to rank against. '
                'The file exists because the country is covered; its emptiness is the feed\'s, not this file\'s.')
    elif full:
        note = ('Requirement records for %d postings, each read from its own advert text, each carrying the '
                'requirement items that advert states. A posting with no record here cannot be ranked.' % n)
    else:
        bits = ['%d %s recorded for this country.' % (n, 'posting' if n == 1 else 'postings')]
        if body_read and with_items:
            bits.append('%d %s read from %s own advert text and %d of those %s requirement items.'
                        % (len(body_read), 'was' if len(body_read) == 1 else 'were',
                           'its' if len(body_read) == 1 else 'their',
                           len(with_items), 'carries' if len(with_items) == 1 else 'carry'))
        # No separate sentence when the read produced no items: the clause below already says it.
        if read_no_items:
            bits.append('%d %s read and the advert stated no requirement we could assign, so %s carry no items.'
                        % (len(read_no_items), 'was' if len(read_no_items) == 1 else 'were',
                           'it does' if len(read_no_items) == 1 else 'they'))
        if title_only:
            bits.append('%d %s title-only: the employer publishes no advert body, so no items are assigned and '
                        '%s not indexed for ranking. The titles come from the employer\'s own requisition list.'
                        % (len(title_only), 'is' if len(title_only) == 1 else 'are',
                           'it is' if len(title_only) == 1 else 'they are'))
        bits.append('A posting with no record here cannot be ranked.')
        note = ' '.join(bits)
    sources = sorted({str(r.get('text_source', '')).split(' (')[0] for r in recs if r.get('text_source')})
    if title_only and len(title_only) == n:
        source = "the employer's own requisition list; no advert body is published for these postings"
    else:
        source = "advert pages on the employers' own boards"
    if stale:
        source += '; %d of %d read earlier and not re-read in this build' % (len(stale), n)
    h = {'source': source, 'full_text': full, 'note': note,
         'postings_with_items': len(with_items), 'title_only': len(title_only)}
    # The guard: the strong sentence may only sit on a file where every record supports it.
    if 'read from its own advert text, each carrying' in note and not full:
        raise SystemExit('header_for: strong sentence on a file that does not support it')
    return h

def refresh_headers(dirs):
    """Rewrite every req-*.json header from its own records, without touching the records."""
    changed = []
    for d in dirs:
        for f in sorted(glob.glob(os.path.join(d, 'req-*.json'))):
            doc = json.load(open(f))
            recs = doc.get('postings') or []
            h = header_for(recs, doc.get('country'))
            before = {k: doc.get(k) for k in ('source', 'full_text', 'note')}
            doc.update(h)
            json.dump(doc, open(f, 'w'), ensure_ascii=False, indent=1)
            if before != {k: doc.get(k) for k in ('source', 'full_text', 'note')}:
                changed.append((f, before.get('full_text'), doc['full_text']))
    return changed

def write_profile(dirs):
    """profile.json is the frequency table the CV page quotes: how many postings in a country ask
    for each requirement. It is derived from the same records, so it is rebuilt with them, and a
    country with fewer than MIN_SAMPLE readable records is left out rather than quoted from noise."""
    for out in dirs:
        countries={}
        for f in sorted(glob.glob(os.path.join(out,'req-*.json'))):
            d=json.load(open(f)); cc=d.get('country')
            recs=[p for p in d['postings'] if p.get('cv_indexable',True)]
            if len(recs)<MIN_SAMPLE: continue
            cf=os.path.join(ROOT,'countries',str(cc)+'.json')
            total=len(json.load(open(cf))['jobs']) if os.path.exists(cf) else len(recs)
            countries[cc]={'total':total,'described':len(recs),'source':d.get('source'),
                           'items':dict(collections.Counter(i for p in recs for i in p['items']))}
        json.dump({'built_at':datetime.datetime.utcnow().isoformat()+'Z','vocabulary_version':1,
                   'min_sample':MIN_SAMPLE,'countries':countries},
                  open(os.path.join(out,'profile.json'),'w'),ensure_ascii=False,indent=1)
        print('profile',out.split('/')[-1],{k:(v['total'],v['described']) for k,v in countries.items()})

def main():
    made={}
    for cc in [c.strip() for c in os.environ.get('NG_CVCOUNTRIES','GB,OM').split(',') if c.strip()]:
        rows=json.load(open(os.path.join(ROOT,'countries',cc+'.json')))['jobs']
        recs=[];miss=[]
        for r in rows:
            u=r['url']
            d0=os.path.join(TEXT,cc)
            slug0=re.sub(r'[^a-z0-9]+','-',key_of(r).lower())[:110]
            cached=os.path.join(d0,slug0+'.txt')
            if os.path.exists(cached):
                text=open(cached).read()
                if text:
                    rec=record_for(r,text)
                    srcf=cached[:-4]+'.src'
                    tsrc=open(srcf).read().strip() if os.path.exists(srcf) else 'advert body'
                    rec['text_source']=tsrc; rec['cv_indexable']=not tsrc.startswith('title-only')
                    recs.append(rec)
                else: miss.append(r['id'])
                continue
            text=None; tsrc='advert body'
            if 'oraclecloud.com' in u: res=oracle_text(u)
            elif 'myworkdayjobs.com' in u or 'myworkdaysite.com' in u: res=workday_text(u)
            else:
                # Gulf employer sites serve the advert as a plain page. Read it rather than leaving
                # the posting unread: the same years rule then applies to text we actually fetched.
                res=None
                code,b=get(u)
                if code=='200':
                    t=strip_html(b)
                    if len(t)>400: res=(t,'')
            if res:
                body,meta=res
                text=body or meta
                if not body and meta: tsrc='title-only (Aster publishes no advert body: no description, responsibilities, qualifications or skills on the requisition)'
            if not text: miss.append(r['id']); continue
            rec=record_for(r,text); rec['text_source']=tsrc
            rec['cv_indexable']=not tsrc.startswith('title-only')
            d=os.path.join(TEXT,cc); os.makedirs(d,exist_ok=True)
            sl=re.sub(r'[^a-z0-9]+','-',rec['key'].lower())[:110]
            open(os.path.join(d,sl+'.txt'),'w').write(text)
            open(os.path.join(d,sl+'.src'),'w').write(tsrc)
            recs.append(rec); time.sleep(0.1)
        # Two postings can share a key (same employer, title and city). The key stays exactly as
        # it is so anything joining on it keeps working; posting_id is what tells them apart.
        base=collections.Counter(r['key'] for r in recs)
        for rec in recs:
            if base[rec['key']]>1:
                rec['also']=[{'id':o['id'],'url':o['url'],'posted':o['posted']} for o in recs if o is not rec and o['key']==rec['key']]
        made[cc]=recs
        print(cc,'feed',len(rows),'records',len(recs),'no_text',len(miss),miss[:5])
        os.makedirs(OUT,exist_ok=True)
        head=header_for(recs,cc)
        json.dump({'built_at':datetime.datetime.utcnow().isoformat()+'Z','country':cc,
          **head,
          'postings':recs},open(os.path.join(OUT,f'req-{cc}.json'),'w'),ensure_ascii=False,indent=1)
    for cc,recs in made.items():
        feed=[r for r in json.load(open(os.path.join(ROOT,'countries',cc+'.json')))['jobs']]
        fid={r['id'] for r in feed}; rid={r['id'] for r in recs}
        shared=sum(1 for r in recs if r.get('also'))
        print(cc,'feed',len(feed),'records',len(recs),'matched',len(fid&rid),
              'shared_key_records',shared,'distinct_keys',len({r['key'] for r in recs}),
              'indexable',sum(1 for r in recs if r.get('cv_indexable')))

if __name__=='__main__':
    main()
    dirs=sys.argv[1:] or [OUT]
    prune(dirs)
    write_profile(dirs)
