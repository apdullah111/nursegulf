#!/usr/bin/env python3
"""Build the verdict table at the top of SOURCES.md: one row per source, what its terms say and
the date they were read. Unread sources stay in the table with the reason, so the page cannot
overstate how much of the feed is settled."""
import json,glob,re,sys
PASS,FAIL,UNREAD,NOTERMS='passed','failed','unread','noterms'
V={
 'Michigan Medicine':('US',NOTERMS,'No terms page exists: the careers host publishes a non-discrimination statement, accessibility and security statements and the Regents copyright line, with no terms of use or privacy link; the university root publishes a privacy notice and no terms of use.','2026-12-09'),
 'Saudi Hospital':('JO',NOTERMS,'No terms page exists: the footer carries the Khalda address and a copyright line naming Almenthar Medical Investment Co., with no terms, privacy, legal or disclaimer link anywhere. Al Saudi Hospital, Amman.','2026-12-09'),
 'JHAH':('SA',PASS,'Read in full: the terms grant a licence to access the site and reserve rights not granted, which is ownership language and not a prohibition. Nothing there prohibits automated access, reproduction of the content, or public or commercial use.','2026-12-09'),
 'CHS':('US',PASS,'Read in full: a copyright assertion, and no clause forbidding copying or republishing.','2026-12-09'),
 'Mayo Clinic':('US',PASS,'One clause on sales ("prohibit sales to dealers or resellers"); nothing on copying or republishing.','2026-12-09'),
 'Sheikh Shakhbout Medical City':('AE',NOTERMS,'No terms or usage page exists; the site publishes a privacy policy only, so there is no prohibition to fail.','2026-12-09'),
 'NMC Healthcare':('AE',PASS,'Read in full: a bare copyright notice ("All Rights Reserved"), no prohibition found.','2026-12-09'),
 'Aster DM Healthcare':('AE/QA/OM',PASS,'Read in full: "All rights reserved" and no clause prohibiting copying or republishing.','2026-12-09'),
 'Fakeeh Care':('SA',PASS,'Read in full: "All Rights Reserved" and no clause prohibiting copying or republishing.','2026-12-09'),
 'Taiba':('KW',PASS,'Read in full: "All rights reserved" and no clause prohibiting copying or republishing.','2026-12-09'),
 'KFSHRC':('SA',PASS,'Read in full: no prohibition on copying or republishing.','before 2026-12-09'),
 'Asklepios':('DE',PASS,'Read in full: the careers Impressum is a bare legal notice, no prohibition found.','2026-12-09'),
 'Vivantes Berlin':('DE',PASS,'Read in full: the Impressum is a bare legal notice, no prohibition found.','2026-12-09'),
 'DRK Kliniken Berlin':('DE',PASS,'Read in full: the Impressum is a bare legal notice, no prohibition found.','2026-12-09'),
 'Charite Berlin':('DE',PASS,'Read in full: the Impressum carries a bare copyright notice, no prohibition found.','2026-12-09'),
 'Uniklinik Koeln':('DE',PASS,'Read in full in the browser: nothing restricts the material; both copying clauses bind the subscribing employer, not a reader.','2026-12-09'),
 'Ramsay Health Care (SmartRecruiters)':('AU',PASS,'Terms read: the clauses on content concern material users submit, with no prohibition on listing postings.','before 2026-12-09'),
 'careers.pageuppeople.com/532 (SA Health)':('AU',PASS,'Read in full: the conditions page publishes content under CC BY 4.0, which permits reuse with attribution, and every row links back to the posting.','2026-12-09'),
 'Queensland Health (SmartJobs)':('AU',PASS,'The board has no agreement of its own; the Queensland Government copyright page licenses the material under CC BY 4.0, a licence to copy with attribution. A row link opens the board search page with the advert listed rather than a standalone advert page.','2026-12-09'),
 'search.jobs.wa.gov.au (WA Government Jobs)':('AU',NOTERMS,'No usage agreement published: the board carries a privacy-disclosure statement only. The wa.gov.au terms cover that website, not this board. robots.txt crawl-delay honoured (5 s).','2026-12-09'),
 'careers.healthscope.com.au':('AU',NOTERMS,'No usage agreement published: the careers site carries a copyright line only.','2026-12-09'),
 'careers.monashhealth.org':('AU',PASS,'Hospital terms read in full in the browser: no prohibition on automated access, reproduction, or public or commercial use. The career site is served on a third-party platform (SAP SuccessFactors), publishes no platform agreement of its own, and its footer points readers to the hospital terms.','2026-12-09'),
 'careers.easternhealth.org.au':('AU',NOTERMS,'No usage agreement published: the careers site carries a copyright line only.','2026-12-09'),
 'careers.alfredhealth.org.au':('AU',PASS,'Hospital terms read in full in the browser: no prohibition found. The platform serving the adverts was never identified, so no claim is made about it beyond the hospital terms the site points readers to.','2026-12-09'),
 'careers.wh.org.au':('AU',PASS,'Hospital terms read in full in the browser: no prohibition on automated access, reproduction, or public or commercial use. The career site is served on a third-party platform (SAP SuccessFactors), publishes no platform agreement of its own, and its footer points readers to the hospital terms.','2026-12-09'),
 'careers.rch.org.au':('AU',NOTERMS,'No usage agreement published: the careers site carries a copyright line only.','2026-12-09'),
 'careers.petermac.org':('AU',PASS,'Hospital terms read in full in the browser: no prohibition found. The career site is served on a third-party platform (SAP SuccessFactors) and publishes no platform agreement; its footer points to the hospital terms, which answer 403 to a plain fetch and were therefore read in a browser.','2026-12-09'),
 'Te Whatu Ora':('NZ',PASS,'Health New Zealand licenses the material under CC BY 4.0, images excluded: a licence to copy with attribution. A posting page opens without an account, checked 9 Dec 2026.','2026-12-09'),
 'HSE':('IE',PASS,'Read in full: the career hub terms and the site disclaimer carry a copyright attribution line and no clause restricting copying, republication or automated access.','2026-12-09'),
 'inPA':('IT',NOTERMS,'No usage agreement for readers is published on the portal; it carries a privacy policy, and the ministerial decree on the portal governs how public bodies use it.','2026-12-09'),

 'American Hospital Dubai':('AE',UNREAD,'Home page answers 403; with the browser line.',''),
 'LAU MC':('LB',NOTERMS,'No terms page exists: the current job listings page loads with the listings on it, and its footer carries a bare copyright line ("All copyrights reserved, LAU Medical Center 2026") with no terms, privacy or legal link anywhere on the page. The bare host blocks a plain fetch; the www host serves the page, so the earlier "does not answer" was a block, not a dead domain.','2026-12-09'),
 'Bahrain Specialist Hospital':('BH',NOTERMS,'No terms page exists: the careers page loads with its listings on it, and its footer is site navigation and phone numbers with no terms, privacy or legal link. The bare host resolves and answers; the www variant is the one the search index lists, so the earlier "does not answer" was a block, not a dead domain.','2026-12-09'),
 'Spire Healthcare':('GB',NOTERMS,'No terms page exists. Checked in five places on 9 Dec 2026: the careers page footer, the home page footer, /legal, /legal/terms-and-conditions and sitemap.xml. The only legal pages are patient treatment terms and a privacy policy, neither of which says what a visitor may do with the site. The board is the group\'s own Oracle Cloud Recruiting tenant (site CX_4001); the postings and the careers site are Spire\'s.','2026-12-09'),
 'HCA UK':('GB',NOTERMS,'No terms page exists. Checked in five places on 9 Dec 2026: the careers page footer, the home page footer, /terms (a 404), the /legal index and sitemap.xml. The /legal index carries a privacy policy and a modern slavery statement only, so no page states what a visitor may do with the site. The board is the group\'s own Workday tenant (hcahealthcare/hcacareers).','2026-12-09'),
 'Ramsay Health Care UK':('GB',NOTERMS,'No terms page exists. Checked in five places on 9 Dec 2026: the careers page footer, the home page footer, /legal-and-regulatory, /website-terms-and-conditions and sitemap.xml. The website terms page serves the patient treatment terms; nothing on the site restricts a reader from listing the postings. The board is the group\'s own Workday tenant (Ramsay_Careers).','2026-12-09'),
 'AMH':('BH',NOTERMS,'No usage agreement published: the site carries a privacy policy and no terms page.','2026-12-09'),
 'Ibn Al-Nafees':('BH',NOTERMS,'No usage agreement published: no terms page exists on the site.','2026-12-09'),
 'Wuzzuf':('EG',UNREAD,'Home page answers 403; with the browser line.',''),
 'Forasna':('EG',NOTERMS,'No usage agreement published: the site carries a privacy policy and a copyright line, and no terms page. The copyright line is ownership language, not a prohibition.','2026-12-09'),
 'Badr Al Samaa Hospitals':('OM',UNREAD,'Home page answers 403; with the browser line.',''),
}
def main():
    counts={}
    for f in glob.glob('countries/*.json'):
        d=json.load(open(f))
        for r in d['jobs']:
            counts.setdefault(r['source'],{}); counts[r['source']][r['country']]=counts[r['source']].get(r['country'],0)+1
    missing=[s for s in counts if s not in V]
    if missing: print('MISSING verdict for:',missing,file=sys.stderr)
    order={PASS:0,NOTERMS:1,UNREAD:2,FAIL:3}
    rows=sorted(counts.items(),key=lambda kv:(order[V.get(kv[0],('',UNREAD,'',''))[1]],-sum(kv[1].values()),kv[0]))
    lines=['| Source | Country | Rows | Verdict | What the terms say | Date read |','|---|---|---|---|---|---|']
    label={PASS:'**read, permissive**',NOTERMS:'**no terms page**',UNREAD:'*unread*',FAIL:'**read, prohibitive**'}
    for s,cc in rows:
        country,verdict,note,date=V.get(s,('',UNREAD,'Not read.',''))
        lines.append(f'| {s} | {country} | {sum(cc.values())} | {label[verdict]} | {note} | {date or "not read"} |')
    tot=sum(sum(cc.values()) for _,cc in counts.items())
    up=sum(sum(cc.values()) for s,cc in counts.items() if V.get(s,('',UNREAD,'',''))[1]==UNREAD)
    pp=sum(sum(cc.values()) for s,cc in counts.items() if V.get(s,('',UNREAD,'',''))[1] in (PASS,NOTERMS))
    head=[f'Of {tot} rows, {pp} rest on a source that has been read (its terms permit, or it publishes none), and {up} sit on sources whose',
          'terms have not been read yet. Those are named below with the reason. A source whose terms fail the',
          'test is not in the feed at all; the failures are listed under "Boards left out, and why".','']
    block='## Verdicts, one per source\n\n'+'\n'.join(head+lines)+'\n'
    src=open('SOURCES.md').read()
    src=re.sub(r'## Verdicts, one per source.*?\n(?=## )','',src,flags=re.S)
    src=src.replace('## Boards in the feed',block+'\n## Boards in the feed',1)
    open('SOURCES.md','w').write(src)
    print(f'table written: {len(rows)} sources, {tot} rows, {pp} on read terms, {up} unread')
if __name__=='__main__': main()
