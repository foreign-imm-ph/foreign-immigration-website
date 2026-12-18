// Validates a customer's submitted questionnaire ANSWERS against a form's
// questionnaire.json -- distinct from schema-validate.js (which only
// checks that questionnaire.json itself is well-formed) and from
// field-bindings.js's resolveFieldValues() (which turns already-valid
// answers into PDF field values, and only throws on a hard structural
// violation like exceeding a repeatable group's maxCount). This is the
// "is this submission complete enough to submit" check the BI-form
// lifecycle's draft/revision_requested -> submitted transition requires
// (see bi-forms-library/BI_FORM_LIFECYCLE.md).
//
// Pure logic, no filesystem/subprocess dependency -- safe to import from
// the Cloudflare Worker exactly like the other pure engine modules.

const { dateGroups, validateDate, isBirthDate } = require("./dates");

function isGateSatisfied(showIf, answers) {
  if (!showIf) return true;
  return answers[showIf.questionId] === showIf.equals;
}

// Assistance ("I'm not sure -- let FIS help me") is recorded per field in
// the reserved __unsureFields list:
//   "<dataKey>"                       an ordinary question
//   "<groupDataKey>[<i>].<subKey>"    one cell of one row of a repeatable
//                                     group (e.g. "trips[1].departureFlight")
//   "<groupDataKey>"                  legacy / classic questionnaire: the
//                                     whole group
// A request exempts exactly that field (or, legacy, that group) from the
// required-field check -- never anything else -- and never changes an
// answer. Final approval stays blocked until staff resolve it
// (completeness.js approvalBlockers).
function isNA(v) {
  return typeof v === "string" && /^\s*n\s*\/?\s*a\s*$/i.test(v);
}

function cellPath(groupDataKey, index, subKey) {
  return `${groupDataKey}[${index}].${subKey}`;
}

function parseCellPath(key) {
  const m = /^([A-Za-z0-9_]+)\[(\d+)\]\.([A-Za-z0-9_]+)$/.exec(String(key || ""));
  return m ? { groupDataKey: m[1], index: +m[2], subKey: m[3] } : null;
}

function unsureSet(answers) {
  return new Set(Array.isArray(answers && answers.__unsureFields) ? answers.__unsureFields : []);
}

// Row-level "not applicable" flags a repeatable group may declare, e.g.
// 2014-13-006 trips: { key: "notDeparted", subKeys: [departure...] } --
// "I have not left the Philippines since this arrival". A flagged row's
// listed cells are not applicable (never "missing", never an assistance
// request) and are printed blank.
function rowNotApplicableSubKeys(groupQuestion, item) {
  const out = new Set();
  for (const flag of groupQuestion.rowNotApplicable || []) {
    if (item && item[flag.key] === true) for (const k of flag.subKeys || []) out.add(k);
  }
  return out;
}

function rowHasValue(groupQuestion, item) {
  return (groupQuestion.subQuestions || []).some((sub) => {
    const v = item ? item[sub.dataKey] : undefined;
    return typeof v === "string" && v.trim() !== "";
  });
}

function isRequired(question) {
  return question.required !== false; // default true, per the schema's documented convention
}

