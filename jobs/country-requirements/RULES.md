# Rules for a country requirement file

These apply to every country file here, and to the page that renders them.

1. **No country-level figure where the country sets the figure per category.** Germany sets the
   language level per Land, the UAE sets experience per nursing title, Qatar sets it per scope of
   practice, the United Kingdom per regulator. No sentence states a figure for the country in those
   cases, and every figure carries the category it belongs to.
2. **Regulated first.** The file says first whether the profession is regulated in that country, with
   a source, before any route or level. `regulated_states` gives the four values;
   `regulated_route_not_published` is a finding, not the same as unregulated and not the same as unread.
3. **Unread stays unverified.** A field that was not read is marked `verified: false` with what was
   read and where. A field that was sought and not found says so, with the URLs tried.
4. **Cite the document, not just the URL.** Where a regulator serves hashed media files, quote the
   section and page as well.
5. **Regulator categories are not the adverts' title families.** Join them by a mapping that is
   written down and marked unverified until an advert states its own category.
6. **Licensing conditions are gate, never score.** Registration, the qualifying examination, primary
   source verification and any language proof are conditions of being licensed at all. They sit beside
   registration in the gate and are never scored against a CV.
7. **A figure from a text match carries the pattern, not the concept.** If a count came from
   searching advert text, the record states the pattern that produced it, so a reader can see whether
   the instrument measured the thing. On 9 Dec "82 adverts name DHA" was a case-insensitive substring
   match, and 80 of the 82 were the letters d-h-a inside "Abu Dhabi"; on word boundaries the figure was
   2. A count of a pattern presented as a count of a concept is the defect this rule exists for.
8. **Read the PDF layout text when the tables are the point.** A fetch or a text extraction drops
   tables and reports the document as read when it has only returned front matter. Four times on
   9 Dec a table was invisible to a fetch and complete under `pdftotext -layout`: the UAE PQR's
   nursing qualification table, its specialty list, the DHP eligibility table in Qatar, and Bahrain's
   per-title requirements. Download the document and read it as pages before concluding a table does
   not exist.
9. **A timestamp moves when the content moves.** `built_at` in each file is set by
   `python3 jobs/country-requirements/stamp.py`, which runs after any edit and before the commit.
   On 9 Dec DE.json grew by 5,806 bytes while `built_at` still read 11:23, so the page's "as of
   9 December" clause was backed by a clock that had not moved. A stale timestamp is worse than none,
   because it looks like provenance.
