# Moving NurseGulf from the github.io path to its own domain

Runbook for the day the eu.org domain lands. Written 7 December 2026, rehearsed the same day against
build 2e6ae72b (live commit ddd8489) in a scratch directory. Every `<domain>` below is the exact name
from the eu.org approval.

The site is served today from a project path: `https://apdullah111.github.io/nursegulf/`.
A custom domain serves from the root, so the base becomes `https://<domain>/`. Everything else follows
from that one change.

---

## 0. Before touching anything

- eu.org has approved the request and the domain is in the eu.org panel.
- The live site is the verified build: commit ddd8489, sitemap check passing, feeds unchanged.
- Know where the zone lives. eu.org delegates the domain to the name servers named in the request, so
  the records in step 1 go wherever that zone is hosted (Cloudflare is the usual choice). If the
  delegated name servers are not answering yet, stop here: nothing else works until they are.

## 1. DNS records

At the zone that serves `<domain>`:

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |
| CNAME | `www` | `apdullah111.github.io` |

Do not put a CNAME on the apex. The CNAME for `www` points at `apdullah111.github.io`, without the
repository name. These are the addresses GitHub publishes for Pages (checked against
docs.github.com on 7 December 2026).

Verify before going on:

```
dig +short <domain> A        # the four 185.199.x addresses
dig +short <domain> AAAA     # the four 2606:50c0 addresses
dig +short <domain> NS       # the name servers from the eu.org request
```

## 2. GitHub Pages custom domain and certificate

1. Repo -> Settings -> Pages -> Custom domain -> `<domain>` -> Save. Publishing is from the `main`
   branch, so GitHub commits a `CNAME` file into the repo. Do not delete it; the next deploy must
   preserve it (my deploy routine only replaces app files, so it survives).
2. Wait for "DNS check successful" on the same page.
3. The certificate is issued by Let's Encrypt after DNS resolves. It can take minutes or up to 24
   hours. When "Enforce HTTPS" becomes selectable, tick it.
4. Until the certificate exists, `https://<domain>/` shows a certificate warning. Do not send the link
   to anyone before Enforce HTTPS is on and the warning is gone.

With the apex as the custom domain, GitHub redirects `www.<domain>` to `<domain>` automatically.

## 3. Keep the old address working

Anyone who saved a github.io link must land on the live page, not a dead one.

GitHub redirects the old project URL to the custom domain once the custom domain is set, but it can
preserve the `/nursegulf/` prefix, which does not exist on a site served from the root. So ship the
shim as well, and the result is correct either way.

The shim is seven tiny redirect pages under `/nursegulf/`: the root plus the six routes. Each one
carries a meta refresh, a `location.replace` that keeps the hash and query, a canonical to the new URL
and `noindex`:

```
/nursegulf/index.html              -> https://<domain>/
/nursegulf/pathways/index.html     -> https://<domain>/pathways/
/nursegulf/pathway/egypt/index.html -> https://<domain>/pathway/egypt/
/nursegulf/pathway/snle/index.html  -> https://<domain>/pathway/snle/
/nursegulf/pathway/nclex/index.html -> https://<domain>/pathway/nclex/
/nursegulf/pathway/india/index.html -> https://<domain>/pathway/india/
```

Template (rehearsed and working on 7 December):

```html
<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Moved</title>
<link rel="canonical" href="https://<domain>/pathway/snle/">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=https://<domain>/pathway/snle/">
<script>location.replace("https://<domain>/pathway/snle/"+location.hash+location.search);</script>
</head><body><p>This page has moved to <a href="https://<domain>/pathway/snle/">https://<domain>/pathway/snle/</a>.</p></body></html>
```

## 4. Rebuild against the new base

The base lives in three source files, all currently set to the github.io project path:

- the vite `base`
- `scripts/sitemap.mjs`
- `scripts/prerender.mjs`

Change all three to `https://<domain>/` and rebuild with `npm run build:site` from the repo root.

Fail the build, do not deploy, if `dist/sitemap.xml` or `dist/pathway/snle/index.html` is missing.

Checks on `dist` before the push:

```
grep -rl 'apdullah111.github.io' dist     # must print only robots.txt and sitemap.xml
grep -rl '/nursegulf/' dist               # must print nothing
grep -c 'id="ng-bank-summary"' dist/index.html   # must be 1: the manifest is still inline
```

The first two are the base-in-one-place check. In build 2e6ae72b the old base appeared only in
`robots.txt` and `sitemap.xml`; the `/nursegulf/` prefix was in the six canonicals, the app bundles,
the CSS font URLs and those two files, all of it from the one vite base, so a correct rebuild clears
every one of them.