// opts.exempt: Set of assistance keys (defaults to answers.__unsureFields)
// opts.now:    injectable clock for date-of-birth checks
function validateAnswers(questionnaire, answers, opts = {}) {
  const errors = [];
  const data = answers && typeof answers === "object" ? answers : {};
  const exempt = opts.exempt || unsureSet(data);

  for (const q of questionnaire.questions || []) {
    if (q.type === "repeatable-group") {
      const items = data[q.groupDataKey];
      if (!isGateSatisfied(q.showIf, data)) continue; // not currently applicable
      const groupExempt = exempt.has(q.groupDataKey); // legacy whole-group request
      if (items === undefined || items === null) {
        // An entirely absent repeatable group is only an error if it's
        // marked required (default true, same as any other question).
        if (isRequired(q) && !groupExempt) errors.push(`${q.id}: expected an array at "${q.groupDataKey}"`);
        continue;
      }
      if (!Array.isArray(items)) {
        errors.push(`${q.id}: "${q.groupDataKey}" must be an array`);
        continue;
      }
      if (items.length > q.maxCount) {
        errors.push(`${q.id}: ${items.length} entries supplied but at most ${q.maxCount} are allowed`);
        continue;
      }
      // A required group needs at least one entry (the same rule the
      // interactive form shows on the first row), unless delegated.
      if (isRequired(q) && !groupExempt && !items.some((it) => rowHasValue(q, it))) {
        const firstCellsExempt = (q.subQuestions || []).filter(isRequired).every((sub) => exempt.has(cellPath(q.groupDataKey, 0, sub.dataKey)));
        if (!firstCellsExempt) errors.push(`${q.id}: at least one entry is required`);
      }
      items.forEach((item, i) => {
        // A fully-blank entry (every sub-field empty or absent) is treated
        // as "no entry here", not an incomplete required one -- this is
        // what lets a UI that always submits a fixed number of row slots
        // (some intentionally left blank) coexist with one that submits
        // only the rows actually filled in, without the blank placeholder
        // rows ever failing validation.
        if (!rowHasValue(q, item)) return;
        const notApplicable = rowNotApplicableSubKeys(q, item);
        for (const sub of q.subQuestions || []) {
          if (!isRequired(sub) || notApplicable.has(sub.dataKey) || groupExempt) continue;
          if (exempt.has(cellPath(q.groupDataKey, i, sub.dataKey))) continue;
          const v = item ? item[sub.dataKey] : undefined;
          if (typeof v !== "string" || v.trim() === "") {
            errors.push(`${q.id}[${i}].${sub.dataKey}: required`);
          }
        }
        // a complete date in the row must exist on the calendar
        for (const g of dateGroups(q.subQuestions)) {
          const p = g.parts;
          if (!p.day || !p.month || !p.year) continue;
          if ([p.day, p.month, p.year].some((x) => notApplicable.has(x.dataKey))) continue;
          if ([p.day, p.month, p.year].some((x) => isNA(item[x.dataKey]))) continue; // a date written as N/A
          const code = validateDate(item[p.day.dataKey], item[p.month.dataKey], item[p.year.dataKey], isBirthDate(g.prefix), opts.now);
          if (code) errors.push(`${q.id}[${i}].${p.day.dataKey}: ${code}`);
        }
      });
      continue;
    }

    if (!isGateSatisfied(q.showIf, data)) continue; // not currently applicable; absence is fine
    if (!isRequired(q)) continue;
    if (exempt.has(q.dataKey)) continue; // delegated to FIS (answer kept as-is)

    const v = data[q.dataKey];
    if (q.type === "yesno") {
      if (typeof v !== "boolean") errors.push(`${q.id}: required (yes/no)`);
    } else if (q.type === "select") {
      if (!Array.isArray(q.options) || !q.options.includes(v)) {
        errors.push(`${q.id}: must be one of ${JSON.stringify(q.options || [])}`);
      }
    } else {
      // text | date
      if (typeof v !== "string" || v.trim() === "") errors.push(`${q.id}: required`);
    }
  }

  // Every complete DD / MMM / YYYY date must exist on the calendar (and a
  // date of birth may not be in the future); a partly-entered date is
  // reported by the required-field rule above, never as invalid.
  const applicable = (questionnaire.questions || []).filter((q) => q.type !== "repeatable-group" && isGateSatisfied(q.showIf, data));
  for (const g of dateGroups(applicable)) {
    const p = g.parts;
    if (!p.day || !p.month || !p.year) continue;
    if ([p.day, p.month, p.year].some((x) => isNA(data[x.dataKey]))) continue; // a date written as N/A is not a calendar date
    const code = validateDate(data[p.day.dataKey], data[p.month.dataKey], data[p.year.dataKey], isBirthDate(g.prefix), opts.now);
    if (code) errors.push(`${p.day.id}: ${code}`);
  }

  return { ok: errors.length === 0, errors };
}

// Determines whether a STAFF-controlled field is currently required for
// approval, given this submission's CUSTOMER answers -- distinct from
// validateAnswers() above (which checks customer answers themselves).
// Some staff fields are only meaningful conditionally (e.g. a court
// contact number only matters if the customer said this request is for
// a court/legal purpose); treating every staff field as unconditionally
// required blocks approval on fields nobody will ever fill in. Declared
// per form in questionnaire.json's optional `staffFieldRequirements` map:
//   { "fieldKey": { "required": false } }
//     -- never required (e.g. a free-text continuation line that's
//        often legitimately blank)
//   { "fieldKey": { "requiredIf": { "customerAnswerKey": "x", "equals": true } } }
//     -- required only when the customer's answer to question "x"
//        equals the given value
// A staff field with no entry in this map defaults to required (same
// convention questionnaire.json's own per-question `required` uses).
function isStaffFieldRequired(fieldKey, questionnaire, customerAnswers) {
  const rule = (questionnaire.staffFieldRequirements || {})[fieldKey];
  if (!rule) return true;
  if (rule.required === false) return false;
  if (rule.requiredIf) {
    const data = customerAnswers && typeof customerAnswers === "object" ? customerAnswers : {};
    return data[rule.requiredIf.customerAnswerKey] === rule.requiredIf.equals;
  }
  return true;
}

// `staffFields` is the array shape field-permissions.js's
// staffOwnedFields() returns ({key, label, coll}[]) -- kept as a
// parameter rather than imported here so this module has no dependency
// on field-permissions.js and stays trivially unit-testable.
function getRequiredStaffFields(staffFields, questionnaire, customerAnswers) {
  return staffFields.filter((f) => isStaffFieldRequired(f.key, questionnaire, customerAnswers));
}

module.exports = { validateAnswers, isStaffFieldRequired, getRequiredStaffFields, cellPath, parseCellPath, unsureSet, rowNotApplicableSubKeys, rowHasValue };
