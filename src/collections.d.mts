export type CollectionSpec = {
  id: string;
  track: 'gulf' | 'nclex';
  name: string;
  blurb: string;
  icon: string;
  /** true when the collection is a case-study set rather than single items */
  cases?: boolean;
  /** set on the case-set collections: the item type that puts an item in the set */
  itemType?: string;
  /** one exact section id a collection also accepts, alongside its words */
  section?: string;
  /** which of the item's text fields the words are looked for in */
  fields?: string[];
  anyOf?: string[];
};

export declare const COLLECTION_SPECS: CollectionSpec[];

export declare function collectionMatches(
  spec: CollectionSpec,
  item: { section?: string; topic?: string; itemType?: string; item_type?: string; tags?: string[] },
): boolean;

export declare function collectionsFor(track: string): CollectionSpec[];
