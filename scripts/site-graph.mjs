/**
 * The site's structured-data graph, in one place because two writers need it.
 *
 * It was defined inside scripts/prerender.mjs, which is right for every page the build writes and
 * wrong for the one page it does not: /forms/index.html is written by forms/build.py on main, and
 * main is the tree github.io serves. So the build injected the graph on pages.dev while the committed
 * page on github.io carried none - measured 22 December 2026, one ld+json block on one host and zero
 * on the other, from the same source sha. The graph moved here so that prerender and the main-side
 * forms step produce the same bytes from the same array, rather than two copies of a claim about the
 * site that can drift apart.
 */
import { SITE_URL, ORG_ID, WEBSITE_ID, PERSON_ID } from './site.mjs';

export const SITE_GRAPH = [
  {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: 'Abdullah Hassan',
    /* The Latin form stays the primary name. This is the same person's name in Arabic, in his
       spelling, so a search or a reader in Arabic can match the node without the Latin form being
       replaced. Sourced, not transliterated. */
    alternateName: 'Abdullah Hassan',
    jobTitle: 'Founder',
    worksFor: { '@id': ORG_ID },
    sameAs: ['https://github.com/apdullah111'],
  },
  {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: 'NurseGulf',
    alternateName: 'NurseGulf Practice',
    url: SITE_URL,
    description:
      'A free nursing platform: practice questions with a rationale for every option, timed mock ' +
      'exams on the published blueprint, licensing pathways, and jobs and scholarships abroad.',
    logo: { '@type': 'ImageObject', url: `${SITE_URL}logo-512.png`, width: 512, height: 512 },
    founder: { '@id': PERSON_ID },
    sameAs: [
      'https://nursegulf.substack.com/',
      'https://substack.com/@nursegulf',
      'https://medium.com/@nursegulf',
      'https://www.tiktok.com/@nurse_gulf',
    ],
  },
  {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'NurseGulf Practice',
    url: SITE_URL,
    publisher: { '@id': ORG_ID },
    inLanguage: 'en',
  },
];;

/** The graph as bare JSON, escaped for embedding inside a <script> element. */
export function graphJson() {
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': SITE_GRAPH }).replace(/</g, '\\u003c');
}

/** The <script> block every page carries, byte-identical wherever it is injected. */
export function graphScript() {
  return `<script type="application/ld+json">${graphJson()}</script>`;
}

/**
 * Put the graph in a page's head, once. Returns { html, added, error } - added is false when the page
 * already carried a graph, so a writer that runs on every sweep cannot stack a second block on top of
 * the first, which is the failure mode a hand-rolled "insert before </head>" always has.
 */
export function injectGraph(html) {
  if (html.includes('application/ld+json')) return { html, added: false };
  const at = html.indexOf('</head>');
  if (at < 0) return { html, added: false, error: 'no </head> to inject before' };
  return { html: html.slice(0, at) + '  ' + graphScript() + '\n' + html.slice(at), added: true };
}
