// Round 4 (Dec 2026) engine rules: the full accredited business name on
// narrow consent lines (condensed, never truncated, staff hand-print as the
// last resort), the business name from settings, printed names on the
// customer preview, signature clear of the printed name where space allows.
// Run: node --test bi-forms-library/tests/round4.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const ENGINE = path.join(__dirname, "..", "engine", "lib");
const CharFit = require(path.join(ENGINE, "char-fit"));
const { loadFormConfig } = require(path.join(ENGINE, "config-loader"));
const { signatureTextPlan, signatureTextIssues, nameArea } = require(path.join(ENGINE, "signature-config"));

test("IRD04 consent line: FOREIGN IMMIGRATION SERVICES in full, condensed inside its blank, legible minimum respected", () => {
  const cm = loadFormConfig("IRD04.QF.004").coordinateMap;
  const plan = signatureTextPlan(cm, []);
  const org = plan.find((p) => p.id === "consentBlank.1");
  assert.equal(org.text, "FOREIGN IMMIGRATION SERVICES"); // never abbreviated
  assert.equal(org.fit.mode, "condensed");
  assert.equal(org.fit.fits, true);
  assert.ok(org.fit.sizePt >= 4.5 && org.fit.hScale >= 0.75);
  const area = nameArea(org.line, "blank");
  // the complete name, at that size and width, stays inside the blank and the measured clear space
  assert.ok(CharFit.textWidth(org.text, org.fit.sizePt) * org.fit.hScale <= area.widthPt - 2 * area.padPt + 1e-6);
  assert.ok(org.fit.baselineOffsetPt + org.fit.sizePt * 0.72 <= area.clearAbovePt - 1 + 1e-6);
  assert.deepEqual(signatureTextIssues(cm, []), []);
});

test("when even condensed type cannot hold the name legibly it is omitted for staff to hand-print -- never truncated", () => {
  const fit = CharFit.fitName("FOREIGN IMMIGRATION SERVICES", { widthPt: 40, clearAbovePt: 5.5, maxPt: 9, minPt: 5, padPt: 1.5, baselineOffsetPt: 0.8, fallback: "condensed", condensedMinPt: 4.5 });
  assert.equal(fit.omit, true);
  assert.equal(fit.fits, false);
  assert.deepEqual(fit.lines, ["FOREIGN IMMIGRATION SERVICES"]);
  const cm = JSON.parse(JSON.stringify(loadFormConfig("IRD04.QF.004").coordinateMap));
  cm.signatureBlock.electronic.consentBlanks[1].xEndPt = cm.signatureBlock.electronic.consentBlanks[1].xStartPt + 40;
  const issues = signatureTextIssues(cm, []);
  assert.deepEqual(issues.map((i) => [i.id, i.omitted]), [["consentBlank.1", true]]);
});

test("the business name comes from the settings / representative snapshot when given", () => {
  const cm = loadFormConfig("BOC04.QF.001").coordinateMap;
  const org = signatureTextPlan(cm, [], { businessName: "FOREIGN IMMIGRATION SERVICES" }).find((p) => p.line.value === "organisation");
  assert.equal(org.text, "FOREIGN IMMIGRATION SERVICES");
  const other = signatureTextPlan(cm, [], { businessName: "FICTIONAL TEST AGENCY" }).find((p) => p.line.value === "organisation");
  assert.equal(other.text, "FICTIONAL TEST AGENCY");
});

test("customer preview: the applicant's printed name is drawn in the signature area, never a signature image", async () => {
  const { buildComposedSvg } = require(path.join(ENGINE, "svg-compose"));
  const c = loadFormConfig("2014-13-002");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
  const { svg } = await buildComposedSvg(c.coordinateMap, c.questionnaire, {}, png, { signatures: [{ role: "applicant", signerName: "JANE FICTIONAL DOE", imagePngBase64: "SHOULD-NOT-APPEAR" }] });
  assert.match(svg, />JANE FICTIONAL DOE</);
  assert.doesNotMatch(svg, /SHOULD-NOT-APPEAR/);
});

test("signature placement: clear of the printed name where the measured space allows", async () => {
  const { PDFDocument, StandardFonts } = require(path.join(__dirname, "..", "engine", "node_modules", "pdf-lib"));
  const { drawSignatures } = require(path.join(ENGINE, "signatures"));
  const cm = loadFormConfig("2014-13-006").coordinateMap; // 40pt clear above the line
  const doc = await PDFDocument.create();
  doc.addPage([612, 936]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // a small fictional signature PNG (1x1, scaled)
  const img = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
  const calls = [];
  const page = doc.getPages()[0];
  const orig = page.drawImage.bind(page);
  page.drawImage = (p, o) => { calls.push(o); return orig(p, o); };
  await drawSignatures(doc, font, cm, [{ role: "applicant", method: "electronic", signerName: "ANA LIM", imagePngBase64: img, createdAt: "2026-12-20 03:00:00" }], { includeImages: true });
  const line = cm.signatureBlock.signatureLine;
  const name = signatureTextPlan(cm, [{ role: "applicant", signerName: "ANA LIM" }]).find((p) => p.id === "printedName.applicant");
  const nameTop = line.baselinePt + name.fit.baselineOffsetPt + name.fit.sizePt * 0.72;
  assert.equal(calls.length, 1);
  assert.ok(calls[0].y >= nameTop, `signature bottom ${calls[0].y} above the name top ${nameTop}`);
  assert.ok(calls[0].y + calls[0].height <= line.baselinePt + line.clearAbovePt);
});
