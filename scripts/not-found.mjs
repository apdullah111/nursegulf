/**
 * The 404 document.
 *
 * dist/404.html is written as a copy of the app shell, because GitHub Pages serves it for any path
 * with no file: a deep link that arrives before its prerendered page exists has to boot the app
 * rather than show the host's own error page. That is the right shape and it stays.
 *
 * What was wrong is that the copy kept the landing page's <title>. A person who mistyped a URL got a
 * tab that said "NurseGulf Practice - Gulf nursing licensing exam question bank", which is not what
 * they were looking at, and a crawler saw two documents claiming one title. scripts/audit-served.mjs
 * has been reporting exactly that since it was written.
 *
 * So it gets its own title and a noindex, and nothing else changes.
 */
export const NOT_FOUND_TITLE = 'Page not found \u00b7 NurseGulf';

export function notFoundDocument(shell) {
  return shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${NOT_FOUND_TITLE}</title>`)
    .replace('</head>', '  <meta name="robots" content="noindex" />\n</head>');
}
