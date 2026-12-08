import { jsxs, jsx, Fragment } from "react/jsx-runtime";
import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { IconFileText, IconUpload, IconSparkles, IconArrowRight, IconAlertTriangle, IconInfoCircle, IconCircleCheck, IconExternalLink } from "@tabler/icons-react";
import { D as DESTINATIONS, e as SA_REQUIREMENTS, f as SA_NOTES, r as reducedMotion, C as Counter, B as Bar } from "../prerender.mjs";
import { h as loadJobs } from "./jobs-J92AcEba.mjs";
import "react-dom/server";
import "react-dom";
const items = [
  {
    id: "reg_snb_sg",
    cat: "registration",
    label: "Singapore Nursing Board registration or practising certificate",
    patterns: [
      "singapore nursing board",
      "\\bsnb\\b",
      "practising certificate",
      "practicing certificate"
    ],
    where: "Licences",
    dest: [
      "SG"
    ]
  },
  {
    id: "reg_nmc_uk",
    cat: "registration",
    label: "NMC registration or PIN",
    patterns: [
      "nursing and midwifery council",
      "\\bnmc\\b",
      "\\bpin\\b"
    ],
    where: "Licences",
    dest: [
      "GB"
    ]
  },
  {
    id: "reg_nmbi_ie",
    cat: "registration",
    label: "NMBI registration",
    patterns: [
      "\\bnmbi\\b",
      "nursing and midwifery board of ireland"
    ],
    where: "Licences",
    dest: [
      "IE"
    ]
  },
  {
    id: "reg_dha_ae",
    cat: "registration",
    label: "DHA licence (Dubai)",
    patterns: [
      "dubai health authority",
      "\\bdha\\b"
    ],
    where: "Licences",
    dest: [
      "AE"
    ]
  },
  {
    id: "reg_doh_ae",
    cat: "registration",
    label: "DOH licence (Abu Dhabi, formerly HAAD)",
    patterns: [
      "department of health",
      "\\bhaad\\b",
      "\\bdoh\\b"
    ],
    where: "Licences",
    dest: [
      "AE"
    ]
  },
  {
    id: "reg_qchp_qa",
    cat: "registration",
    label: "QCHP registration (Qatar)",
    patterns: [
      "qatar council for healthcare practitioners",
      "\\bqchp\\b"
    ],
    where: "Licences",
    dest: [
      "QA"
    ]
  },
  {
    id: "reg_scfhs_sa",
    cat: "registration",
    label: "SCFHS classification or registration",
    patterns: [
      "saudi commission for health specialt",
      "\\bscfhs\\b",
      "mumaris",
      "professional classification"
    ],
    where: "Licences",
    dest: [
      "SA"
    ]
  },
  {
    id: "reg_moh_eg",
    cat: "registration",
    label: "Home-country practice licence (Egyptian MoH)",
    patterns: [
      "egyptian ministry of health",
      "\\bmohp\\b",
      "licen[cs]e to practise",
      "practice licen[cs]e",
      "ترخيص مزاولة المهنة",
      "وزارة الصحة"
    ],
    where: "Licences",
    dest: null
  },
  {
    id: "reg_nclex",
    cat: "registration",
    label: "NCLEX-RN",
    patterns: [
      "nclex"
    ],
    where: "Licences",
    dest: [
      "US"
    ]
  },
  {
    id: "reg_cgfns",
    cat: "registration",
    label: "CGFNS or VisaScreen",
    patterns: [
      "cgfns",
      "visascreen",
      "trumerit"
    ],
    where: "Licences",
    dest: [
      "US"
    ]
  },
  {
    id: "cert_bls",
    cat: "certification",
    label: "Basic life support (BLS)",
    patterns: [
      "basic life support",
      "\\bbls\\b"
    ],
    where: "Certifications",
    dest: null
  },
  {
    id: "cert_acls",
    cat: "certification",
    label: "Advanced cardiac life support (ACLS)",
    patterns: [
      "advanced cardiac life support",
      "\\bacls\\b"
    ],
    where: "Certifications",
    dest: null
  },
  {
    id: "cert_pals",
    cat: "certification",
    label: "Paediatric advanced life support (PALS)",
    patterns: [
      "paediatric advanced life support",
      "pediatric advanced life support",
      "\\bpals\\b"
    ],
    where: "Certifications",
    dest: null
  },
  {
    id: "cert_ils",
    cat: "certification",
    label: "Immediate life support (ILS)",
    patterns: [
      "immediate life support",
      "\\bils\\b"
    ],
    where: "Certifications",
    dest: [
      "GB"
    ]
  },
  {
    id: "cert_infection",
    cat: "skill",
    label: "Infection prevention and control",
    patterns: [
      "infection (?:control|prevention)"
    ],
    where: "Certifications",
    dest: null
  },
  {
    id: "cert_iv",
    cat: "skill",
    label: "IV cannulation or venepuncture",
    patterns: [
      "iv cannulation",
      "intravenous cannulation",
      "venepuncture",
      "phlebotomy",
      "peripheral (?:iv|line|cannula)"
    ],
    where: "Skills",
    dest: null
  },
  {
    id: "cert_english_test",
    cat: "certification",
    label: "English test (IELTS or OET)",
    patterns: [
      "\\bielts\\b",
      "\\boet\\b",
      "occupational english test",
      "\\btoefl\\b"
    ],
    where: "Certifications",
    dest: null
  },
  {
    id: "cert_dataflow",
    cat: "certification",
    label: "DataFlow primary source verification",
    patterns: [
      "dataflow",
      "data flow",
      "primary source verification",
      "\\bpsv\\b"
    ],
    where: "Licences",
    dest: null
  },
  {
    id: "cert_prometric",
    cat: "certification",
    label: "Prometric / SNLE",
    patterns: [
      "prometric",
      "\\bsnle\\b",
      "saudi nursing licen[cs]ing exam"
    ],
    where: "Certifications",
    dest: null
  },
  {
    id: "edu_bsn",
    cat: "education",
    label: "Bachelor of Nursing (BSN)",
    patterns: [
      "bachelor of (?:science in )?nursing",
      "bsc\\(?hons\\)? nursing",
      "\\bbsn\\b",
      "bachelor'?s? (?:degree )?in nursing",
      "بكالوريوس تمريض"
    ],
    where: "Education",
    dest: null
  },
  {
    id: "edu_diploma",
    cat: "education",
    label: "Diploma in nursing",
    patterns: [
      "diploma (?:in|of) nursing",
      "nursing diploma",
      "دبلوم تمريض"
    ],
    where: "Education",
    dest: null
  },
  {
    id: "edu_postbasic",
    cat: "education",
    label: "Post-basic or specialist qualification",
    patterns: [
      "post[- ]?basic",
      "specialist diploma",
      "advanced diploma",
      "post[- ]graduate diploma"
    ],
    where: "Education",
    dest: null
  },
  {
    id: "edu_masters",
    cat: "education",
    label: "Master's in nursing",
    patterns: [
      "master of (?:science in )?nursing",
      "\\bmsn\\b",
      "\\bmscn\\b",
      "ماجستير"
    ],
    where: "Education",
    dest: null
  },
  {
    id: "cl_icu",
    cat: "clinical",
    label: "Intensive or critical care",
    patterns: [
      "\\bicu\\b",
      "intensive care",
      "critical care",
      "\\bccu\\b"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_ed",
    cat: "clinical",
    label: "Emergency department",
    patterns: [
      "emergency department",
      "\\ba&e\\b",
      "accident and emergency",
      "emergency room"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_theatre",
    cat: "clinical",
    label: "Operating theatre or perioperative",
    patterns: [
      "operating theatre",
      "operating room",
      "perioperative",
      "scrub nurse"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_paeds",
    cat: "clinical",
    label: "Paediatrics",
    patterns: [
      "paediatric",
      "pediatric"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_nicu",
    cat: "clinical",
    label: "Neonatal care",
    patterns: [
      "\\bnicu\\b",
      "neonatal"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_midwifery",
    cat: "clinical",
    label: "Midwifery or obstetrics",
    patterns: [
      "midwifery",
      "midwife",
      "obstetric",
      "labour ward",
      "labor and delivery"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_dialysis",
    cat: "clinical",
    label: "Dialysis or renal",
    patterns: [
      "dialysis",
      "\\brenal\\b",
      "haemodialysis",
      "hemodialysis"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_oncology",
    cat: "clinical",
    label: "Oncology",
    patterns: [
      "oncology",
      "chemotherapy"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_mental",
    cat: "clinical",
    label: "Mental health",
    patterns: [
      "mental health",
      "psychiatric"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_community",
    cat: "clinical",
    label: "Community or public health",
    patterns: [
      "community (?:nursing|health|care)",
      "public health"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_aged",
    cat: "clinical",
    label: "Older people or long-term care",
    patterns: [
      "aged care",
      "geriatric",
      "elderly",
      "long[- ]term care",
      "nursing home"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_primary",
    cat: "clinical",
    label: "Primary care or outpatient",
    patterns: [
      "primary care",
      "family practice",
      "outpatient",
      "out-patient"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_cardiac",
    cat: "clinical",
    label: "Cardiac care",
    patterns: [
      "cardiac",
      "cardiolog"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "cl_ortho",
    cat: "clinical",
    label: "Orthopaedics",
    patterns: [
      "orthop(a)?edic"
    ],
    where: "Experience",
    dest: null
  },
  {
    id: "sk_ventilator",
    cat: "skill",
    label: "Ventilator management",
    patterns: [
      "ventilat"
    ],
    where: "Skills",
    dest: null
  },
  {
    id: "sk_emr",
    cat: "skill",
    label: "Clinical information systems (EPIC, Cerner)",
    patterns: [
      "\\bepic\\b",
      "cerner",
      "electronic medical record",
      "\\bemr\\b",
      "\\behr\\b"
    ],
    where: "Skills",
    dest: null
  },
  {
    id: "sk_triage",
    cat: "skill",
    label: "Triage",
    patterns: [
      "triage"
    ],
    where: "Skills",
    dest: null
  },
  {
    id: "sk_wound",
    cat: "skill",
    label: "Wound care",
    patterns: [
      "wound (?:care|management)",
      "dressing"
    ],
    where: "Skills",
    dest: null
  },
  {
    id: "sk_medication",
    cat: "skill",
    label: "Medication administration",
    patterns: [
      "medication administration",
      "administering medication",
      "drug administration",
      "medication management"
    ],
    where: "Skills",
    dest: null
  },
  {
    id: "lang_arabic",
    cat: "language",
    label: "Arabic",
    patterns: [
      "arabic",
      "العربية",
      "اللغة العربية"
    ],
    where: "Languages",
    dest: null
  },
  {
    id: "lang_english",
    cat: "language",
    label: "English",
    patterns: [
      "\\benglish\\b",
      "الإنجليزية"
    ],
    where: "Languages",
    dest: null
  },
  {
    id: "soft_shift",
    cat: "availability",
    label: "Shift availability",
    patterns: [
      "shift work",
      "rotating shift",
      "night shift",
      "flexible shift",
      "rotational shift"
    ],
    where: "Availability",
    dest: null
  }
];
const clusters = [
  {
    id: "icu",
    label: "Intensive and critical care",
    pattern: "intensive care|\\bicu\\b|critical care|\\bccu\\b|coronary care"
  },
  {
    id: "ed",
    label: "Emergency",
    pattern: "emergency|\\ba&e\\b|accident and emergency"
  },
  {
    id: "theatre",
    label: "Theatre and perioperative",
    pattern: "theatre|operating room|perioperative|anaesth|anesth|scrub"
  },
  {
    id: "paeds",
    label: "Paediatrics and neonatal",
    pattern: "paediatric|pediatric|\\bnicu\\b|neonat|child"
  },
  {
    id: "maternity",
    label: "Maternity and midwifery",
    pattern: "midwif|obstetric|maternity|labour ward|labor and delivery"
  },
  {
    id: "renal",
    label: "Renal and dialysis",
    pattern: "dialysis|renal|nephro"
  },
  {
    id: "oncology",
    label: "Oncology",
    pattern: "oncology|chemotherap|cancer"
  },
  {
    id: "mental",
    label: "Mental health",
    pattern: "mental health|psychiatr|psychology"
  },
  {
    id: "aged",
    label: "Older people and long-term care",
    pattern: "aged care|geriatric|elder|nursing home|long[- ]term care|care home|residential"
  },
  {
    id: "community",
    label: "Community and public health",
    pattern: "community|public health|district nurs|health visitor"
  },
  {
    id: "primary",
    label: "Primary care and outpatient",
    pattern: "practice nurse|primary care|outpatient|out-patient|clinic"
  },
  {
    id: "periop_other",
    label: "Other specialties",
    pattern: "orthop|cardiac|cardio|neuro|dermatolog|urolog|ophthalm"
  }
];
const data = {
  items,
  clusters
};
const ITEMS = data.items.map((it) => ({
  ...it,
  re: new RegExp("(?:" + it.patterns.join("|") + ")", "iu")
}));
const BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
const CAT_WEIGHT = {
  registration: 3,
  education: 2,
  clinical: 2,
  certification: 1.5,
  skill: 1,
  language: 1,
  availability: 0.5
};
const CLUSTERS = data.clusters.map((c) => ({
  id: c.id,
  label: c.label,
  re: new RegExp(c.pattern, "i")
}));
const clusterLabel = (id) => {
  var _a;
  return ((_a = CLUSTERS.find((c) => c.id === id)) == null ? void 0 : _a.label) || (id === "general" ? "General nursing" : id);
};
function clusterOf(title) {
  for (const c of CLUSTERS) if (c.re.test(title || "")) return c.id;
  return "general";
}
function itemsIn(text, cats) {
  const out = [];
  for (const it of ITEMS) {
    if (it.re.test(text)) out.push(it.id);
  }
  return out;
}
const MONTHS = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
  يناير: 1,
  فبراير: 2,
  مارس: 3,
  ابريل: 4,
  أبريل: 4,
  مايو: 5,
  يونيو: 6,
  يوليو: 7,
  اغسطس: 8,
  أغسطس: 8,
  سبتمبر: 9,
  اكتوبر: 10,
  أكتوبر: 10,
  نوفمبر: 11,
  ديسمبر: 12
};
const HEADINGS = [
  { key: "summary", re: /^(professional\s+)?(summary|profile|objective|about me|personal statement|الملف الشخصي|نبذة|الهدف)/i },
  { key: "experience", re: /^(work\s+|professional\s+|clinical\s+|nursing\s+)?(experience|employment|employment history|career history|work history|الخبرة|الخبرات|الخبرة العملية)/i },
  { key: "education", re: /^(education|academic( background| qualifications| history)?|qualifications?|degrees?|التعليم|المؤهلات|المؤهل الدراسي)/i },
  { key: "certifications", re: /^(certifications?|certificates?|licen[cs]es?|licen[cs]ures?|credentials|registrations?|training( and certifications)?|الشهادات|التراخيص|التسجيل|الدورات)/i },
  { key: "skills", re: /^(clinical\s+)?(skills|competencies|proficiencies|expertise|المهارات)/i },
  { key: "languages", re: /^(languages|اللغات)/i },
  { key: "references", re: /^(references|المراجع|المعرفون)/i }
];
const TITLE_RE = /\b(staff nurse|registered nurse|nurse|rn\b|rgn\b|midwife|charge nurse|head nurse|nurse manager|clinical instructor|nurse educator|practitioner|intern|trainee|supervisor|coordinator|specialist|ممرض|ممرضة|رئيسة تمريض)\b/i;
const TOKEN = new RegExp(
  [
    "(\\d{1,2})[\\/.]((?:19|20)\\d{2})",
    // 1: MM/YYYY
    "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر)[a-z\\u0600-\\u06FF]*\\.?\\s*,?\\s*((?:19|20)\\d{2})",
    // 3: Mon YYYY
    "(present|current|now|to date|today|الآن|حتى الآن)",
    // 5
    "((?:19|20)\\d{2})"
    // 6: YYYY
  ].join("|"),
  "gi"
);
const SEP = /^\s*(?:[-–—~]|to|until|till|through|الى|إلى)\s*$/i;
function tokens(text) {
  const out = [];
  let m;
  TOKEN.lastIndex = 0;
  while (m = TOKEN.exec(text)) {
    const s = m.index;
    const e = s + m[0].length;
    if (m[1] && m[2]) {
      const mo = Number(m[1]);
      if (mo >= 1 && mo <= 12) out.push({ start: s, end: e, y: Number(m[2]), m: mo, open: false });
    } else if (m[3] && m[4]) {
      const key = m[3].toLowerCase().slice(0, 4);
      const mo = MONTHS[key] ?? MONTHS[m[3].toLowerCase()] ?? null;
      out.push({ start: s, end: e, y: Number(m[4]), m: mo, open: false });
    } else if (m[5]) {
      out.push({ start: s, end: e, y: 0, m: null, open: true });
    } else if (m[6]) {
      out.push({ start: s, end: e, y: Number(m[6]), m: null, open: false });
    }
  }
  return out;
}
const monthIndex = (t) => t.y * 12 + (t.m ? t.m - 1 : 0);
const monthEnd = (t) => t.y * 12 + (t.m ? t.m - 1 : 11);
function intervalsIn(text) {
  const tk = tokens(text);
  const out = [];
  for (let i = 0; i < tk.length; i++) {
    const a = tk[i];
    const b = tk[i + 1];
    if (!b) continue;
    const between = text.slice(a.end, b.start);
    if (!SEP.test(between)) continue;
    if (a.open) continue;
    const start = monthIndex(a);
    const end = b.open ? null : monthEnd(b);
    if (end !== null && end < start) continue;
    const months = (end === null ? monthIndex({ ...a, y: 9999, m: 1 }) : end) - start + 1;
    out.push({ start, end, months: Math.max(1, months) });
    i++;
  }
  return out;
}
function merge(intervals) {
  const sorted = [...intervals].sort((x, y) => x.start - y.start);
  const out = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= (last.end === null ? Infinity : last.end) + 1) {
      if (last.end !== null) {
        if (iv.end === null) last.end = null;
        else if (iv.end > last.end) last.end = iv.end;
      }
    } else out.push({ ...iv });
  }
  for (const iv of out) {
    const end = iv.end === null ? nowMonth() : iv.end;
    iv.months = Math.max(0, end - iv.start + 1);
  }
  return out;
}
function nowMonth() {
  const d = /* @__PURE__ */ new Date();
  return d.getFullYear() * 12 + d.getMonth();
}
const norm = (s) => s.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
function employersIn(expText) {
  if (!expText) return [];
  const lines = expText.split("\n");
  const isDateLine = (l) => intervalsIn(l).length > 0;
  const entries = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isDateLine(lines[i])) continue;
    if (i > 0 && isDateLine(lines[i - 1])) continue;
    let h = i - 1;
    while (h >= 0 && !lines[h].trim()) h--;
    const heading = h >= 0 && !isDateLine(lines[h]) ? lines[h].trim() : lines[i].trim();
    const end = (() => {
      for (let j = i + 1; j < lines.length; j++) {
        if (isDateLine(lines[j])) {
          let k = j - 1;
          while (k > i && !lines[k].trim()) k--;
          return k + 1;
        }
      }
      return lines.length;
    })();
    const block = lines.slice(Math.max(0, h), end).join("\n");
    const iv = intervalsIn(lines[i]);
    const isTraining = /clinical\s+(training|placement|rotation|attachment|practice)|training|internship|placement|تدريب/i.test(heading) && !/\b(staff|registered|charge|head|senior)\s+nurse\b/i.test(heading);
    entries.push({
      heading: heading.slice(0, 90),
      isTraining,
      block,
      hasMonthDates: /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}[\/.]\d{4}|يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر)/i.test(lines[i]),
      hasTitle: TITLE_RE.test(heading) || TITLE_RE.test(lines[i]),
      months: merge(iv).reduce((n, x) => n + x.months, 0),
      title: (block.match(new RegExp(TITLE_RE.source, "i")) || [""])[0]
    });
  }
  return entries;
}
function parseCV(raw) {
  const text = norm(raw);
  const lines = text.split("\n").map((l) => l.replace(/\s+$/, ""));
  const problems = [];
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  if (wordCount < 60) problems.push("The text is very short. If the CV was scanned as an image, the words were never extracted.");
  const sections = {};
  const order = [];
  let current = "";
  for (const line of lines) {
    const t = line.trim().replace(/[:\s]+$/, "");
    if (t.length > 0 && t.length <= 60) {
      const hit = HEADINGS.find((h) => h.re.test(t) && !/[.!?]\s*$/.test(t));
      if (hit) {
        current = hit.key;
        if (!order.includes(current)) order.push(current);
        if (!sections[current]) sections[current] = "";
        continue;
      }
    }
    if (current) sections[current] = (sections[current] || "") + line + "\n";
  }
  if (!order.includes("experience")) problems.push("No experience section heading was found, so dated roles had to be read from the whole page.");
  if (!order.includes("education")) problems.push("No education section heading was found.");
  const email = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]{2,}/) || [""])[0];
  const phoneRaw = (text.match(/(?:\+|00)\s?\d[\d\s\-().]{6,}\d/) || text.match(/\b0\d[\d\s\-().]{7,}\d/) || [""])[0].trim();
  const phoneInternational = /^(?:\+|00)/.test(phoneRaw);
  const links = Array.from(new Set(text.match(/(?:https?:\/\/|www\.)[^\s,;)]+/gi) || []));
  const headerLines = lines.slice(0, 6).map((l) => l.trim()).filter(Boolean);
  const nameCandidates = headerLines.filter((l) => l.length >= 5 && l.length <= 48 && !/@|\d{4}|http|www\.|\+\d|curriculum|resume|vitae|سيرة/i.test(l) && !HEADINGS.some((h) => h.re.test(l)) && /^[\p{L}][\p{L}\s.'-]+$/u.test(l) && l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 5);
  const name = nameCandidates[0] || "";
  const nameConsistent = nameCandidates.length <= 1 || nameCandidates.every((n) => n.toLowerCase() === nameCandidates[0].toLowerCase());
  const eduText = sections.education || "";
  const eduAll = eduText + "\n" + text.split("\n").filter((l) => /univers|college|institut|جامعة|معهد|كلية/i.test(l)).join("\n");
  const hasDegree = /bachelor|bsc|b\.?sc|bsn|diploma|master|msn|degree|بكالوريوس|دبلوم|ليسانس/i.test(eduAll);
  const gradMatch = eduAll.match(/(?:graduat\w*|graduation|class of|تخرج\w*)[^\n]{0,30}?((?:19|20)\d{2})/i) || eduAll.match(/((?:19|20)\d{2})\s*(?:[-–]\s*((?:19|20)\d{2}))?/);
  const graduationYear = gradMatch ? Number(gradMatch[1]) : null;
  const hasGraduationDate = Boolean(gradMatch);
  const hasSpecialisation = hasDegree && /nursing|تمريض/i.test(eduAll);
  const hasClinicalTraining = /clinical\s+(training|practice|placement|rotation|hours|attachment)|practical\s+training|تدريب\s+سريري|clinical rotations?/i.test(text);
  const expText = sections.experience || "";
  const expScope = expText || text;
  const allEntries = employersIn(expText);
  const employers = allEntries.filter((e) => !e.isTraining);
  const trainingEntries = allEntries.filter((e) => e.isTraining);
  const jobIntervals = employers.flatMap((e) => intervalsIn(e.block));
  const intervals = merge(jobIntervals.length ? jobIntervals : intervalsIn(expScope));
  const totalMonths = intervals.reduce((n, iv) => n + iv.months, 0);
  const trainingMonths = trainingEntries.reduce((n, e) => n + e.months, 0);
  const clusters2 = Array.from(new Set(
    allEntries.map((e) => clusterOf(e.isTraining ? e.heading + " " + e.title + " " + e.block : e.heading + " " + e.title)).filter((c) => c !== "general")
  ));
  const gaps = [];
  for (let i = 1; i < intervals.length; i++) {
    const prev = intervals[i - 1];
    const cur = intervals[i];
    if (prev.end === null) break;
    const gap = cur.start - prev.end - 1;
    if (gap >= 6) gaps.push({ after: `role ending ${fmtMonth(prev.end)}`, months: gap });
  }
  const certLines = (sections.certifications || "") + "\n" + text;
  const certificates = [];
  for (const it of ITEMS) {
    if (!["registration", "certification", "education"].includes(it.cat)) continue;
    if (it.cat === "education") continue;
    const line = certLines.split("\n").find((l) => it.re.test(l));
    if (!line) continue;
    const trimmed = line.trim().slice(0, 160);
    const yearMatch = trimmed.match(/((?:19|20)\d{2})/);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    let expires = null;
    let expired = false;
    const exp = trimmed.match(/(?:valid\s+(?:until|to|till)|expir\w*|renewal|ينتهي|صالح حتى)[^\d]{0,12}(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*)?((?:19|20)\d{2})/i);
    if (exp) {
      const mo = exp[1] ? MONTHS[exp[1].toLowerCase().slice(0, 4)] || 12 : 12;
      const y = Number(exp[2]);
      expires = `${y}-${String(mo).padStart(2, "0")}-01`;
      expired = y * 12 + mo < nowMonth();
    }
    certificates.push({ id: it.id, label: it.label, cat: it.cat, line: trimmed, year, expires, expired });
  }
  const items2 = itemsIn(text);
  const expLines = expScope.split("\n").map((l) => l.trim()).filter((l) => l.length > 3);
  const numbered = expLines.filter((l) => /\d/.test(l) && /(?:%|patients?|beds?|cases?|hours?|staff|nurses?|procedures?|deliveries|shifts?|bays?|team)/i.test(l)).length;
  const quantified = expLines.length ? numbered / expLines.length : 0;
  return {
    text,
    wordCount,
    sections,
    sectionOrder: order,
    identity: { name, email, phone: phoneRaw, phoneInternational, nameConsistent, links },
    education: { text: eduText || eduAll, hasDegree, hasGraduationDate, hasSpecialisation, hasClinicalTraining, graduationYear },
    experience: { text: expScope, months: totalMonths, trainingMonths, intervals, employers, clusters: clusters2, gaps },
    certificates,
    items: items2,
    quantified,
    hasArabic: /[\u0600-\u06FF]/.test(text),
    problems
  };
}
const fmtMonth = (m) => `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, "0")}`;
const WEIGHT$1 = { blocker: 3, gap: 2, minor: 1 };
const CANNOT_KNOW = [
  "Whether the writing is any good. This reads words and dates, not quality.",
  "Whether the nurse is competent. Nothing in a CV proves clinical skill.",
  "Whether a hospital will accept the application. Nobody can know that before applying, and a number that pretended to would be the most damaging thing on this page.",
  "Anything the CV does not say. A missing line counts as missing, never as likely."
];
function evaluate(parsed, destCode, profile) {
  var _a;
  const dest = DESTINATIONS.find((d) => d.code === destCode) || DESTINATIONS[0];
  const checks = [];
  const findings = [];
  const notes = [];
  if (dest.code === "SA") {
    for (const r of SA_REQUIREMENTS) {
      const ok = r.test(parsed);
      checks.push({
        id: r.id,
        label: r.label,
        severity: r.severity,
        ok,
        missing: ok ? [] : r.missing(parsed),
        where: r.where,
        citation: r.citation,
        why: r.why
      });
    }
    notes.push(...SA_NOTES);
  }
  const country = (_a = profile == null ? void 0 : profile.countries) == null ? void 0 : _a[dest.code];
  if (country && country.described > 0) {
    const minSample = (profile == null ? void 0 : profile.min_sample) || 15;
    const segments = [
      ...parsed.experience.clusters.filter((c) => {
        var _a2;
        return (((_a2 = country.specialties[c]) == null ? void 0 : _a2.total) || 0) >= minSample;
      }).map((c) => ({
        key: c,
        label: `${clusterLabel(c)} postings in ${dest.name}`,
        total: country.specialties[c].total,
        items: country.specialties[c].items
      })),
      { key: "all", label: `${dest.name} postings with readable text`, total: country.described, items: country.items }
    ];
    const seen = /* @__PURE__ */ new Set();
    for (const seg of segments) {
      for (const [id, count] of Object.entries(seg.items)) {
        if (seen.has(id)) continue;
        const item = BY_ID[id];
        if (!item) continue;
        if (item.dest && !item.dest.includes(dest.code)) continue;
        if (item.cat === "clinical") continue;
        if (parsed.items.includes(id)) continue;
        if (id === "edu_diploma" && (parsed.items.includes("edu_bsn") || parsed.items.includes("edu_masters"))) continue;
        if (id === "edu_bsn" && parsed.items.includes("edu_masters")) continue;
        const share = count / seg.total;
        if (seg.total < minSample || share < 0.25) continue;
        seen.add(id);
        const isBoardLicence = item.cat === "registration";
        checks.push({
          id: "freq_" + id,
          label: isBoardLicence ? `${item.label} before applying` : item.label,
          severity: isBoardLicence || share >= 0.5 ? "gap" : "minor",
          ok: false,
          missing: [isBoardLicence ? `the registration itself: it is issued by the ${dest.name} board, so it cannot be added by editing the CV` : `a line naming ${item.label.toLowerCase()} in the ${item.where} section`],
          where: isBoardLicence ? "Before applying" : item.where,
          action: isBoardLicence ? "obtain" : "add",
          citation: `${count} of ${seg.total} ${seg.label} mention it.`,
          why: "Employers in this market ask for it. A CV that never names it reads as if the applicant has not done it.",
          count,
          total: seg.total,
          segment: seg.label
        });
      }
    }
  } else if (!dest.documented) {
    notes.push(`We hold no readable posting text for ${dest.name}, so only the general checks could run.`);
  }
  const certs = parsed.certificates;
  if (certs.length) {
    const undated = certs.filter((c) => !c.year && !c.expires);
    const expired = certs.filter((c) => c.expired);
    checks.push({
      id: "cert_dates",
      label: "A date on every certificate",
      severity: "minor",
      ok: undated.length === 0 && expired.length === 0,
      missing: [
        ...undated.slice(0, 4).map((c) => `the year ${c.label} was issued`),
        ...expired.slice(0, 4).map((c) => `a current ${c.label}: the one on the CV has expired`)
      ],
      where: "Certifications",
      citation: "An undated or expired certificate cannot be counted by an employer or by a verification body.",
      why: "DataFlow verifies the licence against the issuing authority, and employers ask for current cards. A certificate with no date reads as a claim, not a record."
    });
  }
  const structure = [
    {
      id: "st_readable",
      label: parsed.wordCount >= 60 ? "The text could be read" : "Enough text to judge",
      ok: parsed.wordCount >= 60,
      severity: "blocker",
      missing: [parsed.wordCount === 0 ? "a CV whose text can be selected. A scan or a photo cannot be read, and nothing below this line can be checked." : `a fuller CV: ${parsed.wordCount} words is a summary, not a CV. Add the experience and education sections in full.`],
      where: "Whole CV",
      why: "Nothing below this line means anything if there is not enough text to read."
    },
    {
      id: "st_headings",
      label: "Sections a reader can find",
      ok: parsed.sectionOrder.includes("experience") && parsed.sectionOrder.includes("education"),
      severity: "gap",
      missing: ["headings for Experience and Education, spelled the usual way"],
      where: "Whole CV",
      why: "A recruiter scans for headings. So does every parsing system an employer uses."
    },
    {
      id: "st_quantified",
      label: "Numbers in the experience section",
      ok: parsed.quantified >= 0.15,
      severity: "minor",
      missing: ["a number in the experience bullets: patients, beds, staff, procedures, percentages"],
      where: "Experience",
      why: "Duties read the same on every CV. Numbers are what a reader remembers."
    }
  ];
  for (const s of structure) {
    checks.push({
      id: s.id,
      label: s.label,
      severity: s.severity,
      ok: s.ok,
      missing: s.ok ? [] : s.missing,
      where: s.where,
      citation: "General CV structure, not a licensing rule.",
      why: s.why
    });
  }
  for (const c of checks) {
    if (c.ok) continue;
    const basis = c.id.startsWith("freq_") ? { kind: "frequency", count: c.count || 0, total: c.total || 0, segment: c.segment || "", why: c.why } : c.id.startsWith("st_") ? { kind: "structure", why: c.why } : { kind: "requirement", citation: c.citation, why: c.why };
    findings.push({ id: c.id, severity: c.severity, title: c.label, detail: c.missing.join("; "), where: c.where, basis, action: c.action || "add" });
  }
  const order = { blocker: 0, gap: 1, minor: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.title.localeCompare(b.title));
  const metWeight = checks.filter((c) => c.ok).reduce((n, c) => n + WEIGHT$1[c.severity], 0);
  const totalWeight = checks.reduce((n, c) => n + WEIGHT$1[c.severity], 0);
  return {
    destination: dest.code,
    destinationName: dest.name,
    documented: dest.documented,
    destinationNote: dest.note,
    checks,
    findings,
    met: checks.filter((c) => c.ok).length,
    total: checks.length,
    metWeight,
    totalWeight,
    percent: totalWeight ? Math.round(metWeight / totalWeight * 100) : 0,
    notes,
    cannotKnow: CANNOT_KNOW
  };
}
function rankPostings(parsed, jobs, req, destCode) {
  const cvYears = parsed.experience.months / 12;
  const cvItems = new Set(parsed.items);
  const cvClusters = parsed.experience.clusters;
  const records = new Map(((req == null ? void 0 : req.postings) || []).map((r) => [r.id, r]));
  const ranked = [];
  let unrankable = 0;
  let belowLevel = 0;
  const hasDegree = parsed.items.includes("edu_bsn") || parsed.items.includes("edu_masters");
  const AIDE = /\b(aide|assistant|attendant|helper|orderly|caregiver)\b/i;
  for (const job of jobs) {
    if (/veterinar|animal|pet\b|livestock/i.test(job.title)) continue;
    if (hasDegree && AIDE.test(job.title)) {
      belowLevel += 1;
      continue;
    }
    const rec = records.get(job.id);
    if (!rec || rec.items.length < 2) {
      unrankable += 1;
      continue;
    }
    let got = 0;
    let all = 0;
    const missing = [];
    for (const id of rec.items) {
      const item = BY_ID[id];
      if (!item) continue;
      const w = CAT_WEIGHT[item.cat] ?? 1;
      all += w;
      if (cvItems.has(id)) got += w;
      else missing.push(item.label);
    }
    if (!all) {
      unrankable += 1;
      continue;
    }
    const yearsOk = rec.years === null ? null : cvYears + 0.01 >= rec.years;
    const specMatch = rec.spec !== "general" && cvClusters.includes(rec.spec);
    const PRIOR = 2;
    ranked.push({
      job,
      met: rec.items.filter((id) => cvItems.has(id)).length,
      total: rec.items.length,
      coverage: (got + PRIOR * 0.5) / (all + PRIOR),
      missing,
      yearsRequired: rec.years,
      yearsOk,
      specMatch
    });
  }
  ranked.sort((a, b) => {
    const gate = (r) => r.yearsOk === false ? 2 : r.yearsOk === null ? 1 : 0;
    const fit = (r) => r.coverage + (r.specMatch ? 0.12 : 0);
    return gate(a) - gate(b) || fit(b) - fit(a) || b.met - a.met;
  });
  return {
    ranked,
    unrankable,
    belowLevel,
    country: destCode,
    source: (req == null ? void 0 : req.source) || null,
    builtAt: (req == null ? void 0 : req.built_at) || null,
    cvYears,
    cvClusters
  };
}
const WEIGHT = { blocker: 3, gap: 2, minor: 1 };
const has = (p, prefix) => p.items.filter((id) => id.startsWith(prefix));
function evidenceCount(p) {
  const body = p.experience.text.replace(/\b(19|20)\d{2}\b/g, " ").replace(/\b\d{1,2}\/\d{1,2}\b/g, " ");
  const hits = body.match(/\b\d+\b/g) || [];
  return hits.length;
}
function readGeneral(p) {
  const employers = p.experience.employers;
  const dated = employers.filter((e) => e.hasMonthDates).length;
  const titled = employers.filter((e) => e.hasTitle).length;
  const certsDated = p.certificates.filter((c) => c.year !== null).length;
  const licence = p.items.some((id) => id.startsWith("reg_"));
  const skills = has(p, "sk_").length;
  const languages = has(p, "lang_").length;
  const first = p.text.slice(0, 400);
  const roleLine = /\b(registered nurse|staff nurse|nurse|midwife|ممرض|ممرضة)\b/i.test(first);
  const evidence = evidenceCount(p);
  const phoneOk = !!p.identity.phone && (p.identity.phoneInternational || /^\s*\+/.test(p.identity.phone));
  const checks = [
    {
      id: "contact",
      label: "A way to reach you on the first screen",
      severity: "blocker",
      ok: !!p.identity.email || !!p.identity.phone,
      missing: ["An email address and a phone number, on the top line of the page"],
      where: "the line under your name",
      why: "A screener who cannot reply in ten seconds does not read the rest."
    },
    {
      id: "phone_intl",
      label: "A phone number written in international form",
      severity: "minor",
      ok: !p.identity.phone || phoneOk,
      missing: ["The country code on the number, written as +20 10 4220 4019"],
      where: "the line under your name",
      why: "A Gulf hospital calling from outside Egypt cannot dial a local number without it."
    },
    {
      id: "role_line",
      label: "What you are, said in the first lines",
      severity: "gap",
      ok: roleLine,
      missing: ['One line naming the job you are applying for, such as "Registered Nurse, medical ward"'],
      where: "directly under your name",
      why: "A reader decides which pile the page belongs in before finishing the first paragraph."
    },
    {
      id: "education_dated",
      label: "Your degree, with the school and the year",
      severity: "gap",
      ok: p.education.hasDegree && p.education.hasGraduationDate,
      missing: [
        p.education.hasDegree ? "The graduation date beside the degree" : "The degree itself: what it is in, where it was awarded, and the year"
      ],
      where: "the Education section",
      why: "A licensing body reads the qualification and its date before anything else."
    },
    {
      id: "licence",
      label: "Your nursing licence named",
      severity: "blocker",
      ok: licence,
      missing: ["The licence with its issuing body, its number and its year"],
      where: "the Certifications section",
      why: "It is the one line that separates a graduate from someone allowed to practise."
    },
    {
      id: "certs_dated",
      label: "A year on every certificate",
      severity: "gap",
      ok: p.certificates.length > 0 && certsDated === p.certificates.length,
      missing: [
        p.certificates.length ? `The year on ${p.certificates.length - certsDated === 1 ? "one certificate" : `${p.certificates.length - certsDated} certificates`}` : "Any certificate at all: BLS, infection control, IV cannulation"
      ],
      where: "the Certifications section",
      why: "An undated certificate cannot be checked by anyone reading it."
    },
    {
      id: "roles_dated",
      label: "Month-level dates on every job",
      severity: "gap",
      ok: employers.length > 0 && dated === employers.length,
      missing: [
        employers.length ? `Months as well as years on ${employers.length - dated === 1 ? "one role" : `${employers.length - dated} roles`}` : "Your work history: employer, title and dates"
      ],
      where: "each entry in the Experience section",
      why: "Years alone hide a gap and overstate a short post."
    },
    {
      id: "roles_titled",
      label: "A job title on every role",
      severity: "gap",
      ok: employers.length > 0 && titled === employers.length,
      missing: ['The title you held on each entry, such as "Staff Nurse"'],
      where: "the first line of each Experience entry",
      why: "A ward, a hospital and a date with no title says nothing about what you were doing."
    },
    {
      id: "clinical_area",
      label: "A named clinical area",
      severity: "gap",
      ok: p.experience.clusters.length > 0,
      missing: ["The kind of unit you worked in: medical, surgical, ICU, emergency, theatre"],
      where: "the Experience section",
      why: "It is the first thing a nurse manager matches against their own vacancy."
    },
    {
      id: "evidence",
      label: "Something countable about what you did",
      severity: "gap",
      ok: evidence >= 2,
      missing: ["Numbers that show scale: beds on the ward, patients per shift, procedures done"],
      where: "the bullet points under each role",
      why: "Duties describe the job. Numbers describe what you did in it."
    },
    {
      id: "skills",
      label: "The clinical skills you can do",
      severity: "gap",
      ok: skills >= 2,
      missing: ["The hands-on skills you can perform unsupervised, listed plainly"],
      where: "a Skills section",
      why: "It is the part a reader scans for their own list."
    },
    {
      id: "languages",
      label: "The languages you work in",
      severity: "minor",
      ok: languages > 0,
      missing: ["Each language with how well you speak it"],
      where: "a Languages line",
      why: "In the Gulf it decides which patients you can be assigned."
    },
    {
      id: "training",
      label: "Your clinical training listed",
      severity: "minor",
      ok: p.education.hasClinicalTraining || p.experience.trainingMonths > 0,
      missing: ["The clinical placements from your degree, with the ward and the dates"],
      where: "a Clinical training block under Education",
      why: "For a new graduate it is the closest thing to experience on the page."
    },
    {
      id: "length",
      label: "A length a reader will finish",
      severity: "minor",
      ok: p.wordCount >= 120 && p.wordCount <= 900,
      missing: [
        p.wordCount < 120 ? "More substance: the page is thin enough to read in twenty seconds" : "Cutting it back: a screener gives one page, not four"
      ],
      where: "the whole page",
      why: "Length is not quality, but too short says nothing and too long is not read."
    },
    {
      id: "gaps",
      label: "No unexplained gap between roles",
      severity: "minor",
      ok: p.experience.gaps.length === 0,
      missing: p.experience.gaps.map((g) => `A line covering the ${g.months} months after the role ending ${g.after}`),
      where: "between the Experience entries",
      why: "An unexplained gap is read as something being hidden."
    }
  ];
  const findings = checks.filter((c) => !c.ok).sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity]).map((c) => ({
    id: c.id,
    severity: c.severity,
    title: c.label,
    detail: c.missing.join("; "),
    where: c.where,
    basis: { kind: "structure", why: c.why },
    action: "add"
  }));
  const totalWeight = checks.reduce((n, c) => n + WEIGHT[c.severity], 0);
  const metWeight = checks.filter((c) => c.ok).reduce((n, c) => n + WEIGHT[c.severity], 0);
  const met = checks.filter((c) => c.ok).length;
  return {
    checks,
    findings,
    met,
    total: checks.length,
    metWeight,
    totalWeight,
    percent: totalWeight ? Math.round(metWeight / totalWeight * 100) : 0,
    headline: headlineFor(checks, p)
  };
}
const SHORT = {
  contact: "contact details",
  phone_intl: "an international number",
  role_line: "a role line",
  education_dated: "a dated degree",
  licence: "a named licence",
  certs_dated: "dated certificates",
  roles_dated: "month-level dates",
  roles_titled: "job titles",
  clinical_area: "a named clinical area",
  evidence: "numbers that show scale",
  skills: "a skills list",
  languages: "languages",
  training: "clinical placements",
  length: "a length a reader finishes",
  gaps: "no unexplained gaps"
};
function headlineFor(checks, p) {
  const who = p.identity.name ? p.identity.name.split(" ")[0] : "This CV";
  const failed = checks.filter((c) => !c.ok).sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity]);
  const serious = failed.filter((c) => c.severity !== "minor");
  const passed = checks.filter((c) => c.ok).map((c) => SHORT[c.id] || c.label.toLowerCase());
  if (!failed.length) {
    return `${who}'s CV carries everything a reader looks for on a nursing page: ${passed.slice(0, 4).join(", ")}. There is nothing structural to fix.`;
  }
  const fix = (serious.length ? serious : failed).slice(0, 2).map((c) => SHORT[c.id] || c.label.toLowerCase());
  if (!serious.length) {
    return `${who}'s CV carries the structure a reader needs, and passes ${checks.length - failed.length} of ${checks.length} checks. What is left is polish: ${fix.join(" and ")}.`;
  }
  return `${who}'s CV passes ${checks.length - failed.length} of ${checks.length} checks, and ${passed.length ? `does show ${passed.slice(0, 2).join(" and ")}` : "does not yet show the basics"}. The two worth fixing first: ${fix.join(" and ")}.`;
}
async function fromPdf(file) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("./pdf.worker.min-Begn-hMW.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data2 = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: data2, useSystemFonts: true, isEvalSupported: false }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = "";
    for (const item of content.items) {
      line += item.str || "";
      if (item.hasEOL) {
        out.push(line.trim());
        line = "";
      } else if (item.str && !/\s$/.test(item.str)) line += " ";
    }
    if (line.trim()) out.push(line.trim());
    out.push("");
  }
  const text = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return {
    text,
    kind: "pdf",
    pages: doc.numPages,
    problem: text.replace(/\s/g, "").length < 120 ? "This PDF has no text layer. It is a scan or a photo, so the words cannot be read without OCR." : void 0
  };
}
async function fromDocx(file) {
  const mammoth = await import("mammoth/mammoth.browser.js");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const text = String(value || "").replace(/\n{3,}/g, "\n\n").trim();
  return { text, kind: "docx" };
}
async function extractFile(file) {
  const name = (file.name || "").toLowerCase();
  try {
    if (name.endsWith(".pdf") || file.type === "application/pdf") return await fromPdf(file);
    if (name.endsWith(".docx") || file.type.includes("wordprocessingml")) return await fromDocx(file);
    if (/\.(txt|md|rtf)$/.test(name) || file.type.startsWith("text/")) {
      return { text: (await file.text()).trim(), kind: "text" };
    }
    return { text: "", kind: "text", problem: "That file type cannot be read here. A PDF, a Word document or plain text works." };
  } catch (e) {
    return { text: "", kind: "text", problem: `The file could not be read: ${(e == null ? void 0 : e.message) || "unknown error"}.` };
  }
}
const BASE = "/nursegulf/";
const RANKABLE = /* @__PURE__ */ new Set(["SA", "AE", "QA", "GB", "SG"]);
const SEVERITY_LABEL = { blocker: "Blocks the file", gap: "Missing", minor: "Worth fixing" };
const severityLabel = (f) => f.action === "obtain" ? "Before applying" : SEVERITY_LABEL[f.severity];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (iso) => {
  const [y, m] = iso.split("-");
  const i = Number(m) - 1;
  return `${MONTH_NAMES[i] || m} ${y}`;
};
function Ring({ pct }) {
  const [p, setP] = useState(() => reducedMotion() ? pct : 0);
  useEffect(() => {
    if (reducedMotion()) {
      setP(pct);
      return;
    }
    const id = requestAnimationFrame(() => setP(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  const r = 34;
  const c = 2 * Math.PI * r;
  return /* @__PURE__ */ jsxs("svg", { className: "cv-ring", viewBox: "0 0 80 80", "aria-hidden": true, children: [
    /* @__PURE__ */ jsx("circle", { cx: "40", cy: "40", r, className: "cv-ring-track" }),
    /* @__PURE__ */ jsx(
      "circle",
      {
        cx: "40",
        cy: "40",
        r,
        className: "cv-ring-fill",
        strokeDasharray: c,
        strokeDashoffset: c - c * p / 100
      }
    )
  ] });
}
function FindingRow({ f, i }) {
  const basis = f.basis;
  return /* @__PURE__ */ jsxs("li", { className: "cv-find cv-find-" + f.severity, style: { animationDelay: `${Math.min(i, 8) * 45}ms` }, children: [
    /* @__PURE__ */ jsxs("div", { className: "cv-find-head", children: [
      /* @__PURE__ */ jsx("span", { className: "cv-sev", children: severityLabel(f) }),
      /* @__PURE__ */ jsx("h3", { children: f.title })
    ] }),
    /* @__PURE__ */ jsxs("p", { className: "cv-find-add", children: [
      /* @__PURE__ */ jsx("strong", { children: f.action === "obtain" ? "Needed before you apply:" : "Add:" }),
      " ",
      f.detail
    ] }),
    /* @__PURE__ */ jsx("p", { className: "cv-find-where", children: f.action === "obtain" ? /* @__PURE__ */ jsxs(Fragment, { children: [
      "This is ",
      /* @__PURE__ */ jsx("b", { children: f.where.toLowerCase() }),
      ", not a CV edit."
    ] }) : /* @__PURE__ */ jsxs(Fragment, { children: [
      "Put it in ",
      /* @__PURE__ */ jsx("b", { children: f.where }),
      "."
    ] }) }),
    /* @__PURE__ */ jsx("p", { className: "cv-find-basis", children: basis.kind === "frequency" ? /* @__PURE__ */ jsxs(Fragment, { children: [
      basis.count,
      " of ",
      basis.total,
      " ",
      basis.segment,
      " mention it."
    ] }) : basis.kind === "requirement" ? /* @__PURE__ */ jsx(Fragment, { children: basis.citation }) : /* @__PURE__ */ jsx(Fragment, { children: basis.why }) }),
    basis.kind !== "structure" && /* @__PURE__ */ jsx("p", { className: "cv-find-why", children: basis.why })
  ] });
}
function Cv() {
  const [dest, setDest] = useState(null);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState(null);
  const [profile, setProfile] = useState(null);
  const [req, setReq] = useState(null);
  const [reqState, setReqState] = useState("idle");
  const [jobs, setJobs] = useState(null);
  const [feedState, setFeedState] = useState("idle");
  const outRef = useRef(null);
  useEffect(() => {
    let live = true;
    fetch(BASE + "cv/profile.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => {
      if (live && d && d.countries) setProfile(d);
    }).catch(() => {
    });
    return () => {
      live = false;
    };
  }, []);
  const destInfo = DESTINATIONS.find((d) => d.code === dest) || null;
  useEffect(() => {
    if (!parsed || !dest || !RANKABLE.has(dest)) {
      setReq(null);
      setReqState("idle");
      return;
    }
    let live = true;
    setReqState("loading");
    fetch(`${BASE}cv/req-${dest}.json`, { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => {
      if (!live) return;
      if (d && Array.isArray(d.postings)) {
        setReq(d);
        setReqState("ok");
      } else {
        setReq(null);
        setReqState("missing");
      }
    }).catch(() => {
      if (live) {
        setReq(null);
        setReqState("missing");
      }
    });
    return () => {
      live = false;
    };
  }, [dest, !!parsed]);
  useEffect(() => {
    if (!parsed || !dest) return;
    let live = true;
    setFeedState("loading");
    loadJobs().then((s) => {
      if (!live) return;
      if (s.kind === "ok") {
        const c = s.feed.countries.find((x) => x.code === dest);
        setJobs(c ? c.jobs : []);
        setFeedState("ok");
      } else {
        setJobs([]);
        setFeedState("error");
      }
    }).catch(() => {
      if (live) {
        setJobs([]);
        setFeedState("error");
      }
    });
    return () => {
      live = false;
    };
  }, [dest, !!parsed]);
  const general = useMemo(() => parsed ? readGeneral(parsed) : null, [parsed]);
  const evaluation = useMemo(() => parsed && dest ? evaluate(parsed, dest, profile) : null, [parsed, dest, profile]);
  const ranking = useMemo(
    () => parsed && jobs && dest && RANKABLE.has(dest) ? rankPostings(parsed, jobs, req, dest) : null,
    [parsed, jobs, req, dest]
  );
  const run = useCallback((raw) => {
    const p = parseCV(raw);
    setParsed(p);
    requestAnimationFrame(() => {
      var _a;
      return (_a = outRef.current) == null ? void 0 : _a.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    });
  }, []);
  const onFile = useCallback(async (file) => {
    setBusy(true);
    setProblem("");
    setFileName(file.name);
    const res = await extractFile(file);
    setBusy(false);
    if (res.problem) {
      setProblem(res.problem);
      if (!res.text) return;
    }
    setText(res.text);
    if (res.text.trim()) run(res.text);
  }, [run]);
  const top = useMemo(() => {
    const out = [];
    const per = /* @__PURE__ */ new Map();
    for (const r of (ranking == null ? void 0 : ranking.ranked) || []) {
      const k = r.job.employer || "";
      const n = per.get(k) || 0;
      if (n >= 2) continue;
      per.set(k, n + 1);
      out.push(r);
      if (out.length === 8) break;
    }
    return out;
  }, [ranking]);
  const cleared = (evaluation == null ? void 0 : evaluation.findings.length) === 0;
  return /* @__PURE__ */ jsxs("section", { className: "cv", children: [
    /* @__PURE__ */ jsxs("header", { className: "cv-head", children: [
      /* @__PURE__ */ jsxs("span", { className: "eyebrow", children: [
        /* @__PURE__ */ jsx("span", { className: "dot" }),
        "CV check"
      ] }),
      /* @__PURE__ */ jsx("h1", { children: "What your CV already proves" }),
      /* @__PURE__ */ jsx("p", { className: "sub", children: "First the CV on its own: what a reader sees in the first ten seconds, what is missing, and what is vague. Then, if you are applying to a particular country, what that country's postings ask for. Every line below names what it came from. Nothing here guesses." })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "card pad cv-input", children: [
      /* @__PURE__ */ jsxs("div", { className: "cv-input-head", children: [
        /* @__PURE__ */ jsxs("h2", { children: [
          /* @__PURE__ */ jsx(IconFileText, { size: 18, stroke: 1.8 }),
          " Your CV"
        ] }),
        /* @__PURE__ */ jsx("span", { className: "cv-hint", children: "A PDF, a Word file or the text pasted in. Nothing leaves this browser." })
      ] }),
      /* @__PURE__ */ jsx(
        "textarea",
        {
          className: "cv-text",
          value: text,
          onChange: (e) => setText(e.target.value),
          placeholder: "Paste your CV here, or open a file below.",
          rows: 7,
          "aria-label": "CV text"
        }
      ),
      /* @__PURE__ */ jsxs("div", { className: "cv-input-foot", children: [
        /* @__PURE__ */ jsxs("label", { className: "btn s cv-open", children: [
          /* @__PURE__ */ jsx(
            "input",
            {
              className: "cv-file-input",
              type: "file",
              accept: ".pdf,.docx,.txt,.md,application/pdf,text/plain",
              disabled: busy,
              onChange: (e) => {
                var _a;
                const f = (_a = e.target.files) == null ? void 0 : _a[0];
                e.currentTarget.value = "";
                if (f) onFile(f);
              }
            }
          ),
          /* @__PURE__ */ jsx(IconUpload, { size: 16, stroke: 2 }),
          busy ? "Reading…" : "Open a file"
        ] }),
        fileName && /* @__PURE__ */ jsx("span", { className: "cv-file", children: fileName }),
        /* @__PURE__ */ jsxs("button", { className: "btn p cv-run", onClick: () => run(text), disabled: !text.trim() || busy, children: [
          /* @__PURE__ */ jsx(IconSparkles, { size: 16, stroke: 2 }),
          "Read it",
          /* @__PURE__ */ jsx(IconArrowRight, { size: 16, stroke: 2 })
        ] })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "cv-hint cv-pick-fallback", children: "If your phone does not open a picker, paste the text above. It is read the same way." }),
      problem && /* @__PURE__ */ jsxs("p", { className: "cv-problem", children: [
        /* @__PURE__ */ jsx(IconAlertTriangle, { size: 15, stroke: 2 }),
        problem
      ] }),
      parsed == null ? void 0 : parsed.problems.map((p) => /* @__PURE__ */ jsxs("p", { className: "cv-problem", children: [
        /* @__PURE__ */ jsx(IconInfoCircle, { size: 15, stroke: 2 }),
        p
      ] }, p))
    ] }),
    /* @__PURE__ */ jsx("div", { ref: outRef, className: "cv-out" }),
    parsed && general && /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx("div", { className: "card pad cv-verdict", children: /* @__PURE__ */ jsxs("div", { className: "cv-verdict-top", children: [
        /* @__PURE__ */ jsxs("div", { className: "cv-verdict-num", children: [
          /* @__PURE__ */ jsx(Ring, { pct: general.percent }),
          /* @__PURE__ */ jsxs("div", { className: "cv-verdict-mid", children: [
            /* @__PURE__ */ jsxs("strong", { className: `${general.met}/${general.total}`.length > 4 ? "long" : "", children: [
              /* @__PURE__ */ jsx(Counter, { value: general.met }),
              /* @__PURE__ */ jsxs("span", { children: [
                "/",
                general.total
              ] })
            ] }),
            /* @__PURE__ */ jsx("em", { children: "checks" })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "cv-verdict-copy", children: [
          /* @__PURE__ */ jsx("h2", { children: general.headline }),
          /* @__PURE__ */ jsxs("p", { children: [
            general.met,
            " of ",
            general.total,
            " things any reader of a nursing CV looks for, decided from your own text. No country is applied to this part."
          ] }),
          /* @__PURE__ */ jsx("p", { className: "cv-verdict-fine", children: "The ring is the share of these checks that passed, weighted by how much each one matters. It is not a mark out of ten and it does not predict an employer's answer." })
        ] })
      ] }) }),
      general.findings.length > 0 && /* @__PURE__ */ jsxs("section", { className: "cv-block", children: [
        /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "What to change" }),
        /* @__PURE__ */ jsx("ul", { className: "cv-finds", children: general.findings.map((f, i) => /* @__PURE__ */ jsx(FindingRow, { f, i }, f.id)) })
      ] }),
      parsed.certificates.length > 0 && /* @__PURE__ */ jsxs("section", { className: "cv-block", children: [
        /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "Recognised on the CV" }),
        /* @__PURE__ */ jsx("p", { className: "cv-h-sub", children: "Read from the text, with the date printed beside each one. Nothing was assumed." }),
        /* @__PURE__ */ jsx("div", { className: "cv-certs", children: parsed.certificates.map((c) => /* @__PURE__ */ jsxs("div", { className: "cv-cert" + (c.expired ? " dead" : ""), children: [
          /* @__PURE__ */ jsx(IconCircleCheck, { size: 15, stroke: 2.2 }),
          /* @__PURE__ */ jsx("span", { children: c.label }),
          /* @__PURE__ */ jsx("em", { children: c.expires ? `valid to ${monthLabel(c.expires)}` : c.year ? `issued ${c.year}` : "no date on it" })
        ] }, c.id)) })
      ] }),
      /* @__PURE__ */ jsxs("section", { className: "cv-block cv-cannot", children: [
        /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "What this cannot tell you" }),
        /* @__PURE__ */ jsx("ul", { children: CANNOT_KNOW.map((c) => /* @__PURE__ */ jsx("li", { children: c }, c)) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("section", { className: "cv-block cv-country", children: [
      /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "Against a country, if you are applying to one" }),
      /* @__PURE__ */ jsx("p", { className: "cv-h-sub", children: "Optional. The reading above is the CV on its own. Pick a country to add what its own postings ask for, and where this CV falls short of them." }),
      /* @__PURE__ */ jsxs("div", { className: "cv-dest", role: "group", "aria-label": "Where you are applying", children: [
        /* @__PURE__ */ jsx("span", { className: "cv-dest-label", children: "Applying to" }),
        DESTINATIONS.map((d) => /* @__PURE__ */ jsx(
          "button",
          {
            className: "cv-chip" + (d.code === dest ? " on" : ""),
            "aria-pressed": d.code === dest,
            onClick: () => setDest(dest === d.code ? null : d.code),
            children: d.name
          },
          d.code
        )),
        dest && /* @__PURE__ */ jsx("button", { className: "cv-chip cv-chip-clear", onClick: () => setDest(null), children: "Clear" })
      ] }),
      dest && evaluation && /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx("div", { className: "card pad cv-verdict", children: /* @__PURE__ */ jsxs("div", { className: "cv-verdict-top", children: [
          /* @__PURE__ */ jsxs("div", { className: "cv-verdict-num", children: [
            /* @__PURE__ */ jsx(Ring, { pct: evaluation.percent }),
            /* @__PURE__ */ jsxs("div", { className: "cv-verdict-mid", children: [
              /* @__PURE__ */ jsxs("strong", { className: `${evaluation.met}/${evaluation.total}`.length > 4 ? "long" : "", children: [
                /* @__PURE__ */ jsx(Counter, { value: evaluation.met }),
                /* @__PURE__ */ jsxs("span", { children: [
                  "/",
                  evaluation.total
                ] })
              ] }),
              /* @__PURE__ */ jsx("em", { children: "checks" })
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "cv-verdict-copy", children: [
            /* @__PURE__ */ jsx("h2", { children: cleared ? `All ${evaluation.total} checks pass.` : `${evaluation.met} of ${evaluation.total} checks pass. ${evaluation.findings.length} open, worst first.` }),
            /* @__PURE__ */ jsx("p", { children: destInfo == null ? void 0 : destInfo.note }),
            /* @__PURE__ */ jsx("p", { className: "cv-verdict-fine", children: "The ring is the share of these checks that passed, weighted by how much each one matters. It is not a mark out of ten and it does not predict an employer's answer." })
          ] })
        ] }) }),
        evaluation.findings.length > 0 && /* @__PURE__ */ jsxs("section", { className: "cv-block", children: [
          /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "What to change" }),
          /* @__PURE__ */ jsx("ul", { className: "cv-finds", children: evaluation.findings.map((f, i) => /* @__PURE__ */ jsx(FindingRow, { f, i }, f.id)) })
        ] }),
        /* @__PURE__ */ jsxs("section", { className: "cv-block", children: [
          /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "Postings you match most closely" }),
          /* @__PURE__ */ jsx("p", { className: "cv-h-sub", children: "Ordered by how many of the requirements each posting states appear in your CV, then by whether the clinical area matches. This is a match against what a posting asks for. It is not a chance of being hired, and nobody can know that before you apply." }),
          dest && !RANKABLE.has(dest) && /* @__PURE__ */ jsxs("div", { className: "card pad cv-empty", children: [
            /* @__PURE__ */ jsx(IconInfoCircle, { size: 18, stroke: 1.8 }),
            /* @__PURE__ */ jsxs("p", { children: [
              "Nothing in the feed carries readable requirements for ",
              destInfo == null ? void 0 : destInfo.name,
              " yet, so nothing there can be ranked."
            ] })
          ] }),
          dest && RANKABLE.has(dest) && ranking && /* @__PURE__ */ jsxs(Fragment, { children: [
            top.length > 0 ? /* @__PURE__ */ jsx("ul", { className: "cv-matches", children: top.map((r, i) => /* @__PURE__ */ jsx("li", { className: "cv-match", style: { animationDelay: `${Math.min(i, 8) * 40}ms` }, children: /* @__PURE__ */ jsxs("a", { href: r.job.url, target: "_blank", rel: "noopener noreferrer", children: [
              /* @__PURE__ */ jsxs("div", { className: "cv-match-main", children: [
                /* @__PURE__ */ jsx("h3", { children: r.job.title }),
                /* @__PURE__ */ jsxs("p", { className: "cv-match-sub", children: [
                  r.job.employer,
                  r.job.city ? ` · ${r.job.city}` : ""
                ] }),
                r.missing.length > 0 && /* @__PURE__ */ jsxs("p", { className: "cv-match-miss", children: [
                  "Not in your CV: ",
                  r.missing.slice(0, 3).join(", "),
                  r.missing.length > 3 ? ` and ${r.missing.length - 3} more` : ""
                ] }),
                /* @__PURE__ */ jsxs("div", { className: "cv-match-tags", children: [
                  r.specMatch && /* @__PURE__ */ jsx("span", { className: "tag teal", children: "Same clinical area" }),
                  r.yearsRequired !== null && /* @__PURE__ */ jsx("span", { className: "tag", children: r.yearsOk ? `Meets ${r.yearsRequired}y asked` : `Asks ${r.yearsRequired}y` }),
                  r.job.salary && /* @__PURE__ */ jsx("span", { className: "tag", children: "Pay stated" })
                ] })
              ] }),
              /* @__PURE__ */ jsxs("div", { className: "cv-match-side", children: [
                /* @__PURE__ */ jsxs("span", { className: "cv-fit", children: [
                  /* @__PURE__ */ jsx(Counter, { value: r.met }),
                  /* @__PURE__ */ jsxs("span", { children: [
                    "/",
                    r.total
                  ] })
                ] }),
                /* @__PURE__ */ jsx(Bar, { pct: r.met / r.total * 100, tone: r.yearsOk === false ? "amber" : "teal" }),
                /* @__PURE__ */ jsx("span", { className: "cv-fit-label", children: "requirements met" }),
                /* @__PURE__ */ jsxs("span", { className: "cv-open", children: [
                  "Open ",
                  /* @__PURE__ */ jsx(IconExternalLink, { size: 13, stroke: 2 })
                ] })
              ] })
            ] }) }, r.job.id)) }) : /* @__PURE__ */ jsxs("div", { className: "card pad cv-empty", children: [
              /* @__PURE__ */ jsx(IconInfoCircle, { size: 18, stroke: 1.8 }),
              /* @__PURE__ */ jsx("p", { children: ranking.unrankable ? `None of the ${ranking.unrankable} postings in the feed for ${destInfo == null ? void 0 : destInfo.name} says what it requires in text that can be read, so none of them can be ranked. That is a gap in the postings, not in your CV.` : `No postings in ${destInfo == null ? void 0 : destInfo.name} are in the feed today.` })
            ] }),
            top.length > 0 && ranking.unrankable > 0 && /* @__PURE__ */ jsxs("p", { className: "cv-h-sub cv-unranked", children: [
              ranking.unrankable,
              " more postings in ",
              destInfo == null ? void 0 : destInfo.name,
              " are left out because nothing readable says what they require.",
              ranking.belowLevel > 0 ? ` Another ${ranking.belowLevel} are aide or assistant posts, below the qualification on this CV.` : "",
              ranking.source ? ` Requirement text came from ${ranking.source}.` : ""
            ] })
          ] })
        ] }),
        evaluation.notes.length > 0 && /* @__PURE__ */ jsxs("section", { className: "cv-block", children: [
          /* @__PURE__ */ jsx("h2", { className: "cv-h2", children: "Worth knowing before you apply" }),
          /* @__PURE__ */ jsx("ul", { className: "cv-notes", children: evaluation.notes.map((n) => /* @__PURE__ */ jsx("li", { children: n }, n)) })
        ] })
      ] })
    ] })
  ] });
}
export {
  Cv
};
