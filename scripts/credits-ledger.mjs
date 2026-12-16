/**
 * The credits ledger, computed rather than believed.
 *
 * public/credits/assets.json is the roster's record of every image decision it has taken for the
 * interview pages: the photograph it used, the ones it rejected, the logos, the interiors. Each row
 * used to carry a stored boolean, `carries_image`, and 457 of 498 rows said true - including all 20
 * rows of kind `rejected` and rows whose own `what` field says "not used". A stored belief cannot be
 * checked, so the credits page was asserting images against cards that do not show them.
 *
 * This module computes the answer instead. A row carries an image only when all of these hold:
 *   1. its kind is inside the closed set below (anything else is a fault, not a row),
 *   2. its kind is not `rejected` - a rejected decision can never carry, by definition,
 *   3. it names the image it is about (image_url), because a row that names nothing claims nothing,
 *   4. the card in interview/bank.json for its collection actually holds a file of that kind, and
 *      that file is on disk,
 *   5. that file is the one this row is about: the row's image basename appears in the card's own
 *      credit for a photograph, or in the logo path for a logo.
 *
 * Rule 5 is the honest one and it is narrow on purpose. The card's `credit` prose is the only place
 * the roster records which original an on-disk file came from, so matching it is the only join that
 * cannot credit an image the card does not show. Where a row's image is not found in its own card,
 * the row is a decision record, not a credit, and the page does not print it.
 *
 * Folds: `photograph` becomes `photo` (the two names meant the same thing and split the counts), and
 * `logo_alt` becomes `logo` with variant 'alt' (an alternate lockup of the same logo).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CLOSED_KINDS = ['photo', 'logo', 'interior', 'rejected'];

/** The closed set, applied. Returns {kind, variant} or throws with the offending value. */
export function foldKind(row) {
  const k = String((row && row.kind) || '').trim().toLowerCase();
  if (k === 'photograph') return { kind: 'photo', variant: row.variant || null };
  if (k === 'logo_alt') return { kind: 'logo', variant: 'alt' };
  if (CLOSED_KINDS.includes(k)) return { kind: k, variant: row.variant || null };
  return { kind: k, variant: row.variant || null, unknown: true };
}

const basename = (url) => {
  if (typeof url !== 'string' || !url) return '';
  return url.split('?')[0].split('#')[0].split('/').filter(Boolean).pop() || '';
};

