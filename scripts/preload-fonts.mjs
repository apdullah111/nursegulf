/**
 * preload-fonts.mjs - WITHDRAWN 27 December 2026. This file is a note, not a build step.
 *
 * WHAT WAS TRIED. The theory: the two latin faces the site uses (Plus Jakarta Sans Variable and
 * Inter Variable) are discovered only after the stylesheet parses, so preloading them in the head
 * would save a round trip on a slow connection. On 27 Dec the build injected
 * <link rel="preload" as="font" type="font/woff2" crossorigin> for both faces into every prerendered
 * route, and for a few hours /credits/ alone had them stripped again.
 *
 * WHAT THE MEASUREMENT SAID. Same-session A/B on the board's instrument (fresh browser per run,
 * 390x844, 4x CPU, 1.6 Mbps, five runs a side, A B A B, the B side served with the preloads removed
 * by request interception), pages.dev, one route per session on a box under load 1:
 *
 *   route           A median/spread   B median/spread   delta   verdict
 *   /               2,064 / 728       1,696 / 692        368    unchanged
 *   /interview/     2,832 / 368       2,408 / 420        424    B faster than A
 *   /practice/      2,760 / 1,384     2,504 / 336        256    unchanged
 *   /books/         2,864 / 252       2,780 / 232         84    unchanged
 *   /scholarships/  2,920 / 600       2,668 / 572        252    unchanged
 *   /credits/       5,296 / 72        4,572 / 268        724    B faster than A   (earlier session)
 *   /credits/       5,140 / 48        3,944 / 296      1,196    B faster than A   (second session)
 *
 * A is the route as served with the preloads; B is the same route without them. B was lower on all
 * five routes, on two independent measures (largest contentful paint, and the intro's removal time),
 * with the same largest-paint element in both variants on four of the five. Only /interview/ cleared
 * the instrument's own rule (a delta larger than the larger spread); the rest are inside their noise
 * but point the same way, which is the part that made the decision.
 *
 * The mechanism is not a saved round trip. Two font requests in the head compete with the route's
 * own script for the same slow link, and the largest paint lands later. Worst on /credits/, the
 * subscription page - the one route where a second of latency is a reader deciding whether to stay.
 *
 * SO: the injection and the per-route strip are both gone from build:site as of 27 Dec 2026, and no
 * prerendered route preloads a font today. Do not rebuild this on the same theory. If a font ever
 * needs to arrive earlier, measure it on the board's instrument first, and remember what a preload
 * actually is: a bandwidth promise made before the browser knows whether that font is on the
 * critical path.
 *
 * The old implementation is in git history: the injection step from 3d5a6e0ef and the --strip mode
 * from b9364937 (both 27 Dec 2026). /about/ is a hand-written document under public/ and keeps its
 * own two preloads; it is not built by the shell and was not part of this measurement.
 */
console.log('preload-fonts: WITHDRAWN on 27 Dec 2026 - no prerendered route preloads a font. See the note at the top of this file.');