Then deploy the way every deploy goes: replace the app files in the repo, keep `jobs/`,
`scholarships/`, `courses/`, `events/` and the `CNAME` untouched, push, wait about 50 seconds.

## 5. Verify the switch

Run the same checks as any deploy, against `https://<domain>/`:

- Six routes return 200 with prerendered content: `/`, `/pathways/`, `/pathway/egypt/`,
  `/pathway/snle/`, `/pathway/nclex/`, `/pathway/india/`. Each pathway page shows its article text
  with the top nav and the bottom bar.
- Content, not just status: open `/pathway/india/` and `/pathway/egypt/` on the new domain and read the
  article. India must show its step list and the Delhi/Mumbai comparison, Egypt must show the licence
  steps and the sentence "Every figure here carries the date it was checked". A page that returns 200
  and renders empty is the failure this whole runbook exists to prevent, so check the text itself,
  not the status code and not the byte-identical file.
- The live `sitemap.xml` is byte-identical to `dist/sitemap.xml`, has six `<loc>` entries, and every
  one carries `<domain>`; each listed URL returns 200 with real content, not a 404 page served with a
  200.
- `robots.txt` names the new sitemap URL.
- Every file in the build is byte-identical live (fetch with a cache-buster).
- Counts: Saudi SNLE 1300 items, NCLEX-RN 1754, Gulf case library 8 sets, NCLEX case library 35.
- Feeds unchanged: jobs `76876e4b`, scholarships `bc685e88`, courses `ab13bfb3`, events `5ce60d20`.
- `https://apdullah111.github.io/nursegulf/pathway/snle/` ends up on `https://<domain>/pathway/snle/`
  with the real page (follow the redirect with `curl -sIL` and read the final body).
- Deploy key deleted, one key left in the repo settings (`nursegulf-jobs-bot`).

## 6. Checks that cannot be done from the deploy side

Do these by hand on the day:

- **Supabase Auth.** Confirmed reachable on 7 December 2026: the cloud-browser profile is signed in
  as `apdullahhassan8@gmail.com`, the only member of the NurseGulf organisation and its **Owner**, so
  the project `nqvloooqjaxdhyasmlvr` is ours to configure. Current URL Configuration today: Site URL
  `https://apdullah111.github.io/nursegulf/`, and **no redirect URLs at all**. On the day: set the
  Site URL to `https://<domain>/` and add `https://<domain>/**` to the redirect allowlist. Without
  that, email-code sign-in and password-recovery links point at the old origin.
- **Passkeys.** Off in the project on 7 December 2026 (the Enable Passkey authentication switch reads
  off), so the origin change breaks no one today. If passkeys are ever switched on, remember that a
  credential registered on the github.io origin is bound to it and will not work on the new domain.
- **Search Console.** Add `<domain>` as a property and submit the new sitemap. The old property keeps
  its history.
- **Signed-in flow.** Sign in through the real button on the new domain with a throwaway account,
  confirm the dialog opens and the session survives a reload, then delete the account (that last step
  needs a database action; it cannot be done from the site).

## 7. The link to send

`https://<domain>/`

Before sending it, confirm by hand: the certificate is valid with no warning, Enforce HTTPS is on,
and the page source contains `id="ng-bank-summary"` and "Practise on the blueprint" — that is the
prerendered home, not a Pages placeholder.

---

## What the rehearsal found

Rehearsed on 7 December 2026 in a scratch copy of build 2e6ae72b, base rewritten from
`https://apdullah111.github.io/nursegulf` to a test domain, served at a root path, and crawled.

- Nothing in the built site hard-codes `github.io` except `robots.txt` and `sitemap.xml`. The app, the
  bundles and the CSS only ever used the `/nursegulf/` prefix, and all of it followed the base in the
  rehearsal. No runtime-built absolute URL was found: the module-preload helper, both bank loaders,
  the notes fetch and the route builder all read the same base.
- The legacy hash redirect (`#/pathway/snle` -> `/pathway/snle/`) is built from the same base, so it
  follows the switch. This was checked by reading the bundle, not in a browser.
- The feed fetches carry no site URL at all, so nothing in the feeds needs rewriting.
- The only way the switch breaks is if one of those three source files is missed, which is why the
  two `grep` checks above exist.
- The old address needs the shim in step 3; the shim was tested in the rehearsal and resolves to the
  real prerendered page.
