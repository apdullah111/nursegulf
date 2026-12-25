/** Reading a page's ordered procedure. Its own module, and its only import is a type, so a node
 *  harness can call the same function the page calls without dragging the page's CSS in. */
import type { Page, Step } from './pathways';

/**
 * The steps of a page's procedure, in order, whatever kind it declared. A section-kind page gives
 * that section's steps; a sections-kind page gives one step per listed section, titled as the
 * section is titled; a page that is not a procedure gives nothing, and a plan for its destination
 * takes its spine from another page.
 */
export function procedureSteps(page: Page): { n: string; title: string; who?: string; checked?: string; gap?: string; note?: boolean }[] {
  const decl = page.planProcedure;
  if (decl === 'none') return [];
  const byId = (id: string) => page.sections.find((s) => s.id === id);
  /* A procedure step is sometimes a table rather than prose: the SNLE page's first step is the
     eight-step table, with who runs each one. The table is the sequence, so its rows are the steps -
     reading the page's own table rather than restating it is what keeps a plan from drifting off the
     page it came from. */
  const fromStep = (st: Step) => {
    const head = st.table?.head || [];
    const stepCol = head.findIndex((h) => /^step$/i.test(h.trim()));
    if (stepCol >= 0 && st.table) {
      const whoCol = head.findIndex((h) => /who/i.test(h));
      return st.table.rows
        .filter((r) => r[stepCol] && r[stepCol].trim())
        .map((r) => ({ n: (r[0] || '').trim(), title: r[stepCol].trim(), ...(whoCol >= 0 && r[whoCol] ? { who: r[whoCol].trim() } : {}) }));
    }
    const checked = (st.facts || []).map((f) => f.checked).filter(Boolean).pop();
    /* A step with a gap and no list of actions is a warning about the order, not something a reader
       does: it becomes a note beside the plan instead of a numbered step, so the numbering counts
       only actions. */
    const isNote = Boolean(st.gap) && !st.table && !(st.list || []).length;
    return [{ n: st.n, title: st.title, ...(checked ? { checked } : {}), ...(st.gap ? { gap: st.gap } : {}), ...(isNote ? { note: true } : {}) }];
  };
  if ('section' in decl) {
    const sec = byId(decl.section);
    return (sec?.steps || []).flatMap(fromStep);
  }
  return decl.sections
    .map((id, i) => {
      const sec = byId(id);
      if (!sec) return null;
      return { n: String(i + 1), title: sec.title };
    })
    .filter(Boolean) as { n: string; title: string }[];
}
