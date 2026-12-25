/**
 * The one place the site's absolute address lives.
 *
 * Every canonical link, Open Graph URL, JSON-LD @id and sitemap entry is built from these, so moving
 * to a custom domain is one edit here rather than a hunt through templates. The build-time path base
 * ('/nursegulf/') is separate and lives in vite.config.ts and prerender.mjs, because that one is a
 * build path, not a public address.
 *
 * ---------------------------------------------------------------------------------------------------
 * WHY THE MIRROR IS ALLOWED TO DEPEND ON THIS ORIGIN. Decided by the site manager on 22 December 2026,
 * recorded here because this is where the address lives and where the question keeps coming back.
 *
 * github.io is a MIRROR of the canonical origin, not an independent copy. Every page on both hosts
 * carries these constants: the canonical link, the Open Graph image, the favicons, the JSON-LD @ids and
 * every nav href point at SITE_ORIGIN, 460 references across the built tree. So a reader who lands on
 * github.io and clicks Home arrives here, and that is the mirror working, not a leak. Search already
 * treats one origin as the site and the other as a copy; making github.io independent would mean two
 * canonicals or a split, which is worse than the dependency.
 *
 * The consequence is deliberate and should not be "fixed" later: if this origin is down or slow, the
 * mirror's pages lose their stylesheet and their icons, because they fetch them from here. The seven
 * published links that point at github.io need it to answer 200; they do not need it to be
 * self-contained. Nothing in the published tree may hardcode this address in a second place - that is
 * what site_origin() in forms/build.py reads, and what the pin on this file exists to keep true.
 * ---------------------------------------------------------------------------------------------------
 * THE PUBLISH MODEL, AND THE ONE CHANGE THAT WOULD REPLACE IT. Decided by the site manager on
 * 22 December 2026, recorded here for the same reason as the paragraph above: this is where the
 * origin policy lives, and the question will come back.
 *
 * Today github.io serves this repository's ROOT and pages.dev serves cf-root's public/, so "tracked"
 * means "published" on the mirror. A path-set check (scripts/check-path-set.mjs) derives which
 * differences that explains and names the ones it does not; on 22 December it named 57 paths
 * published on the mirror that nothing in the repository reads. Eighteen were closed by untracking
 * them. The rest are kept, each with its reason in that check: .gitignore, package.json and
 * package-lock.json must stay tracked for the repository to work; build-id.json is the served
 * build's own identifier; *.trigger must be tracked for the workflows to fire; jobs/desc is runtime
 * data the job board fetches. Together the remainder is about a megabyte of internals.
 *
 * THE STRUCTURAL ALTERNATIVE, NOT BUILT, KEPT ON THE SHELF: publish a BUILT tree to its own branch
 * and point github.io's Pages source at that branch, so everything not built is unpublished by
 * construction rather than by an exclusion list somebody has to maintain. Cost, measured: a third
 * publish target on every publish, a repository Pages source change on a live site, 425 MB and
 * several thousand files on the branch, and a worse failure mode than today's - a missing or stale
 * branch serves 404s where the current arrangement serves stale-but-working pages. It would collapse
 * the whole class at once: the two hosts would serve the same bytes instead of the same pages with
 * different chunk names.
 *
 * THE TRIGGER TO DO IT: the custom-domain move. When the .app or .org address lands, the mirror's
 * role changes anyway and the publish model can be rebuilt once, deliberately, with the domain
 * change rather than ahead of it. A leak that actually matters - a credential, a private document,
 * someone's personal data - overrides that trigger and is done immediately.
 * ---------------------------------------------------------------------------------------------------
 */
export const SITE_ORIGIN = 'https://nursegulf.pages.dev';
export const SITE_PATH = '/';
export const SITE_URL = SITE_ORIGIN + SITE_PATH;

export const ORG_ID = `${SITE_URL}#organization`;
export const WEBSITE_ID = `${SITE_URL}#website`;
export const PERSON_ID = `${SITE_URL}#abdullah-hassan`;
