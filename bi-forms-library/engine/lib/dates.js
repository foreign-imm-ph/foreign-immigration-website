// Official BI date handling shared by the Worker (submission validation)
// and, by an identical copy, the browser renderer (interactive-form.js
// validateDate; equivalence is asserted in tests/interactive-layout.test.js).
//
// BI forms print dates as DD / MMM / YYYY in separate box groups. Each part
// is its own questionnaire answer; parts belong to one date when their
// English labels share the prefix before " - DD" / " - MMM" / " - YYYY".
//
// Pure, dependency-free.

const MONTH_CODES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function datePartOfLabel(en) {
  if (/-\s*DD$/.test(en || "")) return "day";
  if (/-\s*MMM$/.test(en || "")) return "month";
  if (/-\s*YYYY$/.test(en || "")) return "year";
  return null;
}

function datePrefixOfLabel(en) {
  return String(en || "").replace(/\s*-\s*(DD|MMM|YYYY)$/, "");
}

function normalizeMonth(value) {
  if (value === undefined || value === null || value === "") return "";
  const v = String(value).trim().toUpperCase();
  if (MONTH_CODES.includes(v)) return v;
  if (/^\d{1,2}$/.test(v) && +v >= 1 && +v <= 12) return MONTH_CODES[+v - 1];
  const prefix = v.slice(0, 3);
  return MONTH_CODES.includes(prefix) ? prefix : "";
}

// Returns null when the date is valid OR not yet complete (an unfinished
// date is "missing", not "invalid"); otherwise an error code:
// dayFormat | yearFormat | monthFormat | invalidDate | dateInFuture.
// `noFuture` applies to dates of birth. `now` is injectable for tests.
function validateDate(day, month, year, noFuture, now) {
  const d = String(day === undefined || day === null ? "" : day).trim();
  const rawM = String(month === undefined || month === null ? "" : month).trim();
  const m = normalizeMonth(rawM);
  const y = String(year === undefined || year === null ? "" : year).trim();
  if (d && !/^\d{1,2}$/.test(d)) return "dayFormat";
  if (d && (+d < 1 || +d > 31)) return "dayFormat";
  if (y && !/^\d{4}$/.test(y)) return "yearFormat";
  if (rawM && !m) return "monthFormat";
  if (!d || !m || !y) return null;
  const mi = MONTH_CODES.indexOf(m);
  const dt = new Date(Date.UTC(+y, mi, +d));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== mi || dt.getUTCDate() !== +d) return "invalidDate";
  if (+y < 1900) return "yearFormat";
  if (noFuture && dt.getTime() > (now === undefined ? Date.now() : now)) return "dateInFuture";
  return null;
}

// Groups a flat list of questions (or sub-questions) into dates:
// [{ prefix, parts: { day, month, year } }] -- each part is the question.
function dateGroups(questions) {
  const byPrefix = new Map();
  for (const q of questions || []) {
    const part = datePartOfLabel(q.labels && q.labels.en);
    if (!part) continue;
    const prefix = datePrefixOfLabel(q.labels.en);
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, { prefix, parts: {} });
    byPrefix.get(prefix).parts[part] = q;
  }
  return [...byPrefix.values()];
}

function isBirthDate(prefix) {
  return /birth/i.test(prefix || "");
}

module.exports = { MONTH_CODES, datePartOfLabel, datePrefixOfLabel, normalizeMonth, validateDate, dateGroups, isBirthDate };
