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
    # A URL carrying a non-ASCII character (Irish and French titles, and any board that keeps the
    # accent in the slug) answers 400 when the bytes go out raw and 200 when they are percent-encoded.
    # Four HSE postings were unreadable for exactly this. Existing escapes are left alone so an
    # already-encoded URL is not encoded twice.
    u=urllib.parse.quote(u,safe=':/?&=#%+~!$,;@()*[]')
    cmd=['curl','-sSL','-m','30','-A',UA]
    if as_json: cmd+=['-H','Accept: application/json']
    # errors='replace': a page served in ISO-8859-1 (CHUV, and any other Francophone board) killed the
    # whole run on a UnicodeDecodeError inside subprocess. One unreadable byte in one advert must not
    # cost a country its build.
    p=subprocess.run(cmd+['-w','\n@@%{http_code}',u],capture_output=True,text=True,errors='replace')
    b=p.stdout or ''
    code=b.rsplit('@@',1)[-1].strip() if '@@' in b else '000'
    return code, b.rsplit('@@',1)[0]

def strip_html(h):
    h=re.sub(r'<(script|style)[^>]*>.*?</\1>',' ',h or '',flags=re.S|re.I)
    h=re.sub(r'<br\s*/?>|</p>|</li>|</div>','\n',h,flags=re.I)
    h=html.unescape(re.sub(r'<[^>]+>',' ',h))
    h=re.sub(r'[ \t\u00a0]+',' ',h)
    return re.sub(r'\n\s*\n+','\n',h).strip()

# A board page that carries the post's facts and a link to the advert, where the advert itself sits
# behind a JavaScript application: the HSE's own pages link out to Rezooomo and iCIMS, both of which
# answer a plain fetch with an empty shell. Reading the board page and calling the advert "read and
# stating no requirement" would put a claim on the file that the file does not support (owner,
# 2026-12-11), so those records say what happened and are not indexed for ranking.
JS_ATS = re.compile(r'https?://(?:[a-z0-9-]+\.)*(?:rezoomo\.com|icims\.com|occupop\.com)/', re.I)
JS_TSRC = 'board summary only: the advert sits behind a JavaScript application form at %s, which a plain fetch cannot read'


def external_advert(text):
    m = re.search(r'External link\s+(https?://\S+)', text or '')
    return m.group(1) if m else None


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
    locs=' '.join((l.get('LocationName') or '') for l in (it.get('workLocation') or []) if isinstance(l,dict))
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

# One vocabulary, two readers (owner, 2026-12-10). The requirement list used to be typed here as
# well as living in src/cv/vocabulary.json, and the two had already drifted: this file had no
# cert_english_test, no reg_qchp_qa, no reg_scfhs_sa, no reg_moh_eg and no cert_dataflow, so a
# pattern added to the shared list never reached the records. The list is read, not copied.
# NG_VOCAB points at another copy when the page checkout is the newer one; the md5 of whichever
# file was read is written into every req file's header, so a page and a record set that disagree
# about the vocabulary say so on the page instead of quietly ranking on different words.
VOCAB_PATH=os.environ.get('NG_VOCAB') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'vocabulary.json')

def load_vocab(path=VOCAB_PATH):
    """Items are requirement items; clusters are specialties. The file already makes that
    distinction and both readers of it keep it, so this generator does too (owner, 2026-12-10).

    The old in-file list mixed the two: it carried clinical areas as items (cl_icu, cl_periop_other)
    while the shared file calls some of them clusters. That is why a record could carry an id the
    page cannot label - src/cv/vocab.ts builds its label table from items only, so an id like
    cl_periop_other printed as its raw name on the page. Items here now come from items, and
    specialties from clusters, which is what the page already expects.
    """
    v=json.load(open(path,encoding='utf8'))
    # A clinical item and its cluster describe the same area in different words, and the file's two
    # halves had drifted: cl_midwifery's item list had no "maternity", cl_theatre's had no
    # "anaesthetic", cl_oncology's had no "cancer", while the clusters did. A record line is drawn
    # from the item, so the item has to carry both halves or the area disappears from the records
    # while still counting as the posting's specialty (owner, 2026-12-10).
    # Only true synonyms are merged. The primary cluster also carries "outpatient" and "clinic",
    # which every hospital page mentions, and periop_other carries orthopaedics, cardiology and
    # dermatology at once; merging those into one item would turn a mention into a requirement
    # (owner, 2026-12-10).
    CLUSTER_OF_ITEM={'cl_icu':'icu','cl_ed':'ed','cl_theatre':'theatre','cl_paeds':'paeds',
                     'cl_midwifery':'maternity','cl_dialysis':'renal','cl_oncology':'oncology',
                     'cl_mental':'mental','cl_community':'community','cl_aged':'aged'}
    clusters={c['id']:c.get('pattern') for c in (v.get('clusters') or [])}
    items=[]
    for it in v.get('items') or []:
        ps=list(it.get('patterns') or [])
        extra=clusters.get(CLUSTER_OF_ITEM.get(it['id'],''))
        if extra and extra not in ps: ps.append(extra)
        if ps: items.append((it['id'],re.compile('(?:'+'|'.join(ps)+')',re.I|re.U)))
    specs=[]
    for c in v.get('clusters') or []:
        if c.get('pattern'): specs.append((c['id'],re.compile(c['pattern'],re.I|re.U)))
    return items,specs

