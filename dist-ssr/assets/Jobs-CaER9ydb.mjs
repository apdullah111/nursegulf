import { jsxs, Fragment, jsx } from "react/jsx-runtime";
import { useState, useCallback, useEffect, useMemo } from "react";
import { IconRefresh, IconAlertTriangle, IconSearch, IconX, IconArrowLeft, IconExternalLink, IconMapPin } from "@tabler/icons-react";
import { l as loadManifest, f as fmtStamp, a as feedAgeHours, b as loadCountryRows, c as byHighestPay, d as byBestForYou, e as fmtSalary, g as fmtDate } from "./jobs-J92AcEba.mjs";
import { E as Empty } from "./Empty-H0Hm6hX1.mjs";
const STALE_HOURS = 36;
const City = ({ city }) => city ? /* @__PURE__ */ jsxs("span", { className: "job-city", children: [
  /* @__PURE__ */ jsx(IconMapPin, { size: 13, stroke: 1.9 }),
  city
] }) : null;
function checkedAgo(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "";
  const days = Math.floor((Date.now() - +d) / 864e5);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return `on ${fmtDate(iso)}`;
}
function reportHref(job) {
  const subject = `Dead apply link: ${job.id}`;
  const body = [
    "This posting link does not open.",
    "",
    `id: ${job.id}`,
    `title: ${job.title}`,
    `employer: ${job.employer}`,
    `url: ${job.url}`,
    job.last_checked ? `last checked: ${job.last_checked}` : "last checked: not recorded"
  ].join("\n");
  return `mailto:nursegulf@mailfence.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
function JobRow({ job }) {
  return /* @__PURE__ */ jsxs("div", { className: "job-card", children: [
    /* @__PURE__ */ jsxs("a", { className: "job", href: job.url, target: "_blank", rel: "noopener noreferrer", children: [
      /* @__PURE__ */ jsxs("div", { className: "job-main", children: [
        /* @__PURE__ */ jsx("h3", { children: job.title }),
        /* @__PURE__ */ jsxs("p", { className: "job-sub", children: [
          /* @__PURE__ */ jsx("span", { className: "job-employer", children: job.employer }),
          /* @__PURE__ */ jsx(City, { city: job.city })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "job-tags", children: [
          job.salary && /* @__PURE__ */ jsx("span", { className: "tag pay", children: fmtSalary(job.salary) }),
          /* @__PURE__ */ jsx("span", { className: "tag", children: job.posted ? `Posted ${fmtDate(job.posted)}` : "No posted date in the feed" }),
          job.last_checked && /* @__PURE__ */ jsxs("span", { className: "tag", children: [
            "Checked ",
            checkedAgo(job.last_checked)
          ] }),
          job.source && /* @__PURE__ */ jsx("span", { className: "tag", children: job.source }),
          job.sector && /* @__PURE__ */ jsx("span", { className: "tag", children: job.sector })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { className: "job-go", children: [
        "Open posting ",
        /* @__PURE__ */ jsx(IconExternalLink, { size: 15, stroke: 2 })
      ] })
    ] }),
    /* @__PURE__ */ jsx("a", { className: "job-report", href: reportHref(job), children: "Report a dead link" })
  ] });
}
function CountryDetail({ country, stamp, onBack, onShowWithJobs, withJobsCount }) {
  const [city, setCity] = useState("");
  const [kw, setKw] = useState("");
  const [sort, setSort] = useState("best");
  useEffect(() => {
    setCity("");
    setKw("");
    setSort("best");
  }, [country.code]);
  const [cap, setCap] = useState(120);
  useEffect(() => {
    setCap(120);
  }, [country.code, kw, city, sort]);
  const cities = useMemo(
    () => Array.from(new Set(country.jobs.map((j) => j.city).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [country.jobs]
  );
  const shown = useMemo(() => {
    const needle = kw.trim().toLowerCase();
    return country.jobs.filter((j) => !city || j.city === city).filter((j) => !needle || `${j.title} ${j.employer} ${j.city} ${j.sector}`.toLowerCase().includes(needle)).sort(sort === "pay" ? byHighestPay : byBestForYou);
  }, [country.jobs, city, kw, sort]);
  const filtering = Boolean(city || kw.trim());
  return /* @__PURE__ */ jsxs("section", { className: "jobs-detail", children: [
    /* @__PURE__ */ jsxs("button", { className: "jobs-back", onClick: onBack, children: [
      /* @__PURE__ */ jsx(IconArrowLeft, { size: 16, stroke: 2 }),
      "All countries"
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "jobs-detail-head", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsxs("h1", { children: [
          country.name,
          country.nameAr && /* @__PURE__ */ jsx("span", { className: "jobs-ar", children: country.nameAr })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "sub", children: country.jobs.length ? filtering ? `${shown.length} of ${country.jobs.length} vacancies match` : `${country.jobs.length} open ${country.jobs.length === 1 ? "vacancy" : "vacancies"}` : "No open vacancies" })
      ] }),
      /* @__PURE__ */ jsx("span", { className: "jobs-badge" + (country.jobs.length ? " on" : ""), children: filtering ? shown.length : country.jobs.length })
    ] }),
    country.note && /* @__PURE__ */ jsx("p", { className: "jobs-note", children: country.note }),
    country.jobs.length === 0 ? /* @__PURE__ */ jsx(
      Empty,
      {
        kind: "place",
        title: `Nothing open in ${country.name} today`,
        body: `No board the feed reads has a nursing vacancy in ${country.name} right now. That is the current state of the feed, not a filter hiding anything.`,
        actions: withJobsCount > 0 ? /* @__PURE__ */ jsx("button", { className: "btn s", onClick: onShowWithJobs, children: "Show countries with listings" }) : void 0
      }
    ) : /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("div", { className: "jobs-filters", children: [
        /* @__PURE__ */ jsxs("label", { className: "jobs-field jobs-field-kw", children: [
          /* @__PURE__ */ jsx(IconSearch, { size: 16, stroke: 1.9 }),
          /* @__PURE__ */ jsx(
            "input",
            {
              value: kw,
              onChange: (e) => setKw(e.target.value),
              placeholder: "Filter by title, employer or city",
              "aria-label": "Filter vacancies"
            }
          ),
          kw && /* @__PURE__ */ jsx("button", { className: "jobs-clear", onClick: () => setKw(""), "aria-label": "Clear filter", children: /* @__PURE__ */ jsx(IconX, { size: 14, stroke: 2.2 }) })
        ] }),
        cities.length > 1 && /* @__PURE__ */ jsx("label", { className: "jobs-field jobs-field-city", children: /* @__PURE__ */ jsxs("select", { value: city, onChange: (e) => setCity(e.target.value), "aria-label": "Filter by city", children: [
          /* @__PURE__ */ jsx("option", { value: "", children: "All cities" }),
          cities.map((c) => /* @__PURE__ */ jsx("option", { value: c, children: c }, c))
        ] }) }),
        /* @__PURE__ */ jsxs("div", { className: "jobs-sort", role: "group", "aria-label": "Sort vacancies", children: [
          /* @__PURE__ */ jsx("span", { children: "Sort" }),
          /* @__PURE__ */ jsx("button", { className: sort === "best" ? "on" : "", onClick: () => setSort("best"), children: "Best for you" }),
          /* @__PURE__ */ jsx("button", { className: sort === "pay" ? "on" : "", onClick: () => setSort("pay"), children: "Highest pay" })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("p", { className: "jobs-count", children: [
        filtering ? `${shown.length} of ${country.jobs.length} match` : `${country.jobs.length} ${country.jobs.length === 1 ? "vacancy" : "vacancies"}`,
        filtering && /* @__PURE__ */ jsx("button", { className: "jobs-clear-all", onClick: () => {
          setKw("");
          setCity("");
        }, children: "Clear filters" })
      ] }),
      shown.length === 0 ? /* @__PURE__ */ jsx(
        Empty,
        {
          inline: true,
          level: 3,
          kind: "match",
          title: "No vacancy here matches that filter",
          body: `${country.name} has ${country.jobs.length} open ${country.jobs.length === 1 ? "vacancy" : "vacancies"}; the filter is hiding all of them.`,
          actions: /* @__PURE__ */ jsx("button", { className: "btn s", onClick: () => {
            setKw("");
            setCity("");
          }, children: "Clear filters" })
        }
      ) : /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx("div", { className: "job-list", children: shown.slice(0, cap).map((j) => /* @__PURE__ */ jsx(JobRow, { job: j }, j.id)) }),
        shown.length > cap && /* @__PURE__ */ jsxs("p", { className: "jobs-count", children: [
          "Showing ",
          Math.min(cap, shown.length),
          " of ",
          shown.length,
          ".",
          /* @__PURE__ */ jsx("button", { className: "jobs-clear-all", onClick: () => setCap((c) => c + 120), children: "Show 120 more" })
        ] })
      ] })
    ] })
  ] });
}
function CountryLoader({ code, manifest, stamp, onBack, withJobsCount, onShowWithJobs }) {
  const [country, setCountry] = useState(null);
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false);
  const meta = ((manifest == null ? void 0 : manifest.countries) || []).find((c) => c.code === code);
  useEffect(() => {
    let live = true;
    setCountry(null);
    setFailed(false);
    loadCountryRows((meta == null ? void 0 : meta.file) || `countries/${code}.json`).then((r) => {
      if (!live) return;
      setStale(Boolean(r.generatedAt && (manifest == null ? void 0 : manifest.generatedAt) && r.generatedAt !== manifest.generatedAt));
      setCountry({ ...meta, jobs: r.jobs });
    }).catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [code]);
  if (failed) {
    return /* @__PURE__ */ jsx(
      Empty,
      {
        kind: "down",
        title: "That country's file did not load",
        body: "The country list is here, but this country's rows did not arrive. One retry is worth trying.",
        actions: /* @__PURE__ */ jsx("button", { className: "btn s", onClick: () => setFailed(false), children: "Try again" })
      }
    );
  }
  if (!country) {
    return /* @__PURE__ */ jsxs("p", { className: "ui-note", role: "status", children: [
      "Reading ",
      (meta == null ? void 0 : meta.name) || code,
      "’s file."
    ] });
  }
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    stale && /* @__PURE__ */ jsxs("p", { className: "jobs-warn", children: [
      /* @__PURE__ */ jsx(IconAlertTriangle, { size: 15, stroke: 2 }),
      "This country’s file was published at a different time from the list, so its vacancies may be older than the date above."
    ] }),
    /* @__PURE__ */ jsx(CountryDetail, { country, stamp, onBack, withJobsCount, onShowWithJobs })
  ] });
}
function Jobs() {
  const [state, setState] = useState({ kind: "loading" });
  const [picked, setPicked] = useState(null);
  const [q, setQ] = useState("");
  const [onlyWithJobs, setOnlyWithJobs] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);
  const load = useCallback(() => {
    setState({ kind: "loading" });
    loadManifest().then(setState);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const feed = state.kind === "ok" ? state.feed : null;
  const countries = (feed == null ? void 0 : feed.countries) || [];
  const withJobs = useMemo(
    () => countries.filter((c) => (c.count ?? c.jobs.length) > 0).sort((a, b) => (b.count ?? b.jobs.length) - (a.count ?? a.jobs.length) || a.name.localeCompare(b.name)),
    [countries]
  );
  const without = useMemo(
    () => countries.filter((c) => (c.count ?? c.jobs.length) === 0).sort((a, b) => a.name.localeCompare(b.name)),
    [countries]
  );
  const needle = q.trim().toLowerCase();
  const match = (c) => !needle || c.name.toLowerCase().includes(needle) || c.nameAr.includes(q.trim()) || c.code.toLowerCase() === needle;
  const shownWith = withJobs.filter(match);
  const shownWithout = without.filter(match);
  const selected = picked ? countries.find((c) => c.code === picked) || null : null;
  const stamp = feed ? fmtStamp(feed.generatedAt) || "an undated feed" : "";
  const age = feed ? feedAgeHours(feed.generatedAt) : null;
  if (state.kind === "loading") {
    return /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
        /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Jobs" }),
        /* @__PURE__ */ jsx("p", { className: "ui-lede", children: "Nursing vacancies by country, from the boards the feed reads." })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "ui-grid", "aria-hidden": "true", children: [0, 1, 2, 3, 4, 5].map((i) => /* @__PURE__ */ jsxs("div", { className: "ui-skel-card", style: { minHeight: 64 }, children: [
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line ui-skel-line--title" }),
        /* @__PURE__ */ jsx("span", { className: "ui-skel ui-skel-line ui-skel-line--short" })
      ] }, i)) }),
      /* @__PURE__ */ jsx("p", { className: "ui-note", role: "status", children: "Reading today’s file." })
    ] });
  }
  if (state.kind === "missing" || state.kind === "error") {
    const missing = state.kind === "missing";
    return /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("div", { className: "ui-head", children: /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Jobs" }) }),
      /* @__PURE__ */ jsx(
        Empty,
        {
          kind: "down",
          title: missing ? "The jobs list is not published yet" : "The jobs list could not be read",
          body: missing ? "The file the site reads for vacancies has not been published. Nothing is missing from the page that should be here; there is nothing to list today." : "The file is there but it did not load. One retry is worth trying; if it fails again the feed needs a fix on our side.",
          actions: /* @__PURE__ */ jsxs("button", { className: "btn s", onClick: load, children: [
            /* @__PURE__ */ jsx(IconRefresh, { size: 16, stroke: 2 }),
            "Try again"
          ] })
        }
      )
    ] });
  }
  const total = state.feed.countries.reduce((n, c) => n + (c.count ?? c.jobs.length), 0);
  if (selected) {
    return /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx(
        CountryLoader,
        {
          code: selected.code,
          manifest: state.feed,
          stamp,
          onBack: () => setPicked(null),
          withJobsCount: withJobs.length,
          onShowWithJobs: () => {
            setOnlyWithJobs(true);
            setPicked(null);
          }
        }
      ),
      false
    ] });
  }
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
      /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Jobs" }),
      /* @__PURE__ */ jsx("p", { className: "ui-lede", children: "Nursing vacancies in every country the feed covers." })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "jobs-meta", children: [
      /* @__PURE__ */ jsx("span", { className: "tag teal", children: stamp ? `Updated ${stamp}` : "No timestamp in the feed" }),
      /* @__PURE__ */ jsxs("span", { children: [
        total,
        " open ",
        total === 1 ? "vacancy" : "vacancies",
        " across ",
        withJobs.length,
        " countries with listings"
      ] })
    ] }),
    age !== null && age > STALE_HOURS && /* @__PURE__ */ jsxs("p", { className: "jobs-warn", children: [
      /* @__PURE__ */ jsx(IconAlertTriangle, { size: 15, stroke: 2 }),
      "The feed has not refreshed for ",
      Math.floor(age / 24),
      " ",
      Math.floor(age / 24) === 1 ? "day" : "days",
      ", so these listings may already be closed."
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "jobs-filters jobs-filters-top", children: [
      /* @__PURE__ */ jsxs("label", { className: "jobs-field jobs-field-kw", children: [
        /* @__PURE__ */ jsx(IconSearch, { size: 16, stroke: 1.9 }),
        /* @__PURE__ */ jsx("input", { value: q, onChange: (e) => setQ(e.target.value), placeholder: "Search a country", "aria-label": "Search a country" }),
        q && /* @__PURE__ */ jsx("button", { className: "jobs-clear", onClick: () => setQ(""), "aria-label": "Clear search", children: /* @__PURE__ */ jsx(IconX, { size: 14, stroke: 2.2 }) })
      ] }),
      /* @__PURE__ */ jsx("button", { className: "jobs-toggle" + (onlyWithJobs ? " on" : ""), onClick: () => setOnlyWithJobs((v) => !v), children: "Show countries with listings only" })
    ] }),
    shownWith.length > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs("h2", { className: "jobs-group-h", children: [
        "With open jobs ",
        /* @__PURE__ */ jsx("span", { children: shownWith.length })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "jobs-grid", children: shownWith.map((c) => /* @__PURE__ */ jsxs("button", { className: "jobs-country on", onClick: () => setPicked(c.code), children: [
        /* @__PURE__ */ jsxs("span", { className: "jobs-country-name", children: [
          c.name,
          c.nameAr && /* @__PURE__ */ jsx("em", { children: c.nameAr })
        ] }),
        /* @__PURE__ */ jsx("span", { className: "jobs-country-count", children: c.count ?? c.jobs.length })
      ] }, c.code)) })
    ] }),
    !onlyWithJobs && shownWithout.length > 0 && /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsxs(
        "button",
        {
          className: "jobs-group-h muted jobs-group-toggle",
          onClick: () => setShowEmpty((v) => !v),
          "aria-expanded": showEmpty || Boolean(needle),
          children: [
            "No current listings ",
            /* @__PURE__ */ jsx("span", { children: shownWithout.length }),
            /* @__PURE__ */ jsx("em", { children: showEmpty || needle ? "Hide" : "Show" })
          ]
        }
      ),
      (showEmpty || Boolean(needle)) && /* @__PURE__ */ jsx("div", { className: "jobs-grid", children: shownWithout.map((c) => /* @__PURE__ */ jsxs("button", { className: "jobs-country", onClick: () => setPicked(c.code), children: [
        /* @__PURE__ */ jsxs("span", { className: "jobs-country-name", children: [
          c.name,
          c.nameAr && /* @__PURE__ */ jsx("em", { children: c.nameAr })
        ] }),
        /* @__PURE__ */ jsx("span", { className: "jobs-country-count", children: "0" })
      ] }, c.code)) })
    ] }),
    shownWith.length === 0 && (onlyWithJobs || needle) && /* @__PURE__ */ jsx(
      Empty,
      {
        inline: true,
        level: 3,
        kind: "match",
        title: "No country matches",
        body: `The feed covers ${countries.length} ${countries.length === 1 ? "country" : "countries"}; the search and the listings filter are hiding all of them.`,
        actions: /* @__PURE__ */ jsx("button", { className: "btn s", onClick: () => {
          setQ("");
          setOnlyWithJobs(false);
        }, children: "Show every country" })
      }
    ),
    countries.length === 0 && /* @__PURE__ */ jsx(
      Empty,
      {
        kind: "list",
        title: "The feed has no countries in it",
        body: "The file loaded and it carries no countries, which is a fault in the feed rather than an empty section. Retrying is worth one attempt.",
        actions: /* @__PURE__ */ jsxs("button", { className: "btn s", onClick: load, children: [
          /* @__PURE__ */ jsx(IconRefresh, { size: 16, stroke: 2 }),
          "Try again"
        ] })
      }
    )
  ] });
}
export {
  Jobs
};
