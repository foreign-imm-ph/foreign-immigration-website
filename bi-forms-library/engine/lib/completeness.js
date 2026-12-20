// Final-approval completeness rules, shared by EVERY staff approval path
// (the classic staff view and the interactive editor both post to the same
// approveBiForm, which calls approvalBlockers before generating anything).
//
// A customer may submit with legitimate "I'm not sure -- let FIS help me"
// requests (checkout must not stall on them), but the official documents
// are only generated once:
//   1. every required applicant answer is present (a confirmed N/A counts
//      only where the form itself instructs "write N/A"),
//   2. no assistance request is still open (staff supplied the value or
//      explicitly resolved it), and
//   3. on forms that instruct "write N/A / do not leave blank", every
//      listed field is either answered or explicitly confirmed not
//      applicable -- a blank is never treated as N/A.
// Nothing here fills anything in.
//
// dropInapplicableAnswers removes answers to questions whose controlling
// yes/no answer no longer applies (e.g. ACR details after "no ACR"), so a
// stale answer can never reach a generated document. The stored answers
// are not modified; callers apply it to the data they render from.

const { validateAnswers, parseCellPath, rowNotApplicableSubKeys } = require("./questionnaire-answers");
const { notApplicableRule, confirmedNotApplicable, relaxRequiredForConfirmedNotApplicable } = require("./not-applicable");