const onDisk = (publicDir, rel) =>
  typeof rel === 'string' && rel.trim() !== '' && fs.existsSync(path.join(publicDir, 'interview', rel.replace(/^\//, '')));

/**
 * Compute the ledger.
 *
 * rows: the records in public/credits/assets.json
 * bank: the parsed interview bank ({collections: [...]})
 * publicDir: the site's public directory, so a file's existence is a fact and not a claim
 *
 * Returns {rows, disagreements, counts}. `rows` carries the folded kind, `variant`, `carried`, and
 * `carried_because` (the sentence a reader could check). `disagreements` lists every row where the
 * stored flag and the computed one differ, which is what the build prints.
 */
export function computeLedger(rows, bank, publicDir = 'public') {
  const cards = new Map();
  for (const c of (bank && bank.collections) || []) if (c && c.id) cards.set(c.id, c);
  const out = [];
  const disagreements = [];
  const counts = { rows: 0, carried: 0, by_kind: {}, unnamed: 0, no_card: 0, file_missing: 0, not_the_image: 0, collection_credit: 0 };

  for (const [i, r] of (Array.isArray(rows) ? rows : []).entries()) {
    const folded = foldKind(r);
    const kind = folded.kind;
    const variant = folded.variant;
    const stored = r && r.carries_image === true;
    const imageUrl = r && typeof r.image_url === 'string' ? r.image_url : '';
    const card = cards.get(r && r.collection);
    let carried = false;
    let because = '';

    if (folded.unknown) {
      because = `kind "${kind}" is not in the closed set (${CLOSED_KINDS.join(', ')})`;
    } else if (kind === 'rejected') {
      because = 'a rejected decision can never carry an image';
    } else if (!imageUrl) {
      because = 'the row names no image, so it claims none';
      counts.unnamed += 1;
    } else if (!card) {
      because = `no card in interview/bank.json for collection "${r && r.collection}"`;
      counts.no_card += 1;
    } else {
      const base = basename(imageUrl);
      if (kind === 'logo') {
        const logo = typeof card.logo === 'string' ? card.logo : '';
        if (!logo) because = 'the card holds no logo';
        else if (!onDisk(publicDir, logo)) because = `the card's logo ${logo} is not on disk`;
        else if (!base || !logo.toLowerCase().includes(base.toLowerCase().split('.')[0])) {
          because = `the card's logo is ${logo}, which is not this image (${base})`;
        } else {
          carried = true;
          because = `the card shows ${logo}, which is this image`;
        }
      } else {
        const photos = (card.photos || []).filter((p) => p && typeof p === 'object');
        const naming = photos.filter((p) => base && typeof p.credit === 'string' && p.credit.includes(base));
        if (!photos.length) because = 'the card shows no photograph';
        else if (!naming.length) because = `no credit on the card names this image (${base})`;
        else if (!naming.some((p) => onDisk(publicDir, p.src))) {
          because = `the card's credit names it, but its file is not on disk (${naming.map((p) => p.src).join(', ')})`;
          counts.file_missing += 1;
        } else {
          carried = true;
          because = `the card shows ${naming.find((p) => onDisk(publicDir, p.src)).src}, whose credit names this image`;
        }
      }
      if (!carried && !counts.file_missing) counts.not_the_image += 1;
    }

    /* Three states, not two. 'image' is a pairing the record proves. 'collection' is a card that
       shows photographs of this kind while the row's own image cannot be tied to a file - the site
       re-encodes each photograph under its collection's name, so the original filename is nowhere in
       the rendered path. Those rows are credited to the collection, which is true, rather than to a
       specific file, which would be invented, and rather than dropped, which would leave a
       photographer uncredited. */
    const showsPhotos = kind !== 'rejected' && !!imageUrl && !!card
      && (kind === 'logo'
        ? typeof card.logo === 'string' && onDisk(publicDir, card.logo)
        : (card.photos || []).some((q) => q && typeof q === 'object' && onDisk(publicDir, q.src)));
    const credit_kind = carried ? 'image' : (showsPhotos && kind !== 'logo' ? 'collection' : 'none');
    const row = { ...r, kind, variant, carried, credit_kind, carried_because: because };
    delete row.carries_image;
    out.push(row);
    counts.rows += 1;
    counts.by_kind[kind] = (counts.by_kind[kind] || 0) + 1;
    if (carried) counts.carried += 1;
    if (credit_kind === 'collection') counts.collection_credit += 1;
    if (stored !== carried) {
      disagreements.push({
        i,
        collection: (r && r.collection) || '',
        kind,
        hospital: (r && r.hospital) || '',
        image_url: (r && r.image_url) || '',
        stored,
        computed: carried,
        why: because,
      });
    }
  }
  return { rows: out, disagreements, counts };
}

/** A one-line-per-row account, for the build log: no total without the rows under it. */
export function describeDisagreements(disagreements, limit = 0) {
  const said = disagreements.slice(0, limit || disagreements.length).map(
    (d) => `  ${d.stored ? 'stored true' : 'stored false'} / computed ${d.computed} - ${d.collection} (${d.kind}): ${d.why}`);
  const rest = limit && disagreements.length > limit ? [`  ... ${disagreements.length - limit} more`] : [];
  return said.concat(rest);
}

export function selfTest() {
  /* Real files in a throwaway directory: rule 4 is "the file is on disk", and a test that stubs
     existence would not be testing the rule that matters. */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'credits-ledger-'));
  fs.mkdirSync(path.join(tmp, 'interview', 'photos'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'interview', 'logos'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'interview', 'photos', 'h.webp'), 'x');
  fs.writeFileSync(path.join(tmp, 'interview', 'logos', 'h.png'), 'x');
  const bank = { collections: [{ id: 'h', photos: [{ src: 'photos/h.webp', credit: 'Photograph: h.example/a.jpg, cropped' }], logo: 'logos/h.png' }] };
  const rows = [
    { collection: 'h', kind: 'photo', image_url: 'https://h.example/a.jpg', carries_image: false },
    { collection: 'h', kind: 'photograph', image_url: 'https://h.example/b.jpg', carries_image: true },
    { collection: 'h', kind: 'logo_alt', image_url: 'https://h.example/h.png', carries_image: true },
    { collection: 'h', kind: 'rejected', image_url: 'https://h.example/a.jpg', carries_image: true },
    { collection: 'h', kind: 'photo', image_url: null, carries_image: true },
    { collection: 'nope', kind: 'photo', image_url: 'https://h.example/a.jpg', carries_image: true },
    { collection: 'h', kind: 'screenshot', image_url: 'https://h.example/a.jpg', carries_image: false },
  ];
  const { rows: got, disagreements } = computeLedger(rows, bank, tmp);
  const expect = [true, false, true, false, false, false, false];
  got.forEach((r, i) => {
    if (r.carried !== expect[i]) {
      throw new Error(`self-test: row ${i} (${r.kind}) carried ${r.carried}, expected ${expect[i]} - ${r.carried_because}`);
    }
  });
  if (got[1].kind !== 'photo') throw new Error('self-test: photograph did not fold into photo');
  if (got[2].variant !== 'alt') throw new Error('self-test: logo_alt did not fold into logo with variant alt');
  if (disagreements.length !== 5) throw new Error(`self-test: expected 5 disagreements, got ${disagreements.length}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  return 'credits-ledger: self-test folds both names, refuses rejected, unknown, unnamed and unowned rows, and finds the one real image';
}

/**
 * The card-driven credit list: one block for every card that shows a photograph and one for every
 * card that shows a logo, and inside each block a LIST of sources rather than a single string.
 *
 * A single string per card cannot hold Cleveland Clinic's thirteen photographs, and a page that
 * prints one of thirteen is thinner than the page it replaced while reading as complete. So each
 * block carries:
 *
 *   1. the card's own credit for every picture it shows, verbatim - the author, the licence, the
 *      page it came from and the crop, exactly as the roster recorded it;
 *   2. then every source the ledger holds for that collection which the card's own credits do not
 *      already name, each with the kind of image it vouched for.
 *
 * Point 2 is a union, not a replacement: the ledger is where a domain lives when the card's credit
 * is prose ("the operator's own website"), so dropping it loses the only reference the record holds.
 * Where the card already names the host, the card's own sentence wins, because it carries the
 * author and the licence that a bare hostname does not.
 *
 * A block with nothing recorded still appears and says so. A list that silently omits what it could
 * not source reads as complete, which is worse than one that admits the gap.
 */
export function cardCredits(bank, ledgerRows) {
  const cards = (bank && bank.collections) || [];
  const rowsByCollection = new Map();
  for (const r of ledgerRows || []) {
    if (!r || !r.collection) continue;
    const list = rowsByCollection.get(r.collection) || [];
    list.push(r);
    rowsByCollection.set(r.collection, list);
  }
  const KIND = { photo: 'Photograph', interior: 'Interior photograph', logo: 'Logo' };
  const hostOf = (u) => (typeof u === 'string' && u ? u.replace(/^https?:\/\//, '').split('/')[0].toLowerCase() : '');
  const bare = (h) => String(h || '').toLowerCase().replace(/^www\./, '');
  const out = [];
  for (const c of cards) {
    const rows = rowsByCollection.get(c.id) || [];
    const photos = (c.photos || []).filter((p) => p && typeof p === 'object');

    if (photos.length) {
      const entries = [];
      const said = photos.map((p) => String(p.credit || '').trim()).join(' \n ').toLowerCase();
      for (const p of photos) {
        const text = String(p.credit || '').trim();
        entries.push({
          kind: KIND.photo,
          text: text || 'The card does not record where this photograph came from.',
          href: '',
        });
      }
      const seen = new Set();
      for (const r of rows) {
        if (!r || !r.source_url || r.kind === 'logo' || r.kind === 'rejected') continue;
        const host = hostOf(r.source_url);
        if (!host) continue;
        const key = bare(host);
        if (seen.has(key) || said.includes(key)) continue;
        seen.add(key);
        entries.push({ kind: KIND[r.kind] || 'Photograph', text: host, href: r.source_url });
      }
      out.push({ collection: c.id, hospital: c.name, kind: 'photograph', file: photos[0].src || '', entries, note: '' });
    }

    if (typeof c.logo === 'string' && c.logo) {
      const entries = [];
      const seen = new Set();
      for (const r of rows) {
        if (!r || r.kind !== 'logo' || !r.source_url) continue;
        const host = hostOf(r.source_url);
        if (!host || seen.has(bare(host))) continue;
        seen.add(bare(host));
        entries.push({ kind: KIND.logo, text: host, href: r.source_url });
      }
      out.push({
        collection: c.id, hospital: c.name, kind: 'logo', file: c.logo, entries,
        note: entries.length ? '' : 'The source of this logo is not recorded on the site.',
      });
    }
  }
  return out;
}

/**
 * The acceptance test, as a function so it can be run against broken input as well as real data.
 *
 * What it holds the page to, all of it checkable from the served HTML:
 *   - one block for every card that shows a picture, and no block without a card;
 *   - a photograph block carries at least one entry per photograph on the card, so no picture on a
 *     card can be rendered without the credit that came with it;
 *   - every host the ledger records for a collection appears somewhere in that collection's block,
 *     which is the rule the previous single-string design broke;
 *   - a block with no entries carries the sentence that says so, and a logo block with entries
 *     carries them under the Logo kind;
 *   - the name on the block is the name the card shows, not a parent organisation, so a trust
 *     credited under the name a reader sees is found by that name.
 */
export function checkCardCredits(blocks, bank, ledgerRows) {
  const failures = [];
  const collectionCards = (bank && bank.collections) || [];
  const byId = new Map(collectionCards.filter((c) => c && c.id).map((c) => [c.id, c]));
  const rowsByCollection = new Map();
  for (const r of ledgerRows || []) {
    if (!r || !r.collection) continue;
    const list = rowsByCollection.get(r.collection) || [];
    list.push(r);
    rowsByCollection.set(r.collection, list);
  }
  const hostOf = (u) => (typeof u === 'string' && u ? u.replace(/^https?:\/\//, '').split('/')[0].toLowerCase() : '');
  const bare = (h) => String(h || '').toLowerCase().replace(/^www\./, '');

  const withPhoto = collectionCards.filter((c) => (c.photos || []).filter((p) => p && typeof p === 'object').length).length;
  const withLogo = collectionCards.filter((c) => typeof c.logo === 'string' && c.logo).length;
  if ((blocks || []).length !== withPhoto + withLogo) {
    failures.push(`${(blocks || []).length} block(s) for ${withPhoto} card(s) with a photograph and ${withLogo} with a logo - a card has been dropped`);
  }

  for (const b of blocks || []) {
    const card = byId.get(b.collection);
    if (!card) { failures.push(`a block for "${b.collection}", which is not a card in the bank`); continue; }
    if (b.hospital !== card.name) failures.push(`${b.collection}: the block names "${b.hospital}" where the card shows "${card.name}"`);
    if (!b.file) failures.push(`${b.collection}: the block names no file`);
    if (!Array.isArray(b.entries)) { failures.push(`${b.collection}: the block carries no list of sources`); continue; }

    if (b.kind === 'photograph') {
      const n = (card.photos || []).filter((p) => p && typeof p === 'object').length;
      if (b.entries.length < n) {
        failures.push(`${b.collection}: ${b.entries.length} source(s) for ${n} photograph(s) on the card - a picture is rendered without its credit`);
      }
    } else if (b.kind === 'logo') {
      if (b.entries.length && !b.entries.some((e) => e.kind === 'Logo')) {
        failures.push(`${b.collection}: the logo block's entries do not say they are the logo`);
      }
    } else {
      failures.push(`${b.collection}: block kind "${b.kind}" is neither photograph nor logo`);
    }

    if (!b.entries.length && !String(b.note || '').trim()) {
      failures.push(`${b.collection}: the block records no source and does not say so`);
    }
    for (const e of b.entries) {
      if (!String(e.text || '').trim()) failures.push(`${b.collection}: an entry carries no text`);
      if (!String(e.kind || '').trim()) failures.push(`${b.collection}: an entry does not say what kind of image it credits`);
    }

    const haystack = b.entries.map((e) => `${e.text} ${e.href || ''}`).join(' ').toLowerCase();
    for (const r of rowsByCollection.get(b.collection) || []) {
      if (!r.source_url || r.kind === 'rejected') continue;
      if (b.kind === 'photograph' && r.kind === 'logo') continue;
      if (b.kind === 'logo' && r.kind !== 'logo') continue;
      const host = bare(hostOf(r.source_url));
      if (host && !haystack.includes(host)) {
        failures.push(`${b.collection}: the ledger records ${host} for this collection and the block does not name it`);
      }
    }
  }
  return { failures, withPhoto, withLogo, blocks: (blocks || []).length, entries: (blocks || []).reduce((n, b) => n + (b.entries || []).length, 0) };
}