ITEMS,SPEC=load_vocab()
try:
    import hashlib as _hl
    VOCAB_MD5=_hl.md5(open(VOCAB_PATH,'rb').read()).hexdigest()
except Exception:
    VOCAB_MD5=None
# Specialties come from the vocabulary's clusters, not from a second list typed here. The order
# matters: the first cluster a title names wins, and the body is only consulted when the title
# names none (owner, 2026-12-10).
LEVEL_SPEC=re.compile(r'\b(specialist|advanced nurse practitioner|clinical nurse specialist|ANP|CNS)\b|fachkrankenpflege|fachweiterbildung|fachpflegekraft',re.I)
LEVEL_ADV=re.compile(r'\b(senior|sister|charge nurse|manager|lead|director|head of|supervisor)\b|stationsleitung|leitungsaufgaben|schichtleitung|leitende',re.I)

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
# German asks the same question in different words, and carries the same trap: Vivantes prints
# "25 Jahre Vivantes: Menschen, die uns verbinden" in its page menu, and a group writes "uber 50
# Jahren Erfahrung" about itself. A number counts only beside Erfahrung, and a number wrapped in
# organisation or anniversary language does not count - except that "uber N Jahre Berufserfahrung"
# is a real requirement when N is small. So the history rule is an upper bound on the number, not
# a word list that will always be one noun short (owner, 2026-12-10).
Y_DE_AFTER = re.compile(r"(?<![\d.,])(\d{1,2})\s*\+?\s*(?:bis\s+\d{1,2}\s*)?Jahre?n?\s*(?P<tail>[^.;:\n]{0,50})", re.I)
Y_DE_BEFORE = re.compile(r"(?:Berufs)?[Ee]rfahrung\b[^.;:\n]{0,55}?(?:von\s+|mindestens\s+|mind\.\s*|wenigstens\s+)?(\d{1,2})\s*\+?\s*Jahre?n?", re.I)
ORG_DE = re.compile(r'(seit|gegründet|tradition|geschichte|jubiläum|besteht|unternehmen|verbund|'
                    r'pro jahr|jährlich|praktisches|praktischen|feier)', re.I)
