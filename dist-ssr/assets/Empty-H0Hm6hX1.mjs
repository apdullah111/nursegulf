import { jsx, jsxs } from "react/jsx-runtime";
const base = (size, className) => ({
  width: size,
  height: size,
  viewBox: "0 0 48 48",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className: "ui-fig" + (className ? " " + className : ""),
  "aria-hidden": true,
  focusable: "false"
});
function FigEmptyList({ size = 88, className }) {
  return /* @__PURE__ */ jsxs("svg", { ...base(size, className), children: [
    /* @__PURE__ */ jsx("rect", { x: "13", y: "9", width: "22", height: "32", rx: "3" }),
    /* @__PURE__ */ jsx("rect", { x: "19", y: "5", width: "10", height: "6", rx: "2" }),
    /* @__PURE__ */ jsx("path", { d: "M18 17h12" }),
    /* @__PURE__ */ jsx("path", { d: "M18 22h8" }),
    /* @__PURE__ */ jsx("rect", { x: "18", y: "27", width: "12", height: "7", rx: "2", strokeDasharray: "3 3", fill: "var(--c-accent)", fillOpacity: ".14" })
  ] });
}
function FigNoMatch({ size = 88, className }) {
  return /* @__PURE__ */ jsxs("svg", { ...base(size, className), children: [
    /* @__PURE__ */ jsx("circle", { cx: "21", cy: "20", r: "10", fill: "var(--c-accent)", fillOpacity: ".14" }),
    /* @__PURE__ */ jsx("path", { d: "M28.5 27.5 38 37" }),
    /* @__PURE__ */ jsx("path", { d: "M21 15.5v9" }),
    /* @__PURE__ */ jsx("path", { d: "M16.5 20h9" })
  ] });
}
function FigFeedDown({ size = 88, className }) {
  return /* @__PURE__ */ jsxs("svg", { ...base(size, className), children: [
    /* @__PURE__ */ jsx("circle", { cx: "12", cy: "24", r: "4" }),
    /* @__PURE__ */ jsx("circle", { cx: "36", cy: "24", r: "4" }),
    /* @__PURE__ */ jsx("path", { d: "M16 24h6" }),
    /* @__PURE__ */ jsx("path", { d: "M26 24h6" }),
    /* @__PURE__ */ jsx("path", { d: "M21 21.5l6 5" }),
    /* @__PURE__ */ jsx("path", { d: "M27 21.5l-6 5" })
  ] });
}
function FigNoPlace({ size = 88, className }) {
  return /* @__PURE__ */ jsxs("svg", { ...base(size, className), children: [
    /* @__PURE__ */ jsx(
      "path",
      {
        d: "M24 8c-5 0-9 4-9 9 0 6.5 9 15 9 15s9-8.5 9-15c0-5-4-9-9-9z",
        fill: "var(--c-accent)",
        fillOpacity: ".14"
      }
    ),
    /* @__PURE__ */ jsx("circle", { cx: "24", cy: "17", r: "3.2" }),
    /* @__PURE__ */ jsx("path", { d: "M8 38h32", strokeDasharray: "1 5" })
  ] });
}
function FigNoData({ size = 88, className }) {
  return /* @__PURE__ */ jsxs("svg", { ...base(size, className), children: [
    /* @__PURE__ */ jsx("rect", { x: "7", y: "11", width: "34", height: "22", rx: "3" }),
    /* @__PURE__ */ jsx("path", { d: "M24 33v5" }),
    /* @__PURE__ */ jsx("path", { d: "M17 40h14" }),
    /* @__PURE__ */ jsx("path", { d: "M12 24h5l3-7 4 13 3-6h9" })
  ] });
}
const FIGURES = {
  list: FigEmptyList,
  match: FigNoMatch,
  down: FigFeedDown,
  place: FigNoPlace,
  data: FigNoData
};
function Figure({ name, size, className }) {
  const C = FIGURES[name] || FIGURES.list;
  return /* @__PURE__ */ jsx(C, { size, className });
}
function Empty({ kind, title, body, kicker, foot, actions, inline, level = 2 }) {
  const H = level === 3 ? "h3" : "h2";
  return /* @__PURE__ */ jsxs("div", { className: "ui-empty" + (inline ? " ui-empty--inline" : ""), children: [
    !inline && /* @__PURE__ */ jsx("span", { className: "ui-empty-fig", children: /* @__PURE__ */ jsx(Figure, { name: kind }) }),
    kicker && /* @__PURE__ */ jsx("p", { className: "ui-empty-kicker", children: kicker }),
    /* @__PURE__ */ jsx(H, { className: "ui-empty-title", children: title }),
    body && /* @__PURE__ */ jsx("p", { className: "ui-empty-body", children: body }),
    actions && /* @__PURE__ */ jsx("div", { className: "ui-empty-actions", children: actions }),
    foot && /* @__PURE__ */ jsx("p", { className: "ui-empty-foot", children: foot })
  ] });
}
function feedEmptyCopy(kind, what) {
  if (kind === "missing") {
    return {
      title: `No ${what} published yet`,
      body: `The ${what} list is a file the site reads when the page opens. It has not been published for this section yet, so there is nothing to show rather than nothing to find.`
    };
  }
  if (kind === "error") {
    return {
      title: `The ${what} list could not be read`,
      body: `The file is there but it did not load properly. Trying again is worth one attempt; if it fails twice the feed needs a fix on our side, not a reload on yours.`
    };
  }
  return {
    title: `Nothing listed here today`,
    body: `The ${what} list loaded and it is empty right now. It is refreshed through the day, so this is the current state rather than a broken page.`
  };
}
export {
  Empty as E,
  feedEmptyCopy as f
};
