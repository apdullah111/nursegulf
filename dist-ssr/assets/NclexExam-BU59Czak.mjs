import { jsx, jsxs } from "react/jsx-runtime";
import { useMemo, useState, useEffect, useRef } from "react";
import { m as markSeen, S as SPECS } from "../prerender.mjs";
import { I as ItemView } from "./ItemView-D7-AR_5p.mjs";
import "react-dom/server";
import "@tabler/icons-react";
import "react-dom";
const CANDIDATE = "Practice candidate";
const MAX_ITEMS = SPECS.nclex.maxItems;
const pad = (n) => String(Math.max(0, n)).padStart(2, "0");
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1e3));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s % 3600 / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};
const answered = (a) => {
  if (a === null || a === void 0) return false;
  if (Array.isArray(a)) return a.some((x) => x >= 0);
  return a >= 0;
};
const Calc = () => /* @__PURE__ */ jsxs("svg", { width: "14", height: "18", viewBox: "0 0 14 18", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "1.6", children: [
  /* @__PURE__ */ jsx("rect", { x: "1", y: "1", width: "12", height: "16", rx: "2" }),
  /* @__PURE__ */ jsx("path", { d: "M2.6 6.6h8.8" })
] });
const CounterMark = () => /* @__PURE__ */ jsxs("svg", { width: "20", height: "15", viewBox: "0 0 20 15", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", children: [
  /* @__PURE__ */ jsx("path", { d: "M5.2 1.6h9.6" }),
  /* @__PURE__ */ jsx("rect", { x: "1", y: "4.4", width: "18", height: "6.4", rx: "3.2" }),
  /* @__PURE__ */ jsx("path", { d: "M3.8 7.6h7" }),
  /* @__PURE__ */ jsx("path", { d: "M5.2 13.4h9.6" })
] });
const NextArrow = () => /* @__PURE__ */ jsx("svg", { width: "14", height: "18", viewBox: "0 0 14 18", "aria-hidden": "true", fill: "currentColor", children: /* @__PURE__ */ jsx("path", { d: "M0 7h5.4V.8L14 9l-8.6 8.2V11H0z" }) });
const HelpMark = () => /* @__PURE__ */ jsxs("svg", { width: "12", height: "12", viewBox: "0 0 24 24", "aria-hidden": "true", children: [
  /* @__PURE__ */ jsx("circle", { cx: "12", cy: "12", r: "10", fill: "currentColor" }),
  /* @__PURE__ */ jsx("path", { d: "M9.4 9.2a2.7 2.7 0 1 1 3.4 2.6c-.6.2-.8.7-.8 1.3v.5", fill: "none", stroke: "#fff", strokeWidth: "2", strokeLinecap: "round" }),
  /* @__PURE__ */ jsx("circle", { cx: "12", cy: "16.9", r: "1.2", fill: "#fff" })
] });
function NclexExam({ bank, initial, onPersist, onFinish, onExit, onLeave }) {
  var _a;
  const items = useMemo(
    () => initial.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean),
    [bank, initial.itemIds]
  );
  const [index, setIndex] = useState(initial.index || 0);
  const [answers, setAnswers] = useState(initial.answers || {});
  const [noAnswer, setNoAnswer] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setLeaveOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [calcOpen, setCalcOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const [disp, setDisp] = useState("0");
  const [acc, setAcc] = useState(null);
  const [op, setOp] = useState(null);
  const [fresh, setFresh] = useState(true);
  const [left, setLeft] = useState(() => Math.max(0, initial.deadline - Date.now()));
  const deadline = useRef(initial.deadline);
  const item = items[index];
  useEffect(() => {
    if (item) markSeen([item.id]);
  }, [item == null ? void 0 : item.id]);
  useEffect(() => {
    onPersist({ ...initial, index, answers, deadline: deadline.current, phase: "exam", part: 0 });
  }, [index, answers]);
  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, deadline.current - Date.now());
      setLeft(ms);
      if (ms === 0) finish("timeout");
    }, 1e3);
    return () => clearInterval(t);
  }, []);
  const finish = (reason) => {
    onFinish({
      track: initial.track,
      title: initial.title,
      itemIds: initial.itemIds,
      answers,
      startedAt: initial.startedAt,
      finishedAt: Date.now(),
      reason
    });
  };
  if (!item) {
    return /* @__PURE__ */ jsx("div", { className: "nc", children: /* @__PURE__ */ jsx("div", { className: "nc-main nc-empty", children: "This attempt has no items." }) });
  }
  const kase = item.caseId ? bank.cases.find((c) => c.id === item.caseId) : null;
  const counterMax = items.length >= SPECS.nclex.minItems ? MAX_ITEMS : items.length;
  const listItem = item.itemType === "mcq" || item.itemType === "case_study" || item.itemType === "sata";
  const pick = answers[item.id] ?? null;
  const multi = item.itemType === "sata" || (((_a = item.correctIndices) == null ? void 0 : _a.length) || 0) > 1;
  const choose = (n) => {
    if (multi) {
      const cur = Array.isArray(pick) ? [...pick] : [];
      const at = cur.indexOf(n);
      if (at >= 0) cur.splice(at, 1);
      else cur.push(n);
      setAnswers((a) => ({ ...a, [item.id]: cur }));
    } else {
      setAnswers((a) => ({ ...a, [item.id]: n }));
    }
  };
  const num = (v) => String(Number(v.toFixed(8)));
  const digit = (d) => {
    setDisp(fresh ? d === "." ? "0." : d : d === "." && disp.includes(".") ? disp : disp === "0" && d !== "." ? d : disp + d);
    setFresh(false);
  };
  const compute = (a, b, o) => o === "+" ? a + b : o === "-" ? a - b : o === "×" ? a * b : b === 0 ? NaN : a / b;
  const chooseOp = (o) => {
    const v = parseFloat(disp);
    if (acc !== null && op && !fresh) {
      const r = compute(acc, v, op);
      setAcc(Number.isFinite(r) ? r : null);
      setDisp(Number.isFinite(r) ? num(r) : "Error");
    } else setAcc(v);
    setOp(o);
    setFresh(true);
  };
  const equals = () => {
    if (acc === null || !op) return;
    const r = compute(acc, parseFloat(disp), op);
    setDisp(Number.isFinite(r) ? num(r) : "Error");
    setAcc(null);
    setOp(null);
    setFresh(true);
  };
  const clearAll = () => {
    setDisp("0");
    setAcc(null);
    setOp(null);
    setFresh(true);
  };
  const backspace = () => {
    if (!fresh) setDisp(disp.length > 1 ? disp.slice(0, -1) : "0");
  };
  const next = () => {
    if (!answered(pick)) {
      setNoAnswer(true);
      return;
    }
    if (index + 1 >= items.length) {
      finish("submitted");
      return;
    }
    setIndex(index + 1);
  };
  let caseChip = null;
  if (item.caseId) {
    const first = items.findIndex((i) => i.caseId === item.caseId);
    const total = items.filter((i) => i.caseId === item.caseId).length;
    caseChip = `Case Study Screen ${index - first + 1} of ${total}`;
  }
  return /* @__PURE__ */ jsxs("div", { className: "nc", children: [
    /* @__PURE__ */ jsxs("div", { className: "nc-title", children: [
      /* @__PURE__ */ jsx("span", { className: "nc-wordmark", children: "NurseGulf" }),
      /* @__PURE__ */ jsxs("span", { className: "nc-title-text", children: [
        "NCLEX-RN · ",
        CANDIDATE
      ] }),
      /* @__PURE__ */ jsxs("span", { className: "nc-count", "aria-label": "Item number", children: [
        /* @__PURE__ */ jsx(CounterMark, {}),
        index + 1,
        " of ",
        counterMax
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "nc-bar", children: [
      /* @__PURE__ */ jsxs("button", { className: "nc-tool", onClick: () => setCalcOpen((v) => !v), "aria-expanded": calcOpen, children: [
        /* @__PURE__ */ jsx(Calc, {}),
        " Calculator"
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "nc-bar-right", children: [
        /* @__PURE__ */ jsx("span", { className: "nc-time", "aria-label": "Time remaining", children: clock(left) }),
        /* @__PURE__ */ jsx("button", { className: "nc-tool nc-tool-icon", "aria-label": "Help", children: /* @__PURE__ */ jsx(HelpMark, {}) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "nc-body", children: [
      /* @__PURE__ */ jsx("div", { className: "nc-gutter", children: caseChip && /* @__PURE__ */ jsx("span", { className: "nc-case", children: caseChip }) }),
      /* @__PURE__ */ jsxs("div", { className: "nc-main", children: [
        kase && /* @__PURE__ */ jsxs("div", { className: "nc-case-hd", children: [
          /* @__PURE__ */ jsx("h2", { className: "nc-case-title", children: kase.title }),
          kase.exhibits.length > 0 && /* @__PURE__ */ jsx("div", { className: "nc-tabs", role: "tablist", "aria-label": "Exhibits", children: kase.exhibits.map((ex, i) => /* @__PURE__ */ jsx(
            "button",
            {
              role: "tab",
              "aria-selected": i === tab,
              className: "nc-tab" + (i === tab ? " on" : ""),
              onClick: () => setTab(i),
              children: ex.label
            },
            i
          )) }),
          kase.exhibits[tab] && /* @__PURE__ */ jsx("div", { className: "nc-exhibit", children: kase.exhibits[tab].body })
        ] }),
        !listItem && /* @__PURE__ */ jsx("div", { className: "nc-gen", children: /* @__PURE__ */ jsx(
          ItemView,
          {
            item,
            answer: pick,
            onChange: (a) => setAnswers((prev) => ({ ...prev, [item.id]: a })),
            mode: "exam"
          }
        ) }),
        listItem && /* @__PURE__ */ jsx("p", { className: "nc-stem", children: item.stem }),
        listItem && /* @__PURE__ */ jsx("ul", { className: multi ? "nc-opts multi" : "nc-opts", role: multi ? "group" : "radiogroup", "aria-label": "Answer choices", children: item.options.map((opt, n) => {
          const on = multi ? Array.isArray(pick) && pick.includes(n) : pick === n;
          return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs(
            "button",
            {
              className: "nc-opt" + (on ? " on" : ""),
              role: multi ? "checkbox" : "radio",
              "aria-checked": on,
              onClick: () => choose(n),
              children: [
                /* @__PURE__ */ jsx("span", { className: "nc-mark", "aria-hidden": "true" }),
                /* @__PURE__ */ jsxs("span", { className: "nc-num", children: [
                  n + 1,
                  "."
                ] }),
                /* @__PURE__ */ jsx("span", { className: "nc-text", children: opt })
              ]
            }
          ) }, n);
        }) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "nc-foot", children: [
      /* @__PURE__ */ jsx("button", { className: "nc-pause", onClick: () => setLeaveOpen(true), children: "Pause and exit" }),
      /* @__PURE__ */ jsxs("button", { className: "nc-next", onClick: next, children: [
        "Next",
        /* @__PURE__ */ jsx(NextArrow, {})
      ] })
    ] }),
    calcOpen && /* @__PURE__ */ jsxs("div", { className: "nc-calc", role: "dialog", "aria-label": "Calculator", children: [
      /* @__PURE__ */ jsxs("div", { className: "nc-calc-hd", children: [
        "Calculator",
        /* @__PURE__ */ jsx("button", { className: "nc-calc-x", onClick: () => setCalcOpen(false), "aria-label": "Close calculator", children: "×" })
      ] }),
      /* @__PURE__ */ jsx("output", { className: "nc-calc-disp", "aria-live": "polite", children: disp }),
      /* @__PURE__ */ jsx("div", { className: "nc-calc-keys", children: [
        ["C", "⌫", "÷", "×"],
        ["7", "8", "9", "−"],
        ["4", "5", "6", "+"],
        ["1", "2", "3", "="],
        ["0", "."]
      ].map((row, r) => /* @__PURE__ */ jsx("div", { className: "nc-calc-row", children: row.map((k) => {
        const cls = k === "=" ? "nc-calc-k eq" : k === "C" || k === "⌫" || "÷×−+".includes(k) ? "nc-calc-k fn" : "nc-calc-k";
        const act = k === "C" ? clearAll : k === "⌫" ? backspace : k === "=" ? equals : "÷×−+".includes(k) ? () => chooseOp(k === "−" ? "-" : k === "×" ? "×" : k === "÷" ? "÷" : "+") : () => digit(k);
        return /* @__PURE__ */ jsx("button", { className: cls, onClick: act, children: k }, k);
      }) }, r)) })
    ] }),
    noAnswer && /* @__PURE__ */ jsx("div", { className: "nc-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "nc-ra", children: /* @__PURE__ */ jsxs("div", { className: "nc-dlg", children: [
      /* @__PURE__ */ jsx("div", { className: "nc-dlg-hd", id: "nc-ra", children: "Response Required" }),
      /* @__PURE__ */ jsxs("div", { className: "nc-dlg-bd", children: [
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "nc-umbrella", "aria-hidden": "true", children: "☂" }),
          " You cannot continue with this question unanswered."
        ] }),
        /* @__PURE__ */ jsx("button", { className: "nc-dlg-ok", onClick: () => setNoAnswer(false), children: "OK" })
      ] })
    ] }) }),
    leaveOpen && /* @__PURE__ */ jsx("div", { className: "nc-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "nc-leave", children: /* @__PURE__ */ jsxs("div", { className: "nc-dlg", children: [
      /* @__PURE__ */ jsx("div", { className: "nc-dlg-hd", id: "nc-leave", children: "Leave the exam?" }),
      /* @__PURE__ */ jsxs("div", { className: "nc-dlg-bd", children: [
        /* @__PURE__ */ jsx("p", { children: "Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you, with the time you had left on the clock." }),
        /* @__PURE__ */ jsx("p", { className: "nc-dlg-note", children: "Exit and abandon instead, and nothing you have answered is scored: the attempt is not saved and cannot be resumed." }),
        /* @__PURE__ */ jsxs("div", { className: "nc-dlg-row", children: [
          /* @__PURE__ */ jsx("button", { className: "nc-dlg-btn", onClick: () => setLeaveOpen(false), children: "Return to the exam" }),
          /* @__PURE__ */ jsx("button", { className: "nc-dlg-btn danger", onClick: () => {
            setLeaveOpen(false);
            onExit();
          }, children: "Exit and abandon this attempt" }),
          /* @__PURE__ */ jsx("button", { className: "nc-dlg-btn primary", onClick: () => {
            setLeaveOpen(false);
            (onLeave ?? onExit)();
          }, children: "Leave and save my place" })
        ] })
      ] })
    ] }) })
  ] });
}
export {
  NclexExam as default
};
