// Application photograph print output: exact physical sizes, image embedded
// unchanged. Node test (real pdf-lib); synthetic JPEG header, no photo.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { photoPrintPdf, pdfPageSizes } = require(path.join(__dirname, "../engine/lib/photo-print.js"));
const { PHOTO_SPECS, photoRequirementForForm, FORM_PHOTO_REQUIREMENTS } = require(path.join(__dirname, "../engine/lib/photo-specs.js"));

function fakeJpeg(w, h) {
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x01, 0x2c, 0x01, 0x2c, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9]);
}

test("2x2 print sheet is 4 x 6 in; the single photo is exactly 2 x 2 in", async () => {
  const spec = PHOTO_SPECS["2x2"];
  assert.deepStrictEqual(await pdfPageSizes(await photoPrintPdf(fakeJpeg(600, 600), spec, { layout: "sheet", label: "FIS-TEST" })), [{ width: 288, height: 432 }]);
  assert.deepStrictEqual(await pdfPageSizes(await photoPrintPdf(fakeJpeg(600, 600), spec, { layout: "single" })), [{ width: 144, height: 144 }]);
});

test("only the forms whose official text asks for a photograph have a requirement", () => {
  assert.deepStrictEqual(Object.keys(FORM_PHOTO_REQUIREMENTS).sort(), ["CCS-A-NTSP-2016", "CGAF-003-Rev 2", "IRD04.QF.004"]);
  assert.strictEqual(photoRequirementForForm("2014-13-002"), null);
  const ird = photoRequirementForForm("IRD04.QF.004");
  assert.strictEqual(ird.when, "staff_determines");
  assert.match(ird.official, /Computer generated or photocopied picture is not acceptable/);
  for (const id of Object.keys(FORM_PHOTO_REQUIREMENTS)) {
    const r = photoRequirementForForm(id);
    assert.strictEqual(r.attachment, "physical");
    assert.strictEqual(r.digitalPreparation, "owner_confirmed");
    assert.ok(r.checks.includes("whiteBackground") && r.checks.includes("recent3Months"));
  }
});
