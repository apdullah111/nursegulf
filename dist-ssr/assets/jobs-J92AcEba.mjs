const BASE = "/nursegulf/";
const str = (v) => typeof v === "string" ? v.trim() : "";
const httpUrl = (v) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : "";
};
const postedValue = (j) => {
  const t = Date.parse(j.posted);
  return Number.isNaN(t) ? -1 : t;
};
const PERIODS = ["hour", "month", "year"];
function parseSalary(raw) {
  if (!raw || typeof raw !== "object") return null;
  const min = typeof raw.min === "number" && Number.isFinite(raw.min) && raw.min > 0 ? raw.min : null;
  if (min === null) return null;
  const currency = str(raw.currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const period = str(raw.period).toLowerCase();
  if (!PERIODS.includes(period)) return null;
  const rawMax = typeof raw.max === "number" && Number.isFinite(raw.max) ? raw.max : min;
  const max = rawMax >= min ? rawMax : min;
  return { min, max, currency, period, estimated: raw.estimated === true };
}
const byNewest = (a, b) => postedValue(b) - postedValue(a) || a.title.localeCompare(b.title);
function normalise(raw) {
  let skipped = 0;
  const countries = [];
  const seenCountry = /* @__PURE__ */ new Set();
  const rawCountries = Array.isArray(raw == null ? void 0 : raw.countries) ? raw.countries : [];
  for (const c of rawCountries) {
    const code = str(c == null ? void 0 : c.code).toUpperCase();
    const name = str(c == null ? void 0 : c.name);
    if (!code || !name || seenCountry.has(code)) {
      skipped += 1;
      continue;
    }
    seenCountry.add(code);
    const jobs = [];
    const seenJob = /* @__PURE__ */ new Set();
    for (const j of Array.isArray(c == null ? void 0 : c.jobs) ? c.jobs : []) {
      const url = httpUrl(j == null ? void 0 : j.url);
      const title = str(j == null ? void 0 : j.title);
      const employer = str(j == null ? void 0 : j.employer);
      const id = str(j == null ? void 0 : j.id) || url;
      if (!title || !employer || !url || seenJob.has(id)) {
        skipped += 1;
        continue;
      }
      seenJob.add(id);
      const level = str(j == null ? void 0 : j.level).toLowerCase();
      jobs.push({
        id,
        title,
        employer,
        city: str(j == null ? void 0 : j.city),
        url,
        posted: str(j == null ? void 0 : j.posted),
        last_checked: str(j == null ? void 0 : j.last_checked),
        source: str(j == null ? void 0 : j.source),
        sector: str(j == null ? void 0 : j.sector),
        level: level === "entry" || level === "advanced" || level === "specialist" ? level : "",
        salary: parseSalary(j == null ? void 0 : j.salary)
      });
    }
    jobs.sort(byBestForYou);
    countries.push({ code, name, nameAr: str(c == null ? void 0 : c.name_ar), note: str(c == null ? void 0 : c.note), jobs });
  }
  return { feed: { generatedAt: str(raw == null ? void 0 : raw.generated_at) || null, countries }, skipped };
}
async function loadJobs() {
  let res;
  try {
    res = await fetch(BASE + "jobs/index.json", { cache: "no-store" });
  } catch {
    return { kind: "missing" };
  }
  if (res.status === 404) return { kind: "missing" };
  if (!res.ok) return { kind: "error", detail: `The feed answered with HTTP ${res.status}.` };
  let raw;
  try {
    raw = await res.json();
  } catch {
    return { kind: "error", detail: "The feed file is not readable as JSON." };
  }
  if (!raw || !Array.isArray(raw.countries)) {
    return { kind: "error", detail: "The feed file loaded but has no countries list." };
  }
  return { kind: "ok", ...normalise(raw) };
}
const fmtDate = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(+d)) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
const fmtStamp = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const feedAgeHours = (iso) => {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / 36e5;
};
const LEADERSHIP = /\b(directors?|chiefs?|managers?|matrons?|consultants?|superintendents?|head of|dean|executives?)\b/i;
const ADVANCED = /\b(charge nurses?|sisters?|head nurses?|clinical nurse specialists?|nurse specialists?|specialists?|nurse practitioners?|practitioners?|nurse educators?|educators?|midwives?|theatre|operating|icu|intensive care|critical care|emergency|a&e|er|advanced|senior|coordinators?|team lead|lead nurses?)\b/i;
const ENTRY = /\b(staff nurses?|registered nurses?|registered general nurses?|practice nurses?|community nurses?|newly qualified|newly-qualified|graduate nurses?|nurses?|rn|rgn)\b/i;
function titleGroup(title) {
  if (LEADERSHIP.test(title)) return 2;
  if (ADVANCED.test(title)) return 1;
  if (ENTRY.test(title)) return 0;
  return 2;
}
const levelGroup = (job) => {
  if (job.level === "entry") return 0;
  if (job.level === "advanced" || job.level === "specialist") return 1;
  return titleGroup(job.title);
};
const byBestForYou = (a, b) => levelGroup(a) - levelGroup(b) || byNewest(a, b);
const annualPay = (s) => {
  const mid = (s.min + s.max) / 2;
  return s.period === "hour" ? mid * 2080 : s.period === "month" ? mid * 12 : mid;
};
const payRank = (job) => job.salary ? annualPay(job.salary) : -1;
const byHighestPay = (a, b) => payRank(b) - payRank(a) || byBestForYou(a, b);
const SYMBOL = { GBP: "£", USD: "$", EUR: "€" };
const money = (n, currency) => {
  const num = Math.round(n).toLocaleString("en-GB");
  const sym = SYMBOL[currency];
  return sym ? sym + num : `${currency} ${num}`;
};
const fmtSalary = (s) => {
  const from = money(s.min, s.currency);
  const to = s.max !== s.min ? `–${money(s.max, s.currency)}` : "";
  return `${s.estimated ? "~" : ""}${from}${to} / ${s.period}`;
};
async function loadManifest() {
  let res;
  try {
    res = await fetch(BASE + "jobs/manifest.json", { cache: "no-store" });
  } catch {
    return { kind: "missing" };
  }
  if (res.status === 404) return { kind: "missing" };
  if (!res.ok) return { kind: "error", detail: `The list answered with HTTP ${res.status}.` };
  let raw;
  try {
    raw = await res.json();
  } catch {
    return { kind: "error", detail: "The list file is not readable as JSON." };
  }
  if (!raw || !Array.isArray(raw.countries)) return { kind: "error", detail: "The list file has no countries." };
  const countries = raw.countries.map((c) => ({
    code: String(c.code || ""),
    name: String(c.name || ""),
    nameAr: String(c.name_ar || ""),
    count: Number(c.count || 0),
    file: String(c.file || `countries/${c.code}.json`),
    note: str(c.note),
    jobs: [],
    descParts: c.desc_parts || [],
    descChunk: Number(c.desc_chunk || 0)
  }));
  return { kind: "ok", feed: { generatedAt: raw.generated_at || null, countries, total: Number(raw.total || 0) }, skipped: 0 };
}
async function loadCountryRows(file) {
  var _a;
  const res = await fetch(BASE + "jobs/" + file.replace(/^\/+/, ""), { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const raw = await res.json();
  const { feed } = normalise({ countries: [{ ...raw, jobs: raw.jobs || [] }] });
  return { generatedAt: raw.generated_at || null, jobs: ((_a = feed.countries[0]) == null ? void 0 : _a.jobs) || [] };
}
export {
  feedAgeHours as a,
  loadCountryRows as b,
  byHighestPay as c,
  byBestForYou as d,
  fmtSalary as e,
  fmtStamp as f,
  fmtDate as g,
  loadJobs as h,
  loadManifest as l
};
