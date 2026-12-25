import React from 'react';

/* Its own file so the pathway chunk can show the same page without importing the shell. */
export function NotFound({ path, go }: { path: string; go: (name: string, arg?: string) => void }) {
  return (
    <section className="sec">
      <div className="sec-head"><h1>Page not found</h1></div>
      <p className="sub">
        There is nothing at <b>/{path.replace(/\/+$/, '')}</b>. The address may be mistyped, or the
        page may have moved.
      </p>
      <div className="actions">
        <button className="btn p" onClick={() => go('home')}>Home</button>
        <button className="btn s" onClick={() => go('practice')}>Practise questions</button>
        <button className="btn s" onClick={() => go('pathways')}>Pathways</button>
      </div>
    </section>
  );
}
