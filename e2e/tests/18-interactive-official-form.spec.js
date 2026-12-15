// Journey 18: interactive official application form (prototype, BI form
// 2014-13-002 "Request for BI Clearance Certificate").
//
// Customers and staff enter data directly on the official form, rendered in
// the browser from the existing coordinate map (no server rasterization per
// keystroke). Covers: desktop in-place entry, mobile bottom-sheet entry with
// contextual translation (Chinese), keyboard-accessible guidance, section
// validation, optional fields, invalid dates, overflow without truncation,
// autosave + resume, submit, staff editing on the full page with protected
// areas, approval, the generated PDF, and old-vs-new equivalence.
//
// Confidential-asset policy (same as journeys 9/10/12/13/15): the real
// background PNGs and the original PDF are derived from confidential BI
// originals and are NEVER committed. Point these at local copies to run
// against the actual official form:
//   FIS_BI_BACKGROUNDS_DIR        customer (cropped) backgrounds, <formId>.png
//   FIS_BI_STAFF_BACKGROUNDS_DIR  staff full-page backgrounds (--staff-full-page)
//   FIS_BI_ORIGINALS_DIR          originals, <formId>.pdf (approval / PDFs)
//   FIS_E2E_ARTIFACT_DIR          where screenshots / PDFs / the equivalence
//                                 report are written (outside the repo)
// Without them (CI) the same journeys run on BLANK synthetic backgrounds of
// the correct size -- a test fixture, never presented as the official form
// -- and approval is asserted to refuse cleanly, writing nothing.
const { test, expect, devices } = require("@playwright/test");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const {
  WORKER_BASE,
  ensureTestStaffAdmin,
  uniqueSuffix,
  signInStaff,
  beginGuestOrderAndSignIn,
  createActiveCheckoutServiceDirect,
  d1Json,
} = require("../fixtures/testHelpers");

const WORKER_DIR = path.join(__dirname, "..", "..", "worker");
const FORM_ID = "2014-13-002";
const env = process.env;
const realFile = (dir, name) => (dir && fs.existsSync(path.join(dir, name)) ? path.join(dir, name) : null);
const REAL_BG = realFile(env.FIS_BI_BACKGROUNDS_DIR, `${FORM_ID}.png`);
const REAL_STAFF_BG = realFile(env.FIS_BI_STAFF_BACKGROUNDS_DIR, `${FORM_ID}.png`);
const REAL_ORIGINAL = realFile(env.FIS_BI_ORIGINALS_DIR, `${FORM_ID}.pdf`);
const ARTIFACTS = env.FIS_E2E_ARTIFACT_DIR || null;

// 100% fictional applicant (TESTING_DATA_POLICY.md).
const ANSWERS = {
  lastName: "Reyes",
  firstName: "Maria Clara",
  dobDay: "22",
  dobMonth: "NOV",
  dobYear: "1990",
  gender: "F",
  placeOfBirth: "Madrid Spain",
  citizenship: "Spanish",
  address1: "45 Kamagong Street",
  barangay: "Brgy San Antonio Makati",
  provinceZip: "Metro Manila 1203",
  passportNumber: "PAB998877",
};
const STAFF_VALUES = { landline: "N/A", mobile: "09281234567", purposeLine1: "Employment visa renewal (fictional test data)" };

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

