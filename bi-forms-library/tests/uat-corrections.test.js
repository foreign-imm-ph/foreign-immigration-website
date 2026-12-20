// Owner acceptance corrections (Dec 2026): shared engine rules.
// Run: node --test bi-forms-library/tests/uat-corrections.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const ENGINE = path.join(__dirname, "..", "engine", "lib");
const CharFit = require(path.join(ENGINE, "char-fit"));
const dates = require(path.join(ENGINE, "dates"));
const { validateAnswers, cellPath } = require(path.join(ENGINE, "questionnaire-answers"));
const { customerSubmissionErrors, sanitizeCustomerAnswers, approvalBlockers, dropInapplicableAnswers } = require(path.join(ENGINE, "completeness"));
const { loadFormConfig, listFormIds } = require(path.join(ENGINE, "config-loader"));
const { buildInteractiveLayout } = require(path.join(ENGINE, "interactive-layout"));
const { staffOwnedFields } = require(path.join(ENGINE, "field-permissions"));
const { printedNameFor } = require(path.join(ENGINE, "signature-config"));
const renderer = require(path.join(__dirname, "..", "..", "src", "assets", "js", "interactive-form.js"));

const travel = loadFormConfig("2014-13-006").questionnaire;
const person = { lastName: "DOE", firstName: "JANE", dobDay: "01", dobMonth: "JAN", dobYear: "1990", gender: "F", placeOfBirth: "X", citizenship: "Y", passportNumber: "P1", address1: "A", barangay: "B", provinceZip: "C", requestingAgencyApplies: false, courtLegalApplies: false };

test("char-fit: Helvetica widths match pdf-lib exactly", async () => {
  const { PDFDocument, StandardFonts } = require(path.join(__dirname, "..", "engine", "node_modules", "pdf-lib"));
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let c = 32; c <= 126; c++) {
    const ch = String.fromCharCode(c);
    assert.ok(Math.abs(font.widthOfTextAtSize(ch, 100) - CharFit.charWidth(ch) * 100) < 0.05, ch);
  }
});

