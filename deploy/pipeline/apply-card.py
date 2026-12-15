import json, os, sys, shutil, collections
rows_path, work, dry = sys.argv[1], sys.argv[2], sys.argv[3]
trees = os.environ.get('TREES', '/downloads/pub /downloads/root-tree').split()
KEEP = ['src','caption','alt','credit','section','source_page','_source_page_url','_credit_note','_source_note','_takedown']
problems = []

d = json.load(open(rows_path))
rows = d['rows'] if isinstance(d, dict) and 'rows' in d else ([d] if isinstance(d, dict) else d)
if len(rows) != 1:
    problems.append(f'the rows file carries {len(rows)} rows, this script applies one card at a time')
    print('CARD STOPPED:'); [print('  ' + p) for p in problems]; sys.exit(1)
row = rows[0]
cid = row.get('id')
photos = [{k: p[k] for k in KEEP if k in p} for p in (row.get('photos') or [])]
if not cid: problems.append('the row names no id')
if not photos: problems.append('the row carries no photos')
for p in photos:
    for need in ('src', 'credit', 'alt'):
        if not p.get(need): problems.append(f'{p.get("src","(no src)")}: no {need}')
files = {}
for root, _dirs, names in os.walk(work):
    for nm in names:
        if nm.startswith('.'):
            continue
        files[nm] = os.path.join(root, nm)
for p in photos:
    base = os.path.basename(p['src'])
    if base not in files and p['src'] != f'photos/{cid}.webp':
        problems.append(f'{p["src"]}: not in the zip')
cover = f'photos/{cid}.webp'
if not any(p['src'] == cover for p in photos):
    problems.append(f'the array has no cover at {cover}, so the card would publish on a mark')
if problems:
    print('CARD STOPPED:'); [print('  ' + p) for p in problems]; sys.exit(1)

print(f'card: {cid}, {len(photos)} photos, cover {cover}')
for tree in trees:
    bank_path = os.path.join(tree, 'public/interview/bank.json')
    bank = json.load(open(bank_path))
    hit = [c for c in bank['collections'] if c.get('id') == cid]
    if not hit:
        print(f'CARD STOPPED: {cid} is not in {bank_path}'); sys.exit(1)
    c = hit[0]
    before = len(c.get('photos') or [])
    if dry:
        print(f'  {tree}: would replace {before} photo(s) with {len(photos)}')
        continue
    for nm, full in files.items():
        shutil.copy2(full, os.path.join(tree, 'public/interview/photos', nm))
    c['photos'] = photos
    if any(p['src'] == cover for p in photos):
        c['hero'] = 'photo'
    if row.get('photo_note'):
        c['photo_note'] = row['photo_note']
    open(bank_path, 'w').write(json.dumps(bank, indent=2, ensure_ascii=False) + '\n')
    credits_path = os.path.join(tree, 'public/credits/assets.json')
    credits = json.load(open(credits_path))
    have = {(r.get('collection'), (r.get('what') or '')[:60]) for r in credits}
    added = 0
    for p in photos:
        what = (p.get('caption') or '')[:120]
        if (cid, what[:60]) in have:
            continue
        credits.append({
            'hospital': c['name'], 'collection': cid, 'country': c.get('country'),
            'kind': 'photo', 'page_path': f'/interview/{cid}/',
            'source_url': p.get('source_page') or p.get('_source_page_url') or '',
            'image_url': None, 'source_label': p.get('credit'), 'source_type': 'hospital',
            'what': what, 'licence': p.get('credit'), 'carries_image': True,
            'people': False, 'reason': None, 'checked_at': '2026-12-10',
            'decision': 'Added 10 December 2026.',
        })
        added += 1
    if any(r.get('carries_image') and not r.get('source_url') for r in credits if r.get('collection') == cid):
        print(f'CARD STOPPED: {tree} has a credit row for {cid} with no source page'); sys.exit(1)
    open(credits_path, 'w').write(json.dumps(credits, indent=2, ensure_ascii=False) + '\n')
    print(f'  {tree}: {before} -> {len(photos)} photos, hero photo, {added} credit row(s) added, {len(files)} file(s) copied')
