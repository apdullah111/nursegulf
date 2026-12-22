/* /diplomas/  ·  what this section is, and why it is empty
 *
 * There is no diploma feed and never was: `public/diplomas/index.json` does not exist. Until now the
 * route rendered the courses list in its place, so a visitor who followed a link that said "free
 * nursing diplomas" was shown a hundred courses and no way to tell the difference. The copy below is
 * the page's own: it says the section is empty on purpose, says what was checked, and points at the
 * one thing that is free. One link, to the courses, and no count of anything.
 */
import React from 'react';

const BASE = (import.meta as any).env?.BASE_URL || '/';

export function Diplomas() {
  return (
    /* A <div>, not a <main>: the app shell already wraps every route body in <main className="wrap">
       (App.tsx), so this page was rendering a main inside a main. axe reported it as
       landmark-main-is-top-level plus landmark-no-duplicate-main on /diplomas/ and on nothing else,
       which is the signature of a second main rather than a missing one. The class is what carries
       the layout, so the element name changes and the page does not. */
    <div className="wrap">
      <h1>Professional diplomas</h1>
      <p className="sub">There are no free ones here yet, and that is deliberate.</p>
      <p>
        This section is for postgraduate nursing diplomas that cost you nothing. We looked, and every
        one we found charges tuition. The postgraduate nursing diplomas we checked in the UAE and
        Bahrain run from tens of thousands of dirhams to tens of thousands of dollars, and a diploma
        that is genuinely free from the body that awards it appears to be close to nonexistent.
      </p>
      <p>We would rather show you an empty page than a page of courses wearing the word diploma.</p>
      <p>
        What is free: more than a hundred courses and certificates from accredited bodies, where the
        certificate itself is free from the issuer.{' '}
        <a href={`${BASE}courses/`}>Browse the courses</a>.
      </p>
      <p>
        If you find a diploma that is free from the body that awards it, send it to us and it goes up.
      </p>
    </div>
  );
}
