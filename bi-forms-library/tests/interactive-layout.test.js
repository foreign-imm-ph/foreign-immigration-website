// Fast, self-contained checks for the interactive official-form layout
// (engine/lib/interactive-layout.js) and the browser renderer's own copy
// of the value logic (src/assets/js/interactive-form.js). No originals or
// backgrounds needed. Run: node --test bi-forms-library/tests/interactive-layout.test.js
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");

const ENGINE = path.join(__dirname, "..", "engine", "lib");
const { loadFormConfig, listFormIds } = require(path.join(ENGINE, "config-loader"));
const { buildInteractiveLayout, valueForField, staffRegions } = require(path.join(ENGINE, "interactive-layout"));
const { highlightRectForField, SCALE } = require(path.join(ENGINE, "svg-compose"));
const { resolveFieldValues } = require(path.join(ENGINE, "field-bindings"));
const { fieldsForAudience } = require(path.join(ENGINE, "field-permissions"));
const browser = require(path.join(__dirname, "..", "..", "src", "assets", "js", "interactive-form.js"));

const FORM_IDS = listFormIds();

// The draw-relevant view of resolveFieldValues(): what each field would
// actually show, accounting for the wrapped-pair rule drawFields() applies.
function expectedDrawn(coordinateMap, bindings, data, audienceFields) {
  const resolved = resolveFieldValues(bindings, data);
  const out = {};
  const wrapped = {};
  for (const pair of resolved.values.__wrappedPairs || []) {
    wrapped[pair.line1] = { wrapped: pair.text, line: 1 };
    wrapped[pair.line2] = { wrapped: pair.text, line: 2 };
  }
  for (const key of Object.keys(audienceFields.charBoxFields)) {
    out[key] = key in resolved.values ? String(resolved.values[key]) : null;
  }
  for (const key of Object.keys(audienceFields.checkboxFields)) out[key] = !!resolved.checkboxMarks[key];
  for (const key of Object.keys(audienceFields.freeTextFields)) {
    if (wrapped[key]) out[key] = `wrapped:${wrapped[key].line}:${wrapped[key].wrapped}`;
    else out[key] = key in resolved.values ? String(resolved.values[key] ?? "") : null;
  }
  return out;
}

function actualDrawn(layout, data, evaluate) {
  const out = {};
  for (const f of layout.fields) {
    const v = evaluate(f, data);
    if (f.kind === "checkbox") out[f.key] = !!(v && v.marked);
    else if (v && v.wrapped !== undefined) out[f.key] = `wrapped:${v.line}:${v.wrapped}`;
    else out[f.key] = v && v.text !== undefined ? String(v.text) : null;
  }
  return out;
}

for (const formId of FORM_IDS) {
  const { coordinateMap, questionnaire, sampleData, presentation } = loadFormConfig(formId);

  test(`${formId}: customer layout rects equal svg-compose highlightRectForField (same canvas mapping as the final preview)`, () => {
    const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "customer", presentation });
    assert.ok(layout.fields.length > 0);
    for (const f of layout.fields) {
      const h = highlightRectForField(coordinateMap, f.key);
      assert.ok(h, `${f.key} has a highlight rect`);
      assert.ok(Math.abs(f.rect.xPt * SCALE - h.xPx) < 1e-6, `${f.key} x`);
      assert.ok(Math.abs(f.rect.yPt * SCALE - h.yPx) < 1e-6, `${f.key} y`);
      assert.ok(Math.abs(f.rect.wPt * SCALE - h.widthPx) < 1e-6, `${f.key} w`);
      assert.ok(Math.abs(f.rect.hPt * SCALE - h.heightPx) < 1e-6, `${f.key} h`);
      assert.ok(f.rect.yPt >= 0 && f.rect.yPt + f.rect.hPt <= layout.canvas.heightPt + 0.2, `${f.key} inside canvas`);
    }
  });

  test(`${formId}: customer layout never contains a staff-only/government field or restricted metadata`, () => {
    const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "customer", presentation });
    const customerVisible = fieldsForAudience(coordinateMap, "customer");
    const allowed = new Set([
      ...Object.keys(customerVisible.charBoxFields),
      ...Object.keys(customerVisible.checkboxFields),
      ...Object.keys(customerVisible.freeTextFields),
    ]);
    for (const f of layout.fields) assert.ok(allowed.has(f.key), `${f.key} must be customer-visible`);
    assert.strictEqual(layout.restricted, undefined);
    assert.strictEqual(layout.staffFieldRequirements, undefined);
    const json = JSON.stringify(layout);
    for (const s of coordinateMap.biOnlySections || []) assert.ok(!json.includes(s.label), "no government section label leaks");
  });

  test(`${formId}: staff layout covers every drawable field on full pages`, () => {
    const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "staff", presentation });
    const staffDrawable = fieldsForAudience(coordinateMap, "staff");
    const expected = Object.keys(staffDrawable.charBoxFields).length + Object.keys(staffDrawable.checkboxFields).length + Object.keys(staffDrawable.freeTextFields).length;
    assert.strictEqual(layout.fields.length, expected);
    assert.strictEqual(layout.canvas.regions.length, staffRegions(coordinateMap, presentation).length);
    for (const r of layout.canvas.regions) assert.strictEqual(r.heightPt, coordinateMap.pageHeightPt);
    assert.ok(layout.restricted);
  });

  if (sampleData) {
    for (const audience of ["customer", "staff"]) {
      test(`${formId}: ${audience} field values (engine and browser copies) reproduce resolveFieldValues on sample-data.json`, () => {
        const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience, presentation });
        const bindings = questionnaire.fieldBindings || {};
        const data = { ...sampleData };
        delete data.note;
        const expected = expectedDrawn(coordinateMap, bindings, data, fieldsForAudience(coordinateMap, audience));
        assert.deepStrictEqual(actualDrawn(layout, data, valueForField), expected);
        assert.deepStrictEqual(actualDrawn(layout, data, browser.valueForField), expected);
      });
    }
  }
}