function isBlank(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function isGateSatisfied(showIf, answers) {
  return !showIf || answers[showIf.questionId] === showIf.equals;
}

function dropInapplicableAnswers(questionnaire, data) {
  const out = { ...data };
  for (const q of questionnaire.questions || []) {
    if (!q.showIf || isGateSatisfied(q.showIf, out)) continue;
    const key = q.type === "repeatable-group" ? q.groupDataKey : q.dataKey;
    if (key && key in out) delete out[key];
  }
  // a row flagged "not applicable" (e.g. not yet departed) never prints the
  // flagged cells, whatever an earlier draft left in them
  for (const q of questionnaire.questions || []) {
    if (q.type !== "repeatable-group" || !Array.isArray(out[q.groupDataKey]) || !(q.rowNotApplicable || []).length) continue;
    out[q.groupDataKey] = out[q.groupDataKey].map((item) => {
      const na = rowNotApplicableSubKeys(q, item);
      if (!na.size) return item;
      const copy = { ...item };
      for (const k of na) copy[k] = "";
      return copy;
    });
  }
  return out;
}

function labelOf(questionnaire, key) {
  const cell = parseCellPath(key);
  if (cell) {
    const g = (questionnaire.questions || []).find((x) => x.groupDataKey === cell.groupDataKey);
    const sub = g && (g.subQuestions || []).find((x) => x.dataKey === cell.subKey);
    if (g && sub) return `${(g.labels && g.labels.en) || g.id} — entry ${cell.index + 1}: ${(sub.labels && sub.labels.en) || sub.dataKey}`;
  }
  const q = (questionnaire.questions || []).find((x) => x.dataKey === key || x.groupDataKey === key || x.id === key);
  return q && q.labels && q.labels.en ? q.labels.en : key;
}

// "q[1].sub: required" -> the same row/cell label help requests use
function labelOfError(questionnaire, error) {
  const head = String(error).split(":")[0];
  const m = /^([^[]+)\[(\d+)\]\.(.+)$/.exec(head);
  if (m) {
    const g = (questionnaire.questions || []).find((x) => x.id === m[1]);
    if (g) return labelOf(questionnaire, `${g.groupDataKey}[${m[2]}].${m[3]}`);
  }
  return labelOf(questionnaire, head);
}

// Returns { missing: [...], openAssistance: [...], notApplicablePending: [...] }
// (human-readable English labels for the Staff Portal); all empty = clear.
function approvalBlockers(questionnaire, customerAnswers) {
  const answers = customerAnswers || {};
  const missing = [];
  const relaxed = relaxRequiredForConfirmedNotApplicable(questionnaire, answers);
  const result = validateAnswers(relaxed, answers);
  if (!result.ok) {
    for (const e of result.errors) {
      const label = labelOfError(questionnaire, e);
      if (!missing.includes(label)) missing.push(label);
    }
  }
  const openAssistance = (Array.isArray(answers.__unsureFields) ? answers.__unsureFields : []).map((k) => labelOf(questionnaire, k));
  // an open help request on a blank required field is reported once, as a help request
  for (const label of openAssistance) { const i = missing.indexOf(label); if (i !== -1) missing.splice(i, 1); }
  const notApplicablePending = [];
  const rule = notApplicableRule(questionnaire);
  if (rule) {
    const confirmed = confirmedNotApplicable(answers);
    const unsure = new Set(Array.isArray(answers.__unsureFields) ? answers.__unsureFields : []);
    for (const k of rule.dataKeys) {
      if (isBlank(answers[k]) && !confirmed.has(k) && !unsure.has(k)) notApplicablePending.push(labelOf(questionnaire, k));
    }
  }
  return { missing, openAssistance, notApplicablePending };
}

function hasBlockers(b) {
  return !!(b.missing.length || b.openAssistance.length || b.notApplicablePending.length);
}

// ---------------------------------------------------------------------
// Ownership: what a CUSTOMER may write into customer_answers_json.
// Only answers to the form's own customer questions (question dataKeys and
// repeatable-group rows with their own columns and row flags), plus the
// customer's assistance / not-applicable choices. Anything else -- a
// staff-owned field (e.g. BI accreditation number, method of application),
// a server-managed reserved key, an unknown key -- is dropped on save and
// again at document generation, so ownership never depends on the user
// interface. Server-managed keys already stored (e.g. __originalSubmission)
// are preserved, never overwritten by a customer save.
const CUSTOMER_RESERVED = ["__unsureFields", "__notApplicableFields", "__assistContactNumber"];
const SERVER_MANAGED = ["__originalSubmission"];

function customerQuestionKeys(questionnaire) {
  const keys = new Set();
  for (const q of questionnaire.questions || []) keys.add(q.type === "repeatable-group" ? q.groupDataKey : q.dataKey);
  keys.delete(undefined);
  return keys;
}

function cleanRows(q, rows) {
  if (!Array.isArray(rows)) return undefined;
  const cols = new Set((q.subQuestions || []).map((x) => x.dataKey));
  const flags = new Set((q.rowNotApplicable || []).map((x) => x.key));
  return rows.slice(0, q.maxCount || rows.length).map((it) => {
    const row = {};
    if (!it || typeof it !== "object" || Array.isArray(it)) return row;
    for (const [k, v] of Object.entries(it)) {
      if (cols.has(k) && (typeof v === "string" || v === null)) row[k] = v === null ? "" : v.slice(0, 500);
      else if (flags.has(k) && typeof v === "boolean") row[k] = v;
    }
    return row;
  });
}

function validAssistanceKey(questionnaire, key) {
  if (typeof key !== "string") return false;
  const qs = questionnaire.questions || [];
  const cell = parseCellPath(key);
  if (cell) {
    const g = qs.find((x) => x.type === "repeatable-group" && x.groupDataKey === cell.groupDataKey);
    return !!(g && cell.index < (g.maxCount || 0) && (g.subQuestions || []).some((x) => x.dataKey === cell.subKey));
  }
  return qs.some((x) => x.dataKey === key || x.groupDataKey === key);
}

// Answers saved under a key a form no longer uses (a single field later
// split into the BI day / month / year parts). Converted when read or
// saved, so an earlier draft keeps its value; never invented when the old
// value cannot be read as a date.
const LEGACY_DATE_SPLITS = {
  "ADM05.QF.001": { dateRequested: ["dateRequestedDay", "dateRequestedMonth", "dateRequestedYear"] },
};
function upgradeLegacyAnswers(questionnaire, answers) {
  const splits = LEGACY_DATE_SPLITS[questionnaire && questionnaire.formId];
  if (!splits || !answers || typeof answers !== "object") return answers;
  let out = answers;
  for (const [from, [d, m, y]] of Object.entries(splits)) {
    const v = answers[from];
    if (typeof v !== "string" || answers[d] || answers[m] || answers[y]) continue;
    const hit = /^\s*(\d{1,2})[\s/-]*([A-Za-z]{3})[A-Za-z]*[\s/-]*(\d{4}|\d{2})\s*$/.exec(v);
    if (!hit) continue;
    out = { ...out };
    out[d] = hit[1].padStart(2, "0");
    out[m] = hit[2].toUpperCase();
    out[y] = hit[3].length === 2 ? `20${hit[3]}` : hit[3];
  }
  return out;
}

function sanitizeCustomerAnswers(questionnaire, incoming, existing) {
  const src = upgradeLegacyAnswers(questionnaire, incoming && typeof incoming === "object" && !Array.isArray(incoming) ? incoming : {});
  const out = {};
  const allowed = customerQuestionKeys(questionnaire);
  const groups = new Map((questionnaire.questions || []).filter((q) => q.type === "repeatable-group").map((q) => [q.groupDataKey, q]));
  for (const [k, v] of Object.entries(src)) {
    if (!allowed.has(k)) continue;
    if (groups.has(k)) { const rows = cleanRows(groups.get(k), v); if (rows) out[k] = rows; continue; }
    if (typeof v === "string" || typeof v === "boolean" || typeof v === "number" || v === null) out[k] = v;
  }
  if (Array.isArray(src.__unsureFields)) out.__unsureFields = [...new Set(src.__unsureFields.filter((k) => validAssistanceKey(questionnaire, k)))];
  // the assisted-intake contact number ("let FIS help me" path)
  if (typeof src.__assistContactNumber === "string") out.__assistContactNumber = src.__assistContactNumber.slice(0, 100);
  if (Array.isArray(src.__notApplicableFields)) {
    const rule = notApplicableRule(questionnaire);
    out.__notApplicableFields = rule ? [...new Set(src.__notApplicableFields.filter((k) => rule.dataKeys.includes(k)))] : [];
  }
  for (const k of SERVER_MANAGED) if (existing && existing[k] !== undefined) out[k] = existing[k];
  return out;
}

// The customer's answers as they may be used for a document: ownership
// filter only (no stored data is modified).
function customerOwnedAnswers(questionnaire, answers) {
  const out = sanitizeCustomerAnswers(questionnaire, answers, null);
  return out;
}

// Submission check (customer "Submit"): every required applicable answer
// present, except fields the customer explicitly delegated to FIS ("I'm
// not sure") or confirmed not applicable where the form allows it; every
// complete date a real calendar date. The interactive form and the
// classic questionnaire apply the same rules (they read these errors back
// when the server refuses).
function customerSubmissionErrors(questionnaire, answers) {
  const data = customerOwnedAnswers(questionnaire, answers);
  return validateAnswers(relaxRequiredForConfirmedNotApplicable(questionnaire, data), data).errors;
}

module.exports = {
  upgradeLegacyAnswers,
  approvalBlockers, hasBlockers, dropInapplicableAnswers, labelOf, labelOfError,
  sanitizeCustomerAnswers, customerOwnedAnswers, customerSubmissionErrors, customerQuestionKeys, CUSTOMER_RESERVED, SERVER_MANAGED,
};