ORG_DE_AFTER = re.compile(r'[^.;:\n]{0,40}?\b(tradition|geschichte|jubiläum|feiern|jahre alt)', re.I)
AGE_DE = re.compile(r'^\s*(Jahres|Jahrhundert|jährig)', re.I)
HISTORY_MAX = 15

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
    for m in Y_DE_AFTER.finditer(text):
        if re.search(r'(berufs)?erfahrung', m.group('tail'), re.I): cands.append((m.start(1), int(m.group(1))))
    for m in Y_DE_BEFORE.finditer(text):
        cands.append((m.start(1), int(m.group(1))))
    out = []
    for pos, n in cands:
        if n < 1 or n > 45: continue
        win = text[max(0, pos - 70):pos]
        # "uber N Jahre" is a requirement when N is a tenure a person can hold and a boast when it
        # is a company's age; the number itself tells the two apart better than the words around it.
        if re.search(r'\büber\b', win, re.I) and n > HISTORY_MAX: continue
        if ORG.search(win) or PRE_ORG.search(win) or ORG_DE.search(win): continue
        after = text[pos + len(str(n)):pos + len(str(n)) + 55]
        if ORG_DE_AFTER.search(after): continue
        if AGE.search(text[pos + len(str(n)):pos + len(str(n)) + 14]): continue
        if AGE_DE.search(after): continue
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
            # A clinical area comes from the advert's own title (owner, 2026-12-11). The body may
            # confirm an area the title already names; it may never create one. Measured on the
            # served sets: a bare 'its' in the ICU pattern tagged every advert that used the
            # pronoun, 'child' in the paediatric pattern tagged "Childcare services", and the
            # directorate name "Nursing and Midwifery" in a health service's navigation tagged 260
            # of 475 Australian adverts as midwifery posts. A body mention is not the post; the
            # title is.
            if rx.search(r['title']): items.append(k)
        else: items.append(k)
    # The title decides first (owner, 2026-12-10). A hospital page lists its departments, so a
    # body-first match made "Pflegefachkraft Geburtshilfe und Gynakologie" read as theatre because
    # Anasthesie appears somewhere further down. The post is what its title says it is; the body
    # only decides when the title names no area at all.
    # The same rule for the specialty: the title names the post, the body does not. The body
    # fallback used to run whenever the title named no area, which is how "Enrolled Nurse -
    # Medical Surgical" became a paediatric post because the page footer offered childcare.
    spec='general'
    for k,rx in SPEC:
        if rx.search(r['title']): spec=k; break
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
    js_unread = [r for r in recs if str(r.get('text_source', '')).startswith('board summary only')]
    body_read = [r for r in read if r.get('cv_indexable', True) and r not in stale and r not in js_unread]
    full = n > 0 and not title_only and not stale and len(with_items) == n
    if n == 0:
        note = ('No postings are recorded for this country, so there is nothing to rank against. '
                'The file exists because the country is covered; its emptiness is the feed\'s, not this file\'s.')
    elif full:
        note = ('Requirement records for %d postings, each read from its own advert text, each carrying the '
                'requirement items that advert states. A posting with no record here cannot be ranked.' % n)
    else:
        bits = ['%d %s recorded for this country.' % (n, 'posting' if n == 1 else 'postings')]
        # Counted against the records read in this build, not against every record in the file: a
        # carried-over record with items would otherwise make the sentence say 18 of 15 (owner,
        # 2026-12-10).
        items_now = [r for r in body_read if r.get('items')]
        if body_read and items_now:
            bits.append('%d %s read from %s own advert text and %d of those %s requirement items.'
                        % (len(body_read), 'was' if len(body_read) == 1 else 'were',
                           'its' if len(body_read) == 1 else 'their',
                           len(items_now), 'carries' if len(items_now) == 1 else 'carry'))
        # No separate sentence when the read produced no items: the clause below already says it.
        no_items_now = [r for r in body_read if not r.get('items')]
        if no_items_now:
            bits.append('%d %s read and the advert stated no requirement we could assign, so %s carry no items.'
                        % (len(no_items_now), 'was' if len(no_items_now) == 1 else 'were',
                           'it does' if len(no_items_now) == 1 else 'they'))
        if js_unread:
            hosts = sorted({str(r.get('advert_url', '')).split('/')[2] for r in js_unread if r.get('advert_url')})
            js_items = [r for r in js_unread if r.get('items')]
            bits.append('%d %s read on the board\'s own page, which carries the post\'s grade, category and location and links the advert itself to a JavaScript application form%s that was not read. %s'
                        % (len(js_unread), 'was' if len(js_unread) == 1 else 'were',
                           (' at ' + ', '.join(hosts)) if hosts else '',
                           ('%d of those records carry items that page alone supports, so their items are thin '
                            'and they are not indexed for ranking.' % len(js_items)) if js_items else
                           'None of them carries an item, and they are not indexed for ranking.'))
        if stale:
            bits.append('%d of them were read in an earlier build and not re-read in this one: their pages did not answer, so their records stand as last read.' % len(stale))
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
    if js_unread:
        source += ('; %d of %d are the board\'s summary page, the advert itself being behind a JavaScript '
                   'application form' % (len(js_unread), n))
    if stale:
        source += '; %d of %d read earlier and not re-read in this build' % (len(stale), n)
    # A small set must say it is small (owner, 2026-12-11). Four postings from one employer's own
    # board are four adverts, not a national standard, and the file is the only place that can say
    # so before a reader treats a line as the country's requirement.
    if n and n < MIN_SAMPLE:
        note += (' %d %s a small sample: this file describes %s, not a national standard, and it states no '
                 'frequency for any requirement.' % (n, 'posting is' if n == 1 else 'postings are',
                                                    'that advert' if n == 1 else 'those adverts'))
    h = {'source': source, 'full_text': full, 'note': note,
         'postings_with_items': len(with_items), 'title_only': len(title_only),
         # The vocabulary this file was built with, so a page whose own vocabulary differs can
         # refuse rather than rank a CV on words the records never used (owner, 2026-12-10).
         'vocabulary_md5': VOCAB_MD5}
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



