/**
 * The requirement vocabulary, compiled once.
 *
 * One JSON file feeds both sides: the build-time extractor that reads posting text and the
 * browser that reads the CV. They must agree, or a posting asks for something the CV can never
 * show. Anything the two disagree on is a defect, not a tuning knob.
 */
import data from './vocabulary.json';

export type ItemCat = 'registration' | 'certification' | 'education' | 'clinical' | 'skill' | 'language' | 'availability';

export type VocabItem = {
  id: string;
  cat: ItemCat;
  label: string;
  patterns: string[];
  /** which CV section a missing line belongs in */
  where: string;
  /** null = scored wherever the feed supports it; a list = only these destinations */
  dest: string[] | null;
};

export type CompiledItem = VocabItem & { re: RegExp };

export const VOCAB_VERSION: number = (data as any).version;

export const ITEMS: CompiledItem[] = (data as any).items.map((it: VocabItem) => ({
  ...it,
  re: new RegExp('(?:' + it.patterns.join('|') + ')', 'iu'),
}));

export const BY_ID: Record<string, CompiledItem> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export const labelOf = (id: string) => BY_ID[id]?.label || id;

/** categories that a posting can meaningfully require, in the order they matter */
export const REQUIREMENT_CATS: ItemCat[] = ['registration', 'education', 'certification', 'clinical', 'skill', 'language', 'availability'];

/** how much a posting's ask counts when ranking a CV against it */
export const CAT_WEIGHT: Record<ItemCat, number> = {
  registration: 3,
  education: 2,
  clinical: 2,
  certification: 1.5,
  skill: 1,
  language: 1,
  availability: 0.5,
};

const CLUSTERS: { id: string; label: string; re: RegExp }[] = (data as any).clusters.map((c: any) => ({
  id: c.id,
  label: c.label,
  re: new RegExp(c.pattern, 'i'),
}));

export const clusterLabel = (id: string) =>
  CLUSTERS.find((c) => c.id === id)?.label || (id === 'general' ? 'General nursing' : id);

export function clusterOf(title: string): string {
  for (const c of CLUSTERS) if (c.re.test(title || '')) return c.id;
  return 'general';
}

/** items a CV or a posting text evidences, in vocabulary order */
export function itemsIn(text: string, cats?: ItemCat[]): string[] {
  const out: string[] = [];
  for (const it of ITEMS) {
    if (cats && !cats.includes(it.cat)) continue;
    if (it.re.test(text)) out.push(it.id);
  }
  return out;
}
