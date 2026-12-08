import { jsxs, Fragment, jsx } from "react/jsx-runtime";
import { useState, useCallback, useEffect, useMemo } from "react";
import { IconRefresh, IconSearch, IconX, IconArrowLeft, IconExternalLink, IconCalendarEvent } from "@tabler/icons-react";
import { E as Empty } from "./Empty-H0Hm6hX1.mjs";
const BASE = "/nursegulf/";
const STALE_DAYS = 7;
const ageDays = (iso) => {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return null;
  return Math.floor((Date.now() - t) / 864e5);
};
const str = (v) => typeof v === "string" ? v.trim() : "";
const httpUrl = (v) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : "";
};
const FUNDING = [
  { key: "full", label: "Fully funded", short: "Full" },
  { key: "partial", label: "Partial funding", short: "Partial" },
  { key: "none", label: "No funding", short: "None" }
];
const fundingLabel = (f) => {
  var _a;
  return ((_a = FUNDING.find((x) => x.key === f)) == null ? void 0 : _a.label) || "";
};
const ELIGIBLE = [
  { key: "yes", label: "Open to Egyptians" },
  { key: "conditional", label: "Conditions apply" },
  { key: "no", label: "Closed to Egyptians" }
];
const eligibleLabel = (e) => {
  var _a;
  return ((_a = ELIGIBLE.find((x) => x.key === e)) == null ? void 0 : _a.label) || "";
};
const LEVELS = [
  { key: "masters", label: "Master's" },
  { key: "phd", label: "PhD" }
];
const levelLabel = (l) => {
  var _a;
  return ((_a = LEVELS.find((x) => x.key === l)) == null ? void 0 : _a.label) || "";
};
const stated = (v) => {
  const s = str(v);
  if (!s) return "";
  if (/^not stated on the page\.?$/i.test(s)) return "";
  if (/^amount not stated on the page\.?$/i.test(s)) return "";
  if (/^n\/?a$/i.test(s)) return "";
  return s;
};
const TYPES = ["scholarship_scheme", "masters_programme", "phd_programme"];
const parseType = (raw) => {
  const s = raw.trim().toLowerCase();
  return TYPES.includes(s) ? s : "";
};
const parseLevel = (raw, type) => {
  const s = raw.toLowerCase();
  if (s.includes("phd") || s.includes("doctor") || s.includes("dphil")) return "phd";
  return "masters";
};
function parseDeadline(raw, dateOnly) {
  const iso = str(dateOnly);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso))) {
    return { kind: "date", iso, note: "" };
  }
  const s = str(raw);
  if (!s) return { kind: "none" };
  if (/^not stated on the page\.?$/i.test(s)) return { kind: "none" };
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (m) {
    const iso2 = `${m[1]}-${m[2]}-${m[3]}`;
    if (!Number.isNaN(Date.parse(iso2))) {
      let note = m[4].trim();
      if (note.startsWith("(") && note.endsWith(")")) note = note.slice(1, -1).trim();
      return { kind: "date", iso: iso2, note };
    }
  }
  return { kind: "text", text: s };
}
function normalise(raw) {
  var _a;
  let skipped = 0;
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const e of Array.isArray(raw == null ? void 0 : raw.entries) ? raw.entries : []) {
    const name = str(e == null ? void 0 : e.name);
    const country = str(e == null ? void 0 : e.country);
    const url = httpUrl(e == null ? void 0 : e.url);
    const id = str(e == null ? void 0 : e.id) || url || name;
    const fundingRaw = (str(e == null ? void 0 : e.funding_type) || str(e == null ? void 0 : e.funding)).toLowerCase();
    const funding = fundingRaw === "fully_funded" ? "full" : fundingRaw === "fully funded" ? "full" : fundingRaw;
    const eligRaw = str(e == null ? void 0 : e.eligible_egypt).toLowerCase();
    const eligible = eligRaw === "yes" || eligRaw === "conditional" || eligRaw === "no" ? eligRaw : "conditional";
    if (!name || !country || !url || seen.has(id)) {
      skipped += 1;
      continue;
    }
    if (funding !== "full" && funding !== "partial" && funding !== "none") {
      skipped += 1;
      continue;
    }
    seen.add(id);
    const levelRaw = str(e == null ? void 0 : e.level);
    const infoUrl = httpUrl(e == null ? void 0 : e.info_url) || url;
    entries.push({
      id,
      type: parseType(str(e == null ? void 0 : e.type)),
      name,
      country,
      countryCode: str(e == null ? void 0 : e.country_code).toUpperCase(),
      city: str(e == null ? void 0 : e.city),
      institution: str(e == null ? void 0 : e.institution),
      level: parseLevel(levelRaw, str(e == null ? void 0 : e.type)),
      levelRaw,
      field: str(e == null ? void 0 : e.field),
      duration: str(e == null ? void 0 : e.duration),
      fundingAmount: str(e == null ? void 0 : e.funding_amount),
      howToApply: str(e == null ? void 0 : e.how_to_apply),
      applyUrl: httpUrl(e == null ? void 0 : e.apply_url) || url,
      infoUrl,
      language: str(e == null ? void 0 : e.language),
      lastChecked: str(e == null ? void 0 : e.last_checked) || str(e == null ? void 0 : e.source_checked),
      funding,
      eligible,
      covers: str(e == null ? void 0 : e.covers),
      eligibility: str(e == null ? void 0 : e.eligibility),
      deadlineRaw: str(e == null ? void 0 : e.deadline_text) || str(e == null ? void 0 : e.deadline),
      deadline: parseDeadline(str(e == null ? void 0 : e.deadline_text) || str(e == null ? void 0 : e.deadline), str(e == null ? void 0 : e.deadline_date)),
      url,
      sourceChecked: str(e == null ? void 0 : e.source_checked),
      checkStatus: str(e == null ? void 0 : e.check_status),
      checkNote: str(e == null ? void 0 : e.check_note),
      staleDays: ageDays(str(e == null ? void 0 : e.last_checked)),
      stale: (ageDays(str(e == null ? void 0 : e.last_checked)) ?? 0) > STALE_DAYS,
      stage: str(e == null ? void 0 : e.stage),
      stageQuote: str(e == null ? void 0 : e.stage_quote),
      stageSource: str(e == null ? void 0 : e.stage_source),
      stageState: str(e == null ? void 0 : e.stage_state)
    });
  }
  return { feed: { generatedAt: str(raw == null ? void 0 : raw.generated_at) || null, sweepBy: str((_a = raw == null ? void 0 : raw.sweep) == null ? void 0 : _a.by), entries }, skipped };
}
async function loadScholarships() {
  let res;
  try {
    res = await fetch(BASE + "scholarships/index.json", { cache: "no-store" });
  } catch {
    return { kind: "missing" };
  }
  if (res.status === 404) return { kind: "missing" };
  if (!res.ok) return { kind: "error", detail: `The file answered with HTTP ${res.status}.` };
  let raw;
  try {
    raw = await res.json();
  } catch {
    return { kind: "error", detail: "The file is not readable as JSON." };
  }
  if (!raw || !Array.isArray(raw.entries)) {
    return { kind: "error", detail: "The file loaded but has no entries list." };
  }
  return { kind: "ok", ...normalise(raw) };
}
const counts = (entries) => ({
  all: entries.length,
  full: entries.filter((e) => e.funding === "full").length,
  partial: entries.filter((e) => e.funding === "partial").length,
  none: entries.filter((e) => e.funding === "none").length,
  schemes: entries.filter((e) => e.type === "scholarship_scheme").length,
  masters: entries.filter((e) => e.type === "masters_programme").length,
  phdProgrammes: entries.filter((e) => e.type === "phd_programme").length,
  yes: entries.filter((e) => e.eligible === "yes").length,
  conditional: entries.filter((e) => e.eligible === "conditional").length,
  blocked: entries.filter((e) => e.eligible === "no").length,
  usable: entries.filter((e) => e.eligible !== "no").length,
  /** entries whose cited page could not be re-read on the last sweep */
  unverified: entries.filter((e) => e.checkStatus === "blocked" || e.checkStatus === "unreachable" || e.checkStatus === "unparsed").length,
  /** what the entry's own page says an applicant must already hold. Three groups over the file:
      no completed degree needed, a completed degree needed, and the page states no minimum. */
  openToStudents: entries.filter((e) => e.stage === "final_year_bachelor").length,
  needsDegree: entries.filter((e) => ["bachelor", "master", "registration", "experience", "phd_admission"].includes(e.stage)).length,
  noStatedMinimum: entries.filter((e) => e.stageState === "none_stated").length,
  stageUnchecked: entries.filter((e) => e.stageState === "unverified").length,
  /** entries whose page has not been re-read in STALE_DAYS */
  stale: entries.filter((e) => e.stale).length
});
const fmtDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
const fmtStamp = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const daysUntil = (iso) => {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const today = /* @__PURE__ */ new Date();
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const b = Date.parse(iso.slice(0, 10));
  return Math.round((b - a) / 864e5);
};
const CLOSE_DAYS = 60;
const TYPE_LABEL = {
  scholarship_scheme: "Scholarship scheme",
  masters_programme: "Master's programme",
  phd_programme: "PhD programme"
};
const typeLabel = (e) => TYPE_LABEL[e.type] || "";
const DASH = "—";
function DeadlineChip({ deadline }) {
  if (deadline.kind === "date") {
    const d = daysUntil(deadline.iso);
    const close = d !== null && d >= 0 && d <= CLOSE_DAYS;
    const past = d !== null && d < 0;
    return /* @__PURE__ */ jsxs("span", { className: "sch-dead" + (past ? " past" : close ? " close" : ""), children: [
      /* @__PURE__ */ jsx(IconCalendarEvent, { size: 14, stroke: 1.9 }),
      /* @__PURE__ */ jsxs("span", { children: [
        past ? "Closed " : "Deadline ",
        fmtDate(deadline.iso),
        d !== null && !past && d >= 0 && ` · ${d} ${d === 1 ? "day" : "days"} left`
      ] })
    ] });
  }
  if (deadline.kind === "none") {
    return /* @__PURE__ */ jsxs("span", { className: "sch-dead none", children: [
      /* @__PURE__ */ jsx(IconCalendarEvent, { size: 14, stroke: 1.9 }),
      "Deadline not stated on the page"
    ] });
  }
  return /* @__PURE__ */ jsxs("span", { className: "sch-dead text", children: [
    /* @__PURE__ */ jsx(IconCalendarEvent, { size: 14, stroke: 1.9 }),
    deadline.text
  ] });
}
function FundingBadge({ funding }) {
  return /* @__PURE__ */ jsx("span", { className: `fund-badge ${funding}`, children: fundingLabel(funding) });
}
function EligibleBadge({ eligible }) {
  const mark = eligible === "yes" ? "✓" : eligible === "conditional" ? "!" : "×";
  return /* @__PURE__ */ jsxs("span", { className: `elig-badge ${eligible}`, children: [
    /* @__PURE__ */ jsx("i", { "aria-hidden": "true", children: mark }),
    eligibleLabel(eligible)
  ] });
}
function Card({ entry, onOpen }) {
  return /* @__PURE__ */ jsxs("button", { className: "sch-card", onClick: onOpen, children: [
    /* @__PURE__ */ jsxs("div", { className: "sch-card-top", children: [
      /* @__PURE__ */ jsx("h3", { children: entry.name }),
      /* @__PURE__ */ jsx(FundingBadge, { funding: entry.funding })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-card-line", children: [
      /* @__PURE__ */ jsxs("span", { className: "sch-where", children: [
        entry.country,
        entry.city ? ` · ${entry.city}` : ""
      ] }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: levelLabel(entry.level) })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "sch-card-badges", children: /* @__PURE__ */ jsx(EligibleBadge, { eligible: entry.eligible }) }),
    /* @__PURE__ */ jsx(DeadlineChip, { deadline: entry.deadline })
  ] });
}
function Fact({ label, value, wide }) {
  const v = stated(value);
  return /* @__PURE__ */ jsxs("div", { className: "sch-fact" + (wide ? " wide" : ""), children: [
    /* @__PURE__ */ jsx("h4", { children: label }),
    v ? /* @__PURE__ */ jsx("p", { children: v }) : /* @__PURE__ */ jsx("p", { className: "sch-dash", "aria-label": "Not stated on the page", children: DASH })
  ] });
}
function Detail({ entry, onBack }) {
  const applyUrl = entry.applyUrl || entry.url;
  const infoUrl = entry.infoUrl;
  const differentInfo = infoUrl && infoUrl !== applyUrl;
  return /* @__PURE__ */ jsxs("section", { className: "sch-detail", children: [
    /* @__PURE__ */ jsxs("button", { className: "jobs-back", onClick: onBack, children: [
      /* @__PURE__ */ jsx(IconArrowLeft, { size: 16, stroke: 2 }),
      "All scholarships"
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-badges", children: [
      /* @__PURE__ */ jsx(FundingBadge, { funding: entry.funding }),
      /* @__PURE__ */ jsx(EligibleBadge, { eligible: entry.eligible }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: levelLabel(entry.level) }),
      typeLabel(entry) && /* @__PURE__ */ jsx("span", { className: "tag", children: typeLabel(entry) })
    ] }),
    /* @__PURE__ */ jsx("h1", { children: entry.name }),
    /* @__PURE__ */ jsx("p", { className: "sub sch-detail-sub", children: entry.institution || entry.country }),
    /* @__PURE__ */ jsxs("div", { className: "sch-facts", children: [
      /* @__PURE__ */ jsxs("div", { className: "sch-fact wide", children: [
        /* @__PURE__ */ jsx("h4", { children: "What it covers" }),
        stated(entry.covers) ? /* @__PURE__ */ jsx("p", { children: entry.covers }) : /* @__PURE__ */ jsx("p", { className: "sch-dash", children: DASH })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "sch-fact wide", children: [
        /* @__PURE__ */ jsx("h4", { children: "Funding amount" }),
        stated(entry.fundingAmount) ? /* @__PURE__ */ jsx("p", { className: "sch-amount", children: entry.fundingAmount }) : /* @__PURE__ */ jsx("p", { className: "sch-dash", children: DASH })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "sch-fact wide", children: [
        /* @__PURE__ */ jsx("h4", { children: "Who can apply" }),
        stated(entry.eligibility) ? /* @__PURE__ */ jsx("p", { children: entry.eligibility }) : /* @__PURE__ */ jsx("p", { className: "sch-dash", children: DASH }),
        entry.stageQuote && /* @__PURE__ */ jsxs("p", { className: "sch-dead-note", children: [
          "The page states: ",
          entry.stageQuote
        ] }),
        !entry.stageQuote && entry.stageState === "none_stated" && /* @__PURE__ */ jsx("p", { className: "sch-dead-note", children: "No minimum stated on the page." })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "sch-fact wide sch-elig-card", children: [
        /* @__PURE__ */ jsx("h4", { children: "Egyptian-applicant check" }),
        /* @__PURE__ */ jsx("div", { className: "sch-elig-line", children: /* @__PURE__ */ jsx(EligibleBadge, { eligible: entry.eligible }) })
      ] }),
      /* @__PURE__ */ jsx(Fact, { label: "University", value: entry.institution }),
      /* @__PURE__ */ jsx(Fact, { label: "Country and city", value: [entry.country, entry.city].filter(Boolean).join(" · ") }),
      /* @__PURE__ */ jsx(Fact, { label: "Level", value: levelLabel(entry.level) }),
      /* @__PURE__ */ jsx(Fact, { label: "Field of study", value: entry.field, wide: true }),
      /* @__PURE__ */ jsx(Fact, { label: "Duration", value: entry.duration }),
      /* @__PURE__ */ jsx(Fact, { label: "How to apply", value: entry.howToApply, wide: true }),
      /* @__PURE__ */ jsxs("div", { className: "sch-fact", children: [
        /* @__PURE__ */ jsx("h4", { children: "Deadline" }),
        /* @__PURE__ */ jsx(DeadlineChip, { deadline: entry.deadline }),
        entry.deadline.kind === "date" && entry.deadline.note && /* @__PURE__ */ jsxs("p", { className: "sch-dead-note", children: [
          "The page adds: ",
          entry.deadline.note
        ] }),
        entry.stale && /* @__PURE__ */ jsxs("p", { className: "sch-dead-note", children: [
          "Not re-read since ",
          fmtDate(entry.lastChecked),
          ", so the deadline is unconfirmed."
        ] })
      ] }),
      /* @__PURE__ */ jsx(Fact, { label: "Language of instruction", value: entry.language })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-actions", children: [
      /* @__PURE__ */ jsxs("a", { className: "btn p", href: applyUrl, target: "_blank", rel: "noopener noreferrer", children: [
        "Open the official page ",
        /* @__PURE__ */ jsx(IconExternalLink, { size: 16, stroke: 2 })
      ] }),
      differentInfo && /* @__PURE__ */ jsxs("a", { className: "btn s", href: infoUrl, target: "_blank", rel: "noopener noreferrer", children: [
        "More on the official site ",
        /* @__PURE__ */ jsx(IconExternalLink, { size: 15, stroke: 2 })
      ] }),
      entry.lastChecked && /* @__PURE__ */ jsx("span", { className: "sch-checked", children: entry.stale ? `Page last read ${fmtDate(entry.lastChecked)}${entry.staleDays !== null ? `, ${entry.staleDays} days ago` : ""}${entry.checkNote ? ": " + entry.checkNote : ""}` : `Page checked ${fmtDate(entry.lastChecked)}` })
    ] })
  ] });
}
function Scholarships() {
  const [state, setState] = useState({ kind: "loading" });
  const [level, setLevel] = useState("all");
  const [funding, setFunding] = useState("all");
  const [group, setGroup] = useState("funding");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState(null);
  const load = useCallback(() => {
    setState({ kind: "loading" });
    loadScholarships().then(setState);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const entries = state.kind === "ok" ? state.feed.entries : [];
  const c = counts(entries);
  const needle = q.trim().toLowerCase();
  const searched = useMemo(
    () => entries.filter((e) => !needle || `${e.name} ${e.institution} ${e.country} ${e.city} ${e.field} ${e.levelRaw}`.toLowerCase().includes(needle)),
    [entries, needle]
  );
  const levelCounts = useMemo(() => ({
    all: searched.filter((e) => funding === "all" || e.funding === funding).length,
    masters: searched.filter((e) => e.level === "masters" && (funding === "all" || e.funding === funding)).length,
    phd: searched.filter((e) => e.level === "phd" && (funding === "all" || e.funding === funding)).length
  }), [searched, funding]);
  const fundingCounts = useMemo(() => ({
    all: searched.filter((e) => level === "all" || e.level === level).length,
    full: searched.filter((e) => e.level === (level === "all" ? e.level : level) && e.funding === "full").length,
    partial: searched.filter((e) => e.level === (level === "all" ? e.level : level) && e.funding === "partial").length,
    none: searched.filter((e) => e.level === (level === "all" ? e.level : level) && e.funding === "none").length
  }), [searched, level]);
  const matched = useMemo(
    () => searched.filter((e) => (level === "all" || e.level === level) && (funding === "all" || e.funding === funding)),
    [searched, level, funding]
  );
  const matchedCounts = counts(matched);
  const matchedStage = counts(matched);
  const byFunding = useMemo(
    () => FUNDING.map((f) => ({ ...f, rows: matched.filter((e) => e.funding === f.key) })),
    [matched]
  );
  const byCountry = useMemo(() => {
    const map = /* @__PURE__ */ new Map();
    for (const e of matched) {
      const list = map.get(e.country) || [];
      list.push(e);
      map.set(e.country, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [matched]);
  const open = openId ? entries.find((e) => e.id === openId) || null : null;
  const stamp = state.kind === "ok" ? fmtStamp(state.feed.generatedAt) || "an undated file" : "";
  const sweepByAgent = state.kind === "ok" && !!state.feed.sweepBy && !/scheduled workflow/.test(state.feed.sweepBy);
  const filtered = level !== "all" || funding !== "all" || Boolean(needle);
  if (state.kind === "loading") {
    return /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
        /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Scholarships & Masters" }),
        /* @__PURE__ */ jsx("p", { className: "ui-lede", children: "Nursing scholarships, master’s programmes and PhD funding, from the pages the collector checks." })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "ui-skel-card", "aria-hidden": "true", children: [
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line ui-skel-line--short" }),
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "sch-list", "aria-hidden": "true", style: { marginTop: "var(--sp-3)" }, children: [0, 1, 2, 3].map((i) => /* @__PURE__ */ jsxs("div", { className: "ui-skel-card", children: [
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line ui-skel-line--title" }),
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line" }),
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line ui-skel-line--short" })
      ] }, i)) }),
      /* @__PURE__ */ jsx("p", { className: "ui-note", role: "status", children: "Reading today’s file." })
    ] });
  }
  if (state.kind === "missing" || state.kind === "error") {
    const missing = state.kind === "missing";
    return /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
        /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Scholarships & Masters" }),
        /* @__PURE__ */ jsx("p", { className: "ui-lede", children: "Nursing scholarships, master’s programmes and PhD funding, from the pages the collector checks." })
      ] }),
      /* @__PURE__ */ jsx(
        Empty,
        {
          kind: "down",
          title: missing ? "The scholarships list is not published yet" : "The scholarships list could not be read",
          body: missing ? "The file the site reads for funding has not been published. Nothing is missing from the page that should be here; there is nothing to list today." : "The file is there but it did not load. One retry is worth trying; if it fails again the feed needs a fix on our side.",
          actions: /* @__PURE__ */ jsxs("button", { className: "btn s", onClick: load, children: [
            /* @__PURE__ */ jsx(IconRefresh, { size: 16, stroke: 2 }),
            "Try again"
          ] })
        }
      )
    ] });
  }
  if (open) return /* @__PURE__ */ jsx(Detail, { entry: open, onBack: () => setOpenId(null) });
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
      /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Scholarships & Masters" }),
      /* @__PURE__ */ jsx("p", { className: "ui-lede", children: "Nursing scholarships, master’s programmes and PhD funding, in every country the file covers." })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "jobs-meta", children: [
      /* @__PURE__ */ jsx("span", { className: "tag teal", children: stamp ? `Updated ${stamp}${sweepByAgent ? " · not the daily sweep" : ""}` : "No timestamp in the file" }),
      /* @__PURE__ */ jsxs("span", { children: [
        filtered ? `${matched.length} of ${c.all} entries` : `${c.all} ${c.all === 1 ? "entry" : "entries"}`,
        " · ",
        matchedCounts.yes,
        " open to Egyptians ·",
        " ",
        matchedCounts.conditional,
        " with conditions · ",
        matchedCounts.blocked,
        " closed to Egyptians",
        matchedCounts.unverified > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [
          " · ",
          matchedCounts.unverified,
          " unverified"
        ] }),
        matchedCounts.stale > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [
          " · ",
          matchedCounts.stale,
          " not re-read in 7 days"
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        matchedStage.openToStudents,
        " open to students · ",
        matchedStage.needsDegree,
        " need a completed degree ·",
        " ",
        matchedStage.noStatedMinimum,
        " the page does not state a minimum",
        matchedStage.stageUnchecked > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [
          " · ",
          matchedStage.stageUnchecked,
          " not checked"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "fund-row", role: "group", "aria-label": "Level", children: [
      /* @__PURE__ */ jsxs("button", { className: "fund-pill level" + (level === "all" ? " on" : ""), onClick: () => setLevel("all"), children: [
        "All levels ",
        /* @__PURE__ */ jsx("b", { children: levelCounts.all })
      ] }),
      LEVELS.map((l) => /* @__PURE__ */ jsxs(
        "button",
        {
          className: "fund-pill level" + (level === l.key ? " on" : ""),
          onClick: () => setLevel(l.key),
          children: [
            l.label,
            " ",
            /* @__PURE__ */ jsx("b", { children: levelCounts[l.key] })
          ]
        },
        l.key
      ))
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "fund-row", role: "group", "aria-label": "Funding", children: [
      /* @__PURE__ */ jsxs("button", { className: "fund-pill" + (funding === "all" ? " on" : ""), onClick: () => setFunding("all"), children: [
        "All funding ",
        /* @__PURE__ */ jsx("b", { children: fundingCounts.all })
      ] }),
      FUNDING.map((f) => /* @__PURE__ */ jsxs(
        "button",
        {
          className: `fund-pill ${f.key}` + (funding === f.key ? " on" : ""),
          onClick: () => setFunding(f.key),
          children: [
            f.label,
            " ",
            /* @__PURE__ */ jsx("b", { children: fundingCounts[f.key] })
          ]
        },
        f.key
      ))
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-tools", children: [
      /* @__PURE__ */ jsxs("label", { className: "jobs-field jobs-field-kw", children: [
        /* @__PURE__ */ jsx(IconSearch, { size: 16, stroke: 1.9 }),
        /* @__PURE__ */ jsx(
          "input",
          {
            value: q,
            onChange: (e) => setQ(e.target.value),
            placeholder: "Search a scholarship, university or country",
            "aria-label": "Search scholarships"
          }
        ),
        q && /* @__PURE__ */ jsx("button", { className: "jobs-clear", onClick: () => setQ(""), "aria-label": "Clear search", children: /* @__PURE__ */ jsx(IconX, { size: 14, stroke: 2.2 }) })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "sch-group", role: "group", "aria-label": "Group by", children: [
        /* @__PURE__ */ jsx("span", { children: "Group by" }),
        /* @__PURE__ */ jsx("button", { className: group === "funding" ? "on" : "", onClick: () => setGroup("funding"), children: "Funding" }),
        /* @__PURE__ */ jsx("button", { className: group === "country" ? "on" : "", onClick: () => setGroup("country"), children: "Country" })
      ] })
    ] }),
    filtered && /* @__PURE__ */ jsxs("p", { className: "jobs-count", children: [
      `${matched.length} of ${c.all} ${matched.length === 1 ? "entry matches" : "entries match"}`,
      /* @__PURE__ */ jsx("button", { className: "jobs-clear-all", onClick: () => {
        setLevel("all");
        setFunding("all");
        setQ("");
      }, children: "Clear filters" })
    ] }),
    matched.length === 0 && /* @__PURE__ */ jsx(
      Empty,
      {
        inline: filtered,
        kind: filtered ? "match" : "list",
        title: filtered ? "Nothing in the file matches" : "Nothing listed here today",
        body: filtered ? `The file has ${c.all} ${c.all === 1 ? "entry" : "entries"}; every one of them is hidden by the filters you have on.` : "The funding file loaded and it is empty right now. It is refreshed through the day, so this is the current state rather than a broken page.",
        actions: /* @__PURE__ */ jsx("button", { className: "btn s", onClick: () => {
          setLevel("all");
          setFunding("all");
          setQ("");
        }, children: filtered ? "Show every entry" : "Check again" })
      }
    ),
    group === "funding" && byFunding.map((f) => f.rows.length > 0 && /* @__PURE__ */ jsxs("section", { className: "sch-group-sec", children: [
      /* @__PURE__ */ jsxs("h2", { className: "sch-h fund-" + f.key, children: [
        f.label,
        " ",
        /* @__PURE__ */ jsx("span", { children: f.rows.length })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "sch-list", children: f.rows.map((e) => /* @__PURE__ */ jsx(Card, { entry: e, onOpen: () => setOpenId(e.id) }, e.id)) })
    ] }, f.key)),
    group === "country" && byCountry.map(([country, rows]) => /* @__PURE__ */ jsxs("section", { className: "sch-group-sec", children: [
      /* @__PURE__ */ jsxs("h2", { className: "sch-h", children: [
        country,
        " ",
        /* @__PURE__ */ jsx("span", { children: rows.length })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "sch-list", children: rows.map((e) => /* @__PURE__ */ jsx(Card, { entry: e, onOpen: () => setOpenId(e.id) }, e.id)) })
    ] }, country))
  ] });
}
export {
  Scholarships
};