function installBackgrounds() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-j18-"));
  try {
    const customer = REAL_BG || path.join(tmp, "c.png");
    const staff = REAL_STAFF_BG || path.join(tmp, "s.png");
    if (!REAL_BG) fs.writeFileSync(customer, blankPng(1224, 911));
    if (!REAL_STAFF_BG) fs.writeFileSync(staff, blankPng(1224, 1872));
    r2Put(`backgrounds/${FORM_ID}.png`, customer, "image/png");
    r2Put(`staff-backgrounds/${FORM_ID}.png`, staff, "image/png");
    if (REAL_ORIGINAL) r2Put(`originals/${FORM_ID}.pdf`, REAL_ORIGINAL, "application/pdf");
    // Without a real original, make sure a copy left in the persisted local R2
    // by an earlier real-asset run cannot leak into this run's expectations.
    else r2Delete(`originals/${FORM_ID}.pdf`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function shot(page, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}

function submissionFor(orderId) {
  return d1Json(`SELECT bi_form_submission_id AS id FROM checkout_orders WHERE id = '${orderId}'`)[0].id;
}
function submissionRow(id) {
  return d1Json(`SELECT status, preferred_language, customer_answers_json, staff_answers_json FROM bi_form_submissions WHERE id = '${id}'`)[0];
}

async function openInteractive(page, { lang = "en", label }) {
  const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-interactive-${label}-${uniqueSuffix()}`, biFormId: FORM_ID, title: `E2E BI Clearance (${label})` });
  const order = await beginGuestOrderAndSignIn(page, { serviceId, fullName: "E2E Interactive Tester", emailPrefix: `e2e-j18-${label}`, lang });
  await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
  await page.click(".portal-bi-form-choice-self");
  await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.locator(".fif-bg").evaluate((img) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(1000);
  return { ...order, submissionId: submissionFor(order.orderId) };
}

async function charsOf(page, key) {
  return page.locator(`.fif-field[data-field-key="${key}"] .fif-char`).evaluateAll((els) => els.map((e) => e.textContent).join("").trimEnd());
}

async function noHorizontalScroll(page) {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(sw).toBeLessThanOrEqual(iw);
}

async function typeInPlace(page, key, value) {
  const input = page.locator(`[data-fif-input="${key}"]`);
  await input.click();
  await input.fill("");
  await page.keyboard.type(value);
}

test.describe("Journey 18: interactive official application form", () => {
  test.beforeAll(() => {
    ensureTestStaffAdmin();
    installBackgrounds();
  });

  test("desktop: fill the official form in place, guidance by keyboard, validation, autosave + resume, submit", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1366, height: 900 });
    const { submissionId } = await openInteractive(page, { label: "desk" });
    await noHorizontalScroll(page);

    // Controls sit exactly on the layout's rects (coordinate-map geometry).
    const placement = await page.evaluate(() => {
      const paper = document.querySelector("[data-fif-paper]").getBoundingClientRect();
      const box = document.querySelector('.fif-field[data-field-key="passportNumber"]').getBoundingClientRect();
      return { s: paper.width / 612, left: box.left - paper.left, top: box.top - paper.top, width: box.width };
    });
    const layout = await page.evaluate((id) => window.portalFetch(`/api/bi-forms/${id}/interactive-layout`).then((r) => r.json()), submissionId);
    const pass = layout.layout.fields.find((f) => f.key === "passportNumber");
    expect(Math.abs(placement.left - pass.rect.xPt * placement.s)).toBeLessThan(1.5);
    expect(Math.abs(placement.top - pass.rect.yPt * placement.s)).toBeLessThan(1.5);
    expect(Math.abs(placement.width - pass.rect.wPt * placement.s)).toBeLessThan(1.5);

    // Section 1: required check, optional middle name/aliases stay blank.
    await page.click("[data-fif-next]");
    await expect(page.locator("[data-fif-section-alert] .fif-alert")).toBeVisible();
    await expect(page.locator('.fif-field[data-field-key="lastName"]')).toHaveAttribute("data-missing", "true");
    await expect(page.locator('.fif-field[data-field-key="middleName"]')).toHaveAttribute("data-missing", "false");

    await typeInPlace(page, "lastName", ANSWERS.lastName);
    await expect.poll(() => charsOf(page, "lastName")).toBe("REYES");
    await typeInPlace(page, "firstName", ANSWERS.firstName);
    await expect.poll(() => charsOf(page, "firstName")).toBe("MARIA CLARA".replace(" ", ""));

    // Guidance indicator: keyboard focus shows it, Escape dismisses it.
    const tr0 = page.locator('[data-fif-tr="0"]');
    await tr0.focus();
    const bubble = page.locator("[data-fif-bubble]");
    await expect(bubble).toBeVisible();
    await expect(bubble).toContainText("Last Name");
    await page.keyboard.press("Escape");
    await expect(bubble).toHaveCount(0);
    await tr0.hover();
    await expect(bubble).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(bubble).toHaveCount(0);

    await page.click("[data-fif-next]");
    await expect(page.locator("[data-fif-progress]")).toContainText("Section 2 of 4");

    // Section 2: date parts, month list, gender checkbox, invalid date.
    await typeInPlace(page, "dobDay", "31");
    await page.selectOption('[data-fif-input="dobMonth"]', "FEB");
    await typeInPlace(page, "dobYear", "1990");
    await expect(page.locator('[data-fif-error="invalidDate"]').first()).toBeVisible();
    await expect(page.locator('.fif-field[data-field-key="dobDay"]')).toHaveAttribute("data-error", "true");
    await typeInPlace(page, "dobDay", ANSWERS.dobDay);
    await page.selectOption('[data-fif-input="dobMonth"]', ANSWERS.dobMonth);
    await expect(page.locator("[data-fif-error]")).toHaveCount(0);
    await expect.poll(() => charsOf(page, "dobMonth")).toBe("NOV");
    await page.click('[data-fif-input="genderF"]');
    await expect(page.locator('.fif-field[data-field-key="genderF"] .fif-check')).toHaveText("X");
    await expect(page.locator('.fif-field[data-field-key="genderM"] .fif-check')).toHaveCount(0);
    await typeInPlace(page, "placeOfBirth", ANSWERS.placeOfBirth);
    await typeInPlace(page, "citizenship", ANSWERS.citizenship);
    await shot(page, "01-desktop-customer-section2", { fullPage: true });
    await page.click("[data-fif-next]");

    // Section 3: overflow is warned, never truncated.
    const longAddress = "Unit 1203 Tower Two The Residences at Greenbelt Esperanza Street";
    await typeInPlace(page, "address1", longAddress);
    await expect(page.locator('[data-fif-overflow="address1"]')).toBeVisible();
    await expect(page.locator('[data-fif-overflow-msg="q:address1"]')).toContainText("more character");
    await expect(page.locator('[data-fif-input="address1"]')).toHaveValue(longAddress);
    await shot(page, "05-desktop-overflow-warning", { fullPage: true });
    await typeInPlace(page, "address1", ANSWERS.address1);
    await expect(page.locator('[data-fif-overflow="address1"]')).toHaveCount(0);
    await typeInPlace(page, "barangay", ANSWERS.barangay);
    await typeInPlace(page, "provinceZip", ANSWERS.provinceZip);
    await page.click("[data-fif-next]");
    await typeInPlace(page, "passportNumber", ANSWERS.passportNumber);

    // Autosave, then resume after a full reload.
    await expect(page.locator("[data-fif-save]")).toHaveText("All changes saved", { timeout: 10_000 });
    const saved = JSON.parse(submissionRow(submissionId).customer_answers_json);
    expect(saved.passportNumber).toBe(ANSWERS.passportNumber);
    await page.reload();
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => charsOf(page, "passportNumber")).toBe("PAB998877");
    await expect.poll(() => charsOf(page, "lastName")).toBe("REYES");

    // Everything required is filled in, so the resumed draft opens at
    // review, with every section still reachable from the step list.
    await expect(page.locator("[data-fif-submit]")).toBeVisible();
    await expect(page.locator('[data-fif-step="0"]')).toBeEnabled();
    await expect(page.locator(".fif-alert--ok")).toBeVisible();
    await shot(page, "02-desktop-customer-review", { fullPage: true });
    await page.click("[data-fif-submit]");
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 15_000 }).toBe("submitted");
    const final = JSON.parse(submissionRow(submissionId).customer_answers_json);
    const { __unsureFields, ...rest } = final;
    expect(__unsureFields).toEqual([]);
    expect(rest).toEqual(ANSWERS);
  });

  test("mobile (Chinese): bottom-sheet editor, live boxes, contextual translation, persistence of language", async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ ...devices["Pixel 7"] });
    const page = await context.newPage();
    const { submissionId } = await openInteractive(page, { lang: "zh-CN", label: "mob" });
    await expect(page.locator("[data-fif-root]")).toHaveAttribute("lang", "zh-CN");
    await noHorizontalScroll(page);
    await expect(page.locator("[data-fif-input]")).toHaveCount(0); // touch layout: no tiny in-place inputs

    await page.locator('[data-fif-hit="lastName"]').tap();
    const sheet = page.locator("[data-fif-sheet]");
    await expect(sheet).toBeVisible();
    await expect(page.locator("[data-fif-sheet-guide]")).toContainText("姓");
    await expect(page.locator("[data-fif-sheet-guide]")).toContainText("Last Name");
    await expect(page.locator("[data-fif-tag]")).toContainText("姓");
    await page.locator("[data-fif-sheet-input]").fill("Chen");
    await expect.poll(() => charsOf(page, "lastName")).toBe("CHEN");
    await shot(page, "03-mobile-contextual-translation-zh");

    await page.locator("[data-fif-sheet-next]").tap();
    await page.locator("[data-fif-sheet-input]").fill("Wei");
    await page.locator("[data-fif-sheet-close]").tap();
    await expect(sheet).toBeHidden();
    await expect(page.locator("[data-fif-tag]")).toHaveCount(0);
    await noHorizontalScroll(page);
    await shot(page, "04-mobile-customer-zh", { fullPage: true });

    // Section-wide translated guidance toggle.
    await page.locator("[data-fif-showtr]").check();
    await expect(page.locator('[data-fif-entry-tr="q:lastName"]')).toContainText("姓");
    await expect(page.locator('[data-fif-entry-tr="q:lastName"]')).toContainText("不要翻译");

    // Invalid date and overflow inside the sheet.
    await page.locator('[data-fif-hit="dobDay"]').tap();
    await page.locator("[data-fif-sheet-input]").fill("31");
    await page.locator('[data-fif-hit="dobMonth"]').tap();
    await page.locator("[data-fif-sheet-input]").selectOption("FEB");
    await page.locator('[data-fif-hit="dobYear"]').tap();
    await page.locator("[data-fif-sheet-input]").fill("1988");
    await expect(page.locator('[data-fif-sheet-msgs] [data-fif-error="invalidDate"]')).toContainText("此日期不存在");
    await page.locator('[data-fif-hit="address1"]').tap();
    const long = "Unit 1203 Tower Two The Residences at Greenbelt Esperanza Street";
    await page.locator("[data-fif-sheet-input]").fill(long);
    await expect(page.locator('[data-fif-sheet-msgs] [data-fif-overflow-msg]')).toContainText("个字符");
    await expect(page.locator("[data-fif-sheet-input]")).toHaveValue(long);
    await shot(page, "06-mobile-validation-overflow-zh");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // "I'm not sure" is stored as __unsureFields, never as an answer.
    await page.locator('[data-fif-hit="placeOfBirth"]').tap();
    await page.locator("[data-fif-sheet-unsure]").check();
    await page.locator("[data-fif-sheet-close]").tap();
    await expect.poll(() => JSON.parse(submissionRow(submissionId).customer_answers_json || "{}").__unsureFields, { timeout: 10_000 }).toEqual(["placeOfBirth"]);
    const row = submissionRow(submissionId);
    expect(row.preferred_language).toBe("zh-CN");
    const saved = JSON.parse(row.customer_answers_json);
    expect(saved.lastName).toBe("Chen");
    expect(saved.address1).toBe(long);
    expect(saved.placeOfBirth).toBeUndefined();
    await context.close();
  });

  test("classic questionnaire remains available as a reversible fallback", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { submissionId } = await openInteractive(page, { label: "fallback" });
    await page.click("[data-fif-classic]");
    await expect(page.locator(".portal-wizard-step-form")).toBeVisible({ timeout: 10_000 });
    await page.fill('[data-answer-key="lastName"]', "Santos");
    await page.click(".portal-use-interactive");
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => charsOf(page, "lastName")).toBe("SANTOS");
    await expect.poll(() => JSON.parse(submissionRow(submissionId).customer_answers_json || "{}").lastName, { timeout: 10_000 }).toBe("Santos");
  });

  test("staff: same renderer on the full page, corrections + staff fields, protected areas, approve, final PDF", async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const { submissionId } = await openInteractive(page, { label: "staff" });
    // Customer submits with a typo and one field left to FIS.
    const customerAnswers = { ...ANSWERS, lastName: "Reyez", __unsureFields: ["placeOfBirth"] };
    delete customerAnswers.placeOfBirth;
    const submitted = await page.evaluate(async ({ id, answers }) => {
      const a = await window.portalFetch(`/api/bi-forms/${id}/draft`, { method: "PATCH", body: JSON.stringify({ answers, preferredLanguage: "en" }) });
      const b = await window.portalFetch(`/api/bi-forms/${id}/submit`, { method: "POST" });
      return [a.status, b.status];
    }, { id: submissionId, answers: customerAnswers });
    expect(submitted).toEqual([200, 200]);

    await signInStaff(page);
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await page.locator('form[action$="/start-review"] button[type="submit"]').click();
    await page.waitForURL(`**/staff/bi-forms/${submissionId}`);
    await page.click(`a[href="/staff/bi-forms/${submissionId}/interactive"]`);
    await expect(page.locator(".fif--staff")).toBeVisible();
    await expect.poll(() => page.locator(".fif-bg").evaluate((img) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(1000);

    // Customer data shows identically in staff mode; staff + restricted visible.
    await expect.poll(() => charsOf(page, "lastName")).toBe("REYEZ");
    await expect.poll(() => charsOf(page, "passportNumber")).toBe("PAB998877");
    await expect(page.locator("[data-fif-protected]")).toHaveCount(3);
    await expect(page.locator("[data-fif-government]")).toContainText("Claim Stub");
    await expect(page.locator('.fif-field[data-field-key="placeOfBirth"]')).toHaveAttribute("data-review", "true");
    await expect(page.locator('.fif-field[data-field-key="mobile"]')).toHaveAttribute("data-owner", "staff");

    await page.fill('[data-fif-staff-input="lastName"]', "Reyes");
    await page.fill('[data-fif-staff-input="placeOfBirth"]', "Madrid Spain");
    for (const [k, v] of Object.entries(STAFF_VALUES)) await page.fill(`[data-fif-staff-input="${k}"]`, v);
    await expect.poll(() => charsOf(page, "lastName")).toBe("REYES");
    await expect.poll(() => charsOf(page, "mobile")).toBe("09281234567");
    await expect(page.locator("[data-fif-approve]")).toBeDisabled();
    await shot(page, "07-staff-editing-mode", { fullPage: true });

    await page.click("[data-fif-staff-save]");
    await expect(page.locator('[data-fif-dirty="0"]')).toBeVisible({ timeout: 15_000 });
    const row = submissionRow(submissionId);
    const cust = JSON.parse(row.customer_answers_json);
    expect(cust.lastName).toBe("Reyes");
    expect(cust.placeOfBirth).toBe("Madrid Spain");
    expect(cust.__unsureFields).toEqual([]);
    expect(JSON.parse(row.staff_answers_json)).toEqual(STAFF_VALUES);
    const audit = d1Json(`SELECT metadata FROM audit_log WHERE target_id = '${submissionId}' AND action = 'completed_or_corrected_bi_form_customer_answers'`);
    expect(JSON.parse(audit[0].metadata).fields.sort()).toEqual(["lastName", "placeOfBirth"]);

    await expect(page.locator("[data-fif-approve]")).toBeEnabled();
    await page.click("[data-fif-approve]");
    if (!REAL_ORIGINAL) {
      await expect(page.locator("body")).toContainText(/Original BI template .* was not found/);
      expect(d1Json(`SELECT COUNT(*) AS n FROM documents WHERE bi_form_submission_id = '${submissionId}'`)[0].n).toBe(0);
      test.info().annotations.push({ type: "skip-reason", description: "No original PDF available: approval refused cleanly with nothing written; PDF generation not exercised." });
      return;
    }
    await page.waitForURL(`**/staff/bi-forms/${submissionId}`);
    expect(submissionRow(submissionId).status).toBe("approved");
    const docs = d1Json(`SELECT id, kind FROM documents WHERE bi_form_submission_id = '${submissionId}' ORDER BY kind`);
    expect(docs.map((d) => d.kind)).toEqual(["customer_preview", "staff_pdf"]);
    const pdf = await (await page.request.get(`${WORKER_BASE}/staff/bi-forms/${submissionId}/documents/${docs.find((d) => d.kind === "staff_pdf").id}/download`)).body();
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    if (ARTIFACTS) {
      const out = path.join(ARTIFACTS, "08-final-staff-pdf.pdf");
      fs.writeFileSync(out, pdf);
      execFileSync("pdftoppm", ["-png", "-r", "110", "-singlefile", out, path.join(ARTIFACTS, "08-final-staff-pdf")]);
      const text = execFileSync("pdftotext", ["-layout", out, "-"], { encoding: "utf8" });
      expect(text).toMatch(/R\s*E\s*Y\s*E\s*S/);
      expect(text).toContain("Employment visa renewal (fictional test data)");
      expect(text).toMatch(/M\s*A\s*D\s*R\s*I\s*D/);
    }
  });

  // Equivalence (brief §"old vs new path"): identical fictional answers
  // entered once through the classic questionnaire and once in place on
  // the interactive form must give the same stored answers, the same
  // resolved field values and -- when the real original is available --
  // the same staff PDF and customer copy (text and pixels).
  test("equivalence: classic questionnaire and interactive form produce identical answers, field values and documents", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1366, height: 900 });

    // Path A: classic questionnaire (the retained fallback).
    const classic = await openInteractive(page, { label: "eq-classic" });
    await page.click("[data-fif-classic]");
    for (let guard = 0; guard < 12; guard++) {
      const submitBtn = page.locator(".portal-bi-form-submit");
      if (await submitBtn.count()) { await submitBtn.click(); break; }
      await expect(page.locator(".portal-wizard-continue, .portal-bi-form-submit").first()).toBeVisible({ timeout: 10_000 });
      if (await page.locator(".portal-bi-form-submit").count()) continue;
      const fields = page.locator(".portal-wizard-step-form [data-answer-key]:visible");
      const n = await fields.count();
      for (let i = 0; i < n; i++) {
        const f = fields.nth(i);
        const key = await f.getAttribute("data-answer-key");
        if (!(key in ANSWERS)) continue;
        const tag = await f.evaluate((el) => el.tagName.toLowerCase());
        const type = await f.getAttribute("type");
        if (type === "radio") { if ((await f.getAttribute("value")) === ANSWERS[key]) await f.check(); }
        else if (tag === "select") await f.selectOption(ANSWERS[key]);
        else await f.fill(ANSWERS[key]);
      }
      await page.click(".portal-wizard-continue");
    }
    await expect.poll(() => submissionRow(classic.submissionId).status, { timeout: 15_000 }).toBe("submitted");

    // Path B: the interactive official form, typed in place.
    const interactive = await openInteractive(page, { label: "eq-interactive" });
    const sections = [
      ["lastName", "firstName"],
      ["dobDay", "dobMonth", "dobYear", "gender", "placeOfBirth", "citizenship"],
      ["address1", "barangay", "provinceZip"],
      ["passportNumber"],
    ];
    for (const keys of sections) {
      for (const key of keys) {
        if (key === "dobMonth") await page.selectOption('[data-fif-input="dobMonth"]', ANSWERS.dobMonth);
        else if (key === "gender") await page.click(`[data-fif-input="gender${ANSWERS.gender}"]`);
        else await typeInPlace(page, key, ANSWERS[key]);
      }
      await page.click("[data-fif-next]");
    }
    await page.click("[data-fif-submit]");
    await expect.poll(() => submissionRow(interactive.submissionId).status, { timeout: 15_000 }).toBe("submitted");

    // 1. Normalised stored answers.
    const norm = (json) => {
      const o = JSON.parse(json || "{}");
      if (Array.isArray(o.__unsureFields) && !o.__unsureFields.length) delete o.__unsureFields;
      for (const k of Object.keys(o)) if (o[k] === "" || o[k] == null) delete o[k];
      return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
    };
    const answersA = norm(submissionRow(classic.submissionId).customer_answers_json);
    const answersB = norm(submissionRow(interactive.submissionId).customer_answers_json);
    expect(answersA).toEqual(answersB);
    expect(answersB).toEqual(norm(JSON.stringify(ANSWERS)));

    // 2. Field level: what the engine would draw in every field.
    const ENGINE = path.join(__dirname, "..", "..", "bi-forms-library", "engine", "lib");
    const { loadFormConfig } = require(path.join(ENGINE, "config-loader"));
    const { resolveFieldValues } = require(path.join(ENGINE, "field-bindings"));
    const { questionnaire } = loadFormConfig(FORM_ID);
    const fieldsA = resolveFieldValues(questionnaire.fieldBindings, { ...answersA, ...STAFF_VALUES });
    const fieldsB = resolveFieldValues(questionnaire.fieldBindings, { ...answersB, ...STAFF_VALUES });
    expect(fieldsA).toEqual(fieldsB);
    const report = {
      formId: FORM_ID,
      storedAnswersIdentical: true,
      storedAnswerKeys: Object.keys(answersA).length,
      resolvedFieldValuesIdentical: true,
      resolvedFieldCount: Object.keys(fieldsA.values || fieldsA).length,
      documents: null,
    };

    // 3. Documents: approve both with the same staff values.
    await signInStaff(page);
    for (const id of [classic.submissionId, interactive.submissionId]) {
      await page.goto(`${WORKER_BASE}/staff/bi-forms/${id}`);
      const statuses = await page.evaluate(async ({ id, staff }) => {
        const post = (p, body) => fetch(`/staff/bi-forms/${id}/${p}`, { method: "POST", body: new URLSearchParams(body), redirect: "manual" }).then((r) => r.status);
        return [await post("start-review", {}), await post("staff-fields", staff)];
      }, { id, staff: STAFF_VALUES });
      expect(statuses.every((s) => s === 0 || s === 200 || s === 303 || s === 302)).toBe(true);
      expect(JSON.parse(submissionRow(id).staff_answers_json)).toEqual(STAFF_VALUES);
    }
    if (!REAL_ORIGINAL) {
      test.info().annotations.push({ type: "skip-reason", description: "No original PDF available: answers and resolved field values compared; document comparison needs FIS_BI_ORIGINALS_DIR." });
      if (ARTIFACTS) fs.writeFileSync(path.join(ARTIFACTS, "equivalence-report.json"), JSON.stringify(report, null, 2));
      return;
    }
    const docsFor = async (id) => {
      await page.goto(`${WORKER_BASE}/staff/bi-forms/${id}`);
      await page.locator('form[action$="/approve"] button[type="submit"]').click();
      await page.waitForURL(`**/staff/bi-forms/${id}`);
      expect(submissionRow(id).status).toBe("approved");
      const out = {};
      for (const d of d1Json(`SELECT id, kind FROM documents WHERE bi_form_submission_id = '${id}'`)) {
        out[d.kind] = await (await page.request.get(`${WORKER_BASE}/staff/bi-forms/${id}/documents/${d.id}/download`)).body();
      }
      return out;
    };
    const docsA = await docsFor(classic.submissionId);
    const docsB = await docsFor(interactive.submissionId);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fis-j18-eq-"));
    try {
      report.documents = {};
      for (const kind of ["staff_pdf", "customer_preview"]) {
        const fa = path.join(tmp, `a-${kind}.pdf`);
        const fb = path.join(tmp, `b-${kind}.pdf`);
        fs.writeFileSync(fa, docsA[kind]);
        fs.writeFileSync(fb, docsB[kind]);
        const text = (f) => execFileSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" });
        const pages = (f) => Number(/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f], { encoding: "utf8" }))[1]);
        const raster = (f) => { execFileSync("pdftoppm", ["-r", "100", "-gray", f, f]); return fs.readdirSync(tmp).filter((n) => n.startsWith(path.basename(f)) && n.endsWith(".pgm")).sort().map((n) => fs.readFileSync(path.join(tmp, n))); };
        const ra = raster(fa);
        const rb = raster(fb);
        let differing = 0;
        let total = 0;
        ra.forEach((buf, i) => { total += buf.length; for (let j = 0; j < buf.length; j++) if (buf[j] !== rb[i][j]) differing++; });
        const entry = {
          bytesIdentical: docsA[kind].equals(docsB[kind]),
          pagesA: pages(fa), pagesB: pages(fb),
          textIdentical: text(fa) === text(fb),
          rasterPagesA: ra.length, rasterPagesB: rb.length,
          rasterSizesIdentical: ra.length === rb.length && ra.every((b, i) => b.length === rb[i].length),
          differingPixels: differing, totalPixelBytes: total,
        };
        report.documents[kind] = entry;
        expect(entry.pagesA).toBe(entry.pagesB);
        expect(entry.textIdentical).toBe(true);
        expect(entry.rasterSizesIdentical).toBe(true);
        expect(entry.differingPixels).toBe(0);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    if (ARTIFACTS) fs.writeFileSync(path.join(ARTIFACTS, "equivalence-report.json"), JSON.stringify(report, null, 2));
  });
});