test("char-fit: one per box when it fits; adaptive pairs at ONE size; strict never shares; nothing silently dropped", () => {
  const cols = Array.from({ length: 21 }, (_, i) => 35.5 + i * 12.96);
  const fits = CharFit.fitGrid("DELA CRUZ", cols, 12.7, "adaptive");
  assert.equal(fits.mode, "single");
  assert.ok(fits.cells.every((c) => c.text.length === 1));
  const long = "SANTIAGO-FERNANDEZ DE LA CRUZ"; // 29 characters, 20 boxes
  const a = CharFit.fitGrid(long, cols, 12.7, "adaptive");
  assert.equal(a.fits, true);
  assert.equal(a.overflow, 0);
  assert.ok(a.sizePt >= CharFit.MIN_GRID_PT);
  assert.ok(a.cells.every((c) => c.text.length <= 2 || /[,.)'’;:]$/.test(c.text)));
  assert.equal(a.cells.map((c) => c.text).join(""), long); // every character placed, in order
  assert.ok(a.cells.every((c) => c.box < 20));
  const s = CharFit.fitGrid("P12345678901234567890X", cols, 12.7, "strict");
  assert.equal(s.overflow, 2);
  assert.equal(s.fits, false);
  const tooLong = CharFit.fitGrid("A".repeat(60), cols, 12.7, "adaptive");
  assert.equal(tooLong.fits, false);
  assert.ok(tooLong.overflow > 0);
});

test("char-fit: caret positions round-trip through the box layout", () => {
  const cols = Array.from({ length: 21 }, (_, i) => i * 13);
  for (const text of ["SANTOS", "SANTIAGO-FERNANDEZ DE LA CRUZ"]) {
    const fit = CharFit.fitGrid(text, cols, 12, "adaptive");
    for (let i = 0; i <= text.length; i++) {
      const x = CharFit.xFromCaret(fit, cols, i, fit.sizePt);
      const back = CharFit.caretFromX(fit, cols, x, text.length);
      assert.ok(Math.abs(back - i) <= 1, `${text} @${i} -> ${back}`);
    }
  }
});

test("char-fit: continuous lines shrink to fit a long e-mail, never cut", () => {
  const r = CharFit.fitLine("maria.concepcion.delossantos-villanueva@example-mail.test", 259.2, 12.7);
  assert.equal(r.fits, true);
  assert.ok(r.sizePt >= CharFit.MIN_LINE_PT && r.sizePt < CharFit.MAX_LINE_PT);
  assert.equal(CharFit.fitLine("x".repeat(200), 100, 12).fits, false);
});

test("char-fit: field policies -- IDs, dates, phones strict; names, places adaptive", () => {
  for (const [k, l] of [["passportNumber", "Passport Number"], ["dobDay", "Date of Birth - DD"], ["mobile", "Mobile"], ["tin", "TIN"], ["acrNumber", "ACR Number"], ["arrivalFlight_1", "Arrival Flight Number"]]) assert.equal(CharFit.defaultPolicy(k, l), "strict", k);
  for (const [k, l] of [["lastName", "Last Name"], ["otherAlias1", "Other Name(s)/Alias(es) 1"], ["placeOfIssuance", "Place of Issuance"], ["profession", "Profession/Occupation"]]) assert.equal(CharFit.defaultPolicy(k, l), "adaptive", k);
});

test("renderer and engine use the same fitting rules (overflow agrees)", () => {
  const f = { kind: "charBox", colsPt: Array.from({ length: 21 }, (_, i) => i * 13), nBoxes: 20, rect: { hPt: 12, wPt: 260 }, fitPolicy: "adaptive", textCase: "upper" };
  for (const t of ["SHORT", "SANTIAGO-FERNANDEZ DE LA CRUZ", "A".repeat(55)]) {
    assert.equal(renderer.overflowCount(f, t), CharFit.fitGrid(t.toUpperCase(), f.colsPt, 12, "adaptive").overflow, t);
  }
});

test("dates: real calendar dates; renderer and server agree", () => {
  assert.equal(dates.validateDate("31", "FEB", "2024"), "invalidDate");
  assert.equal(dates.validateDate("29", "FEB", "2024"), null);
  assert.equal(dates.validateDate("29", "FEB", "2023"), "invalidDate");
  assert.equal(dates.validateDate("", "FEB", "2023"), null); // incomplete, not invalid
  assert.equal(dates.validateDate("01", "JAN", "2099", true, Date.UTC(2026, 11, 18)), "dateInFuture");
  for (const [d, m, y] of [["31", "FEB", "2024"], ["15", "MAR", "1985"], ["5", "XYZ", "2000"], ["00", "JAN", "2000"]]) {
    assert.equal(renderer.validateDate(d, m, y, false) === null, dates.validateDate(d, m, y, false) === null, `${d} ${m} ${y}`);
  }
});

test("Travel Records (owner's case): arrival only must not be 'complete' unless the departure is not applicable", () => {
  const trip = { arrivalDay: "05", arrivalMonth: "MAR", arrivalYear: "2026", arrivalFlight: "PR101" };
  assert.deepEqual(customerSubmissionErrors(travel, { ...person, trips: [trip] }), ["trips[0].departureMonth: required", "trips[0].departureYear: required"]);
  assert.deepEqual(customerSubmissionErrors(travel, { ...person, trips: [{ ...trip, notDeparted: true }] }), []);
});

test("assistance applies only to the field explicitly delegated (per cell), never the whole group", () => {
  const trip = { arrivalMonth: "MAR", arrivalYear: "2024", departureYear: "2024" };
  // the delegated cell is exempt...
  assert.deepEqual(customerSubmissionErrors(travel, { ...person, trips: [trip], __unsureFields: [cellPath("trips", 0, "departureMonth")] }), []);
  // ...another cell's request does not exempt it
  assert.deepEqual(customerSubmissionErrors(travel, { ...person, trips: [trip], __unsureFields: [cellPath("trips", 0, "arrivalFlight")] }), ["trips[0].departureMonth: required"]);
  // classic questionnaire's whole-group request still works
  assert.deepEqual(customerSubmissionErrors(travel, { ...person, trips: [{ arrivalMonth: "MAR", arrivalYear: "2024" }], __unsureFields: ["trips"] }), []);
});

test("staff approval stays blocked until a delegated cell is resolved; labels identify the cell", () => {
  const data = { ...person, trips: [{ arrivalMonth: "MAR", arrivalYear: "2024", notDeparted: true }], __unsureFields: ["trips[0].arrivalFlight"] };
  const b = approvalBlockers(travel, data);
  assert.deepEqual(b.openAssistance, ["Travel entries (up to 3) — entry 1: Arrival Flight Number"]);
  assert.equal(approvalBlockers(travel, { ...data, __unsureFields: [] }).openAssistance.length, 0);
});

test("not-departed rows print blank departure cells (stale values dropped)", () => {
  const out = dropInapplicableAnswers(travel, { trips: [{ arrivalYear: "2024", departureYear: "2025", departureFlight: "X1", notDeparted: true }] });
  assert.equal(out.trips[0].departureYear, "");
  assert.equal(out.trips[0].departureFlight, "");
  assert.equal(out.trips[0].arrivalYear, "2024");
});

test("ownership: customer saves keep only customer answers; server-managed history preserved", () => {
  const boc = loadFormConfig("BOC04.QF.001").questionnaire;
  const out = sanitizeCustomerAnswers(boc, { lastName: "X", biAccreditationNumber: "FORGED", methodOfApplication: "Personal", nameOfAuthorizedRep: "FORGED", __originalSubmission: { fake: 1 }, __unsureFields: ["lastName", "nope", "additionalChildren[0].childName"] }, { __originalSubmission: { real: 1 } });
  assert.deepEqual(Object.keys(out).sort(), ["__originalSubmission", "__unsureFields", "lastName"]);
  assert.deepEqual(out.__originalSubmission, { real: 1 });
  assert.deepEqual(out.__unsureFields, ["lastName", "additionalChildren[0].childName"]);
  // the assisted intake's contact number is the customer's own
  assert.equal(sanitizeCustomerAnswers(boc, { __assistContactNumber: "+63 900 111 2222" }, null).__assistContactNumber, "+63 900 111 2222");
});

test("FIS-controlled fields: staff-owned on the four forms; method of application is ONE staff choice", () => {
  for (const id of ["BOC04.QF.001", "BOC04.QF.002", "CGAF-002-Rev3", "IRD04.QF.004"]) {
    const c = loadFormConfig(id);
    const staff = staffOwnedFields(c.coordinateMap, c.questionnaire);
    const method = staff.find((f) => f.key === "methodOfApplication");
    assert.ok(method && method.coll === "checkboxGroup" && method.options.includes("Authorized Representative"), id);
    assert.ok(staff.some((f) => f.key === "biAccreditationNumber") && staff.some((f) => f.key === "nameOfAuthorizedRep"), id);
    assert.ok(!c.questionnaire.questions.some((q) => ["methodOfApplication", "biAccreditationNumber", "nameOfAuthorizedRep"].includes(q.dataKey)), id);
    const L = buildInteractiveLayout(c.coordinateMap, c.questionnaire, { audience: "customer", presentation: c.presentation });
    const inSteps = new Set(L.sections.flatMap((s) => s.fieldKeys));
    assert.ok(!inSteps.has("biAccreditationNumber") && !inSteps.has("methodPersonal"), id);
  }
});

test("BOC04.QF.001 alias rows: first box at 48.5pt, 41 boxes; spouse rows on their own rows", () => {
  const cm = loadFormConfig("BOC04.QF.001").coordinateMap.charBoxFields;
  for (const k of ["otherAlias1", "otherAlias2", "spouseAlias1", "spouseAlias2"]) {
    assert.equal(cm[k].colsPt[0], 48.5, k);
    assert.equal(cm[k].colsPt.length - 1, 41, k);
  }
  assert.deepEqual([cm.spouseAlias1.yBottomPt, cm.spouseAlias1.yTopPt], [248.5, 260.5]);
  assert.deepEqual([cm.spouseAlias2.yBottomPt, cm.spouseAlias2.yTopPt], [236.0, 247.5]);
  assert.ok(cm.spouseAlias2.yBottomPt > cm.child1Name.yTopPt + 10); // clear of the children heading
});

test("continuous fields: e-mail rectangles are lines (case preserved), grids elsewhere unchanged", () => {
  const L = (id) => { const c = loadFormConfig(id); return buildInteractiveLayout(c.coordinateMap, c.questionnaire, { audience: "customer", presentation: c.presentation }); };
  const boc = L("BOC04.QF.001");
  for (const k of ["emailAddress", "charRefEmail", "petEmail"]) {
    const f = boc.fields.find((x) => x.key === k);
    assert.equal(f.kind, "line", k);
    assert.equal(f.textCase, "preserve", k);
  }
  // CGAF-003-Rev 2's e-mail is a plain rectangle too (checked at 288 dpi in round 3)
  assert.equal(L("CGAF-003-Rev 2").fields.find((x) => x.key === "emailAddress").kind, "line");
  // real grids stay grids
  for (const k of ["lastName", "otherAlias1", "placeOfIssuance"]) assert.equal(boc.fields.find((x) => x.key === k).kind, "charBox", k);
});

test("electronic signatures: every form with an applicant signature line; none on CGAF-003 (BI-only lines); printed names skip N/A", () => {
  for (const id of listFormIds()) {
    const c = loadFormConfig(id);
    const el = c.coordinateMap.signatureBlock && c.coordinateMap.signatureBlock.electronic;
    if (id === "CGAF-003-Rev 2") { assert.equal(el.allowed, false, id); continue; }
    assert.ok(el && el.allowed && el.signatories.some((s) => s.role === "applicant"), id);
  }
  const boc = loadFormConfig("BOC04.QF.001").coordinateMap;
  assert.equal(printedNameFor(boc, "applicant", { firstGivenName: "Eszter", middleName: "N/A", lastName: "Kovacs" }), "ESZTER KOVACS");
});

test("signature areas: measured on the original, never over a customer field, a BI-only section or another line", () => {
  for (const id of listFormIds()) {
    const cm = loadFormConfig(id).coordinateMap;
    const el = cm.signatureBlock.electronic;
    if (!el.allowed) continue;
    const sb = cm.signatureBlock;
    const lines = [];
    for (const s of el.signatories) {
      lines.push([s.line, sb[s.line]]);
      if (s.printedNameLine) lines.push([s.printedNameLine, sb[s.printedNameLine]]);
    }
    if (el.dateLine) lines.push([el.dateLine, sb[el.dateLine]]);
    (el.consentBlanks || []).forEach((b, i) => lines.push([`blank${i}`, b]));
    for (const [k, L] of lines) {
      assert.ok(L, `${id} ${k}`);
      if (k !== el.dateLine) assert.ok(L.clearAbovePt > 0, `${id} ${k} clearAbovePt measured`);
      const page = L.page || 0;
      const top = L.baselinePt + (L.clearAbovePt ? L.clearAbovePt - 1 : 8); // drawing stays 1pt inside the measured space
      for (const coll of ["charBoxFields", "freeTextFields", "checkboxFields"]) {
        for (const [fk, f] of Object.entries(cm[coll] || {})) {
          if ((f.page || 0) !== page || !f.roles) continue;
          let x0, x1, y0, y1;
          if (f.colsPt) { x0 = f.colsPt[0]; x1 = f.colsPt[f.colsPt.length - 1]; y0 = f.yBottomPt; y1 = f.yTopPt; }
          else if (f.xStartPt !== undefined) { x0 = f.xStartPt; x1 = f.xEndPt; y0 = f.baselinePt; y1 = f.baselinePt + 8; }
          else { x0 = f.xLeftPt; x1 = f.xRightPt; y0 = f.yBottomPt; y1 = f.yTopPt; }
          const overlaps = x0 < L.xEndPt - 0.5 && x1 > L.xStartPt + 0.5 && y0 < top && y1 > L.baselinePt + 0.5;
          assert.ok(!overlaps, `${id} ${k} overlaps ${coll}.${fk} (${f.label})`);
        }
      }
    }
  }
});

test("char-fit: an overflowing line is paired UNIFORMLY -- every box two characters, one size, reading order kept", () => {
  const cols = Array.from({ length: 21 }, (_, i) => 35.5 + i * 12.96);
  for (const t of ["SANTIAGO-FERNANDEZ DE LA CRUZ", "MARIA CLARA DE LOS SANTOS-VILLANUEVA Y", "O'BRIEN-MACDONALD, JOHN PATRICK JR."]) {
    const f = CharFit.fitGrid(t, cols, 12.7, "adaptive");
    assert.equal(f.mode, "paired", t);
    assert.equal(f.fits, true, t);
    assert.ok(f.sizePt >= CharFit.MIN_GRID_PT);
    f.cells.forEach((c, i) => {
      assert.equal(c.box, i);
      assert.equal(c.text.length, i === f.cells.length - 1 ? (t.length % 2 || 2) : 2, `${t} box ${i}`);
      assert.equal(c.glyphs.length, c.text.length);
    });
    assert.equal(f.cells.map((c) => c.text).join(""), t); // nothing added, nothing dropped
    // one pitch along the line: glyph centres are evenly spaced
    const cx = f.cells.flatMap((c) => c.glyphs.map((g) => g.cx));
    for (let i = 1; i < cx.length; i++) assert.ok(Math.abs((cx[i] - cx[i - 1]) - 6.48) < 1e-6);
  }
  // a mark sharing its letter's box keeps one-per-box when that alone fits
  const sh = CharFit.fitGrid("DELA CRUZ JR.", Array.from({ length: 13 }, (_, i) => i * 13), 12.7, "adaptive");
  assert.equal(sh.mode, "shared");
  assert.equal(sh.cells[sh.cells.length - 1].text, "R.");
  // strict fields never pair
  assert.equal(CharFit.fitGrid("P1234567890123456789012", cols, 12.7, "strict").mode, "single");
});

test("printed names: larger default, one line when comfortable, two balanced lines when long, flagged when even that fails", () => {
  const area = { widthPt: 164.6, clearAbovePt: 34.5 }; // BOC04.QF.001 applicant line
  const short = CharFit.fitName("ANA LIM", area);
  assert.equal(short.mode, "single");
  assert.ok(short.sizePt >= 10.5, `short name ${short.sizePt}pt`);
  const two = CharFit.fitName("MARIA ISABEL VICTORIA DE LOS SANTOS-VILLANUEVA", area);
  assert.equal(two.mode, "two-line");
  assert.equal(two.lines.join(" "), "MARIA ISABEL VICTORIA DE LOS SANTOS-VILLANUEVA");
  const w = two.lines.map((l) => CharFit.textWidth(l, 1));
  assert.ok(Math.abs(w[0] - w[1]) / Math.max(...w) < 0.35, "balanced");
  const huge = CharFit.fitName("JEAN-BAPTISTE ALEXANDRE MAXIMILIEN DE LA ROCHEFOUCAULD-MONTMORENCY Y BORBON", area);
  assert.equal(huge.fits, false);
  assert.equal(huge.lines.join(" ").replace(/\s/g, ""), "JEAN-BAPTISTE ALEXANDRE MAXIMILIEN DE LA ROCHEFOUCAULD-MONTMORENCY Y BORBON".replace(/\s/g, ""));
});

test("additional children and additional trips are asked off the form and validated like the server", () => {
  const boc = loadFormConfig("BOC04.QF.001").questionnaire;
  const base = {};
  const errs = validateAnswers(boc, { ...base, moreThanTwoChildren: true, additionalChildren: [] }).errors;
  assert.ok(errs.some((e) => /additionalChildren: at least one entry/.test(e)));
  const ok = validateAnswers(boc, { moreThanTwoChildren: false }).errors;
  assert.ok(!ok.some((e) => /additionalChildren/.test(e)));
  const t = validateAnswers(travel, { ...person, trips: [{ arrivalMonth: "MAR", arrivalYear: "2024", notDeparted: true }], additionalTrips: [{ arrivalMonth: "JUN", arrivalYear: "2019", departureMonth: "JUL", departureYear: "2019" }] });
  assert.deepEqual(t.errors, []);
});

test("hit areas: no two customer fields overlap, so a click or tap always selects the field it is on", () => {
  for (const id of listFormIds()) {
    const c = loadFormConfig(id);
    const F = buildInteractiveLayout(c.coordinateMap, c.questionnaire, { audience: "customer", presentation: c.presentation }).fields;
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
      const a = F[i].rect, b = F[j].rect;
      const ox = Math.min(a.xPt + a.wPt, b.xPt + b.wPt) - Math.max(a.xPt, b.xPt);
      const oy = Math.min(a.yPt + a.hPt, b.yPt + b.hPt) - Math.max(a.yPt, b.yPt);
      assert.ok(!(ox > 0.75 && oy > 0.75), `${id}: ${F[i].key} overlaps ${F[j].key}`);
    }
  }
});

test("ADM05: dates split into BI day/month/year on the printed tick grid; an earlier single-field draft is converted, never invented", () => {
  const { upgradeLegacyAnswers } = require(path.join(ENGINE, "completeness"));
  const c = loadFormConfig("ADM05.QF.001");
  const cols = (k) => c.coordinateMap.charBoxFields[k].colsPt;
  assert.equal(cols("dateRequestedDay").length - 1 + cols("dateRequestedMonth").length - 1 + cols("dateRequestedYear").length - 1, 9);
  assert.equal(cols("dobDay")[0], 299.0); // the first printed tick, not the blank space before it
  assert.deepEqual(upgradeLegacyAnswers(c.questionnaire, { dateRequested: "17OCT26" }), { dateRequested: "17OCT26", dateRequestedDay: "17", dateRequestedMonth: "OCT", dateRequestedYear: "2026" });
  assert.deepEqual(upgradeLegacyAnswers(c.questionnaire, { dateRequested: "next week" }), { dateRequested: "next week" });
});
