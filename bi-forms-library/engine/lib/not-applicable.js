// Form-specific "confirmed not applicable" normalization for the final
// documents.
//
// Some official forms instruct "Write N/A if not applicable" (2014-13-002,
// Instructions item 1). Customers must never be forced to type "N/A"
// themselves, and an unanswered field must never be silently filled in.
// So three states are kept apart in the existing customer answers blob:
//
//   unanswered            value blank, key in neither reserved list
//   needs FIS assistance  key in __unsureFields   (existing)
//   confirmed N/A         key in __notApplicableFields (customer's explicit
//                         "Not applicable" choice, or a staff confirmation
//                         through the audited customer-fields route)
//
// Only a form whose questionnaire.json declares `officialNotApplicable`
// gets this rule, and only for the dataKeys it lists (optional customer
// fields such as middle name and aliases). Staff fields, government-
// reserved areas, continuation lines and signatures are never listed and
// never touched. Applied once, at document generation, to the merged
// {...customerAnswers, ...staffAnswers} data; the stored answers are not
// rewritten.

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === "";
}

function notApplicableRule(questionnaire) {
  const rule = questionnaire && questionnaire.officialNotApplicable;
  if (!rule || !Array.isArray(rule.dataKeys) || !rule.dataKeys.length || !rule.value) return null;
  return rule;
}

function confirmedNotApplicable(answers) {
  return new Set(Array.isArray(answers && answers.__notApplicableFields) ? answers.__notApplicableFields : []);
}

// Returns a NEW data object with the rule's value in every listed field
// that is blank and explicitly confirmed not applicable. Everything else,
// including blank-but-unconfirmed fields, is returned unchanged.
function applyConfirmedNotApplicable(questionnaire, data) {
  const rule = notApplicableRule(questionnaire);
  if (!rule) return data;
  const confirmed = confirmedNotApplicable(data);
  if (!confirmed.size) return data;
  const out = { ...data };
  for (const key of rule.dataKeys) {
    if (confirmed.has(key) && isBlank(out[key])) out[key] = rule.value;
  }
  return out;
}

// Submission validation: a REQUIRED listed field is satisfied by an
// explicit "not applicable" confirmation (the form tells the applicant to
// write N/A there), never by being left blank. Returns a CLONED
// questionnaire with those questions relaxed; everything else unchanged.
function relaxRequiredForConfirmedNotApplicable(questionnaire, answers) {
  const rule = notApplicableRule(questionnaire);
  if (!rule) return questionnaire;
  const confirmed = confirmedNotApplicable(answers);
  const keys = new Set(rule.dataKeys.filter((k) => confirmed.has(k) && isBlank(answers[k])));
  if (!keys.size) return questionnaire;
  return { ...questionnaire, questions: questionnaire.questions.map((q) => (keys.has(q.dataKey) ? { ...q, required: false } : q)) };
}

module.exports = { notApplicableRule, confirmedNotApplicable, applyConfirmedNotApplicable, relaxRequiredForConfirmedNotApplicable };
