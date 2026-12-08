/**
 * The one place the site's absolute address lives.
 *
 * Every canonical link, Open Graph URL, JSON-LD @id and sitemap entry is built from these, so moving
 * to a custom domain is one edit here rather than a hunt through templates. The build-time path base
 * ('/nursegulf/') is separate and lives in vite.config.ts and prerender.mjs, because that one is a
 * build path, not a public address.
 */
export const SITE_ORIGIN = 'https://apdullah111.github.io';
export const SITE_PATH = '/nursegulf/';
export const SITE_URL = SITE_ORIGIN + SITE_PATH;

export const ORG_ID = `${SITE_URL}#organization`;
export const WEBSITE_ID = `${SITE_URL}#website`;
export const PERSON_ID = `${SITE_URL}#abdullah-hassan`;
