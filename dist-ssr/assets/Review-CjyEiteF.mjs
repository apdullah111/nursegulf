import { jsxs, jsx, Fragment } from "react/jsx-runtime";
import { useMemo, useState, useEffect, useRef } from "react";
import { i as isCorrect, a as matrixRows, b as matrixColumns, c as bowtieBuckets } from "../prerender.mjs";
import { I as ItemView } from "./ItemView-D7-AR_5p.mjs";
import "react-dom/server";
import "@tabler/icons-react";
import "react-dom";
const LETTER = (i) => String.fromCharCode(65 + i);
const arr = (a) => Array.isArray(a) ? a.filter((x) => typeof x === "number" && x >= 0) : [];
function pickedLabels(item, a) {
  if (a === null || a === void 0) return [];
  switch (item.itemType) {
    case "mcq":
    case "case_study":
    case "cloze":
      return typeof a === "number" && a >= 0 ? [`${LETTER(a)}. ${item.options[a]}`] : [];
    case "sata":
    case "highlight":
      return arr(a).map((i) => `${LETTER(i)}. ${item.options[i]}`);
    case "matrix": {
      const rows = matrixRows(item);
      const cols = matrixColumns(item);
      return arr(a).map((c, r) => {
        var _a;
        return `${((_a = rows[r]) == null ? void 0 : _a.label) ?? `Row ${r + 1}`} → ${cols[c] ?? `column ${c + 1}`}`;
      });
    }
    case "bowtie": {
      const buckets = bowtieBuckets(item);
      const picks = arr(a);
      const out = [];
      buckets.forEach((b, k) => {
        const got = [picks[k * 2], picks[k * 2 + 1]].filter((x) => typeof x === "number" && x >= 0);
        out.push(`${b.name}: ${got.length ? got.map((i) => item.options[i]).join(" · ") : "nothing selected"}`);
      });
      return out;
    }
    default:
      return arr(a).map((i) => `${LETTER(i)}. ${item.options[i]}`);
  }
}
const pickedIdx = (a) => {
  if (a === null || a === void 0) return [];
  if (typeof a === "number") return a >= 0 ? [a] : [];
  return arr(a);
};
function wrongPicks(item, a) {
  const key = new Set(item.correctIndices);
  if (item.itemType === "matrix") {
    const rows = matrixRows(item);
    return arr(a).filter((c, r) => rows[r] && c !== rows[r].correct);
  }
  return pickedIdx(a).filter((i) => !key.has(i));
}
function missedKey(item, a) {
  if (item.itemType === "matrix") return [];
  const picked = new Set(pickedIdx(a));
  return item.correctIndices.filter((i) => !picked.has(i));
}
function correctLabels(item, a) {
  if (item.itemType === "matrix") {
    const rows = matrixRows(item);
    const cols = matrixColumns(item);
    return rows.map((r, k) => `${r.label} → ${cols[r.correct] ?? `column ${r.correct + 1}`}${arr(a)[k] === r.correct ? "" : "  (you chose " + (cols[arr(a)[k]] ?? "nothing") + ")"}`);
  }
  if (item.itemType === "bowtie") {
    return bowtieBuckets(item).map((b) => `${b.name}: ${b.correct.map((i) => item.options[i]).join(" · ")}`);
  }
  return item.correctIndices.map((i) => `${LETTER(i)}. ${item.options[i]}`);
}
function Review({ items, answers, title }) {
  const rows = useMemo(
    () => items.map((it) => {
      const a = answers[it.id] ?? null;
      const ok = isCorrect(it, a);
      return { it, a, ok, skipped: a === null || a === void 0 };
    }),
    [items, answers]
  );
  const wrong = rows.filter((r) => !r.ok && !r.skipped);
  const skipped = rows.filter((r) => r.skipped);
  const right = rows.filter((r) => r.ok);
  const [filter, setFilter] = useState("all");
  const order = useMemo(() => {
    if (filter === "wrong") return wrong;
    if (filter === "skipped") return skipped;
    if (filter === "right") return right;
    return [...wrong, ...skipped, ...right];
  }, [filter, wrong, skipped, right]);
  const [pos, setPos] = useState(0);
  useEffect(() => {
    setPos(0);
  }, [filter]);
  const stripRef = useRef(null);
  const cardRef = useRef(null);
  const row = order[Math.min(pos, Math.max(0, order.length - 1))];
  useEffect(() => {
    const s = stripRef.current;
    if (!s) return;
    const el = s.querySelector(".rv-chip.cur");
    if (!el) return;
    const sr = s.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    s.scrollLeft += er.left - sr.left - sr.width / 2 + er.width / 2;
  }, [pos, filter]);
  const goTo = (n) => {
    setPos(Math.max(0, Math.min(order.length - 1, n)));
    const c = cardRef.current;
    if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: "start" });
  };
  const tab = (key, label, n) => /* @__PURE__ */ jsxs("button", { className: "rv-tab" + (filter === key ? " on" : ""), onClick: () => setFilter(key), children: [
    label,
    " ",
    /* @__PURE__ */ jsx("b", { children: n })
  ] });
  if (!rows.length) return null;
  return /* @__PURE__ */ jsxs("div", { className: "card pad rv", ref: cardRef, children: [
    /* @__PURE__ */ jsxs("div", { className: "rv-head", children: [
      /* @__PURE__ */ jsx("div", { children: /* @__PURE__ */ jsx("h3", { style: { marginBottom: 4 }, children: "Review every question" }) }),
      /* @__PURE__ */ jsxs("div", { className: "rv-tabs", children: [
        tab("all", "All", rows.length),
        tab("wrong", "Wrong", wrong.length),
        tab("skipped", "Skipped", skipped.length),
        tab("right", "Correct", right.length)
      ] })
    ] }),
    order.length === 0 ? /* @__PURE__ */ jsx("p", { className: "note", style: { marginTop: 14 }, children: filter === "wrong" ? "Nothing wrong in this attempt." : filter === "skipped" ? "Nothing skipped in this attempt." : "Nothing correct in this attempt." }) : /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("div", { className: "rv-nav", children: [
        /* @__PURE__ */ jsx("button", { className: "rv-step", onClick: () => goTo(pos - 1), disabled: pos === 0, "aria-label": "Previous question", children: "‹ Prev" }),
        /* @__PURE__ */ jsxs("span", { className: "rv-count", children: [
          "Question ",
          /* @__PURE__ */ jsx("b", { children: pos + 1 }),
          " of ",
          order.length,
          row && /* @__PURE__ */ jsx("span", { className: "pill " + (row.ok ? "g" : row.skipped ? "a" : "r"), style: { marginLeft: 10 }, children: row.ok ? "Correct" : row.skipped ? "Skipped" : "Wrong" })
        ] }),
        /* @__PURE__ */ jsx("button", { className: "rv-step", onClick: () => goTo(pos + 1), disabled: pos >= order.length - 1, "aria-label": "Next question", children: "Next ›" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "rv-strip", ref: stripRef, children: order.map((r, k) => /* @__PURE__ */ jsx(
        "button",
        {
          className: "rv-chip" + (k === pos ? " cur" : "") + (r.ok ? " ok" : r.skipped ? " sk" : " bad"),
          onClick: () => goTo(k),
          title: r.ok ? "Correct" : r.skipped ? "Skipped" : "Wrong",
          children: k + 1
        },
        r.it.id
      )) }),
      row && /* @__PURE__ */ jsx(ReviewItem, { row, n: pos + 1, total: order.length, title })
    ] })
  ] });
}
function ReviewItem({ row, n, total, title }) {
  const { it, a, ok, skipped } = row;
  const picks = pickedLabels(it, a);
  const bad = wrongPicks(it, a);
  const missed = missedKey(it, a);
  const key = it.correctIndices;
  const others = Object.keys(it.wrongExplanations).map(Number).filter((i) => !bad.includes(i)).filter((i) => (it.wrongExplanations[i] || "").trim()).sort((x, y) => x - y);
  return /* @__PURE__ */ jsxs("div", { className: "rv-body", children: [
    /* @__PURE__ */ jsxs("div", { className: "rv-verdict " + (ok ? "ok" : skipped ? "sk" : "bad"), children: [
      ok ? /* @__PURE__ */ jsx("b", { children: "You answered this one correctly." }) : skipped ? /* @__PURE__ */ jsx("b", { children: "You left this question blank. A blank scores as incorrect." }) : /* @__PURE__ */ jsx("b", { children: "This one was wrong." }),
      /* @__PURE__ */ jsxs("div", { className: "rv-verdict-rows", children: [
        !skipped && /* @__PURE__ */ jsxs("div", { className: "rv-line", children: [
          /* @__PURE__ */ jsx("span", { className: "rv-tag you", children: "Your answer" }),
          /* @__PURE__ */ jsx("span", { className: "rv-val", children: picks.join("  ·  ") || "—" })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "rv-line", children: [
          /* @__PURE__ */ jsx("span", { className: "rv-tag key", children: "Correct answer" }),
          /* @__PURE__ */ jsx("span", { className: "rv-val", children: correctLabels(it, a).join("  ·  ") })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx(ItemView, { item: it, answer: a, onChange: () => {
    }, mode: "app", disabled: true, reveal: true, letters: true }),
    it.itemType === "matrix" && /* @__PURE__ */ jsxs("div", { className: "rv-why", children: [
      /* @__PURE__ */ jsxs("section", { className: "expl-block rv-rows", children: [
        /* @__PURE__ */ jsx("h4", { children: "Row by row" }),
        /* @__PURE__ */ jsx("ul", { children: matrixRows(it).map((r, k) => {
          const cols = matrixColumns(it);
          const mine = arr(a)[k];
          const good = mine === r.correct;
          return /* @__PURE__ */ jsxs("li", { className: good ? "ok" : "bad", children: [
            /* @__PURE__ */ jsx("span", { className: "rv-row-label", children: r.label }),
            /* @__PURE__ */ jsxs("span", { className: "rv-row-pick", children: [
              good ? "✓" : "✗",
              " you: ",
              cols[mine] ?? "blank",
              " · correct: ",
              cols[r.correct]
            ] })
          ] }, k);
        }) })
      ] }),
      /* @__PURE__ */ jsxs("section", { className: "expl-block expl-right", children: [
        /* @__PURE__ */ jsx("h4", { children: "Why this is right" }),
        /* @__PURE__ */ jsx("p", { children: it.explanationCorrect })
      ] }),
      (it.rowNotes || []).length > 0 && /* @__PURE__ */ jsxs("section", { className: "expl-block expl-wrong", children: [
        /* @__PURE__ */ jsx("h4", { children: "Notes on the rows" }),
        /* @__PURE__ */ jsx("ul", { children: (it.rowNotes || []).map((note, k) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsx("span", { className: "expl-why", children: note }) }, k)) })
      ] })
    ] }),
    !ok && it.itemType !== "matrix" && /* @__PURE__ */ jsxs("div", { className: "rv-why", children: [
      bad.some((i) => (it.wrongExplanations[i] || "").trim()) && /* @__PURE__ */ jsxs("section", { className: "expl-block rv-wrong", children: [
        /* @__PURE__ */ jsx("h4", { children: bad.length > 1 ? "Why your choices are wrong" : "Why your choice is wrong" }),
        /* @__PURE__ */ jsx("ul", { children: bad.map((i) => /* @__PURE__ */ jsxs("li", { children: [
          /* @__PURE__ */ jsxs("span", { className: "expl-opt", children: [
            LETTER(i),
            ". ",
            it.options[i]
          ] }),
          /* @__PURE__ */ jsx("span", { className: "expl-why", children: it.wrongExplanations[i] || "No explanation recorded for this option." })
        ] }, i)) })
      ] }),
      bad.length === 0 && /* @__PURE__ */ jsxs("section", { className: "expl-block rv-wrong", children: [
        /* @__PURE__ */ jsx("h4", { children: "What went wrong" }),
        /* @__PURE__ */ jsxs("p", { children: [
          "Nothing you picked was wrong on its own; the answer was still incomplete.",
          " ",
          missed.length > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [
            "You missed ",
            missed.map((i) => `${LETTER(i)}. ${it.options[i]}`).join("; "),
            "."
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("section", { className: "expl-block expl-right", children: [
        /* @__PURE__ */ jsx("h4", { children: key.length > 1 ? "Why these are right" : "Why this is right" }),
        /* @__PURE__ */ jsx("p", { children: it.explanationCorrect })
      ] })
    ] }),
    ok && it.itemType !== "matrix" && /* @__PURE__ */ jsx("div", { className: "rv-why", children: /* @__PURE__ */ jsxs("section", { className: "expl-block expl-right", children: [
      /* @__PURE__ */ jsx("h4", { children: key.length > 1 ? "Why these are right" : "Why this is right" }),
      /* @__PURE__ */ jsx("p", { children: it.explanationCorrect })
    ] }) }),
    others.length > 0 && it.itemType !== "matrix" && /* @__PURE__ */ jsxs("section", { className: "expl-block expl-wrong rv-others", children: [
      /* @__PURE__ */ jsx("h4", { children: "Why the other options are wrong" }),
      /* @__PURE__ */ jsx("ul", { children: others.map((i) => /* @__PURE__ */ jsxs("li", { children: [
        /* @__PURE__ */ jsxs("span", { className: "expl-opt", children: [
          LETTER(i),
          ". ",
          it.options[i]
        ] }),
        /* @__PURE__ */ jsx("span", { className: "expl-why", children: it.wrongExplanations[i] })
      ] }, i)) })
    ] }),
    it.keyPoint && /* @__PURE__ */ jsxs("section", { className: "expl-block expl-key", children: [
      /* @__PURE__ */ jsx("h4", { children: "Key point" }),
      /* @__PURE__ */ jsx("p", { children: it.keyPoint })
    ] }),
    /* @__PURE__ */ jsxs("p", { className: "rv-foot", children: [
      title ? title + " · " : "",
      "Question ",
      n,
      " of ",
      total,
      " · ",
      it.section.replace(/_/g, " "),
      it.topic ? " · " + it.topic.replace(/_/g, " ") : ""
    ] })
  ] });
}
export {
  Review
};
