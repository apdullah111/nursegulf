# NurseGulf accessibility report

Base: https://nursegulf.pages.dev  |  viewport 1280x800  |  axe-core 4.14.1  |  generated 2026-12-16T12:13:44.266Z

Pages audited: **248** (failed to load: 0)

## 1. Violations by impact

| Impact | Rule violations | Element instances | Pages affected |
|---|---|---|---|
| critical | 0 | 0 | 0 |
| serious | 1 | 2 | 1 |
| moderate | 28 | 49 | 17 |
| minor | 0 | 0 | 0 |

## 2. Violations by rule

| Rule | Impact | Pages | Instances | What it is |
|---|---|---|---|---|
| color-contrast | serious | 1 | 2 | Elements must meet minimum color contrast ratio thresholds |
| region | moderate | 13 | 32 | All page content should be contained by landmarks |
| heading-order | moderate | 11 | 13 | Heading levels should only increase by one |
| landmark-one-main | moderate | 1 | 1 | Document should have one main landmark |
| landmark-main-is-top-level | moderate | 1 | 1 | Main landmark should not be contained in another landmark |
| landmark-no-duplicate-main | moderate | 1 | 1 | Document should not have more than one main landmark |
| landmark-unique | moderate | 1 | 1 | Landmarks should have a unique role or role/label/title (i.e. accessible name) combination |

## 3. Worst pages

- **https://nursegulf.pages.dev/forms/** — score 14 — heading-order(1), landmark-one-main(1), region(5)
- **https://nursegulf.pages.dev/ready/** — score 10 — landmark-main-is-top-level(1), landmark-no-duplicate-main(1), landmark-unique(1), region(2)
- **https://nursegulf.pages.dev/sim/** — score 10 — region(5)
- **https://nursegulf.pages.dev/books/** — score 6 — heading-order(1), region(2)
- **https://nursegulf.pages.dev/cases/** — score 6 — heading-order(1), region(2)
- **https://nursegulf.pages.dev/courses/** — score 6 — color-contrast(2)
- **https://nursegulf.pages.dev/credits/** — score 6 — heading-order(3)
- **https://nursegulf.pages.dev/documents/** — score 6 — heading-order(1), region(2)
- **https://nursegulf.pages.dev/learn/** — score 6 — heading-order(1), region(2)
- **https://nursegulf.pages.dev/mock/** — score 6 — heading-order(1), region(2)

## Page facts (language, title, headings)

- missing <title>: 0 
- missing html lang: 0 
- invalid html lang: 0
- no h1: 0 
- multiple h1: 0 
- no main landmark: 1

## What the sweep could not reach

every audited element was revealed before sampling