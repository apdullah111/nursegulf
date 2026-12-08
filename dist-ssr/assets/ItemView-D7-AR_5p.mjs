import { jsxs, jsx, Fragment } from "react/jsx-runtime";
import { useRef, useState, useEffect } from "react";
import { i as isCorrect, b as matrixColumns, a as matrixRows, d as bowtieColumns, c as bowtieBuckets } from "../prerender.mjs";
const INSTRUCTION = {
  mcq: "Select the one best answer.",
  case_study: "Select the one best answer.",
  sata: "Select all that apply.",
  cloze: "Complete the sentence by choosing from the list of options.",
  highlight: "Click to highlight the finding that answers the instruction.",
  matrix: "For each row, select one option.",
  bowtie: "Complete the grid. Each column takes two selections."
};
function segments(stem, options) {
  const hits = [];
  options.forEach((phrase, opt) => {
    if (!phrase) return;
    const at = stem.indexOf(phrase);
    if (at >= 0) hits.push({ start: at, end: at + phrase.length, opt });
  });
  hits.sort((a, b) => a.start - b.start);
  const out = [];
  let cursor = 0;
  hits.forEach((h) => {
    if (h.start < cursor) return;
    if (h.start > cursor) out.push({ text: stem.slice(cursor, h.start) });
    out.push({ text: stem.slice(h.start, h.end), opt: h.opt });
    cursor = h.end;
  });
  if (cursor < stem.length) out.push({ text: stem.slice(cursor) });
  return { parts: out, found: hits.length };
}
const KEY = /\b(first|initial|priority|prioritize|most|best|immediately|next|correct|highest|lowest|least|require|requires)\b/i;
function boldKey(text) {
  const m = KEY.exec(text);
  if (!m) return text;
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    text.slice(0, m.index),
    /* @__PURE__ */ jsx("b", { children: m[0] }),
    text.slice(m.index + m[0].length)
  ] });
}
function splitAsk(stem) {
  const parts = stem.trim().split(new RegExp("(?<=[.?])\\s+")).filter(Boolean);
  if (parts.length < 2) return { context: "", ask: stem.trim() };
  return { context: parts.slice(0, -1).join(" "), ask: parts[parts.length - 1] };
}
function BowtieDiagram({ children, version }) {
  const ref = useRef(null);
  const [lines, setLines] = useState([]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const slots = (sel) => Array.from(el.querySelectorAll(sel));
      const left = slots(".bt-left .bt-slot");
      const mid = slots(".bt-centre .bt-slot");
      const right = slots(".bt-right .bt-slot");
      const edge = (n, side) => {
        const r = n.getBoundingClientRect();
        return { x: (side === "r" ? r.right : r.left) - box.left, y: r.top - box.top + r.height / 2 };
      };
      const out = [];
      const centre = el.querySelector(".bt-centre");
      if (centre && (left.length || right.length)) {
        const c = centre.getBoundingClientRect();
        const clampY = (y) => Math.min(Math.max(y, c.top + 10 - box.top), c.bottom - 10 - box.top);
        left.forEach((l) => {
          const a = edge(l, "r");
          out.push({ x1: a.x, y1: a.y, x2: c.left - box.left, y2: clampY(a.y) });
        });
        right.forEach((r) => {
          const b = edge(r, "l");
          out.push({ x1: c.right - box.left, y1: clampY(b.y), x2: b.x, y2: b.y });
        });
      } else {
        mid.forEach((m) => {
          left.forEach((l) => {
            const a = edge(l, "r");
            const b = edge(m, "l");
            out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
          });
          right.forEach((r) => {
            const a = edge(m, "r");
            const b = edge(r, "l");
            out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
          });
        });
      }
      setLines(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [version]);
  return /* @__PURE__ */ jsxs("div", { className: "bt-diagram", ref, children: [
    /* @__PURE__ */ jsx("svg", { className: "bt-lines", "aria-hidden": "true", children: lines.map((l, i) => /* @__PURE__ */ jsx("line", { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 }, i)) }),
    children
  ] });
}
function ItemView({ item, answer, onChange, mode, reveal, disabled, hideContext, letters, struck = [], onStrike, maxSelections = 0, onMaxHit }) {
  const isCase = !!item.caseId;
  const type = item.itemType;
  const offFormat = mode !== "exam" && item.track === "gulf" && item.itemType !== "mcq";
  const offTag = offFormat ? /* @__PURE__ */ jsx("p", { className: "iv-off", children: "Not exam format" }) : null;
  const correctSet = new Set(item.correctIndices);
  const chosen = (i) => Array.isArray(answer) ? answer.includes(i) : answer === i;
  const instruction = INSTRUCTION[type] || INSTRUCTION.mcq;
  if (type === "mcq" || type === "case_study" || type === "sata") {
    const multi = type === "sata";
    const ask = splitAsk(item.stem);
    const set = (i) => {
      if (disabled) return;
      if (multi) {
        const list = Array.isArray(answer) ? [...answer] : [];
        if (list.includes(i)) {
          onChange(list.filter((x) => x !== i));
          return;
        }
        if (maxSelections > 0 && list.length >= maxSelections) {
          onMaxHit == null ? void 0 : onMaxHit();
          return;
        }
        onChange([...list, i]);
      } else {
        onChange(i);
      }
    };
    return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
      offTag,
      !isCase && !hideContext && ask.context && /* @__PURE__ */ jsx("p", { className: "iv-stem", children: ask.context }),
      !isCase && /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
        /* @__PURE__ */ jsxs("span", { children: [
          boldKey(ask.ask),
          multi && !/select all that apply/i.test(ask.ask) && /* @__PURE__ */ jsx("b", { children: " Select all that apply." })
        ] })
      ] }),
      /* @__PURE__ */ jsx("ul", { className: "iv-opts", role: multi ? "group" : "radiogroup", "aria-label": "Answer choices", children: item.options.map((opt, i) => {
        const sel = chosen(i);
        const ok = reveal && correctSet.has(i);
        const bad = reveal && sel && !correctSet.has(i);
        const mark = multi && reveal ? ok && sel ? "+1" : sel ? "-1" : ok ? "missed" : "" : "";
        return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs(
          "label",
          {
            onContextMenu: onStrike ? (e) => {
              e.preventDefault();
              onStrike(i);
            } : void 0,
            className: "iv-opt" + (struck.includes(i) ? " struck" : "") + (sel ? " sel" : "") + (ok ? " ok" : "") + (bad ? " bad" : "") + (multi && reveal && ok && sel ? " earned" : "") + (multi && reveal && ok && !sel ? " missed" : "") + (multi && reveal && !ok && sel ? " cost" : ""),
            children: [
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: multi ? "checkbox" : "radio",
                  name: item.id,
                  checked: sel,
                  disabled,
                  onChange: () => set(i)
                }
              ),
              /* @__PURE__ */ jsxs("span", { className: "iv-n", children: [
                letters ? String.fromCharCode(65 + i) : i + 1,
                "."
              ] }),
              /* @__PURE__ */ jsx("span", { className: "iv-text", children: opt }),
              mark && /* @__PURE__ */ jsx("span", { className: "iv-mark " + (mark === "+1" ? "earned" : mark === "-1" ? "cost" : "missed"), children: mark })
            ]
          }
        ) }, i);
      }) })
    ] });
  }
  if (type === "highlight") {
    const { parts, found } = segments(item.stem, item.options);
    const picked = Array.isArray(answer) ? answer : [];
    const hits = item.correctIndices.filter((x) => picked.includes(x)).length;
    const toggle = (i) => {
      if (disabled) return;
      const list = Array.isArray(answer) ? [...answer] : [];
      onChange(list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);
    };
    return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
      offTag,
      !isCase && /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
        instruction
      ] }),
      hideContext && found > 0 && /* @__PURE__ */ jsx("ul", { className: "iv-opts", children: item.options.map((opt, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs(
        "button",
        {
          type: "button",
          className: "iv-opt" + (chosen(i) ? " sel" : "") + (reveal && correctSet.has(i) ? " ok" : "") + (reveal && chosen(i) && !correctSet.has(i) ? " bad" : ""),
          onClick: () => toggle(i),
          "aria-pressed": chosen(i),
          children: [
            /* @__PURE__ */ jsxs("span", { className: "iv-n", children: [
              letters ? String.fromCharCode(65 + i) : i + 1,
              "."
            ] }),
            /* @__PURE__ */ jsx("span", { className: "iv-text", children: opt })
          ]
        }
      ) }, i)) }),
      hideContext ? null : found > 0 ? /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx("p", { className: "iv-hl", children: parts.map(
          (p, k) => p.opt === void 0 ? /* @__PURE__ */ jsx("span", { children: p.text }, k) : /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              className: "iv-hl-seg" + (chosen(p.opt) ? " sel" : "") + (reveal && correctSet.has(p.opt) ? " ok" : "") + (reveal && chosen(p.opt) && !correctSet.has(p.opt) ? " bad" : ""),
              onClick: () => toggle(p.opt),
              "aria-pressed": chosen(p.opt),
              "aria-label": reveal ? `${p.text}: ${chosen(p.opt) ? correctSet.has(p.opt) ? "selected, correct" : "selected, wrong" : correctSet.has(p.opt) ? "correct, not selected" : "not selected"}` : void 0,
              children: p.text
            },
            k
          )
        ) }),
        reveal && correctSet.size > 0 && /* @__PURE__ */ jsxs("p", { className: "iv-hl-score", role: "status", children: [
          hits,
          " of ",
          correctSet.size,
          " findings"
        ] })
      ] }) : /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx("p", { className: "iv-stem", children: item.stem }),
        /* @__PURE__ */ jsx("ul", { className: "iv-opts", children: item.options.map((opt, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs(
          "button",
          {
            type: "button",
            className: "iv-opt" + (chosen(i) ? " sel" : "") + (reveal && correctSet.has(i) ? " ok" : ""),
            onClick: () => toggle(i),
            "aria-pressed": chosen(i),
            children: [
              /* @__PURE__ */ jsxs("span", { className: "iv-n", children: [
                letters ? String.fromCharCode(65 + i) : i + 1,
                "."
              ] }),
              /* @__PURE__ */ jsx("span", { className: "iv-text", children: opt })
            ]
          }
        ) }, i)) })
      ] })
    ] });
  }
  if (type === "cloze") {
    const blank = /_{2,}|\[\s*\]/.exec(item.stem);
    const before = blank ? item.stem.slice(0, blank.index) : item.stem;
    const after = blank ? item.stem.slice(blank.index + blank[0].length) : "";
    return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
      offTag,
      !isCase && /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
        /* @__PURE__ */ jsx("span", { children: instruction })
      ] }),
      isCase && /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
        /* @__PURE__ */ jsx("span", { children: boldKey(item.stem) })
      ] }),
      !isCase && /* @__PURE__ */ jsxs("p", { className: "iv-stem iv-cloze", children: [
        before,
        /* @__PURE__ */ jsxs(
          "select",
          {
            className: "iv-select" + (reveal ? isCorrect(item, answer) ? " ok" : " bad" : ""),
            value: typeof answer === "number" ? answer : "",
            disabled,
            onChange: (e) => onChange(e.target.value === "" ? null : Number(e.target.value)),
            "aria-label": "Choose one option",
            children: [
              /* @__PURE__ */ jsx("option", { value: "", children: "Select…" }),
              item.options.map((o, i) => /* @__PURE__ */ jsx("option", { value: i, children: o }, i))
            ]
          }
        ),
        after
      ] }),
      isCase && /* @__PURE__ */ jsx("ul", { className: "iv-opts", children: item.options.map((opt, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("label", { className: "iv-opt" + (chosen(i) ? " sel" : "") + (reveal && correctSet.has(i) ? " ok" : "") + (reveal && chosen(i) && !correctSet.has(i) ? " bad" : ""), children: [
        /* @__PURE__ */ jsx("input", { type: "radio", name: item.id, checked: chosen(i), disabled, onChange: () => onChange(i) }),
        /* @__PURE__ */ jsxs("span", { className: "iv-n", children: [
          letters ? String.fromCharCode(65 + i) : i + 1,
          "."
        ] }),
        /* @__PURE__ */ jsx("span", { className: "iv-text", children: opt })
      ] }) }, i)) }),
      reveal && !isCorrect(item, answer) && /* @__PURE__ */ jsxs("p", { className: "iv-note", children: [
        "Correct: ",
        item.options[item.correctIndex]
      ] })
    ] });
  }
  if (type === "matrix") {
    const cols = matrixColumns(item);
    const rows = matrixRows(item);
    const ask = splitAsk(item.stem);
    const picks = Array.isArray(answer) ? answer : rows.map(() => -1);
    const set = (row, col) => {
      if (disabled) return;
      const next = rows.map((_, i) => i === row ? col : picks[i] ?? -1);
      onChange(next);
    };
    return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
      offTag,
      !isCase && !hideContext && ask.context && /* @__PURE__ */ jsx("p", { className: "iv-stem", children: ask.context }),
      /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
        /* @__PURE__ */ jsx("span", { children: isCase ? item.stem : boldKey(ask.ask) })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "iv-matrix-wrap", children: /* @__PURE__ */ jsxs("table", { className: "iv-matrix", children: [
        /* @__PURE__ */ jsx("caption", { className: "iv-matrix-cap", children: "Each row needs one selection." }),
        /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { scope: "col", children: "Assessment Findings" }),
          cols.map((c) => /* @__PURE__ */ jsx("th", { scope: "col", children: c }, c))
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { children: rows.map((r, ri) => /* @__PURE__ */ jsxs("tr", { className: reveal ? picks[ri] === r.correct ? "ok" : "bad" : "", children: [
          /* @__PURE__ */ jsx("th", { scope: "row", children: r.label }),
          cols.map((_, ci) => /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsxs("label", { className: "iv-cell", children: [
            /* @__PURE__ */ jsx(
              "input",
              {
                type: "radio",
                name: `${item.id}-r${ri}`,
                checked: picks[ri] === ci,
                disabled,
                onChange: () => set(ri, ci)
              }
            ),
            reveal && r.correct === ci && /* @__PURE__ */ jsx("span", { className: "iv-cell-mark", "aria-hidden": true, children: "✓" }),
            /* @__PURE__ */ jsx("span", { className: "iv-cell-label", children: cols[ci] })
          ] }) }, ci))
        ] }, ri)) })
      ] }) }),
      /* @__PURE__ */ jsx("p", { className: "iv-note", children: "Note: each row must have 1 response option selected." })
    ] });
  }
  if (type === "bowtie") {
    const cols = bowtieColumns(item);
    bowtieBuckets(item);
    const ask = splitAsk(item.stem);
    if (!cols.length) {
      const need = item.correctIndices.length;
      const picks2 = Array.isArray(answer) ? answer.filter((n) => n >= 0) : [];
      const toggle = (i) => {
        if (disabled) return;
        onChange(picks2.includes(i) ? picks2.filter((x) => x !== i) : [...picks2, i]);
      };
      return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
        offTag,
        !isCase && /* @__PURE__ */ jsx("p", { className: "iv-stem", children: item.stem }),
        /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
          /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
          "Select the ",
          need,
          " that apply."
        ] }),
        /* @__PURE__ */ jsx("ul", { className: "iv-opts", children: item.options.map((opt, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("label", { className: "iv-opt" + (picks2.includes(i) ? " sel" : "") + (reveal && correctSet.has(i) ? " ok" : "") + (reveal && picks2.includes(i) && !correctSet.has(i) ? " bad" : ""), children: [
          /* @__PURE__ */ jsx("input", { type: "checkbox", checked: picks2.includes(i), disabled, onChange: () => toggle(i) }),
          /* @__PURE__ */ jsxs("span", { className: "iv-n", children: [
            letters ? String.fromCharCode(65 + i) : i + 1,
            "."
          ] }),
          /* @__PURE__ */ jsx("span", { className: "iv-text", children: opt })
        ] }) }, i)) }),
        /* @__PURE__ */ jsxs("p", { className: "iv-note", children: [
          "Note: ",
          need,
          " selections are required.",
          reveal ? ` Correct selections: ${item.correctIndices.map((i) => i + 1).join(", ")}.` : ""
        ] })
      ] });
    }
    const slots = [];
    cols.forEach((c, ci) => {
      for (let k = 0; k < c.count; k++) slots.push({ col: ci, k });
    });
    const picks = slots.map((_, i) => Array.isArray(answer) ? Number(answer[i] ?? -1) : -1);
    const setSlot = (slot, value) => {
      if (disabled) return;
      const next = [...picks];
      next[slot] = value;
      onChange(next);
    };
    const used = new Set(picks.filter((n) => n >= 0));
    const rank = (name) => {
      const n = name.toLowerCase();
      return n.includes("action") ? 0 : n.includes("condition") || n.includes("complication") ? 1 : 2;
    };
    const bucketOf = (name) => {
      const n = name.toLowerCase();
      if (n.includes("action")) return "left";
      if (n.includes("condition") || n.includes("complication")) return "centre";
      return "right";
    };
    const slotFor = (col) => slots.map((sl, si) => ({ sl, si })).filter((x) => x.sl.col === col);
    const place = (chip) => {
      if (disabled) return;
      const free = picks.findIndex((v) => v < 0);
      if (free >= 0) setSlot(free, chip);
    };
    const slotLabel = (name) => {
      const n = name.toLowerCase();
      if (n.includes("action")) return "Action to Take";
      if (n.includes("parameter") || n.includes("monitor")) return "Parameter to Monitor";
      return name;
    };
    const renderSlot = (col, name) => slotFor(col).map(({ si }) => {
      const value = picks[si];
      const filled = value >= 0;
      return /* @__PURE__ */ jsx(
        "button",
        {
          type: "button",
          className: "bt-slot" + (filled ? " filled" : ""),
          onClick: () => setSlot(si, -1),
          onDragOver: (e) => {
            e.preventDefault();
          },
          onDrop: (e) => {
            e.preventDefault();
            const v = Number(e.dataTransfer.getData("text/plain"));
            if (Number.isFinite(v) && v >= 0) setSlot(si, v);
          },
          "aria-label": filled ? `${slotLabel(name)}: ${item.options[value]}` : `Empty ${slotLabel(name)}`,
          children: filled ? item.options[value] : slotLabel(name)
        },
        si
      );
    });
    return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
      offTag,
      !isCase && ask.context && /* @__PURE__ */ jsx("p", { className: "iv-stem", children: ask.context }),
      /* @__PURE__ */ jsxs("p", { className: "iv-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "iv-arrow", "aria-hidden": true, children: "➤" }),
        /* @__PURE__ */ jsx("span", { children: isCase ? item.stem : boldKey(ask.ask) })
      ] }),
      /* @__PURE__ */ jsx(BowtieDiagram, { version: picks.join(",") + cols.map((c) => c.name).join("|"), children: cols.map((c, ci) => ({ c, ci })).sort((a, b) => rank(a.c.name) - rank(b.c.name)).map(({ c, ci }) => /* @__PURE__ */ jsx("div", { className: "bt-col bt-" + bucketOf(c.name), children: renderSlot(ci, c.name) }, c.name)) }),
      /* @__PURE__ */ jsx("div", { className: "bt-bank", role: "group", "aria-label": "Choices to place", children: item.options.map((o, i) => /* @__PURE__ */ jsx(
        "button",
        {
          type: "button",
          className: "bt-chip" + (used.has(i) ? " used" : ""),
          draggable: !disabled && !used.has(i),
          onDragStart: (e) => e.dataTransfer.setData("text/plain", String(i)),
          onClick: () => place(i),
          disabled: disabled || used.has(i),
          children: o
        },
        i
      )) }),
      /* @__PURE__ */ jsxs("p", { className: "iv-note", children: [
        "Note: ",
        slots.length,
        " selections in total. Click a choice to place it, or drag it into a box."
      ] })
    ] });
  }
  return /* @__PURE__ */ jsxs("div", { className: "iv iv-" + mode, children: [
    offTag,
    /* @__PURE__ */ jsx("p", { className: "iv-stem", children: item.stem }),
    /* @__PURE__ */ jsx("ul", { className: "iv-opts", children: item.options.map((opt, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("label", { className: "iv-opt" + (chosen(i) ? " sel" : ""), children: [
      /* @__PURE__ */ jsx("input", { type: "radio", name: item.id, checked: chosen(i), disabled, onChange: () => onChange(i) }),
      /* @__PURE__ */ jsxs("span", { className: "iv-n", children: [
        letters ? String.fromCharCode(65 + i) : i + 1,
        "."
      ] }),
      /* @__PURE__ */ jsx("span", { className: "iv-text", children: opt })
    ] }) }, i)) })
  ] });
}
export {
  ItemView as I
};
