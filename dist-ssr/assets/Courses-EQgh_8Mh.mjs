import { jsx, jsxs, Fragment } from "react/jsx-runtime";
import { useState, useEffect, useMemo, useCallback } from "react";
import { IconRefresh, IconSearch, IconX, IconArrowLeft, IconExternalLink, IconCalendarEvent, IconClock } from "@tabler/icons-react";
import { E as Empty, f as feedEmptyCopy } from "./Empty-H0Hm6hX1.mjs";
const BASE = "/nursegulf/";
const COURSES_PATH = "courses/index.json";
const EVENTS_PATH = "events/index.json";
const DIPLOMAS_PATH = "diplomas/index.json";
const str = (v) => typeof v === "string" ? v.trim() : "";
const httpUrl = (v) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : "";
};
const list = (raw, ...keys) => {
  for (const k of keys) if (Array.isArray(raw == null ? void 0 : raw[k])) return raw[k];
  return Array.isArray(raw) ? raw : [];
};
const topicsOf = (v) => {
  if (Array.isArray(v)) return v.map(str).filter(Boolean);
  const s = str(v);
  return s ? s.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [];
};
const rank = (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};
const num = (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const isOnline = (raw) => {
  if ((raw == null ? void 0 : raw.online) === true) return true;
  const where = `${str(raw == null ? void 0 : raw.mode)} ${str(raw == null ? void 0 : raw.country)} ${str(raw == null ? void 0 : raw.location)}`.toLowerCase();
  return /\bonline\b|\bremote\b|\bvirtual\b|\bwebinar\b/.test(where);
};
function normaliseCourses(raw) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const c of list(raw, "courses", "diplomas")) {
    const url = httpUrl(c == null ? void 0 : c.url) || httpUrl(c == null ? void 0 : c.apply_url) || httpUrl(c == null ? void 0 : c.link);
    const title = str(c == null ? void 0 : c.title) || str(c == null ? void 0 : c.name);
    const provider = str(c == null ? void 0 : c.provider) || str(c == null ? void 0 : c.issuer) || str(c == null ? void 0 : c.organisation);
    if (!title || !provider || !url) continue;
    const id = str(c == null ? void 0 : c.id) || url;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      provider,
      country: str(c == null ? void 0 : c.country),
      online: isOnline(c),
      level: str(c == null ? void 0 : c.level).toLowerCase(),
      language: str(c == null ? void 0 : c.language),
      duration: str(c == null ? void 0 : c.duration),
      durationHours: num(c == null ? void 0 : c.duration_hours),
      topics: topicsOf(c == null ? void 0 : c.topics),
      certificate: str(c == null ? void 0 : c.certificate) || str(c == null ? void 0 : c.certificate_note),
      certificateFree: (c == null ? void 0 : c.certificate_free) === true,
      accreditedBy: str(c == null ? void 0 : c.accredited_by) || str(c == null ? void 0 : c.accreditation),
      awardedBy: str(c == null ? void 0 : c.awarding_body) || str(c == null ? void 0 : c.awarded_by),
      prestige: rank(c == null ? void 0 : c.prestige_rank),
      covers: str(c == null ? void 0 : c.covers) || str(c == null ? void 0 : c.summary),
      whoCanApply: str(c == null ? void 0 : c.who_can_apply) || str(c == null ? void 0 : c.eligibility),
      cost: str(c == null ? void 0 : c.cost) || str(c == null ? void 0 : c.fee),
      url,
      directLink: httpUrl(c == null ? void 0 : c.direct_link),
      lastChecked: str(c == null ? void 0 : c.last_checked)
    });
  }
  return out;
}
function normaliseEvents(raw) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const e of list(raw, "events")) {
    const url = httpUrl(e == null ? void 0 : e.url) || httpUrl(e == null ? void 0 : e.registration_url) || httpUrl(e == null ? void 0 : e.link);
    const title = str(e == null ? void 0 : e.title) || str(e == null ? void 0 : e.name);
    const organiser = str(e == null ? void 0 : e.organiser) || str(e == null ? void 0 : e.organizer) || str(e == null ? void 0 : e.provider);
    if (!title || !organiser || !url) continue;
    const id = str(e == null ? void 0 : e.id) || url;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      organiser,
      mode: str(e == null ? void 0 : e.mode).toLowerCase(),
      country: str(e == null ? void 0 : e.country),
      city: str(e == null ? void 0 : e.city),
      starts: str(e == null ? void 0 : e.starts) || str(e == null ? void 0 : e.start) || str(e == null ? void 0 : e.date),
      ends: str(e == null ? void 0 : e.ends) || str(e == null ? void 0 : e.end),
      language: str(e == null ? void 0 : e.language),
      level: str(e == null ? void 0 : e.level).toLowerCase(),
      topics: topicsOf(e == null ? void 0 : e.topics),
      dateText: str(e == null ? void 0 : e.date_text),
      recurring: (e == null ? void 0 : e.recurring) === true,
      free: (e == null ? void 0 : e.free) === true,
      fee: str(e == null ? void 0 : e.fee) || str(e == null ? void 0 : e.cost),
      url,
      directLink: httpUrl(e == null ? void 0 : e.direct_link),
      prestige: rank(e == null ? void 0 : e.prestige_rank),
      lastChecked: str(e == null ? void 0 : e.last_checked)
    });
  }
  return out;
}
const cache = /* @__PURE__ */ new Map();
const inflight = /* @__PURE__ */ new Map();
let publishedFeeds = null;
function feedIsPublished(path) {
  if (!publishedFeeds) {
    publishedFeeds = fetch(BASE + "feeds.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((raw) => Array.isArray(raw == null ? void 0 : raw.published) ? new Set(raw.published.map(String)) : null).catch(() => null);
  }
  return publishedFeeds.then((set) => !set || set.has(path.split("/")[0]));
}
async function read(path, normalise) {
  const hit = cache.get(path);
  if (hit) return hit;
  const running = inflight.get(path);
  if (running) return running;
  const job = (async () => {
    if (!await feedIsPublished(path)) return { kind: "missing" };
    let res;
    try {
      res = await fetch(BASE + path, { cache: "no-store" });
    } catch {
      return { kind: "missing" };
    }
    if (res.status === 404) return { kind: "missing" };
    if (!res.ok) return { kind: "error" };
    let raw;
    try {
      raw = await res.json();
    } catch {
      return { kind: "error" };
    }
    return { kind: "ok", rows: normalise(raw), generatedAt: str(raw == null ? void 0 : raw.generated_at) || null };
  })();
  inflight.set(path, job);
  const result = await job;
  inflight.delete(path);
  cache.set(path, result);
  return result;
}
const loadCourses = () => read(COURSES_PATH, normaliseCourses);
const loadDiplomas = () => read(DIPLOMAS_PATH, normaliseCourses);
const loadEvents = () => read(EVENTS_PATH, normaliseEvents);
const LEVEL_LABELS = {
  student: "Students",
  nursing_student: "Students",
  nurse: "Nurses",
  registered_nurse: "Nurses",
  advanced: "Advanced",
  specialist: "Advanced",
  any: "Any level"
};
const levelLabel = (raw) => LEVEL_LABELS[raw] || (raw ? raw.replace(/[_-]+/g, " ") : "");
const fmtStamp = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const fmtDay = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
function dateRange(starts, ends) {
  const a = starts ? new Date(starts) : null;
  const b = ends ? new Date(ends) : null;
  if (!a || Number.isNaN(+a)) return "";
  if (!b || Number.isNaN(+b) || +b === +a) return fmtDay(starts);
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const tail = b.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return sameMonth ? `${a.getDate()}–${tail}` : `${a.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${tail}`;
}
function issuerName(raw) {
  let v = raw.trim();
  while (/^issued by\s+/i.test(v)) v = v.replace(/^issued by\s+/i, "");
  const stop = v.search(/\.(\s|$)/);
  if (stop > 0) v = v.slice(0, stop);
  const dash = v.search(/\s[-–—]\s/);
  if (dash > 0) v = v.slice(0, dash);
  const clean = v.trim().replace(/[.;,:]+$/, "").trim();
  return /^[a-z]/.test(clean) ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
}
const cardIssuer = (row) => {
  const raw = (row.accreditedBy || row.awardedBy || "").trim();
  if (!raw || /\.\s|\.$/.test(raw) || raw.length > 60) return "";
  const name = issuerName(raw);
  return name && name !== row.provider ? name : "";
};
const FEE_CUR = "EUR|USD|GBP|EGP|SAR|AED|CHF|CAD|AUD|JPY|INR|PKR|QAR|KWD|OMR|BHD|JOD|MAD|TND|DZD|LYD|SDG|TRY|CNY|HKD|SGD|MYR|IDR|PHP|THB|VND|BRL|MXN|ZAR|NGN|KES|GHS|RUB|PLN|SEK|NOK|DKK|CZK|HUF|RON|UAH|ILS";
const FEE_AMOUNT = new RegExp(
  `(${FEE_CUR})\\s?(\\d[\\d,.]*)|(\\d[\\d,.]*)\\s?(${FEE_CUR})|[€$£]\\s?\\d[\\d,.]*|\\d[\\d,.]*\\s?[€$£]`,
  "gi"
);
function feeAmounts(fee) {
  const out = [];
  for (const m of fee.matchAll(FEE_AMOUNT)) {
    const text = m[0].replace(/\s+/g, " ").trim();
    const key = (m[1] || m[4] || (text.match(/[€$£]/) || [""])[0]).toUpperCase();
    const value = parseFloat((m[2] || m[3] || text.replace(/[^\d.,]/g, "")).replace(/,/g, ""));
    if (key && Number.isFinite(value)) out.push({ key, value, text });
  }
  return out;
}
function feeChip(raw) {
  const fee = (raw || "").replace(/\s+/g, " ").trim();
  if (!fee) return "";
  const head = fee.split(/[;:,]/)[0].trim();
  const trim = (s) => {
    const four = s.split(" ").slice(0, 4).join(" ");
    return four.length > 32 ? four.slice(0, 32).replace(/[\s,;:.\-]+$/, "") + "…" : four;
  };
  if (/^free/i.test(fee)) return head.length <= 30 ? head : "Free";
  if (/^no\s+(fee|cost|charge)/i.test(fee)) return "Free";
  const amounts = feeAmounts(fee);
  if (amounts.length) {
    const key = amounts[0].key;
    const same = amounts.filter((a) => a.key === key);
    const lowest = same.reduce((a, b) => b.value < a.value ? b : a);
    return same.length > 1 ? `Paid, from ${lowest.text}` : `Paid, ${lowest.text}`;
  }
  if (/paid|fee|cost|charge|price/i.test(fee)) return "Paid";
  return trim(head || fee);
}
const stated = (v) => v && v.trim() && !/^(n\/?a|none|unknown|-|—)$/i.test(v.trim()) ? v.trim() : "";
const DASH = "—";
const prestigeOf = (row) => row.prestige === null ? 6 : row.prestige;
const byPrestige = (a, b) => prestigeOf(a) - prestigeOf(b);
const ON = "Online";
function Fact({ label, value, wide }) {
  const v = stated(value);
  return /* @__PURE__ */ jsxs("div", { className: "sch-fact" + (wide ? " wide" : ""), children: [
    /* @__PURE__ */ jsx("h4", { children: label }),
    v ? /* @__PURE__ */ jsx("p", { children: v }) : /* @__PURE__ */ jsx("p", { className: "sch-dash", "aria-label": "Not stated in the file", children: DASH })
  ] });
}
const keyLineOf = (c) => [c.duration, c.certificate].filter(Boolean).join(" · ");
function CourseCard({ course, onOpen }) {
  const keyLine = keyLineOf(course);
  const issuer = cardIssuer(course);
  return /* @__PURE__ */ jsxs("button", { className: "sch-card", onClick: onOpen, children: [
    /* @__PURE__ */ jsxs("div", { className: "sch-card-top", children: [
      /* @__PURE__ */ jsx("h3", { children: course.title }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: levelLabel(course.level) || "Course" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-card-line", children: [
      /* @__PURE__ */ jsx("span", { className: "sch-where", children: course.provider }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: course.online ? ON : course.country || ON })
    ] }),
    keyLine && /* @__PURE__ */ jsxs("span", { className: "sch-dead text plain", children: [
      /* @__PURE__ */ jsx(IconClock, { size: 14, stroke: 1.9 }),
      /* @__PURE__ */ jsx("span", { className: "sch-key", children: keyLine })
    ] }),
    issuer && /* @__PURE__ */ jsxs("p", { className: "sch-issuer", children: [
      "Issued by ",
      issuer
    ] })
  ] });
}
function EventCard({ event, onOpen }) {
  const when = dateRange(event.starts, event.ends) || event.dateText;
  const place = event.city ? `${event.country} · ${event.city}` : event.country;
  return /* @__PURE__ */ jsxs("button", { className: "sch-card", onClick: onOpen, children: [
    /* @__PURE__ */ jsxs("div", { className: "sch-card-top", children: [
      /* @__PURE__ */ jsx("h3", { children: event.title }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: event.mode === "online" ? ON : "In person" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-card-line", children: [
      /* @__PURE__ */ jsx("span", { className: "sch-where", children: event.organiser }),
      place && /* @__PURE__ */ jsx("span", { className: "tag level", children: place })
    ] }),
    event.fee && /* @__PURE__ */ jsx("div", { className: "sch-card-badges", children: /* @__PURE__ */ jsx("span", { className: "tag fee", children: feeChip(event.fee) }) }),
    /* @__PURE__ */ jsxs("span", { className: "sch-dead date", children: [
      /* @__PURE__ */ jsx(IconCalendarEvent, { size: 14, stroke: 1.9 }),
      when || DASH
    ] })
  ] });
}
function CourseDetail({ course, kind, onBack }) {
  return /* @__PURE__ */ jsxs("section", { className: "sch-detail", children: [
    /* @__PURE__ */ jsxs("button", { className: "jobs-back", onClick: onBack, children: [
      /* @__PURE__ */ jsx(IconArrowLeft, { size: 16, stroke: 2 }),
      kind === "diploma" ? "All diplomas" : "All courses"
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-badges", children: [
      /* @__PURE__ */ jsx("span", { className: "tag level", children: levelLabel(course.level) || (kind === "diploma" ? "Diploma" : "Course") }),
      course.certificateFree && /* @__PURE__ */ jsxs("span", { className: "elig-badge yes", children: [
        /* @__PURE__ */ jsx("i", { "aria-hidden": "true", children: "✓" }),
        "Free certificate"
      ] }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: course.online ? ON : course.country || ON })
    ] }),
    /* @__PURE__ */ jsx("h1", { children: course.title }),
    /* @__PURE__ */ jsx("p", { className: "sub sch-detail-sub", children: course.provider }),
    /* @__PURE__ */ jsxs("div", { className: "sch-facts", children: [
      /* @__PURE__ */ jsx(Fact, { label: "What it covers", value: course.covers, wide: true }),
      /* @__PURE__ */ jsx(Fact, { label: "Duration", value: course.duration }),
      /* @__PURE__ */ jsx(Fact, { label: "Certificate", value: course.certificate }),
      /* @__PURE__ */ jsx(Fact, { label: "Certificate issued by", value: issuerName(course.accreditedBy) }),
      kind === "diploma" && stated(course.awardedBy) && /* @__PURE__ */ jsx(Fact, { label: "Awarded by", value: issuerName(course.awardedBy), wide: true }),
      /* @__PURE__ */ jsx(Fact, { label: "Cost", value: course.cost }),
      /* @__PURE__ */ jsx(Fact, { label: "Who it is for", value: course.whoCanApply, wide: true }),
      /* @__PURE__ */ jsx(Fact, { label: "Language", value: course.language }),
      /* @__PURE__ */ jsx(Fact, { label: "Country", value: course.online ? ON : course.country })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-actions", children: [
      /* @__PURE__ */ jsxs("a", { className: "btn p", href: course.url, target: "_blank", rel: "noopener noreferrer", children: [
        kind === "diploma" ? "Open the diploma page" : "Open the course page",
        " ",
        /* @__PURE__ */ jsx(IconExternalLink, { size: 16, stroke: 2 })
      ] }),
      course.lastChecked && /* @__PURE__ */ jsxs("span", { className: "sch-checked", children: [
        "Checked ",
        fmtDay(course.lastChecked)
      ] })
    ] })
  ] });
}
function EventDetail({ event, onBack }) {
  return /* @__PURE__ */ jsxs("section", { className: "sch-detail", children: [
    /* @__PURE__ */ jsxs("button", { className: "jobs-back", onClick: onBack, children: [
      /* @__PURE__ */ jsx(IconArrowLeft, { size: 16, stroke: 2 }),
      "All events"
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-badges", children: [
      /* @__PURE__ */ jsx("span", { className: "tag level", children: event.mode === "online" ? ON : "In person" }),
      /* @__PURE__ */ jsx("span", { className: "tag level", children: event.city ? `${event.country} · ${event.city}` : event.country || ON })
    ] }),
    /* @__PURE__ */ jsx("h1", { children: event.title }),
    /* @__PURE__ */ jsx("p", { className: "sub sch-detail-sub", children: event.organiser }),
    /* @__PURE__ */ jsxs("div", { className: "sch-facts", children: [
      /* @__PURE__ */ jsx(Fact, { label: "Dates", value: dateRange(event.starts, event.ends) || event.dateText }),
      /* @__PURE__ */ jsx(Fact, { label: "Format", value: event.mode === "online" ? ON : "In person" }),
      /* @__PURE__ */ jsx(Fact, { label: "Country", value: event.country }),
      /* @__PURE__ */ jsx(Fact, { label: "City", value: event.city }),
      /* @__PURE__ */ jsx(Fact, { label: "Language", value: event.language }),
      /* @__PURE__ */ jsx(Fact, { label: "Fee", value: event.fee })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sch-actions", children: [
      /* @__PURE__ */ jsxs("a", { className: "btn p", href: event.url, target: "_blank", rel: "noopener noreferrer", children: [
        "Open the event page ",
        /* @__PURE__ */ jsx(IconExternalLink, { size: 16, stroke: 2 })
      ] }),
      event.lastChecked && /* @__PURE__ */ jsxs("span", { className: "sch-checked", children: [
        "Checked ",
        fmtDay(event.lastChecked)
      ] })
    ] })
  ] });
}
function useFeed(loader) {
  const [state, setState] = useState({ kind: "ok", rows: [], generatedAt: null });
  const load = useCallback(() => {
    loader().then(setState);
  }, [loader]);
  useEffect(() => {
    load();
  }, [load]);
  return [state, load];
}
const TITLES = {
  courses: "Courses & certificates",
  diplomas: "Professional diplomas",
  events: "Events & conferences"
};
const WHAT = {
  courses: "course",
  diplomas: "diploma",
  events: "event"
};
const SUBS = {
  courses: "Free nursing courses, in every country the file covers. The certificate comes from the provider, and it is free wherever the row says so.",
  diplomas: "Free accredited nursing diplomas, in every country the file covers.",
  events: "Nursing conferences and events, in person and online."
};
function Courses({ part, onPart }) {
  const [courses, reloadCourses] = useFeed(loadCourses);
  const [diplomas, reloadDiplomas] = useFeed(loadDiplomas);
  const [events, reloadEvents] = useFeed(loadEvents);
  const [openId, setOpenId] = useState(null);
  const [level, setLevel] = useState("all");
  const [place, setPlace] = useState("all");
  const [language, setLanguage] = useState("all");
  const [mode, setMode] = useState("all");
  const [country, setCountry] = useState("all");
  const [q, setQ] = useState("");
  useEffect(() => {
    setOpenId(null);
    setQ("");
    setLevel("all");
    setPlace("all");
    setLanguage("all");
    setMode("all");
    setCountry("all");
  }, [part]);
  const courseRows = courses.kind === "ok" ? courses.rows : [];
  const diplomaRows = diplomas.kind === "ok" ? diplomas.rows : [];
  const eventRows = events.kind === "ok" ? events.rows : [];
  const rows = useMemo(
    () => [...part === "diplomas" ? diplomaRows : courseRows].sort(byPrestige),
    [part, diplomaRows, courseRows]
  );
  const isEvents = part === "events";
  const total = isEvents ? eventRows.length : rows.length;
  const levels = useMemo(() => Array.from(new Set(rows.map((c) => c.level).filter(Boolean))), [rows]);
  const places = useMemo(() => {
    const set = /* @__PURE__ */ new Set();
    for (const c of rows) if (c.country) set.add(c.country);
    const named = Array.from(set).sort((a, b) => a.localeCompare(b));
    return rows.some((c) => c.online) ? [ON, ...named] : named;
  }, [rows]);
  const languages = useMemo(
    () => Array.from(new Set(rows.map((c) => c.language).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [rows]
  );
  const countries = useMemo(
    () => Array.from(new Set(eventRows.map((e) => e.country || ON).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [eventRows]
  );
  const needle = q.trim().toLowerCase();
  const courseShown = useMemo(
    () => rows.filter((c) => level === "all" || c.level === level).filter((c) => place === "all" || (place === ON ? c.online : c.country === place)).filter((c) => language === "all" || c.language === language).filter((c) => !needle || [c.title, c.provider, c.country, c.language, c.accreditedBy, c.awardedBy, c.certificate, c.topics.join(" ")].join(" ").toLowerCase().includes(needle)),
    [rows, level, place, language, needle]
  );
  const eventShown = useMemo(() => eventRows.filter((e) => mode === "all" || (e.mode === "online" ? "online" : "in_person") === mode).filter((e) => country === "all" || (e.country || ON) === country).filter((e) => !needle || [e.title, e.organiser, e.country, e.city, e.topics.join(" ")].join(" ").toLowerCase().includes(needle)).sort((a, b) => byPrestige(a, b) || (Date.parse(a.starts) || 0) - (Date.parse(b.starts) || 0)), [eventRows, mode, country, needle]);
  const openCourse = !isEvents && openId ? rows.find((c) => c.id === openId) || null : null;
  const openEvent = isEvents && openId ? eventRows.find((e) => e.id === openId) || null : null;
  const activeFeed = part === "courses" ? courses : part === "diplomas" ? diplomas : events;
  const stamp = fmtStamp(activeFeed.kind === "ok" ? activeFeed.generatedAt : null);
  if (openCourse) return /* @__PURE__ */ jsx(CourseDetail, { course: openCourse, kind: part === "diplomas" ? "diploma" : "course", onBack: () => setOpenId(null) });
  if (openEvent) return /* @__PURE__ */ jsx(EventDetail, { event: openEvent, onBack: () => setOpenId(null) });
  const filtering = isEvents ? mode !== "all" || country !== "all" || Boolean(needle) : level !== "all" || place !== "all" || language !== "all" || Boolean(needle);
  const matched = isEvents ? eventShown.length : courseShown.length;
  const clear = () => {
    setQ("");
    if (isEvents) {
      setMode("all");
      setCountry("all");
    } else {
      setLevel("all");
      setPlace("all");
      setLanguage("all");
    }
  };
  const tabs = [
    { key: "courses", label: "Courses", count: courseRows.length },
    { key: "diplomas", label: "Diplomas", count: diplomaRows.length },
    { key: "events", label: "Events", count: eventRows.length }
  ];
  const reload = part === "courses" ? reloadCourses : part === "diplomas" ? reloadDiplomas : reloadEvents;
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
      /* @__PURE__ */ jsx("h1", { className: "ui-title", children: TITLES[part] }),
      /* @__PURE__ */ jsx("p", { className: "ui-lede", children: SUBS[part] })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "sec-tabs", role: "tablist", "aria-label": "Courses, diplomas and events", children: tabs.map((t) => /* @__PURE__ */ jsxs("button", { role: "tab", "aria-selected": part === t.key, className: part === t.key ? "on" : "", onClick: () => onPart(t.key), children: [
      t.label,
      t.count > 0 && /* @__PURE__ */ jsx("b", { children: t.count })
    ] }, t.key)) }),
    total > 0 && /* @__PURE__ */ jsxs("div", { className: "jobs-meta", children: [
      /* @__PURE__ */ jsx("span", { className: "tag teal", children: stamp ? `Updated ${stamp}` : "No timestamp in the file" }),
      /* @__PURE__ */ jsxs("span", { children: [
        total,
        " ",
        part === "events" ? total === 1 ? "event" : "events" : part === "diplomas" ? total === 1 ? "diploma" : "diplomas" : total === 1 ? "course" : "courses"
      ] })
    ] }),
    total === 0 ? /* @__PURE__ */ jsx(
      Empty,
      {
        kind: activeFeed.kind === "error" ? "down" : "list",
        ...feedEmptyCopy(activeFeed.kind === "ok" ? "empty" : activeFeed.kind, WHAT[part]),
        actions: /* @__PURE__ */ jsxs("button", { className: "btn s", onClick: reload, children: [
          /* @__PURE__ */ jsx(IconRefresh, { size: 16, stroke: 2 }),
          "Try again"
        ] })
      }
    ) : /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("div", { className: "jobs-filters", children: [
        /* @__PURE__ */ jsxs("label", { className: "jobs-field jobs-field-kw", children: [
          /* @__PURE__ */ jsx(IconSearch, { size: 16, stroke: 1.9 }),
          /* @__PURE__ */ jsx(
            "input",
            {
              value: q,
              onChange: (e) => setQ(e.target.value),
              placeholder: isEvents ? "Search an event or organiser" : part === "diplomas" ? "Search a diploma or provider" : "Search a course or provider",
              "aria-label": isEvents ? "Search events" : part === "diplomas" ? "Search diplomas" : "Search courses"
            }
          ),
          q && /* @__PURE__ */ jsx("button", { className: "jobs-clear", onClick: () => setQ(""), "aria-label": "Clear search", children: /* @__PURE__ */ jsx(IconX, { size: 14, stroke: 2.2 }) })
        ] }),
        !isEvents ? /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx("label", { className: "jobs-field jobs-field-city", children: /* @__PURE__ */ jsxs("select", { value: place, onChange: (e) => setPlace(e.target.value), "aria-label": "Filter by country or online", children: [
            /* @__PURE__ */ jsx("option", { value: "all", children: "All countries" }),
            places.map((p) => /* @__PURE__ */ jsx("option", { value: p, children: p }, p))
          ] }) }),
          languages.length > 1 && /* @__PURE__ */ jsx("label", { className: "jobs-field jobs-field-city", children: /* @__PURE__ */ jsxs("select", { value: language, onChange: (e) => setLanguage(e.target.value), "aria-label": "Filter by language", children: [
            /* @__PURE__ */ jsx("option", { value: "all", children: "All languages" }),
            languages.map((l) => /* @__PURE__ */ jsx("option", { value: l, children: l }, l))
          ] }) })
        ] }) : /* @__PURE__ */ jsx("label", { className: "jobs-field jobs-field-city", children: /* @__PURE__ */ jsxs("select", { value: country, onChange: (e) => setCountry(e.target.value), "aria-label": "Filter by country", children: [
          /* @__PURE__ */ jsx("option", { value: "all", children: "All countries" }),
          countries.map((c) => /* @__PURE__ */ jsx("option", { value: c, children: c }, c))
        ] }) })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "fund-row", role: "group", "aria-label": isEvents ? "Format" : "Level", children: !isEvents ? /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsxs("button", { className: "fund-pill level" + (level === "all" ? " on" : ""), onClick: () => setLevel("all"), children: [
          "All levels ",
          /* @__PURE__ */ jsx("b", { children: rows.length })
        ] }),
        levels.map((l) => /* @__PURE__ */ jsxs("button", { className: "fund-pill level" + (level === l ? " on" : ""), onClick: () => setLevel(l), children: [
          levelLabel(l),
          " ",
          /* @__PURE__ */ jsx("b", { children: rows.filter((c) => c.level === l).length })
        ] }, l))
      ] }) : /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsxs("button", { className: "fund-pill level" + (mode === "all" ? " on" : ""), onClick: () => setMode("all"), children: [
          "All events ",
          /* @__PURE__ */ jsx("b", { children: eventRows.length })
        ] }),
        /* @__PURE__ */ jsxs("button", { className: "fund-pill level" + (mode === "online" ? " on" : ""), onClick: () => setMode("online"), children: [
          "Online ",
          /* @__PURE__ */ jsx("b", { children: eventRows.filter((e) => e.mode === "online").length })
        ] }),
        /* @__PURE__ */ jsxs("button", { className: "fund-pill level" + (mode === "in_person" ? " on" : ""), onClick: () => setMode("in_person"), children: [
          "In person ",
          /* @__PURE__ */ jsx("b", { children: eventRows.filter((e) => e.mode !== "online").length })
        ] })
      ] }) }),
      filtering && /* @__PURE__ */ jsxs("p", { className: "jobs-count", children: [
        `${matched} of ${total} ${matched === 1 ? "matches" : "match"}`,
        /* @__PURE__ */ jsx("button", { className: "jobs-clear-all", onClick: clear, children: "Clear filters" })
      ] }),
      matched === 0 ? /* @__PURE__ */ jsx(
        Empty,
        {
          inline: true,
          level: 3,
          kind: "match",
          title: "Nothing matches those filters",
          body: `This section has ${total} ${total === 1 ? "entry" : "entries"}; every one of them is hidden by the filters you have on.`,
          actions: /* @__PURE__ */ jsx("button", { className: "btn s", onClick: clear, children: "Clear filters" })
        }
      ) : /* @__PURE__ */ jsx("div", { className: "sch-list", children: isEvents ? eventShown.map((e) => /* @__PURE__ */ jsx(EventCard, { event: e, onOpen: () => setOpenId(e.id) }, e.id)) : courseShown.map((c) => /* @__PURE__ */ jsx(CourseCard, { course: c, onOpen: () => setOpenId(c.id) }, c.id)) })
    ] })
  ] });
}
export {
  Courses
};
