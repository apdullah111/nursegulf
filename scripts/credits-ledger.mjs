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
 * The card-driven credit list: one line for every card that shows a photograph and one for every card
 * that shows a logo, taken from the card itself rather than from a ledger row's claim. This is the
 * list the credits page renders, and its acceptance test is that the number of lines equals the
 * number of cards with a picture - a card we cannot attribute still appears, saying so, because a
 * page that lists 151 credits and silently omits the 12 it could not source reads as complete.
 */
export function cardCredits(bank, ledgerRows) {
  const cards = (bank && bank.collections) || [];
  const logoSource = new Map();
  /* Every domain the ledger records for a collection, photograph and logo alike: the card's own credit
     is prose ("the operator's own website") while the ledger holds the host that vouched for the file,
     and a line that keeps only the prose loses the reference. Joining the two is not over-crediting -
     the domain is already recorded against that collection. */
  const domains = new Map();
  for (const r of ledgerRows || []) {
    if (!r || !r.source_url) continue;
    const host = String(r.source_url).replace(/^https?:\/\//, '').split('/')[0];
    if (!host) continue;
    const set = domains.get(r.collection) || new Set();
    set.add(host);
    domains.set(r.collection, set);
    if (r.kind === 'logo') logoSource.set(r.collection, r);
  }
  const hostIn = (s) => {
    const m = String(s || '').match(/[a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}/i);
    return m ? m[0].toLowerCase() : '';
  };
  /* A credit counts as recorded when the card says where the picture came from, in words or as a URL -
     "the operator's own website" is a recorded source, an empty field is not. The test is presence,
     not whether the prose contains a hostname: judging that would turn a wording choice into a
     licensing claim. */
  const namesSource = (s) => String(s || '').trim().length > 0;
  const out = [];
  for (const c of cards) {
    const photos = (c.photos || []).filter((p) => p && typeof p === 'object');
    const joined = [...(domains.get(c.id) || [])].sort().join(', ');
    if (photos.length) {
      const credits = photos.map((p) => String(p.credit || '').trim()).filter(Boolean);
      const prose = credits[0] || '';
      const attributed = namesSource(prose);
      const hasHost = !!hostIn(prose);
      const both = attributed && joined && !hasHost ? `${prose} Recorded source: ${joined}.` : prose;
      out.push({
        collection: c.id, hospital: c.name, kind: 'photograph', file: photos[0].src || '',
        credit: prose, domain: joined, attribution: attributed ? both : '',
        kind_of_source: hasHost ? 'hostname' : (attributed && joined ? 'prose+ledger-domain' : (attributed ? 'prose-only' : 'none')),
        note: attributed ? '' : (joined
          ? `The card does not say where this photograph came from. The record holds ${joined} for this collection.`
          : 'The source of this photograph is not recorded on the site.'),
      });
    }
    if (typeof c.logo === 'string' && c.logo) {
      const row = logoSource.get(c.id);
      out.push({
        collection: c.id, hospital: c.name, kind: 'logo', file: c.logo,
        credit: row ? row.source_url : '', domain: joined,
        attribution: row ? row.source_url : '',
        kind_of_source: row ? 'hostname' : 'none',
        note: row ? '' : (joined
          ? `The card does not say where this logo came from. The record holds ${joined} for this collection.`
          : 'The source of this logo is not recorded on the site.'),
      });
    }
  }
  return out;
}
