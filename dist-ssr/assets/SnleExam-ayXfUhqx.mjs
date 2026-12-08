import { jsxs, jsx } from "react/jsx-runtime";
import { useMemo, useState, useEffect, useRef } from "react";
import { S as SPECS, m as markSeen } from "../prerender.mjs";
import "react-dom/server";
import "@tabler/icons-react";
import "react-dom";
const TEST_NAME = "Saudi Nursing Licensure Examination (SNLE)";
const CANDIDATE = "Practice candidate";
const pad = (n) => String(Math.max(0, n)).padStart(2, "0");
const hms = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1e3));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`;
};
const answeredYes = (a) => {
  if (a === null || a === void 0) return false;
  if (Array.isArray(a)) return a.some((x) => x >= 0);
  return a >= 0;
};
const Clock = ({ size = 22 }) => /* @__PURE__ */ jsxs("svg", { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true", children: [
  /* @__PURE__ */ jsx("circle", { cx: "12", cy: "12", r: "9.4", fill: "none", stroke: "currentColor", strokeWidth: "1.8" }),
  /* @__PURE__ */ jsx("path", { d: "M12 6.6v5.9l3.6 2.3", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round" })
] });
const Gear = () => /* @__PURE__ */ jsxs("svg", { width: "20", height: "20", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "currentColor", children: [
  /* @__PURE__ */ jsx("path", { d: "M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm0 5.6a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6Z" }),
  /* @__PURE__ */ jsx("path", { d: "m20.4 13.6 1.2-.7-1.6-2.8-1.3.5a6.6 6.6 0 0 0-1.4-.8l-.2-1.4h-3.2l-.2 1.4c-.5.2-1 .5-1.4.8l-1.3-.5L9.4 13l1.2.7a6.8 6.8 0 0 0 0 1.6l-1.2.7 1.6 2.8 1.3-.5c.4.3.9.6 1.4.8l.2 1.4h3.2l.2-1.4c.5-.2 1-.5 1.4-.8l1.3.5 1.6-2.8-1.2-.7a6.8 6.8 0 0 0 0-1.6Z", opacity: ".0" }),
  /* @__PURE__ */ jsx("path", { d: "M19.9 10.3 21 9.7l-1.7-3-1.2.6a7 7 0 0 0-1.2-.7l-.2-1.3h-3.4l-.2 1.3c-.4.2-.8.4-1.2.7l-1.2-.6-1.7 3 1.1.6a7 7 0 0 0 0 1.4l-1.1.6 1.7 3 1.2-.6c.4.3.8.5 1.2.7l.2 1.3h3.4l.2-1.3c.4-.2.8-.4 1.2-.7l1.2.6 1.7-3-1.1-.6a7 7 0 0 0 0-1.4ZM15 15.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4Z" })
] });
const Grid = () => /* @__PURE__ */ jsx("svg", { width: "20", height: "20", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "currentColor", children: [0, 1, 2].map((r) => [0, 1, 2].map((c) => /* @__PURE__ */ jsx("rect", { x: 2 + c * 7.4, y: 2 + r * 7.4, width: "5.4", height: "5.4", rx: "1" }, `${r}-${c}`))) });
const Help = () => /* @__PURE__ */ jsxs("svg", { width: "20", height: "20", viewBox: "0 0 24 24", "aria-hidden": "true", children: [
  /* @__PURE__ */ jsx("circle", { cx: "12", cy: "12", r: "10", fill: "currentColor" }),
  /* @__PURE__ */ jsx("path", { d: "M9.4 9.2a2.7 2.7 0 1 1 3.4 2.6c-.6.2-.8.7-.8 1.3v.5", fill: "none", stroke: "#4D4C4D", strokeWidth: "1.9", strokeLinecap: "round" }),
  /* @__PURE__ */ jsx("circle", { cx: "12", cy: "16.8", r: "1.15", fill: "#4D4C4D" })
] });
const FlagGlyph = ({ s = 10 }) => /* @__PURE__ */ jsxs("svg", { width: s, height: s, viewBox: "0 0 12 14", "aria-hidden": "true", fill: "currentColor", children: [
  /* @__PURE__ */ jsx("path", { d: "M2 0h1.4v14H2z" }),
  /* @__PURE__ */ jsx("path", { d: "M3.4 1h7.2L8.9 4.2l1.7 3.2H3.4z" })
] });
const Chevron = ({ dir = "right", s = 11 }) => /* @__PURE__ */ jsxs("svg", { width: s, height: s, viewBox: "0 0 12 12", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", children: [
  dir === "right" && /* @__PURE__ */ jsx("path", { d: "m4 2 4 4-4 4" }),
  dir === "left" && /* @__PURE__ */ jsx("path", { d: "m8 2-4 4 4 4" }),
  dir === "down" && /* @__PURE__ */ jsx("path", { d: "m2 4 4 4 4-4" })
] });
const Lock = () => /* @__PURE__ */ jsx("svg", { width: "12", height: "12", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "currentColor", children: /* @__PURE__ */ jsx("path", { d: "M17 10V8a5 5 0 0 0-10 0v2H5.8v11h12.4V10Zm-8-2a3 3 0 0 1 6 0v2H9Z" }) });
const Cross = ({ s = 12 }) => /* @__PURE__ */ jsx("svg", { width: s, height: s, viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "3.2", strokeLinecap: "round", children: /* @__PURE__ */ jsx("path", { d: "M6 6l12 12M18 6 6 18" }) });
const Tick = () => /* @__PURE__ */ jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "3.4", strokeLinecap: "round", strokeLinejoin: "round", children: /* @__PURE__ */ jsx("path", { d: "m4 13 5 5L20 6" }) });
function SnleExam({ bank, initial, onPersist, onFinish, onExit }) {
  const spec = SPECS.gulf;
  const items = useMemo(
    () => initial.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean),
    [initial.itemIds, bank]
  );
  const total = items.length;
  const half = total > 1 ? Math.ceil(total / 2) : total;
  const twoBlocks = total > half;
  const [state, setState] = useState(initial);
  const [now, setNow] = useState(Date.now());
  const [intro, setIntro] = useState(() => Object.keys(initial.answers).length === 0 && (initial.part ?? 0) === 0 && initial.phase === "exam" && initial.deadline - Date.now() > 115 * 6e4);
  const [review, setReview] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setDialog("exit");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const ask = () => setDialog("exit");
    window.addEventListener("ng:exit-ask", ask);
    return () => window.removeEventListener("ng:exit-ask", ask);
  }, []);
  const [showTotal, setShowTotal] = useState(false);
  const [alertBand, setAlertBand] = useState(0);
  const [sectionMins, setSectionMins] = useState(() => Math.max(1, Math.round((initial.deadline - Date.now()) / 6e4)));
  const [alertOff, setAlertOff] = useState(false);
  const [ended, setEnded] = useState(null);
  const [filters, setFilters] = useState({ un: true, at: true, fl: true });
  const [locked, setLocked] = useState(false);
  const [scheme, setScheme] = useState(0);
  const [contrast, setContrast] = useState(100);
  const railRef = useRef(null);
  const [railMore, setRailMore] = useState(false);
  const gridRef = useRef(null);
  useEffect(() => {
    if (!review) return;
    const g = gridRef.current;
    if (!g) return;
    const el = g.querySelector(".sn-q.cur");
    if (!el) return;
    const gr = g.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    g.scrollTop += er.top - gr.top - gr.height / 2 + er.height / 2;
  }, [review]);
  const block = Math.min(state.part ?? 0, twoBlocks ? 1 : 0);
  useEffect(() => {
    setSectionMins(Math.max(1, Math.round((state.deadline - Date.now()) / 6e4)));
  }, [block, state.phase]);
  const blockStart = block === 0 ? 0 : half;
  const blockItems = block === 0 ? items.slice(0, half) : items.slice(half);
  const localIndex = Math.max(0, Math.min(blockItems.length - 1, state.index - blockStart));
  const item = blockItems[localIndex];
  const left = state.deadline - now;
  const breakLeft = state.breakEndsAt ? state.breakEndsAt - now : 0;
  const totalLeft = left + (block === 0 && twoBlocks ? (state.blockMinutes ?? spec.parts[1].minutes) * 6e4 : 0);
  const update = (patch) => setState((prev) => ({ ...prev, ...patch }));
  useEffect(() => {
    onPersist(state);
  }, [state]);
  useEffect(() => {
    markSeen([state.itemIds[0]]);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const answeredInBlock = blockItems.filter((it) => answeredYes(state.answers[it.id])).length;
  const flaggedInBlock = blockItems.filter((it) => state.flags[it.id]).length;
  const progress = blockItems.length ? Math.round(answeredInBlock / blockItems.length * 100) : 0;
  useEffect(() => {
    if (state.phase !== "exam" || intro || ended) return;
    const mins = Math.ceil(left / 6e4);
    const band = [30, 15, 5].filter((b) => b < sectionMins).find((b) => mins <= b) ?? 0;
    if (band !== alertBand) {
      setAlertBand(band);
      setAlertOff(false);
    }
  }, [left, state.phase, intro, ended, sectionMins]);
  useEffect(() => {
    if (ended || intro || state.phase !== "exam") return;
    if (left > 0) return;
    if (block === 0 && twoBlocks) startBreak();
    else finishNow("timeout");
  }, [left, state.phase, intro, ended]);
  useEffect(() => {
    if (ended || state.phase !== "break") return;
    const endsAt = state.breakEndsAt ?? 0;
    if (Date.now() < endsAt) return;
    update({ phase: "exam", part: 1, index: half, deadline: endsAt + (state.blockMinutes ?? spec.parts[1].minutes) * 6e4 });
  }, [now, state.phase, ended]);
  useEffect(() => {
    var _a;
    const el = (_a = railRef.current) == null ? void 0 : _a.querySelector(".sn-q.cur");
    if (el && railRef.current) {
      const r = railRef.current;
      const top = el.offsetTop;
      if (top < r.scrollTop || top + el.offsetHeight > r.scrollTop + r.clientHeight) r.scrollTop = top - 20;
      if (r.scrollWidth > r.clientWidth + 1) {
        const left2 = el.offsetLeft;
        if (left2 < r.scrollLeft || left2 + el.offsetWidth > r.scrollLeft + r.clientWidth) {
          r.scrollLeft = Math.max(0, left2 - 8);
        }
      }
    }
  }, [localIndex, block, state.phase]);
  useEffect(() => {
    const r = railRef.current;
    if (!r) return;
    const check = () => setRailMore(r.scrollWidth - r.clientWidth - r.scrollLeft > 4);
    check();
    r.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro == null ? void 0 : ro.observe(r);
    return () => {
      r.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      ro == null ? void 0 : ro.disconnect();
    };
  }, [state.itemIds.length, state.part, state.phase, intro, ended]);
  const startTest = () => {
    setIntro(false);
    update({ phase: "exam", part: 0, index: 0, deadline: Date.now() + (state.blockMinutes ?? spec.parts[0].minutes) * 6e4 });
  };
  function resumeBlockTwo() {
    update({ phase: "exam", part: 1, index: half, deadline: Date.now() + (state.blockMinutes ?? spec.parts[1].minutes) * 6e4 });
  }
  function startBreak() {
    update({ phase: "break", part: 0, index: Math.max(0, half - 1), breakEndsAt: Date.now() + spec.breakMinutes * 6e4 });
  }
  function finishNow(reason) {
    if (ended) return;
    const result = {
      track: state.track,
      title: state.title,
      itemIds: state.itemIds,
      answers: state.answers,
      startedAt: state.startedAt,
      finishedAt: Date.now(),
      reason
    };
    setEnded(result);
    onPersist(state);
  }
  const setAnswer = (a) => {
    if (!item) return;
    update({ answers: { ...state.answers, [item.id]: a } });
  };
  const choose = (k) => {
    if (!item) return;
    const current = state.answers[item.id];
    setAnswer(typeof current === "number" && current === k ? null : k);
  };
  const goTo = (local) => {
    update({ index: blockStart + local });
    if (!locked) setReview(false);
  };
  const back = () => {
    if (localIndex > 0) goTo(localIndex - 1);
  };
  const next = () => {
    if (localIndex < blockItems.length - 1) goTo(localIndex + 1);
  };
  const toggleFlag = () => {
    if (item) update({ flags: { ...state.flags, [item.id]: !state.flags[item.id] } });
  };
  const finishSection = () => {
    if (block === 0 && twoBlocks) startBreak();
    else finishNow("submitted");
  };
  const schemes = [
    { name: "Default colour scheme", bg: "#ffffff", fg: "#1A1A1A", panel: "#F5F7F8" },
    { name: "Black text, cream background", bg: "#FBF3D5", fg: "#1A1A1A", panel: "#F3E9C6" },
    { name: "Blue text, white background", bg: "#ffffff", fg: "#123C8C", panel: "#EEF2FB" },
    { name: "Black text, yellow background", bg: "#FFF6A8", fg: "#1A1A1A", panel: "#F7EC8C" },
    { name: "Black text, white background", bg: "#ffffff", fg: "#1A1A1A", panel: "#F5F7F8" },
    { name: "Yellow text, black background", bg: "#1A1A1A", fg: "#FFE97A", panel: "#262626" },
    { name: "Light blue text, black background", bg: "#1A1A1A", fg: "#9FD2F5", panel: "#262626" },
    { name: "Black text, light green background", bg: "#E4F6D4", fg: "#1A1A1A", panel: "#D6EEC2" },
    { name: "Black text, light magenta background", bg: "#F8E1F4", fg: "#1A1A1A", panel: "#F0D2EB" }
  ];
  const sk = schemes[scheme];
  const shellStyle = {
    "--sn-bg": sk.bg,
    "--sn-fg": sk.fg,
    "--sn-panel": sk.panel,
    "--sn-contrast": String(contrast / 100)
  };
  const header = (opts) => /* @__PURE__ */ jsxs("div", { className: "sn-hd", children: [
    /* @__PURE__ */ jsxs("div", { className: "sn-hd-left", children: [
      /* @__PURE__ */ jsx("div", { className: "sn-hd-line", children: /* @__PURE__ */ jsx("b", { children: opts.leftA }) }),
      /* @__PURE__ */ jsx("div", { className: "sn-hd-line", children: opts.leftB })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "sn-hd-mid", children: /* @__PURE__ */ jsxs("button", { className: "sn-clockbtn", onClick: () => setShowTotal((v) => !v), title: "Click to switch between section time and total test time", children: [
      /* @__PURE__ */ jsx(Clock, {}),
      /* @__PURE__ */ jsxs("span", { className: "sn-hd-clock", children: [
        /* @__PURE__ */ jsx("span", { className: "sn-hd-clabel", children: opts.clockLabel }),
        /* @__PURE__ */ jsx("span", { className: "sn-hd-digits", children: opts.clockValue })
      ] })
    ] }) }),
    opts.showProgress && /* @__PURE__ */ jsxs("div", { className: "sn-hd-right", children: [
      /* @__PURE__ */ jsx("div", { className: "sn-prog", role: "progressbar", "aria-valuenow": progress, "aria-valuemin": 0, "aria-valuemax": 100, children: /* @__PURE__ */ jsx("i", { style: { width: `${progress}%` } }) }),
      /* @__PURE__ */ jsxs("span", { className: "sn-prog-label", children: [
        "Progress ",
        progress,
        "%"
      ] })
    ] }),
    opts.showProgress && /* @__PURE__ */ jsx("button", { className: "sn-finish", onClick: () => setDialog(block === 0 && twoBlocks ? "sec1" : "test1"), children: block === 0 && twoBlocks ? "Finish Section" : "Finish Test" }),
    /* @__PURE__ */ jsxs("button", { className: "sn-exit", onClick: () => setDialog("exit"), title: "Exit the exam", "aria-label": "Exit the exam", children: [
      /* @__PURE__ */ jsx(Cross, { s: 11 }),
      /* @__PURE__ */ jsx("span", { className: "sn-exit-long", children: "Exit exam" }),
      /* @__PURE__ */ jsx("span", { className: "sn-exit-short", children: "Exit" })
    ] })
  ] });
  const strip = /* @__PURE__ */ jsxs("div", { className: "sn-strip", children: [
    /* @__PURE__ */ jsxs("span", { className: "sn-strip-test", children: [
      "Test: ",
      TEST_NAME
    ] }),
    /* @__PURE__ */ jsx("span", { className: "sn-strip-test short", children: "Test: SNLE" }),
    /* @__PURE__ */ jsxs("span", { className: "sn-strip-cand", children: [
      "Candidate: ",
      CANDIDATE
    ] })
  ] });
  const footer = (opts) => /* @__PURE__ */ jsxs("div", { className: "sn-ft", children: [
    /* @__PURE__ */ jsxs("div", { className: "sn-ft-left", children: [
      /* @__PURE__ */ jsx("button", { className: "sn-ic", onClick: () => setPrefs(true), title: "Preferences", children: /* @__PURE__ */ jsx(Gear, {}) }),
      /* @__PURE__ */ jsx("button", { className: "sn-ic", onClick: () => setReview(true), title: "Section review", disabled: intro || !!ended || !!opts.reviewOff, children: /* @__PURE__ */ jsx(Grid, {}) }),
      /* @__PURE__ */ jsx("button", { className: "sn-ic", onClick: () => setHelpOpen(true), title: "Help", children: /* @__PURE__ */ jsx(Help, {}) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sn-ft-right", children: [
      opts.flag && /* @__PURE__ */ jsx("button", { className: "sn-flag" + (item && state.flags[item.id] ? " on" : ""), onClick: toggleFlag, title: "Flag this question", children: /* @__PURE__ */ jsx(FlagGlyph, { s: 12 }) }),
      opts.back && /* @__PURE__ */ jsxs("button", { className: "sn-btn back", onClick: back, disabled: localIndex === 0, children: [
        /* @__PURE__ */ jsx(Chevron, { dir: "left" }),
        " Back"
      ] }),
      opts.next && /* @__PURE__ */ jsxs("button", { className: "sn-btn next", onClick: opts.onNext || (intro ? startTest : next), disabled: !intro && !opts.onNext && localIndex >= blockItems.length - 1, children: [
        opts.nextLabel || "Next",
        " ",
        /* @__PURE__ */ jsx(Chevron, { dir: "right" })
      ] }),
      opts.start && /* @__PURE__ */ jsxs("button", { className: "sn-btn next wide", onClick: startTest, children: [
        "Start the Test ",
        /* @__PURE__ */ jsx(Chevron, { dir: "right" })
      ] })
    ] })
  ] });
  if (ended) {
    return /* @__PURE__ */ jsxs("div", { className: "sn", style: shellStyle, children: [
      header({ leftA: "Test: complete", leftB: "Section: closed", clockLabel: "Session closed", clockValue: "00:00:00", showProgress: false }),
      strip,
      /* @__PURE__ */ jsxs("div", { className: "sn-body", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-rail" }),
        /* @__PURE__ */ jsx("main", { className: "sn-main", children: /* @__PURE__ */ jsxs("div", { className: "sn-end", children: [
          /* @__PURE__ */ jsx("h1", { children: "Your answers have been submitted" }),
          /* @__PURE__ */ jsxs("button", { className: "sn-btn next wide", onClick: () => onFinish(ended), children: [
            "Exit Test ",
            /* @__PURE__ */ jsx(Chevron, { dir: "right" })
          ] })
        ] }) })
      ] }),
      footer({})
    ] });
  }
  if (state.phase === "break") {
    return /* @__PURE__ */ jsxs("div", { className: "sn", style: shellStyle, children: [
      header({ leftA: "Section: Break", leftB: "Block 2 follows", clockLabel: "Total Break Time Remaining", clockValue: hms(breakLeft), showProgress: false }),
      strip,
      /* @__PURE__ */ jsxs("div", { className: "sn-body", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-rail" }),
        /* @__PURE__ */ jsx("main", { className: "sn-main", children: /* @__PURE__ */ jsxs("div", { className: "sn-break", children: [
          /* @__PURE__ */ jsx("h1", { children: "Scheduled Break" }),
          /* @__PURE__ */ jsx("div", { className: "sn-candbox", children: CANDIDATE }),
          /* @__PURE__ */ jsxs("p", { className: "sn-stop", children: [
            /* @__PURE__ */ jsx("b", { children: "STOP!" }),
            " Please read this message."
          ] }),
          /* @__PURE__ */ jsxs("p", { children: [
            "You have a break pool of ",
            spec.breakMinutes,
            " minutes between the two blocks. Time you do not use is not added to block 2."
          ] }),
          /* @__PURE__ */ jsxs("p", { children: [
            "If you take longer than ",
            spec.breakMinutes,
            " minutes, block 2 starts automatically and the extra time is deducted from your 120 minutes for that block."
          ] }),
          /* @__PURE__ */ jsxs("p", { children: [
            /* @__PURE__ */ jsx("b", { children: "WARNING:" }),
            " during a break you may not use study materials or a phone, and you may not talk to other candidates about this examination."
          ] }),
          /* @__PURE__ */ jsxs("p", { children: [
            "Click ",
            /* @__PURE__ */ jsx("b", { children: "Next" }),
            " when you are ready to start block 2."
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "sn-break-times", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("span", { children: "Total Break Time Remaining" }),
              /* @__PURE__ */ jsx("b", { children: hms(breakLeft) })
            ] }),
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("span", { children: "Block 2 time" }),
              /* @__PURE__ */ jsx("b", { children: hms((state.blockMinutes ?? spec.parts[1].minutes) * 6e4) })
            ] })
          ] })
        ] }) })
      ] }),
      footer({ next: true, nextLabel: "Next", reviewOff: true, onNext: resumeBlockTwo }),
      prefs && preferencesOverlay(),
      helpOpen && helpOverlay()
    ] });
  }
  if (intro) {
    return /* @__PURE__ */ jsxs("div", { className: "sn", style: shellStyle, children: [
      header({ leftA: "Page: 1", leftB: "Section: Introduction", clockLabel: "Introduction Time Remaining", clockValue: "00:10:00", showProgress: false }),
      strip,
      /* @__PURE__ */ jsxs("div", { className: "sn-body", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-rail", children: /* @__PURE__ */ jsx("div", { className: "sn-rail-scroll", children: /* @__PURE__ */ jsx("button", { className: "sn-q cur", children: "1" }) }) }),
        /* @__PURE__ */ jsx("main", { className: "sn-main", children: /* @__PURE__ */ jsxs("div", { className: "sn-intro", children: [
          /* @__PURE__ */ jsxs("h1", { children: [
            "Welcome to the ",
            TEST_NAME
          ] }),
          /* @__PURE__ */ jsx("h2", { children: "Exam Overview" }),
          /* @__PURE__ */ jsx("p", { children: "This examination has 200 multiple-choice questions, each with four options and one best answer. The questions are split into two blocks of 100. You have 120 minutes for each block and a break pool of 30 minutes between them." }),
          /* @__PURE__ */ jsxs("table", { className: "sn-table", children: [
            /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
              /* @__PURE__ */ jsx("th", { children: "Section" }),
              /* @__PURE__ */ jsx("th", { children: "Number of Screens" }),
              /* @__PURE__ */ jsx("th", { children: "Allotted Time" })
            ] }) }),
            /* @__PURE__ */ jsxs("tbody", { children: [
              /* @__PURE__ */ jsxs("tr", { children: [
                /* @__PURE__ */ jsx("td", { children: "Introduction" }),
                /* @__PURE__ */ jsx("td", { children: "1" }),
                /* @__PURE__ */ jsx("td", { children: "10 minutes" })
              ] }),
              /* @__PURE__ */ jsxs("tr", { children: [
                /* @__PURE__ */ jsx("td", { children: "Block 1" }),
                /* @__PURE__ */ jsx("td", { children: "100" }),
                /* @__PURE__ */ jsx("td", { children: "120 minutes" })
              ] }),
              /* @__PURE__ */ jsxs("tr", { children: [
                /* @__PURE__ */ jsx("td", { children: "Break (pool)" }),
                /* @__PURE__ */ jsx("td", { children: "1" }),
                /* @__PURE__ */ jsx("td", { children: "30 minutes" })
              ] }),
              /* @__PURE__ */ jsxs("tr", { children: [
                /* @__PURE__ */ jsx("td", { children: "Block 2" }),
                /* @__PURE__ */ jsx("td", { children: "100" }),
                /* @__PURE__ */ jsx("td", { children: "120 minutes" })
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsx("p", { children: "Once a block is finished you cannot return to it. Unanswered questions are scored as incorrect. You can move back and forward inside a block and change an answer before you finish the block." }),
          /* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx("b", { children: 'Click on the "Next" button to continue' }) })
        ] }) })
      ] }),
      footer({ next: true, nextLabel: "Next", start: true }),
      prefs && preferencesOverlay(),
      helpOpen && helpOverlay()
    ] });
  }
  if (!item) return /* @__PURE__ */ jsx("div", { className: "sn", style: shellStyle });
  if (item.itemType !== "mcq") {
    return /* @__PURE__ */ jsxs("div", { className: "sn", style: shellStyle, children: [
      header({ leftA: `Question: ${localIndex + 1}`, leftB: `Section: ${block + 1}`, clockLabel: "Section Time Remaining", clockValue: hms(left), showProgress: true }),
      strip,
      /* @__PURE__ */ jsxs("div", { className: "sn-body", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-rail" }),
        /* @__PURE__ */ jsx("main", { className: "sn-main", children: /* @__PURE__ */ jsx("div", { className: "sn-panel", children: "This question type is not part of the SNLE exam." }) })
      ] }),
      footer({})
    ] });
  }
  const chosen = state.answers[item.id];
  const options = item.options || [];
  return /* @__PURE__ */ jsxs("div", { className: "sn", style: shellStyle, children: [
    header({
      leftA: `Question: ${localIndex + 1}`,
      leftB: `Section: ${block + 1}`,
      clockLabel: showTotal ? "Total Test Time Remaining" : "Section Time Remaining",
      clockValue: hms(showTotal ? totalLeft : left),
      showProgress: true
    }),
    strip,
    alertBand > 0 && !alertOff && /* @__PURE__ */ jsxs("div", { className: "sn-alert", children: [
      /* @__PURE__ */ jsxs("span", { children: [
        alertBand,
        " minutes remaining in this section"
      ] }),
      /* @__PURE__ */ jsx("button", { onClick: () => setAlertOff(true), "aria-label": "Dismiss", children: /* @__PURE__ */ jsx(Cross, { s: 10 }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sn-body", children: [
      /* @__PURE__ */ jsxs("div", { className: "sn-rail", "data-more": railMore ? "1" : "0", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-rail-scroll", ref: railRef, children: blockItems.map((it, k) => {
          const att = answeredYes(state.answers[it.id]);
          const cur = k === localIndex;
          const fl = !!state.flags[it.id];
          return /* @__PURE__ */ jsxs(
            "button",
            {
              className: "sn-q" + (att ? " att" : "") + (cur ? " cur" : ""),
              onClick: () => goTo(k),
              "aria-current": cur ? "true" : void 0,
              "aria-label": `Question ${k + 1}${att ? ", answered" : ""}${fl ? ", flagged" : ""}`,
              children: [
                /* @__PURE__ */ jsx("span", { children: k + 1 }),
                fl && /* @__PURE__ */ jsx(FlagGlyph, { s: 9 })
              ]
            },
            it.id
          );
        }) }),
        /* @__PURE__ */ jsx("span", { className: "sn-rail-cue", "aria-hidden": "true", children: /* @__PURE__ */ jsx(Chevron, { dir: "right", s: 14 }) }),
        blockItems.length > 12 && /* @__PURE__ */ jsx(
          "button",
          {
            className: "sn-rail-more",
            onClick: () => {
              const r = railRef.current;
              if (r) r.scrollTop += r.clientHeight - 40;
            },
            "aria-label": "More questions",
            children: /* @__PURE__ */ jsx(Chevron, { dir: "down", s: 12 })
          }
        )
      ] }),
      /* @__PURE__ */ jsxs("main", { className: "sn-main", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-panel", children: item.stem }),
        /* @__PURE__ */ jsx("div", { className: "sn-opts", children: options.map((text, k) => /* @__PURE__ */ jsxs("div", { className: "sn-opt", children: [
          /* @__PURE__ */ jsx("span", { className: "sn-opt-letter", children: String.fromCharCode(65 + k) }),
          /* @__PURE__ */ jsx(
            "button",
            {
              className: "sn-opt-box" + (chosen === k ? " sel" : ""),
              onClick: () => choose(k),
              "aria-pressed": chosen === k,
              children: text
            }
          )
        ] }, k)) })
      ] })
    ] }),
    footer({ back: true, next: true, flag: true }),
    review && /* @__PURE__ */ jsxs("div", { className: "sn-review", role: "dialog", "aria-label": "Section Review", children: [
      /* @__PURE__ */ jsxs("div", { className: "sn-review-hd", children: [
        /* @__PURE__ */ jsx("span", { children: "Section Review" }),
        /* @__PURE__ */ jsxs("div", { className: "sn-review-hd-btns", children: [
          /* @__PURE__ */ jsx("button", { className: "sn-circ" + (locked ? " on" : ""), onClick: () => setLocked((v) => !v), title: "Lock the panel open", children: /* @__PURE__ */ jsx(Lock, {}) }),
          /* @__PURE__ */ jsx("button", { className: "sn-circ", onClick: () => setReview(false), title: "Close", children: /* @__PURE__ */ jsx(Cross, { s: 11 }) })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "sn-filter", children: [
        /* @__PURE__ */ jsxs("div", { className: "sn-filter-left", children: [
          /* @__PURE__ */ jsx("span", { className: "sn-filter-h", children: "Filter by:" }),
          /* @__PURE__ */ jsxs("label", { children: [
            /* @__PURE__ */ jsx("input", { type: "checkbox", checked: filters.un, onChange: () => setFilters((f) => ({ ...f, un: !f.un })) }),
            " Unattempted"
          ] }),
          /* @__PURE__ */ jsxs("label", { children: [
            /* @__PURE__ */ jsx("input", { type: "checkbox", checked: filters.at, onChange: () => setFilters((f) => ({ ...f, at: !f.at })) }),
            " Attempted"
          ] }),
          /* @__PURE__ */ jsxs("label", { children: [
            /* @__PURE__ */ jsx("input", { type: "checkbox", checked: filters.fl, onChange: () => setFilters((f) => ({ ...f, fl: !f.fl })) }),
            " Flagged"
          ] })
        ] }),
        /* @__PURE__ */ jsx("button", { className: "sn-clear", onClick: () => setFilters({ un: true, at: true, fl: true }), children: "Clear" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "sn-grid", ref: gridRef, children: blockItems.map((it, k) => {
        const att = answeredYes(state.answers[it.id]);
        const fl = !!state.flags[it.id];
        if (att && !filters.at) return null;
        if (!att && !filters.un) return null;
        if (fl && !filters.fl) return null;
        return /* @__PURE__ */ jsxs(
          "button",
          {
            className: "sn-q tile" + (att ? " att" : "") + (k === localIndex ? " cur" : ""),
            onClick: () => goTo(k),
            children: [
              /* @__PURE__ */ jsx("span", { children: k + 1 }),
              fl && /* @__PURE__ */ jsx(FlagGlyph, { s: 8 })
            ]
          },
          it.id
        );
      }) })
    ] }),
    dialog && dialogOverlay(),
    prefs && preferencesOverlay(),
    helpOpen && helpOverlay()
  ] });
  function dialogOverlay() {
    const unanswered = blockItems.length - answeredInBlock;
    const flagged = flaggedInBlock;
    const yes = (label, onClick, glyph) => /* @__PURE__ */ jsxs("button", { className: "sn-dlg-btn", type: "button", onClick, children: [
      /* @__PURE__ */ jsx("span", { className: "sn-dlg-glyph", children: glyph === "tick" ? /* @__PURE__ */ jsx(Tick, {}) : /* @__PURE__ */ jsx(Cross, { s: 13 }) }),
      label
    ] });
    if (dialog === "sec1") {
      return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-dlg-hd", children: "Confirm Finish section" }),
        /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body", children: [
          /* @__PURE__ */ jsxs("p", { children: [
            "If you select ",
            /* @__PURE__ */ jsx("b", { children: "Finish Section" }),
            ", you will not be able to return to the section."
          ] }),
          /* @__PURE__ */ jsxs("p", { children: [
            "Are you sure you would like to ",
            /* @__PURE__ */ jsx("b", { children: "finish this section" }),
            "?"
          ] }),
          yes("Yes, I would like to finish this section", () => {
            if (unanswered > 0 || flagged > 0) setDialog("sec2");
            else {
              setDialog(null);
              finishSection();
            }
          }, "tick"),
          yes("No, I would like to return to this section", () => setDialog(null), "cross")
        ] })
      ] }) });
    }
    if (dialog === "sec2") {
      return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-dlg-hd", children: "Confirm Finish section" }),
        /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body center", children: [
          /* @__PURE__ */ jsx("div", { className: "sn-warn", "aria-hidden": "true", children: "!" }),
          /* @__PURE__ */ jsxs("p", { className: "sn-dlg-warn", children: [
            "If you select ",
            /* @__PURE__ */ jsx("b", { children: "Finish Section" }),
            ", your answers will be submitted and you will not be able to return to this section."
          ] }),
          /* @__PURE__ */ jsxs("p", { className: "sn-dlg-sub", children: [
            unanswered > 0 ? `${unanswered} question${unanswered === 1 ? "" : "s"} in this section ${unanswered === 1 ? "is" : "are"} unanswered. ` : "",
            flagged > 0 ? `${flagged} flagged.` : ""
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "sn-dlg-row", children: [
            yes("Cancel", () => setDialog(null), "cross"),
            yes("Finish Section", () => {
              setDialog(null);
              finishSection();
            }, "tick")
          ] })
        ] })
      ] }) });
    }
    if (dialog === "exit") {
      return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-dlg-hd", children: "Exit the exam?" }),
        /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body center", children: [
          /* @__PURE__ */ jsx("div", { className: "sn-warn", "aria-hidden": "true", children: "!" }),
          /* @__PURE__ */ jsxs("p", { className: "sn-dlg-warn", children: [
            "Leaving now ",
            /* @__PURE__ */ jsx("b", { children: "abandons this attempt" }),
            ". Nothing you have answered is scored and this mock is not saved."
          ] }),
          /* @__PURE__ */ jsx("p", { className: "sn-dlg-sub", children: "You will go back to the Mock exam screen, where you can start a fresh attempt." }),
          /* @__PURE__ */ jsxs("div", { className: "sn-dlg-row", children: [
            yes("Stay in the exam", () => setDialog(null), "tick"),
            yes("Exit and abandon", () => {
              setDialog(null);
              onExit();
            }, "cross")
          ] })
        ] })
      ] }) });
    }
    if (dialog === "test1") {
      return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-dlg-hd", children: "Confirm Finish" }),
        /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body center", children: [
          /* @__PURE__ */ jsx("div", { className: "sn-qmark", "aria-hidden": "true", children: "?" }),
          /* @__PURE__ */ jsx("p", { children: "Are you sure you would like to finish the test?" }),
          /* @__PURE__ */ jsxs("div", { className: "sn-dlg-row", children: [
            yes("Finish", () => {
              if (unanswered > 0 || flagged > 0) setDialog("test2");
              else {
                setDialog(null);
                finishNow("submitted");
              }
            }, "tick"),
            yes("Cancel", () => setDialog(null), "cross")
          ] })
        ] })
      ] }) });
    }
    return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg", children: [
      /* @__PURE__ */ jsx("div", { className: "sn-dlg-hd", children: "Confirm Finish" }),
      /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body center", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-qmark", "aria-hidden": "true", children: "?" }),
        /* @__PURE__ */ jsx("p", { children: "If you select Finish, your answers will be submitted and you will not be able to return to the exam." }),
        /* @__PURE__ */ jsxs("div", { className: "sn-dlg-row", children: [
          yes("Cancel", () => setDialog(null), "cross"),
          yes("Finish", () => {
            setDialog(null);
            finishNow("submitted");
          }, "tick")
        ] })
      ] })
    ] }) });
  }
  function preferencesOverlay() {
    return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg sn-dlg-prefs", children: [
      /* @__PURE__ */ jsxs("div", { className: "sn-dlg-hd", children: [
        "Preferences ",
        /* @__PURE__ */ jsx("span", { className: "sn-dlg-hd-ic", children: /* @__PURE__ */ jsx(Gear, {}) })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body", children: [
        /* @__PURE__ */ jsx("div", { className: "sn-schemes", children: schemes.map((s, i) => /* @__PURE__ */ jsx(
          "button",
          {
            className: "sn-scheme" + (i === 0 ? " wide" : "") + (i === scheme ? " on" : ""),
            style: { background: s.bg, color: s.fg },
            onClick: () => setScheme(i),
            children: s.name
          },
          s.name
        )) }),
        /* @__PURE__ */ jsxs("div", { className: "sn-contrast", children: [
          /* @__PURE__ */ jsx("span", { children: "Contrast" }),
          /* @__PURE__ */ jsx("input", { type: "range", min: 20, max: 100, value: contrast, onChange: (e) => setContrast(Number(e.target.value)) }),
          /* @__PURE__ */ jsxs("span", { className: "sn-badge", children: [
            contrast,
            "%"
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "sn-dlg-row left", children: [
          /* @__PURE__ */ jsxs("button", { className: "sn-dlg-btn small", onClick: () => setPrefs(false), children: [
            /* @__PURE__ */ jsx("span", { className: "sn-dlg-glyph", children: /* @__PURE__ */ jsx(Tick, {}) }),
            " OK"
          ] }),
          /* @__PURE__ */ jsxs("button", { className: "sn-dlg-btn small", onClick: () => {
            setScheme(0);
            setContrast(100);
            setPrefs(false);
          }, children: [
            /* @__PURE__ */ jsx("span", { className: "sn-dlg-glyph", children: /* @__PURE__ */ jsx(Cross, { s: 12 }) }),
            " Cancel"
          ] })
        ] })
      ] })
    ] }) });
  }
  function helpOverlay() {
    return /* @__PURE__ */ jsx("div", { className: "sn-ov", children: /* @__PURE__ */ jsxs("div", { className: "sn-dlg", children: [
      /* @__PURE__ */ jsx("div", { className: "sn-dlg-hd", children: "Help" }),
      /* @__PURE__ */ jsxs("div", { className: "sn-dlg-body", children: [
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("b", { children: "Moving through a block." }),
          " Back and Next move one question at a time. The number buttons on the left jump to any question in the block."
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("b", { children: "Flag." }),
          " The flag marks a question for review. It does not change your answer."
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("b", { children: "Section Review." }),
          " The grid icon opens the review panel: filter by unattempted, attempted or flagged, then click a number to jump."
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("b", { children: "Finishing." }),
          " Finish Section sits at the top right. After block 1 it takes you to the break; after block 2 it ends the test. A block cannot be reopened."
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("b", { children: "Time." }),
          " Click the clock to switch between section time and total test time. Alerts appear at 30, 15 and 5 minutes."
        ] }),
        /* @__PURE__ */ jsx("div", { className: "sn-dlg-row left", children: /* @__PURE__ */ jsxs("button", { className: "sn-dlg-btn small", onClick: () => setHelpOpen(false), children: [
          /* @__PURE__ */ jsx("span", { className: "sn-dlg-glyph", children: /* @__PURE__ */ jsx(Tick, {}) }),
          " Close"
        ] }) })
      ] })
    ] }) });
  }
}
export {
  SnleExam
};
