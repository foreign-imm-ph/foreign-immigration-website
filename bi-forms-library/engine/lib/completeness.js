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

const { validateAnswers } = require("./questionnaire-answers");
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
  return out;
}

function labelOf(questionnaire, key) {
  const q = (questionnaire.questions || []).find((x) => x.dataKey === key || x.groupDataKey === key || x.id === key);
  return q && q.labels && q.labels.en ? q.labels.en : key;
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
      const id = String(e).split(/[:[.]/)[0];
      const label = labelOf(questionnaire, id);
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

module.exports = { approvalBlockers, hasBlockers, dropInapplicableAnswers };
