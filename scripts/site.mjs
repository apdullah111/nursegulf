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
 */
export const SITE_ORIGIN = 'https://nursegulf.pages.dev';
export const SITE_PATH = '/';
export const SITE_URL = SITE_ORIGIN + SITE_PATH;

export const ORG_ID = `${SITE_URL}#organization`;
export const WEBSITE_ID = `${SITE_URL}#website`;
export const PERSON_ID = `${SITE_URL}#abdullah-hassan`;
