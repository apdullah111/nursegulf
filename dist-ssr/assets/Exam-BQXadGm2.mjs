import { jsx, jsxs, Fragment } from "react/jsx-runtime";
import { useState, useRef, useMemo, useEffect } from "react";
import { S as SPECS, m as markSeen, s as sectionMeta } from "../prerender.mjs";
import { I as ItemView } from "./ItemView-D7-AR_5p.mjs";
import "react-dom/server";
import "@tabler/icons-react";
import "react-dom";
const fmt = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1e3));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s % 3600 / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};
const WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
function maxSelections(item) {
  if (item.itemType !== "sata") return 0;
  const m = /select\s+(?:the\s+)?(\d+|two|three|four|five|six|seven)\b/i.exec(item.stem);
  if (!m) return 0;
  const key = m[1].toLowerCase();
  return WORDS[key] ?? (Number(key) || 0);
}
const hasAnswer = (a) => {
  if (a === null || a === void 0) return false;
  return Array.isArray(a) ? a.some((x) => x >= 0) : true;
};
function Exam({ bank, initial, onPersist, onFinish, onExit, onLeave }) {
  var _a, _b;
  const [state, setState] = useState(initial);
  const [now, setNow] = useState(Date.now());
  const [dialog, setDialog] = useState(null);
  const [alertBand, setAlertBand] = useState(0);
  const [timeUp, setTimeUp] = useState(false);
  const [calc, setCalc] = useState(false);
  const [strikes, setStrikes] = useState({});
  const [gateOpen, setGateOpen] = useState(true);
  const mainRef = useRef(null);
  const finished = useRef(false);
  const items = useMemo(
    () => state.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean),
    [state.itemIds, bank]
  );
  const spec = SPECS[state.track];
  const snle = (state.shell ?? (state.track === "gulf" ? "snle" : "app")) === "snle";
  const item = items[state.index];
  const multiPart = spec.parts.length > 1 && !(item == null ? void 0 : item.caseId);
  const part = Math.min(state.part ?? 0, spec.parts.length - 1);
  const left = state.deadline - now;
  const breakLeft = state.breakEndsAt ? state.breakEndsAt - now : spec.breakMinutes * 6e4;
  const update = (patch) => setState((prev) => ({ ...prev, ...patch }));
  useEffect(() => {
    onPersist(state);
  }, [state]);
  useEffect(() => {
    markSeen([state.itemIds[0]]);
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setDialog("exit");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const leave = () => (onLeave ?? onExit)();
  const finish = (reason) => {
    if (finished.current) return;
    finished.current = true;
    onFinish({
      track: state.track,
      title: state.title,
      itemIds: state.itemIds,
      answers: state.answers,
      startedAt: state.startedAt,
      finishedAt: Date.now(),
      reason
    });
  };
  const endBreak = () => {
    var _a2;
    if (multiPart) {
      const nextPart = Math.min(part + 1, spec.parts.length - 1);
      const mins = ((_a2 = spec.parts[nextPart]) == null ? void 0 : _a2.minutes) ?? spec.timeLimitMinutes;
      update({ phase: "exam", part: nextPart, deadline: Date.now() + mins * 6e4, breakEndsAt: void 0 });
    } else {
      update({ phase: "exam", breakEndsAt: void 0 });
    }
  };
  useEffect(() => {
    if (left <= 0 && state.phase === "exam" && !finished.current) setTimeUp(true);
  }, [left, state.phase]);
  const sessionMins = Math.max(1, Math.round(((_a = spec.parts[part]) == null ? void 0 : _a.minutes) ?? spec.timeLimitMinutes));
  useEffect(() => {
    if (state.phase !== "exam") {
      setAlertBand(0);
      return;
    }
    const mins = Math.ceil(left / 6e4);
    setAlertBand([5, 15, 30].filter((b) => b < sessionMins).find((b) => mins <= b) ?? 0);
  }, [left, state.phase, sessionMins]);
  useEffect(() => {
    if (state.phase === "break" && breakLeft <= 0) endBreak();
  }, [breakLeft, state.phase]);
  const measureGate = () => {
    const el = mainRef.current;
    if (!el) return;
    const overflow = el.scrollHeight - el.clientHeight > 6;
    setGateOpen(!overflow || el.scrollTop + el.clientHeight >= el.scrollHeight - 6);
  };
  useEffect(() => {
    const el = mainRef.current;
    if (el) el.scrollTop = 0;
    setGateOpen(true);
    const t = window.setTimeout(measureGate, 60);
    return () => window.clearTimeout(t);
  }, [state.index, item == null ? void 0 : item.id]);
  useEffect(() => {
    window.addEventListener("resize", measureGate);
    return () => window.removeEventListener("resize", measureGate);
  }, []);
  if (!item) return /* @__PURE__ */ jsx("div", { className: "ex-shell" });
  if (snle && item.itemType !== "mcq") {
    return /* @__PURE__ */ jsxs("div", { className: "ex-shell", children: [
      /* @__PURE__ */ jsxs("div", { className: "ex-top", children: [
        /* @__PURE__ */ jsx("button", { className: "ex-brand", onClick: () => setDialog("exit"), title: "Leave the exam", children: "NurseGulf Practice Exam" }),
        /* @__PURE__ */ jsx("button", { className: "ex-exit", onClick: () => setDialog("exit"), children: "Pause and exit" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "ex-sub", children: /* @__PURE__ */ jsx("span", { className: "ex-chip", children: "Practice" }) }),
      /* @__PURE__ */ jsx("div", { className: "ex-main", children: /* @__PURE__ */ jsx("p", { children: "This question type is not part of the SNLE exam." }) }),
      /* @__PURE__ */ jsx("div", { className: "ex-foot", children: /* @__PURE__ */ jsx("span", { className: "ex-note", children: "Independent practice tool, not the official exam" }) })
    ] });
  }
  const caseId = item.caseId;
  const caseItems = caseId ? items.filter((i) => i.caseId === caseId) : [];
  const casePos = caseId ? caseItems.findIndex((i) => i.id === item.id) + 1 : 0;
  const answered = items.filter((it) => hasAnswer(state.answers[it.id])).length;
  const last = state.index === items.length - 1;
  const cap = maxSelections(item);
  const setAnswer = (a) => update({ answers: { ...state.answers, [item.id]: a } });
  const toggleStrike = (i) => setStrikes((prev) => {
    const list = prev[item.id] ?? [];
    return { ...prev, [item.id]: list.includes(i) ? list.filter((x) => x !== i) : [...list, i] };
  });
  const breakAt = spec.parts.length > 1 ? spec.parts[0].items : spec.breakAfterItem;
  const next = () => {
    if (!hasAnswer(state.answers[item.id])) {
      setDialog("unanswered");
      return;
    }
    if (!gateOpen) {
      const el = mainRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      return;
    }
    const nextIndex = state.index + 1;
    if (nextIndex >= items.length) {
      setDialog("end");
      return;
    }
    if (breakAt && !state.breakUsed && nextIndex === breakAt) {
      update({ index: nextIndex, breakUsed: true, phase: "break", breakEndsAt: Date.now() + spec.breakMinutes * 6e4 });
      return;
    }
    update({ index: nextIndex });
  };
  const chrome = (mid, foot, main) => /* @__PURE__ */ jsxs("div", { className: "ex-shell", children: [
    /* @__PURE__ */ jsxs("div", { className: "ex-top", children: [
      /* @__PURE__ */ jsx("button", { className: "ex-brand", onClick: () => setDialog("exit"), title: "Leave the exam", children: state.title || "NurseGulf Practice Exam" }),
      /* @__PURE__ */ jsx("button", { className: "ex-exit", onClick: () => setDialog("exit"), children: "Pause and exit" })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "ex-sub", children: mid }),
    /* @__PURE__ */ jsxs("div", { className: "ex-body", children: [
      /* @__PURE__ */ jsx("div", { className: "ex-gutter", "aria-hidden": true }),
      /* @__PURE__ */ jsx("div", { className: "ex-main", ref: mainRef, onScroll: measureGate, children: main })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "ex-foot", children: foot })
  ] });
  if (state.phase === "break") {
    return chrome(
      /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx("span", { className: "ex-chip", children: "Practice" }),
        /* @__PURE__ */ jsx("div", { className: "ex-sub-right", children: /* @__PURE__ */ jsx("span", { className: "ex-count", children: "Scheduled break" }) })
      ] }),
      /* @__PURE__ */ jsx("span", { className: "ex-note", children: "Independent practice tool, not the official exam" }),
      /* @__PURE__ */ jsxs("div", { className: "ex-break", children: [
        /* @__PURE__ */ jsx("h2", { children: "Scheduled break" }),
        /* @__PURE__ */ jsxs("p", { children: [
          "You have ",
          spec.breakMinutes,
          " minutes.",
          " ",
          multiPart ? `Part ${part + 2} of ${spec.parts.length} starts on its own when the break ends, with a full ${((_b = spec.parts[part + 1]) == null ? void 0 : _b.minutes) ?? 120} minutes.` : "The exam clock does not stop for this break."
        ] }),
        /* @__PURE__ */ jsx("p", { className: "ex-break-clock", role: "timer", "aria-label": "Break remaining", children: fmt(breakLeft) }),
        /* @__PURE__ */ jsx("button", { className: "ex-btn primary", onClick: endBreak, children: "End break and continue" })
      ] })
    );
  }
  if (timeUp) {
    return /* @__PURE__ */ jsxs("div", { className: "ex-shell", children: [
      /* @__PURE__ */ jsxs("div", { className: "ex-top", children: [
        /* @__PURE__ */ jsx("button", { className: "ex-brand", onClick: () => setDialog("exit"), title: "Leave the exam", children: state.title || "NurseGulf Practice Exam" }),
        /* @__PURE__ */ jsx("button", { className: "ex-exit", onClick: () => setDialog("exit"), children: "Pause and exit" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "ex-sub", children: /* @__PURE__ */ jsx("span", { className: "ex-chip", children: "Practice" }) }),
      /* @__PURE__ */ jsxs("div", { className: "ex-body", children: [
        /* @__PURE__ */ jsx("div", { className: "ex-gutter", "aria-hidden": true }),
        /* @__PURE__ */ jsx("div", { className: "ex-main", children: /* @__PURE__ */ jsxs("div", { className: "ex-timeup", children: [
          /* @__PURE__ */ jsx("div", { className: "ex-timeup-hd", children: "Time is up" }),
          /* @__PURE__ */ jsxs("div", { className: "ex-timeup-bd", children: [
            /* @__PURE__ */ jsx("h2", { children: "The examination has ended" }),
            /* @__PURE__ */ jsxs("p", { children: [
              "Time ran out before you ended the exam, so the exam ended here. You answered ",
              answered,
              " of ",
              items.length,
              " items; anything you left blank counts as unanswered."
            ] }),
            /* @__PURE__ */ jsx("p", { children: "Your answers are saved and your result is ready." }),
            /* @__PURE__ */ jsxs("button", { className: "ex-btn primary", onClick: () => finish("timeout"), children: [
              "See your result ",
              /* @__PURE__ */ jsx("span", { "aria-hidden": "true", children: "▶" })
            ] })
          ] })
        ] }) })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "ex-foot", children: /* @__PURE__ */ jsx("span", { className: "ex-note", children: "Independent practice tool, not the official exam, not affiliated with the board or its testing vendor" }) }),
      dialog === "exit" && /* @__PURE__ */ jsx(
        Dialog,
        {
          title: "Leave the exam?",
          onClose: () => setDialog(null),
          body: "Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you.",
          note: "Exit and abandon instead, and nothing you have answered is scored: the attempt is not saved and cannot be resumed.",
          ok: () => leave(),
          okLabel: "Leave and save my place",
          danger: { label: "Exit and abandon this attempt", onClick: () => onExit() },
          cancel: () => setDialog(null)
        }
      )
    ] });
  }
  return /* @__PURE__ */ jsxs("div", { className: "ex-shell", children: [
    /* @__PURE__ */ jsxs("div", { className: "ex-top", children: [
      /* @__PURE__ */ jsx("button", { className: "ex-brand", onClick: () => setDialog("exit"), title: "Leave the exam", children: state.title || "NurseGulf Practice Exam" }),
      /* @__PURE__ */ jsx("button", { className: "ex-exit", onClick: () => setDialog("exit"), children: "Pause and exit" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "ex-sub", children: [
      /* @__PURE__ */ jsxs("button", { className: "ex-calc", onClick: () => setCalc((v) => !v), "aria-pressed": calc, children: [
        /* @__PURE__ */ jsx("span", { "aria-hidden": "true", children: "▣" }),
        " Calculator"
      ] }),
      /* @__PURE__ */ jsx("span", { className: "ex-chip", title: "Independent practice tool, not the official exam", children: "Practice" }),
      /* @__PURE__ */ jsxs("div", { className: "ex-sub-right", children: [
        multiPart && /* @__PURE__ */ jsxs("span", { children: [
          "Part ",
          part + 1,
          " of ",
          spec.parts.length
        ] }),
        /* @__PURE__ */ jsxs("span", { className: "ex-count", children: [
          "Item: ",
          state.index + 1
        ] }),
        /* @__PURE__ */ jsxs("span", { className: "ex-clock" + (left < 3e5 ? " low" : ""), role: "timer", "aria-label": "Time remaining", children: [
          "Time Remaining ",
          fmt(left)
        ] })
      ] })
    ] }),
    alertBand > 0 && /* @__PURE__ */ jsxs("div", { className: "ex-warn", role: "status", "aria-live": "polite", children: [
      /* @__PURE__ */ jsx("span", { className: "ex-warn-dot", "aria-hidden": "true" }),
      alertBand,
      " minutes remaining"
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "ex-body", children: [
      /* @__PURE__ */ jsx("div", { className: "ex-gutter", "aria-hidden": true }),
      /* @__PURE__ */ jsx("div", { className: "ex-main", ref: mainRef, onScroll: measureGate, children: caseId ? /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsxs("span", { className: "ex-case-tag", children: [
          "Screen ",
          casePos,
          " of ",
          caseItems.length
        ] }),
        /* @__PURE__ */ jsx(
          CaseScreen,
          {
            bank,
            item,
            answer: state.answers[item.id] ?? null,
            onChange: setAnswer,
            struck: strikes[item.id] ?? [],
            onStrike: toggleStrike,
            cap,
            onMax: () => setDialog("max")
          }
        )
      ] }) : /* @__PURE__ */ jsx("div", { className: "ex-single", children: /* @__PURE__ */ jsx(
        ItemView,
        {
          item,
          answer: state.answers[item.id] ?? null,
          onChange: setAnswer,
          mode: "exam",
          struck: strikes[item.id] ?? [],
          onStrike: toggleStrike,
          maxSelections: cap,
          onMaxHit: () => setDialog("max")
        }
      ) }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "ex-foot", children: [
      /* @__PURE__ */ jsx("span", { className: "ex-note", children: "Independent practice tool, not the official exam, not affiliated with the board or its testing vendor" }),
      /* @__PURE__ */ jsxs("div", { className: "ex-foot-right", children: [
        !gateOpen && /* @__PURE__ */ jsx("span", { className: "ex-hint", children: "Scroll to the end of the item to continue" }),
        /* @__PURE__ */ jsxs("button", { className: "ex-btn primary", onClick: next, disabled: !gateOpen, children: [
          last ? "End Exam" : "Next",
          " ",
          /* @__PURE__ */ jsx("span", { "aria-hidden": "true", children: "▶" })
        ] })
      ] })
    ] }),
    calc && /* @__PURE__ */ jsx(Calculator, { onClose: () => setCalc(false) }),
    dialog === "unanswered" && /* @__PURE__ */ jsx(
      Dialog,
      {
        title: "Response Required",
        onClose: () => setDialog(null),
        body: "You cannot continue with this question unanswered. Select the response you think is correct, then choose Next.",
        ok: () => setDialog(null)
      }
    ),
    dialog === "max" && /* @__PURE__ */ jsx(
      Dialog,
      {
        title: "Maximum Selections",
        onClose: () => setDialog(null),
        body: `You have reached the maximum number of selections for this item. Deselect a response before choosing another one.`,
        ok: () => setDialog(null)
      }
    ),
    dialog === "end" && /* @__PURE__ */ jsx(
      Dialog,
      {
        title: "End of the examination",
        onClose: () => setDialog(null),
        body: `You have answered ${answered} of ${items.length} items. This is the last item, and the examination ends when you continue. You cannot return to an item once you leave it.`,
        ok: () => finish("submitted"),
        okLabel: "End the exam",
        cancel: () => setDialog(null)
      }
    ),
    dialog === "exit" && /* @__PURE__ */ jsx(
      Dialog,
      {
        title: "Leave the exam?",
        onClose: () => setDialog(null),
        body: "Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you.",
        note: "Exit and abandon instead, and nothing you have answered is scored: the attempt is not saved and cannot be resumed.",
        ok: () => leave(),
        okLabel: "Leave and save my place",
        danger: { label: "Exit and abandon this attempt", onClick: () => onExit() },
        cancel: () => setDialog(null)
      }
    )
  ] });
}
function Dialog({ title, body, note, ok, okLabel, danger, cancel, onClose }) {
  return /* @__PURE__ */ jsx("div", { className: "ex-overlay", role: "dialog", "aria-modal": "true", "aria-label": title, children: /* @__PURE__ */ jsxs("div", { className: "ex-dialog", children: [
    /* @__PURE__ */ jsxs("div", { className: "ex-dialog-hd", children: [
      /* @__PURE__ */ jsx("span", { "aria-hidden": "true", children: "ⓘ" }),
      " ",
      title
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "ex-dialog-bd", children: [
      /* @__PURE__ */ jsx("p", { children: body }),
      note && /* @__PURE__ */ jsx("p", { className: "ex-dialog-note", children: note }),
      /* @__PURE__ */ jsxs("div", { className: "ex-dialog-row", children: [
        cancel && /* @__PURE__ */ jsx("button", { className: "ex-btn", onClick: cancel, children: "Return to the exam" }),
        danger && /* @__PURE__ */ jsx("button", { className: "ex-btn danger", onClick: danger.onClick, children: danger.label }),
        /* @__PURE__ */ jsx("button", { className: "ex-btn primary", onClick: ok, children: okLabel ?? "OK" })
      ] })
    ] }),
    /* @__PURE__ */ jsx("button", { hidden: true, onClick: onClose, "aria-hidden": "true", tabIndex: -1 })
  ] }) });
}
function Calculator({ onClose }) {
  const [display, setDisplay] = useState("0");
  const [acc, setAcc] = useState(null);
  const [op, setOp] = useState(null);
  const [fresh, setFresh] = useState(true);
  const digit = (d) => {
    setDisplay((cur) => fresh || cur === "0" ? d : cur + d);
    setFresh(false);
  };
  const point = () => {
    if (fresh) {
      setDisplay("0.");
      setFresh(false);
      return;
    }
    setDisplay((cur) => cur.includes(".") ? cur : cur + ".");
  };
  const apply = (a, b, o) => o === "+" ? a + b : o === "-" ? a - b : o === "×" ? a * b : o === "÷" ? b === 0 ? NaN : a / b : b;
  const operate = (nextOp) => {
    const cur = Number(display);
    const value = acc !== null && op ? apply(acc, cur, op) : cur;
    const shown = Number.isFinite(value) ? String(Math.round(value * 1e10) / 1e10) : "Error";
    setDisplay(shown);
    setAcc(nextOp ? Number(shown) : null);
    setOp(nextOp);
    setFresh(true);
  };
  const keys = ["7", "8", "9", "÷", "C", "4", "5", "6", "×", "CE", "1", "2", "3", "-", "%", "0", ".", "±", "+", "="];
  const press = (k) => {
    if (/^[0-9]$/.test(k)) return digit(k);
    if (k === ".") return point();
    if (k === "C" || k === "CE") {
      setDisplay("0");
      setAcc(null);
      setOp(null);
      setFresh(true);
      return;
    }
    if (k === "±") {
      setDisplay((cur) => cur.startsWith("-") ? cur.slice(1) : "-" + cur);
      return;
    }
    if (k === "%") {
      setDisplay((cur) => String(Number(cur) / 100));
      return;
    }
    if (k === "=") return operate(null);
    return operate(k);
  };
  return /* @__PURE__ */ jsxs("div", { className: "ex-calcpanel", role: "dialog", "aria-label": "Calculator", children: [
    /* @__PURE__ */ jsxs("div", { className: "ex-calcpanel-hd", children: [
      /* @__PURE__ */ jsx("span", { children: "Calculator" }),
      /* @__PURE__ */ jsx("button", { onClick: onClose, "aria-label": "Close the calculator", children: "✕" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "ex-calcpanel-bd", children: [
      /* @__PURE__ */ jsx("div", { className: "ex-calcdisp", "aria-live": "polite", children: display }),
      /* @__PURE__ */ jsx("div", { className: "ex-calcbrand", children: "Practice calculator" }),
      /* @__PURE__ */ jsx("div", { className: "ex-calcgrid", children: keys.map((k) => /* @__PURE__ */ jsx("button", { className: /[÷×\-+=%]/.test(k) ? "op" : "", onClick: () => press(k), children: k }, k)) })
    ] })
  ] });
}
const words = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3));
function overlap(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  A.forEach((w) => {
    if (B.has(w)) shared += 1;
  });
  return shared / A.size;
}
const instructionLine = (stem) => {
  const parts = stem.split(new RegExp("(?<=[.?])\\s+"));
  const hit = [...parts].reverse().find((p) => /\b(click|select|choose|highlight)\b/i.test(p));
  return (hit || "").trim();
};
function CaseScreen({ bank, item, answer, onChange, struck, onStrike, cap, onMax }) {
  const study = bank.cases.find((c) => c.id === item.caseId);
  const [tab, setTab] = useState(0);
  const exhibits = (study == null ? void 0 : study.exhibits) || [];
  const active = exhibits[Math.min(tab, Math.max(0, exhibits.length - 1))];
  const meta = sectionMeta(item.track, item.section);
  const caseStem = (study == null ? void 0 : study.stem) || "";
  const head = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6).join(" ");
  const dupe = caseStem.length > 40 && (overlap(item.stem, caseStem) > 0.4 || item.stem.length > 60 && head(item.stem) === head(caseStem));
  const askOnly = (() => {
    const parts = item.stem.trim().split(new RegExp("(?<=[.?])\\s+")).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 1] : item.stem.trim();
  })();
  const lead = item.itemType === "highlight" ? dupe ? instructionLine(item.stem) : "" : askOnly;
  return /* @__PURE__ */ jsxs("div", { className: "ex-case", children: [
    /* @__PURE__ */ jsxs("div", { className: "ex-case-left", children: [
      /* @__PURE__ */ jsx("p", { className: "ex-case-stem", children: (study == null ? void 0 : study.stem) || "" }),
      exhibits.length > 0 && /* @__PURE__ */ jsxs("div", { className: "ex-notes", children: [
        /* @__PURE__ */ jsx("div", { className: "ex-notes-tabs", role: "tablist", children: exhibits.map((e, i) => /* @__PURE__ */ jsx(
          "button",
          {
            role: "tab",
            "aria-selected": i === tab,
            className: "ex-notes-tab" + (i === tab ? " on" : ""),
            onClick: () => setTab(i),
            children: e.label
          },
          e.label
        )) }),
        /* @__PURE__ */ jsx("div", { className: "ex-notes-body", role: "tabpanel", children: active == null ? void 0 : active.body.split("\n").map((line, i) => /* @__PURE__ */ jsx("p", { children: line }, i)) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "ex-case-right", children: [
      lead && /* @__PURE__ */ jsxs("p", { className: "ex-instr", children: [
        /* @__PURE__ */ jsx("span", { className: "ex-arrow", "aria-hidden": true, children: "➤" }),
        /* @__PURE__ */ jsx("span", { children: lead })
      ] }),
      /* @__PURE__ */ jsx(
        ItemView,
        {
          item,
          answer,
          onChange,
          mode: "exam",
          hideContext: true,
          struck,
          onStrike,
          maxSelections: cap,
          onMaxHit: onMax
        }
      ),
      /* @__PURE__ */ jsxs("p", { className: "ex-meta", children: [
        meta.short,
        " · ",
        item.topic.replace(/_/g, " ")
      ] })
    ] })
  ] });
}
export {
  Exam,
  maxSelections
};