test("2014-13-002: presentation sections cover every customer field in the intended order", () => {
  const { coordinateMap, questionnaire, presentation } = loadFormConfig("2014-13-002");
  const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "customer", presentation });
  assert.deepStrictEqual(layout.sections.map((s) => s.id), ["names", "birth", "address", "passport"]);
  const covered = layout.sections.flatMap((s) => s.fieldKeys).sort();
  assert.deepStrictEqual(covered, layout.fields.map((f) => f.key).sort());
  assert.deepStrictEqual(layout.supplementaryQuestionIds, []);
  const dob = layout.questions.filter((q) => q.datePart).map((q) => [q.id, q.datePart]);
  assert.deepStrictEqual(dob, [["dobDay", "day"], ["dobMonth", "month"], ["dobYear", "year"]]);
  for (const s of layout.sections) for (const lang of questionnaire.languages) assert.ok(s.labels[lang], `${s.id} ${lang}`);
});

test("2014-13-002: staff layout adds staff sections and protected areas inside the page", () => {
  const { coordinateMap, questionnaire, presentation } = loadFormConfig("2014-13-002");
  const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "staff", presentation });
  assert.deepStrictEqual(layout.sections.map((s) => s.id), ["names", "birth", "address", "passport", "contact", "purpose"]);
  assert.strictEqual(layout.restricted.areas.length, 3);
  for (const a of layout.restricted.areas) assert.ok(a.rect.yPt >= 0 && a.rect.yPt + a.rect.hPt <= coordinateMap.pageHeightPt);
  const owners = Object.fromEntries(layout.fields.map((f) => [f.key, f.owner]));
  assert.strictEqual(owners.lastName, "customer");
  assert.strictEqual(owners.mobile, "staff");
  assert.strictEqual(owners.purposeLine1, "staff");
});

test("staff-entered wrapped-pair lines are drawn (no combined key) -- regression for the blank Purpose line", () => {
  const { questionnaire } = loadFormConfig("2014-13-002");
  const r = resolveFieldValues(questionnaire.fieldBindings, { purposeLine1: "EMPLOYMENT", purposeLine2: "" });
  assert.strictEqual(r.values.__wrappedPairs, undefined);
  assert.strictEqual(r.values.purposeLine1, "EMPLOYMENT");
  const withCombined = resolveFieldValues(questionnaire.fieldBindings, { purpose: "VISA" });
  assert.deepStrictEqual(withCombined.values.__wrappedPairs, [{ text: "VISA", line1: "purposeLine1", line2: "purposeLine2" }]);
});

test("BOC04.QF.001 (two-page form): customer and staff layouts span both pages without overlap", () => {
  const { coordinateMap, questionnaire, presentation } = loadFormConfig("BOC04.QF.001");
  const customer = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "customer", presentation });
  assert.deepStrictEqual([...new Set(customer.fields.map((f) => f.page))].sort(), [0, 1]);
  assert.ok(customer.sections.length >= 4, "auto-derived sections");
  const staff = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "staff", presentation });
  assert.strictEqual(staff.canvas.regions.length, 2);
  assert.strictEqual(staff.canvas.heightPt, 2 * coordinateMap.pageHeightPt + staff.canvas.dividerPt);
  for (const f of staff.fields) {
    const region = staff.canvas.regions[f.page];
    assert.ok(f.rect.yPt >= region.topPt && f.rect.yPt + f.rect.hPt <= region.topPt + region.heightPt + 0.2, `${f.key} on its own page`);
  }
});

