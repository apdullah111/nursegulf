# Accessibility numbers, measured

Run 15 December 2026, 13:28Z, against https://nursegulf.pages.dev, viewport 1280x800,
axe-core via scripts/a11y-check.mjs, population taken from the served sitemap: **248 URLs, 248 audited,
0 failed to load**. The two files here are the two halves of one sweep (the script's `--slice 0/2` and
`--slice 1/2`, because a single call exceeded the runner's time limit).

Totals across both halves:

| Impact | Rule violations | Element instances | Pages affected |
|---|---|---|---|
| critical | 2 | 14 | 2 |
| serious | 18 | 38 | 18 |
| moderate | 29 | 53 | 19 |
| minor | 0 | 0 | 0 |

By rule:

| Rule | Impact | Violations | Instances | Pages |
|---|---|---|---|---|
| color-contrast | serious | 18 | 38 | 18 |
| region | moderate | 14 | 36 | 14 |
| heading-order | moderate | 11 | 13 | 11 |
| label | critical | 2 | 14 | 2 |
| landmark-one-main | moderate | 1 | 1 | 1 |
| landmark-main-is-top-level | moderate | 1 | 1 | 1 |
| landmark-no-duplicate-main | moderate | 1 | 1 | 1 |
| landmark-unique | moderate | 1 | 1 | 1 |

Worst pages by element instances: /jobs/ (18), /forms/ (10), /practice/pharmacology/ (8).

The instrument could not start before this run: scripts/a11y-check.mjs resolved axe-core at
`scripts/node_modules/axe-core/axe.min.js` and `scripts/node_modules/axe-core/package.json`, and
axe-core is a dependency of the package, so both paths threw ENOENT. That is why no numbers existed
rather than because nobody looked. Both now resolve through `createRequire(import.meta.url)`.
