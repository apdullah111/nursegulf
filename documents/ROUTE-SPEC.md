# Documents: the section, and what the app has to do with it

A top-level section of its own - **not** an extension of `/forms/`, which stays exactly as it is.
A nurse who needs the sick-leave form opens the site and taps Documents. It does not sit under
Pathways and it does not ask which licence someone is on.

Everything in this directory is data. There is no HTML here: the section is a route in the app,
and the app renders `documents/manifest.json` with the site's own components.

## The data

- `documents/catalog.json` - the curated list. One line per document: `id`, `title`, `title_ar`
  (Arabic form names, right-to-left), `line` (one short gloss), `country`, `purpose`, `authority`,
  `version`, `filename`, `url`, `format`. `purpose` is one of `licensure`, `exam`, `immigration`,
  `employment`, `leave`, `academic`, `clinical`.
- `documents/manifest.json` - written by `build.py emit`. Per row: `status`, `bytes`, `content_type`,
  `sha256`, `first_seen`, `last_verified`, `download` (`files/<sha256>.pdf`), plus `counts` and `log`.
- `documents/files/<sha256>.pdf` - the file itself, named by its hash, so a reissued form is a new file
  and the old one stays downloadable.
- `documents/build.py` - `fetch1..fetch6` (first mirror), `probe` (conditional re-check of every
  address), `emit` (writes the files, the manifest and the log). `all` runs the lot.
- `.github/workflows/documents-recheck.yml` - every five hours, commits only when a reader would see
  something different.

## The route

1. **Key.** `documents`. The router builds the path from the key, so the page lands on
   `/nursegulf/documents/` with no extra work.
2. **Nav entry.** In `src/App.tsx`, in the same list that holds `jobs`, `pathways`, `scholarships` and
   `courses` (the group that folds into the More sheet below 1120px), add:
   `{ key: 'documents', label: 'Documents', desc: 'Every official form a nurse has to print and sign', Icon: IconFileText }`
   and add `'documents'` to `SECONDARY` and to the route list the bottom bar and prerender walk.
   It is a destination, not a sub-item: reachable in one tap on a phone.
3. **Component.** `src/Documents.tsx`, modelled on `Jobs.tsx`: read `/nursegulf/documents/manifest.json`,
   then render. Do not fetch per card and do not render from the catalogue: the manifest is the thing
   whose dates are true.
4. **Prerender.** `scripts/prerender.mjs` must emit the section with its rows in the HTML, as it does
   for jobs and scholarships. A page that only exists after a fetch is invisible to a search engine
   and blank without JavaScript.

## The card

His words, twice: the text is brief - the form's title, and under it the download. The card face is
the title and the button, and nothing else.

```
Name of the form                     <- card title, --fs-card, 700
[ Download · PDF · 737 KB ]          <- thin button; format and size belong to the action
Details >                            <- one small control, closed by default
-----------------------------------  <- hairline
```

- Everything that used to sit on the face moves behind `Details`: issuing authority, the one-line
  gloss, country, the version printed on the form, the date it was checked, the format and size again,
  and the source address. Nothing is lost; none of it competes.

**The section is English only - not one Arabic word is rendered.** The catalogue keeps `title_ar` as
data for our own matching, but it never reaches the page: a form published only in Arabic carries the
English name we gave it, and the Arabic stays inside the PDF where it belongs. The same rule covers
the glosses and the purpose headings.
- The button carries the format and size because that is what the download is, not prose about it.
- One exception stays on the face: a file taken down at the publisher shows the warning where the
  button would be. That is the reason there is nothing to download, and hiding it would make the
  page lie.
- The download is `<a href={download} download={filename}>`. `filename` comes from the manifest and is
  readable (`SCFHS-trainee-leave-application-form.pdf`, `NOSI-form-44-buy-back-leave.pdf`), so it lands
  in Downloads with a name a person recognises. It must download on the tap, not open a viewer.
- Press state: `transform: scale(.965)` over 120ms plus a 2px progress hairline that runs once over
  420ms. It never blocks the download and never repeats on a second tap. Under
  `prefers-reduced-motion` it is a colour change only.
- Status: `ok` and `unverified` show the button (`unverified` puts the date the copy was read inside
  the fold). `changed`, `missing` and `retired` show no button and a short warning instead - a warning
  is the one thing that stays on the face, because it is why there is nothing to download.
- Surface, spacing and type come from `tokens.css` and `ui.css` - the same card treatment jobs and
  scholarships use, not a second scale. No new global CSS; anything page-scoped stays page-scoped.

## Layout

Search field, then country chips (Egypt, Saudi Arabia, United Arab Emirates, United States), then
country > purpose > cards. Search filters on the name, the Arabic name, the authority and the country,
and hides a country or purpose heading when nothing under it matches. One card per row at 390, two at
720, three at 1080.

## Deploy

    python3 documents/build.py fetch1 fetch2 fetch3 fetch4 fetch5 fetch6
    python3 documents/build.py probe
    python3 documents/build.py emit
    npm run build:site

`emit` refuses to write a manifest when a row is `ok` but has no file, and when the status counts do
not add up to the number of documents. Those two guards are why the headline numbers can be believed,
so do not route around them.

The PDFs are not in this patch - they are fetched, because every file is stored by its own sha256.