/**
 * The proof that the acceptance test has teeth, run on every build: the same function, over
 * deliberately broken copies of the real page. A check that exits 0 because it compares nothing is
 * the fault this site has paid for most often, so the check is shown failing before it is trusted.
 */
export function selfTestCardCredits(bank, ledgerRows) {
  const blocks = cardCredits(bank, ledgerRows);
  const clean = checkCardCredits(blocks, bank, ledgerRows);
  if (clean.failures.length) {
    throw new Error(`self-test: the acceptance test fails on the real page:\n  ${clean.failures.slice(0, 6).join('\n  ')}`);
  }
  /* A block whose entries are exactly its photographs, so removing one leaves a picture without its
     credit and the count check has something to catch. */
  const photoBlock = blocks.find((b) => {
    if (b.kind !== 'photograph') return false;
    const card = ((bank && bank.collections) || []).find((c) => c.id === b.collection);
    const n = card ? (card.photos || []).filter((p) => p && typeof p === 'object').length : 0;
    return n > 1 && b.entries.length === n;
  });
  const logoGap = blocks.find((b) => !b.entries.length);
  const ledgerHostBlock = blocks.find((b) => b.kind === 'photograph' && b.entries.some((e) => e.href));
  if (!photoBlock || !logoGap || !ledgerHostBlock) {
    throw new Error('self-test: the real page no longer has the three shapes the broken-input proof needs (a multi-entry photograph block, a block with no source, a block carrying a ledger host)');
  }
  const dropped = checkCardCredits(
    blocks.map((b) => (b === photoBlock ? { ...b, entries: b.entries.slice(1) } : b)), bank, ledgerRows).failures;
  const blanked = checkCardCredits(
    blocks.map((b) => (b === logoGap ? { ...b, note: '' } : b)), bank, ledgerRows).failures;
  const lostHost = checkCardCredits(
    blocks.map((b) => (b === ledgerHostBlock ? { ...b, entries: b.entries.filter((e) => !e.href) } : b)),
    bank, ledgerRows).failures;
  if (!dropped.length) throw new Error('self-test: dropping a source from a photograph block did not fail the acceptance test');
  if (!blanked.length) throw new Error('self-test: blanking the sentence on a block with no source did not fail the acceptance test');
  if (!lostHost.length) throw new Error('self-test: dropping the ledger\'s host from a block did not fail the acceptance test');
  return `credits page: the acceptance test fails on broken input before it is trusted - `
    + `a dropped source (${dropped.length} failure(s)), a missing sentence (${blanked.length}), a lost ledger host (${lostHost.length})`;
}