test("browser renderer validation helpers", () => {
  assert.deepStrictEqual(browser.validateDate("31", "FEB", "1990"), "invalidDate");
  assert.strictEqual(browser.validateDate("29", "FEB", "2000"), null);
  assert.strictEqual(browser.validateDate("29", "FEB", "1900"), "invalidDate");
  assert.strictEqual(browser.validateDate("15", "", ""), null, "incomplete dates are not yet judged");
  assert.strictEqual(browser.validateDate("15", "JAN", "2999"), "dateInFuture");
  assert.strictEqual(browser.normalizeMonth("11"), "NOV");
  assert.strictEqual(browser.normalizeMonth("june"), "JUN");
  // a strict three-box field (the shared char-fit.js rules)
  const three = { kind: "charBox", nBoxes: 3, colsPt: [0, 13, 26, 39], rect: { wPt: 39, hPt: 12 }, fitPolicy: "strict" };
  assert.strictEqual(browser.overflowCount(three, "ABCDE"), 2);
  assert.strictEqual(browser.overflowCount(three, "ABC"), 0);
});

test("presentation files reference only existing field keys", () => {
  for (const formId of FORM_IDS) {
    const p = path.join(__dirname, "..", "configs", formId, "interactive-presentation.json");
    if (!fs.existsSync(p)) continue;
    const { coordinateMap, questionnaire, presentation } = loadFormConfig(formId);
    assert.doesNotThrow(() => buildInteractiveLayout(coordinateMap, questionnaire, { audience: "staff", presentation }));
  }
});

// ---- form-specific "Write N/A if not applicable" (lib/not-applicable.js) ----
const { applyConfirmedNotApplicable, notApplicableRule } = require(path.join(ENGINE, "not-applicable"));

test("N/A rule: only forms whose instructions say to write N/A declare one, on customer text fields", () => {
  const withRule = FORM_IDS.filter((id) => notApplicableRule(loadFormConfig(id).questionnaire)).sort();
  assert.deepStrictEqual(withRule, ["2014-13-002", "ARD04.QF.003", "CCS-A-CDR-2016"]);
  for (const id of withRule) {
    const { questionnaire, coordinateMap, presentation } = loadFormConfig(id);
    const rule = notApplicableRule(questionnaire);
    assert.match(rule.officialInstruction, /N\/A/);
    const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience: "customer", presentation });
    assert.deepStrictEqual(layout.notApplicable.dataKeys, rule.dataKeys, `${id}: every listed key has a customer field`);
    for (const k of rule.dataKeys) {
      const q = questionnaire.questions.find((x) => x.dataKey === k);
      assert.ok(q && q.type === "text", `${id}.${k} must be a customer text question`);
      assert.ok(!/line\d|Line\d/.test(k), `${id}.${k}: continuation lines are never N/A`);
    }
  }
  assert.deepStrictEqual(notApplicableRule(loadFormConfig("2014-13-002").questionnaire).dataKeys, ["middleName", "otherName1", "otherName2"]);
});

test("N/A rule: a required listed field is satisfied by an explicit confirmation, never by a blank", () => {
  const { relaxRequiredForConfirmedNotApplicable } = require(path.join(ENGINE, "not-applicable"));
  const { questionnaire } = loadFormConfig("ARD04.QF.003");
  const spouse = (q) => q.questions.find((x) => x.dataKey === "spouseName");
  assert.notStrictEqual(spouse(questionnaire).required, false);
  assert.strictEqual(relaxRequiredForConfirmedNotApplicable(questionnaire, { spouseName: "" }), questionnaire); // blank: still required
  const relaxed = relaxRequiredForConfirmedNotApplicable(questionnaire, { spouseName: "", __notApplicableFields: ["spouseName", "lastName"] });
  assert.strictEqual(spouse(relaxed).required, false);
  assert.notStrictEqual(relaxed.questions.find((x) => x.dataKey === "lastName").required, false); // not a listed field
  assert.notStrictEqual(spouse(questionnaire).required, false); // original untouched
  // a real answer wins: nothing relaxed, nothing printed as N/A
  assert.strictEqual(relaxRequiredForConfirmedNotApplicable(questionnaire, { spouseName: "MARIA", __notApplicableFields: ["spouseName"] }), questionnaire);
});

