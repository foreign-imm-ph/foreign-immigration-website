// Shared helpers for the interactive official-form journeys (19).
//
// Confidential-asset policy: real backgrounds / originals are derived from
// confidential BI originals and are NEVER committed. Point these at local
// copies to run against the actual official forms:
//   FIS_BI_BACKGROUNDS_DIR        customer (cropped) backgrounds, <formId>.png
//   FIS_BI_STAFF_BACKGROUNDS_DIR  staff full-page backgrounds (--staff-full-page)
//   FIS_BI_ORIGINALS_DIR          originals, <formId>.pdf (approval / PDFs)
// Without them (CI) BLANK synthetic backgrounds of the exact canvas size are
// used -- a test fixture, never presented as the official form -- and
// approval is asserted to refuse cleanly.
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { expect } = require("@playwright/test");
const { beginGuestOrderAndSignIn, createActiveCheckoutServiceDirect, uniqueSuffix, d1Json } = require("./testHelpers");

const REPO = path.join(__dirname, "..", "..");
const WORKER_DIR = path.join(REPO, "worker");
const ENGINE = path.join(REPO, "bi-forms-library", "engine", "lib");
const env = process.env;
const realFile = (dir, name) => (dir && fs.existsSync(path.join(dir, name)) ? path.join(dir, name) : null);

function r2Put(key, file, type) {
  execFileSync("npx", ["wrangler", "r2", "object", "put", `fis-bi-forms-library/${key}`, "--local", "--file", file, "--content-type", type], { cwd: WORKER_DIR, encoding: "utf8", stdio: "pipe" });
}
function r2Delete(key) {
  try {
    execFileSync("npx", ["wrangler", "r2", "object", "delete", `fis-bi-forms-library/${key}`, "--local"], { cwd: WORKER_DIR, encoding: "utf8", stdio: "pipe" });
  } catch { /* absent already */ }
}

// Minimal valid white RGB PNG of the given size (synthetic stand-in only).
function blankPng(width, height) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3, 0xff); row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// Engine-side view of a form (Node): config, sample data, both layouts.
function formModel(formId) {
  const { loadFormConfig } = require(path.join(ENGINE, "config-loader"));
  const { buildInteractiveLayout } = require(path.join(ENGINE, "interactive-layout"));
  const cfg = loadFormConfig(formId);
  const layout = (audience) => buildInteractiveLayout(cfg.coordinateMap, cfg.questionnaire, { audience, presentation: cfg.presentation });
  return { ...cfg, sample: cfg.sampleData || {}, customer: layout("customer"), staff: layout("staff") };
}

function hasRealOriginal(formId) {
  return !!realFile(env.FIS_BI_ORIGINALS_DIR, `${formId}.pdf`);
}