/**
 * The same blocks as HTML, for the served page.
 *
 * /credits/ is a client-rendered shell: the app mounts into #root and replaces whatever the
 * prerender put there. Until this function existed, the hospital credits existed only after
 * JavaScript ran, which means a crawler and a reader without JavaScript got none of the attribution
 * - and a page whose whole purpose is attribution cannot have its attribution behind a script. The
 * markup here mirrors what src/Credits.tsx renders, class for class and attribute for attribute, so
 * the reader who hydrates sees the same list rather than a second one.
 */
export function cardCreditsHtml(blocks) {
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const items = (blocks || []).map((c) => {
    const label = c.kind === 'logo' ? 'Logo' : 'Photograph';
    /* The block's own label says Photograph or Logo, so a line repeats the kind only where the block
       mixes kinds. The file path is not printed at all: it is where the image lives on disk, not a
       credit, and a reader has no use for it. */
    const mixed = new Set((c.entries || []).map((e) => e.kind)).size > 1;
    const body = (c.entries && c.entries.length)
      ? '<ul class="credit-sources">' + c.entries.map((e) => '<li class="credit-source" data-credit-entry="">'
          + (mixed ? '<span class="credit-kind">' + esc(e.kind) + '</span> ' : '')
          + (e.href
            ? '<a class="credit-href" href="' + esc(e.href) + '" target="_blank" rel="noopener noreferrer">' + esc(e.text) + '</a>'
            : esc(e.text))
          + '</li>').join('') + '</ul>'
      : '<p class="credit-line credit-unrecorded">' + esc(c.note) + '</p>';
    return '<li class="ui-card credit" data-credit-card="' + esc(c.kind) + '" data-credit-collection="' + esc(c.collection) + '">'
      + '<p class="credit-what">' + label + '</p>'
      + '<h3 class="credit-who">' + esc(c.hospital) + '</h3>'
      + body
      + '</li>';
  }).join('');
  return '<h2 class="credit-sec">Hospital images on the interview pages</h2>'
    + '<ul class="credit-list">' + items + '</ul>';
}