test("N/A rule: confirmed + blank prints N/A; unanswered, answered and unlisted fields are untouched", () => {
  const { questionnaire } = loadFormConfig("2014-13-002");
  const data = {
    lastName: "REYES", middleName: "", otherName1: "MARY", otherName2: undefined, purposeLine2: "",
    __notApplicableFields: ["middleName", "otherName1", "purposeLine2"],
  };
  const out = applyConfirmedNotApplicable(questionnaire, data);
  assert.strictEqual(out.middleName, "N/A"); // confirmed + blank
  assert.strictEqual(out.otherName1, "MARY"); // a real answer always wins
  assert.strictEqual(out.otherName2, undefined); // unanswered stays blank
  assert.strictEqual(out.purposeLine2, ""); // not a listed field (continuation line)
  assert.strictEqual(data.middleName, ""); // input not mutated
  // no explicit N/A instruction on the form -> no rule -> nothing printed
  const { questionnaire: ntsp } = loadFormConfig("CCS-A-NTSP-2016");
  assert.strictEqual(applyConfirmedNotApplicable(ntsp, { middleName: "", __notApplicableFields: ["middleName"] }).middleName, "");
});

test("N/A rule: resolved values reach the drawn field through the normal bindings", () => {
  const { questionnaire } = loadFormConfig("2014-13-002");
  const resolved = resolveFieldValues(questionnaire.fieldBindings, applyConfirmedNotApplicable(questionnaire, { middleName: "", __notApplicableFields: ["middleName"] }));
  assert.strictEqual(resolved.values.middleName, "N/A");
});

// ---- final-approval completeness (lib/completeness.js) ----
const { approvalBlockers, hasBlockers, dropInapplicableAnswers } = require(path.join(ENGINE, "completeness"));
const { staffOwnedFields } = require(path.join(ENGINE, "field-permissions"));

test("completeness: forms saying 'write N/A' need every listed field answered or explicitly confirmed; blanks never pass", () => {
  const { questionnaire, sampleData } = loadFormConfig("2014-13-002");
  const base = {};
  for (const q of questionnaire.questions) if (q.dataKey && sampleData[q.dataKey] !== undefined) base[q.dataKey] = sampleData[q.dataKey];
  const answers = { ...base, middleName: "", otherName1: "", otherName2: "" };
  let b = approvalBlockers(questionnaire, answers);
  assert.deepStrictEqual(b.notApplicablePending, ["Middle Name", "Other Name(s)/Alias(es) 1", "Other Name(s)/Alias(es) 2"]);
  assert.ok(hasBlockers(b));
  b = approvalBlockers(questionnaire, { ...answers, otherName1: "MARY", __notApplicableFields: ["middleName", "otherName2"] });
  assert.ok(!hasBlockers(b), JSON.stringify(b));
  // an open help request blocks until resolved, without double-reporting
  b = approvalBlockers(questionnaire, { ...answers, placeOfBirth: "", __unsureFields: ["placeOfBirth"], __notApplicableFields: ["middleName", "otherName1", "otherName2"] });
  assert.deepStrictEqual(b.openAssistance, ["Place of Birth"]);
  assert.deepStrictEqual(b.missing, []);
  // a form without an N/A instruction keeps blank optional fields blank
  const { questionnaire: ntsp, sampleData: s2 } = loadFormConfig("CCS-A-NTSP-2016");
  const a2 = {};
  for (const q of ntsp.questions) if (q.dataKey && s2[q.dataKey] !== undefined) a2[q.dataKey] = s2[q.dataKey];
  assert.ok(!hasBlockers(approvalBlockers(ntsp, { ...a2, middleName: "", otherName1: "", otherName2: "" })));
});

test("completeness: answers to questions whose controlling yes/no no longer applies never reach documents", () => {
  const { questionnaire } = loadFormConfig("2014-13-006");
  const data = { courtLegalApplies: false, courtName: "STALE COURT", requestingAgencyApplies: true, requestingAgencyName: "EMBASSY" };
  const out = dropInapplicableAnswers(questionnaire, data);
  assert.strictEqual(out.courtName, undefined);
  assert.strictEqual(out.requestingAgencyName, "EMBASSY");
  assert.strictEqual(data.courtName, "STALE COURT"); // stored answers untouched (history)
});

test("government-only: application numbers inside BI's 'DO NOT FILL' box and the IRD04 evaluator line are never FIS-owned or drawn", () => {
  for (const [id, key] of [["BOC04.QF.001", "applicationNumber"], ["BOC04.QF.002", "applicationNumber"], ["CGAF-002-Rev3", "applicationNumber"], ["CGAF-003-Rev 2", "applicationNumber"], ["IRD04.QF.004", "evaluatorNameSignature"]]) {
    const { coordinateMap, questionnaire, presentation } = loadFormConfig(id);
    assert.ok(!staffOwnedFields(coordinateMap).some((f) => f.key === key), `${id}.${key} staff-owned`);
    for (const audience of ["staff", "customer"]) {
      const layout = buildInteractiveLayout(coordinateMap, questionnaire, { audience, presentation });
      assert.ok(!layout.fields.some((f) => f.key === key), `${id}.${key} in ${audience} layout`);
    }
  }
});