function installFormAssets(formId) {
  const model = formModel(formId);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fis-j19-"));
  try {
    const customer = realFile(env.FIS_BI_BACKGROUNDS_DIR, `${formId}.png`) || path.join(tmp, "c.png");
    const staff = realFile(env.FIS_BI_STAFF_BACKGROUNDS_DIR, `${formId}.png`) || path.join(tmp, "s.png");
    const size = (l) => [Math.round(l.canvas.widthPt * 2), Math.round(l.canvas.heightPt * 2)];
    if (!fs.existsSync(customer)) fs.writeFileSync(customer, blankPng(...size(model.customer)));
    if (!fs.existsSync(staff)) fs.writeFileSync(staff, blankPng(...size(model.staff)));
    r2Put(`backgrounds/${formId}.png`, customer, "image/png");
    r2Put(`staff-backgrounds/${formId}.png`, staff, "image/png");
    const original = realFile(env.FIS_BI_ORIGINALS_DIR, `${formId}.pdf`);
    if (original) r2Put(`originals/${formId}.pdf`, original, "application/pdf");
    else r2Delete(`originals/${formId}.pdf`); // never let a copy from an earlier real-asset run leak in
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return model;
}

function submissionFor(orderId) {
  return d1Json(`SELECT bi_form_submission_id AS id FROM checkout_orders WHERE id = '${orderId}'`)[0].id;
}
function submissionRow(id) {
  return d1Json(`SELECT status, bi_form_id, preferred_language, customer_answers_json, staff_answers_json FROM bi_form_submissions WHERE id = '${id}'`)[0];
}

async function openInteractive(page, { formId, lang = "en", label }) {
  const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-j19-${label}-${uniqueSuffix()}`, biFormId: formId, title: `E2E ${formId} (${label})` });
  const order = await beginGuestOrderAndSignIn(page, { serviceId, fullName: "E2E Interactive Tester", emailPrefix: `e2e-j19-${label}`, lang });
  await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
  await page.click(".portal-bi-form-choice-self");
  await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.locator(".fif-bg").evaluate((img) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(1000);
  return { ...order, submissionId: submissionFor(order.orderId) };
}

async function charsOf(page, key) {
  return page.locator(`.fif-field[data-field-key="${key}"] .fif-char`).evaluateAll((els) => els.map((e) => e.textContent).join("").trimEnd());
}

// The two Dec 2026 submission prerequisites, completed through the real
// UI with fictional data: the passport information page via its dedicated
// upload control (a tiny fictional JPEG), then the certification --
// consent, printed name, a drawn signature, "Sign".
const FICTIONAL_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(120, 7)]);
async function completeSubmissionPrerequisitesUi(page, { signerName = "FICTIONAL TESTER", inPerson = false } = {}) {
  const pp = page.locator(".portal-bi-form-passport-upload");
  // (already uploaded -> not replaced: a replacement re-renders the review)
  if (await pp.count() && !(await page.locator('.portal-passport[data-passport="ok"]').count())) {
    await pp.setInputFiles({ name: "fictional-passport.jpg", mimeType: "image/jpeg", buffer: FICTIONAL_JPEG });
    await expect(page.locator('.portal-passport[data-passport="ok"]')).toBeVisible({ timeout: 15_000 });
  }
  // a form without an applicant signature line (CGAF-003-Rev 2) has no
  // certification panel: nothing to sign
  await page.locator("[data-fif-cert-host]").first().waitFor({ state: "attached", timeout: 15_000 }).catch(() => {});
  if (!(await page.locator("[data-fif-cert]").count())) return;
  const consent = page.locator('[data-fif-consent="applicant"]');
  await consent.waitFor({ timeout: 15_000 });
  await consent.check();
  const name = page.locator('[data-fif-signer-name="applicant"]');
  if (!(await name.inputValue())) await name.fill(signerName);
  if (inPerson) {
    await page.click("[data-fif-sign-in-person]");
    await expect(page.locator('[data-fif-signatory="applicant"] [data-fif-signed="in_person"]')).toBeVisible({ timeout: 15_000 });
    return;
  }
  const pad = page.locator('[data-fif-signatory="applicant"] [data-fif-pad]');
  await pad.scrollIntoViewIfNeeded();
  const b = await pad.boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) await page.mouse.move(b.x + 20 + i * 16, b.y + b.height / 2 + (i % 2 ? -20 : 20));
  await page.mouse.up();
  await page.click('[data-fif-sign="applicant"]');
  await expect(page.locator('[data-fif-signatory="applicant"] [data-fif-signed]')).toBeVisible({ timeout: 15_000 });
}

// The same prerequisites through the API (for tests that submit by API):
// a fictional passport JPEG and a canvas-drawn fictional signature.
async function completeSubmissionPrerequisitesApi(page, submissionId, signerName) {
  // the applicant signs in the name the form gives (identity binding)
  if (!signerName) {
    const row = submissionRow(submissionId);
    const { printedNameFor } = require(path.join(ENGINE, "signature-config"));
    const { loadFormConfig } = require(path.join(ENGINE, "config-loader"));
    signerName = printedNameFor(loadFormConfig(row.bi_form_id).coordinateMap, "applicant", row.customer_answers_json ? JSON.parse(row.customer_answers_json) : {}) || "FICTIONAL TESTER";
  }
  return page.evaluate(async ({ id, name }) => {
    const jpeg = new Uint8Array(124); jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
    const up = await fetch(window.PORTAL_API_BASE + `/api/bi-forms/${id}/documents?documentType=passport_bio`, { method: "POST", credentials: "include", headers: { "X-Filename": "fictional-passport.jpg" }, body: jpeg });
    const c = document.createElement("canvas"); c.width = 240; c.height = 80;
    const g = c.getContext("2d"); g.lineWidth = 3; g.beginPath(); g.moveTo(10, 40);
    for (let i = 1; i < 12; i++) g.lineTo(10 + i * 18, i % 2 ? 15 : 65);
    g.stroke();
    const sig = await window.portalFetch(`/api/bi-forms/${id}/signatures`, { method: "POST", body: JSON.stringify({ role: "applicant", method: "electronic", consent: true, signerName: name, imagePng: c.toDataURL("image/png") }) });
    return [up.status, sig.status];
  }, { id: submissionId, name: signerName });
}

module.exports = { formModel, hasRealOriginal, installFormAssets, openInteractive, submissionRow, charsOf, realFile, completeSubmissionPrerequisitesUi, completeSubmissionPrerequisitesApi };