def write_sets(dirs):
    """cv/sets.json is the list the page reads to decide which countries have a requirement set.

    It was written by hand, so it could describe a directory that had moved on: a country could
    have a file and no entry, or an entry and no file. Written here from the files in the tree, it
    cannot disagree with them.
    """
    for d in dirs:
        sets = []
        for f in sorted(glob.glob(os.path.join(d, 'req-*.json'))):
            try:
                doc = json.load(open(f))
            except Exception:
                continue
            recs = doc.get('postings') or []
            sets.append({'code': doc.get('country') or os.path.basename(f)[4:6],
                         'file': os.path.basename(f),
                         'full_text': bool(doc.get('full_text')),
                         'records_with_items': sum(1 for r in recs if r.get('items'))})
        out = {'built_at': datetime.datetime.utcnow().isoformat() + 'Z',
               'note': ('Countries with a requirement set in cv/. A country not listed here has postings and '
                        'no set, and the page says so without asking for a file.'),
               'sets': sets}
        json.dump(out, open(os.path.join(d, 'sets.json'), 'w'), ensure_ascii=False, indent=1)
        print('sets.json written for', len(sets), 'countries')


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
                    ext=external_advert(text)
                    if ext and JS_ATS.match(ext):
                        tsrc=JS_TSRC % ext.split('/')[2]
                        rec['advert_url']=ext
                    rec['text_source']=tsrc; rec['cv_indexable']=not (tsrc.startswith('title-only') or tsrc.startswith('board summary only'))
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
            ext=external_advert(text)
            if ext and JS_ATS.match(ext):
                tsrc=JS_TSRC % ext.split('/')[2]
            rec=record_for(r,text); rec['text_source']=tsrc
            if ext and JS_ATS.match(ext):
                rec['advert_url']=ext
            rec['cv_indexable']=not (tsrc.startswith('title-only') or tsrc.startswith('board summary only'))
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
        # A posting still in the feed whose page did not answer this time keeps the record it
        # already had (owner, 2026-12-10). Rebuilding from nothing turned a fetch that failed into
        # a record that vanished: Saudi Arabia went from 27 records to 15 because thirteen pages
        # did not answer, while all thirteen postings were still listed. A record is deleted when
        # its posting leaves the feed, not when a page is slow.
        prev={}
        pf=os.path.join(OUT,f'req-{cc}.json')
        if os.path.exists(pf):
            try:
                for r0 in (json.load(open(pf)).get('postings') or []):
                    prev[r0.get('posting_id') or r0.get('id')]=r0
            except Exception: prev={}
        carried=[]
        miss_now=[]
        row_by_id={r['id']:r for r in rows}
        for pid in miss:
            r0=prev.get(pid)
            if r0:
                r0=dict(r0)
                r0['not_reread']=datetime.datetime.utcnow().date().isoformat()
                r0.setdefault('key',key_of(row_by_id[pid]) if pid in row_by_id else '')
                # The header counts what the file shows, so a record carried over must say it was
                # not read in this build. Anything else makes the file claim a reading it did not do.
                r0['text_source']='carried forward, not re-read in this build (was: %s)' % (r0.get('text_source') or 'unstated')
                recs.append(r0); carried.append(pid)
            else:
                miss_now.append(pid)
        miss=miss_now
        if carried:
            print(cc,'carried forward',len(carried),'record(s) whose page did not answer:',carried[:4],file=sys.stderr)
        # The gate that would have caught cl_periop_other on a card (owner, 2026-12-10): an item id
        # that is not in the vocabulary's items[] cannot be labelled by the page, so it is printed
        # as its raw name. A record may only carry ids the vocabulary can name.
        _known={k for k,_ in ITEMS}
        _unknown={i for r0 in recs for i in (r0.get('items') or [])}-_known
        if _unknown:
            raise SystemExit('%s: record carries item id(s) the vocabulary cannot label: %s' % (cc, sorted(_unknown)))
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
    if os.environ.get('NG_WRITE_SETS') == '1':
        write_sets(dirs)
    # profile.json is NOT written here (owner, 2026-12-10). It is the page's file, built by
    # scripts/cv/build-profile.mjs from these records, and two writers meant two shapes: this one
    # wrote entries without years or specialties and the page's checker stopped the build over it.
    # One file, one writer.
