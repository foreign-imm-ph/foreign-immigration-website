// Journey 19: the interactive official form on every configured BI form
// (the 13 rolled out after the 2014-13-002 prototype, which journey 18
// covers in depth).
//
// For each form, through the real UI and with the form's own 100%
// fictional sample-data.json:
//   customer  fills every field it has a value for directly on the official
//             form (in-place inputs, month lists, checkboxes, repeatable
//             rows), answers the supplementary step, uses "Not applicable"
//             where the form's instructions say to write N/A, and submits;
//             the stored answers must equal the sample values.
//   staff     opens the same form on the full page, completes the staff
//             fields on the form, saves through the audited routes and
//             approves; with the real original the generated staff PDF and
//             customer copy are checked.
//   mobile    the section crop, bottom sheet and no sideways page scroll.
//
// Real assets: see e2e/fixtures/interactiveForms.js (never committed).
// FIS_J19_FORMS=<id,id> restricts the run; FIS_E2E_ARTIFACT_DIR collects
// screenshots/PDF renders outside the repo.
const { test, expect, devices } = require("@playwright/test");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ensureTestStaffAdmin, signInStaff, d1Json, tickApprovalConfirmations } = require("../fixtures/testHelpers");
const { installFormAssets, hasRealOriginal, openInteractive, submissionRow, completeSubmissionPrerequisitesUi } = require("../fixtures/interactiveForms");

const WORKER_BASE = "http://127.0.0.1:8787";
const ALL = ["2014-01-011", "2014-08-015", "2014-13-006", "2021-03-001", "ADM05.QF.001", "ARD04.QF.003", "BOC04.QF.001", "BOC04.QF.002", "CCS-A-CDR-2016", "CCS-A-NTSP-2016", "CGAF-002-Rev3", "CGAF-003-Rev 2", "IRD04.QF.004"];
const FORMS = process.env.FIS_J19_FORMS ? process.env.FIS_J19_FORMS.split(",").map((s) => s.trim()) : ALL;
const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "forms") : null;
const slug = (id) => id.replace(/[^A-Za-z0-9]+/g, "-");

async function shot(page, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const month = (v) => { const u = String(v || "").toUpperCase(); return MONTHS.find((m) => u.startsWith(m)) || ""; };
const blank = (v) => v === undefined || v === null || String(v).trim() === "";

// The value the sample data gives one on-form customer field.
function sampleFor(model, f) {
  const s = model.sample, src = f.source;
  if (src.type === "repeatItem") {
    const items = Array.isArray(s[src.dataKey]) ? s[src.dataKey] : [];
    return items[src.index] ? items[src.index][src.subKey] : s[f.key];
  }
  if (src.type === "checkboxOption") return s[src.dataKey] === src.value;
  return s[src.dataKey] !== undefined ? s[src.dataKey] : s[f.key];
}

for (const formId of FORMS) {
  test.describe(`Journey 19: ${formId}`, () => {
    let model;
    test.beforeAll(() => {
      ensureTestStaffAdmin();
      model = installFormAssets(formId);
    });

    test(`${formId}: customer fills the official form in place and submits; staff completes, saves and approves`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.setViewportSize({ width: 1366, height: 900 });
      const { submissionId } = await openInteractive(page, { formId, label: slug(formId).toLowerCase() });
      await expect(page.locator("[data-fif-guide], .fif-entries")).toHaveCount(0); // no question list
      const layout = (await page.evaluate((id) => window.portalFetch(`/api/bi-forms/${id}/interactive-layout`).then((r) => r.json()), submissionId)).layout;
      // FIS-owned fields may be drawn (as completed by FIS) but are never in a customer step
      const inSteps = new Set(layout.sections.flatMap((x) => x.fieldKeys));
      expect(layout.fields.filter((f) => f.owner !== "customer").every((f) => !inSteps.has(f.key))).toBe(true);
      const naKeys = (layout.notApplicable && layout.notApplicable.dataKeys) || [];
      const questions = Object.fromEntries(layout.questions.map((q) => [q.id, q]));
      const fieldsByKey = Object.fromEntries(layout.fields.map((f) => [f.key, f]));
      const usedNA = [];
      const placeholders = [];

      const fillField = async (f, value) => {
        const q = questions[f.questionId] || {};
        const input = page.locator(`[data-fif-input="${f.key}"]`);
        if (!(await input.count())) return;
        if (await input.isDisabled()) return; // not applicable (controlling answer is "no")
        if (f.kind === "checkbox") { if (value === true) await input.evaluate((el) => el.click()); return; }
        if (blank(value)) return;
        const tag = await input.evaluate((el) => el.tagName);
        if (tag === "SELECT") { await input.selectOption(q.datePart === "month" || /- MMM$/.test((q.labels || {}).en || "") ? month(value) : String(value)); return; }
        if (String(value).trim().toUpperCase() === "N/A" && naKeys.includes(f.source.dataKey)) {
          // the form says "write N/A": the customer chooses it, never types it
          await input.focus();
          await page.locator(`[data-fif-na="${f.source.dataKey}"]`).evaluate((el) => el.click());
          usedNA.push(f.source.dataKey);
          return;
        }
        await input.fill(String(value));
      };
      const placeholderFor = (f) => {
        const q = questions[f.questionId] || {};
        const part = q.datePart || (f.source.subKey && /Day$/.test(f.source.subKey) ? "day" : f.source.subKey && /Month$/.test(f.source.subKey) ? "month" : f.source.subKey && /Year$/.test(f.source.subKey) ? "year" : null);
        return part === "day" ? "01" : part === "month" ? "JAN" : part === "year" ? "2000" : "TEST";
      };

      // Steps in the order the form presents them: the supplementary step
      // comes first when its yes/no answers govern fields on the form.
      const fillSupplementary = async () => {
        for (const id of layout.supplementaryQuestionIds) {
          const q = questions[id];
          const ctrl = page.locator(`#fif-supp-${id}`);
          if (!(await ctrl.count())) continue; // gated and not applicable
          const v = model.sample[q.dataKey];
          if (q.type === "yesno") { if (typeof v === "boolean") await page.locator(`#fif-supp-${id}`).selectOption(v ? "true" : "false"); }
          else if (q.type === "select") { if (!blank(v)) await ctrl.selectOption(String(v)); }
          else if (!blank(v)) await ctrl.fill(String(v));
        }
        await page.locator("[data-fif-next]").click();
      };
      const stepCount = await page.locator("[data-fif-step]").count();
      let si = 0;
      for (let step = 0; step < stepCount - 1; step++) {
        if (await page.locator(".fif-supp").count()) { await fillSupplementary(); continue; }
        await expect(page.locator("[data-fif-progress]")).toContainText(`${si + 1} of ${layout.sections.length}`);
        for (const key of layout.sections[si].fieldKeys) {
          const f = fieldsByKey[key];
          if (f) await fillField(f, sampleFor(model, f));
        }
        await page.keyboard.press("Escape");
        await page.locator("[data-fif-next]").click();
        if (await page.locator("[data-fif-section-alert] .fif-alert").count()) {
          // sample data incomplete for a required field: fill a placeholder, say so
          const missing = await page.locator('.fif-field[data-missing="true"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-field-key")));
          for (const k of missing) { await fillField(fieldsByKey[k], placeholderFor(fieldsByKey[k])); placeholders.push(k); }
          await page.keyboard.press("Escape");
          await page.locator("[data-fif-next]").click();
        }
        await expect(page.locator("[data-fif-section-alert] .fif-alert")).toHaveCount(0);
        si++;
      }
      if (placeholders.length) test.info().annotations.push({ type: "sample-gap", description: `placeholder values for: ${placeholders.join(", ")}` });

      // Review: the whole form, then submit.
      await expect(page.locator("[data-fif-submit]")).toBeVisible();
      await completeSubmissionPrerequisitesUi(page);
      await expect(page.locator(".fif-alert--ok")).toBeVisible();
      await shot(page, `${slug(formId)}-1-customer-review`, { fullPage: true });
      await page.locator("[data-fif-submit]").click();
      await expect.poll(() => submissionRow(submissionId).status, { timeout: 20_000 }).toBe("submitted");

      // Stored answers equal what was entered (same shapes as the classic questionnaire).
      const stored = JSON.parse(submissionRow(submissionId).customer_answers_json);
      const mismatches = [];
      for (const f of layout.fields) {
        const v = sampleFor(model, f);
        const q = questions[f.questionId];
        if (!q || f.source.type === "none" || placeholders.includes(f.key)) continue;
        if (q.showIf && model.sample[q.showIf.questionId] !== q.showIf.equals) continue; // not applicable: never entered
        if (f.source.type === "checkboxOption") { if (v === true && stored[f.source.dataKey] !== f.source.value) mismatches.push(f.key); continue; }
        if (blank(v)) continue;
        let got;
        if (f.source.type === "repeatItem") got = ((stored[f.source.dataKey] || [])[f.source.index] || {})[f.source.subKey];
        else got = stored[f.source.dataKey];
        if (usedNA.includes(f.source.dataKey)) { if (!blank(got)) mismatches.push(f.key); continue; }
        const norm = (x) => (/MMM/.test((q.labels || {}).en || "") || q.datePart === "month" ? month(x) : String(x));
        if (norm(got) !== norm(v)) mismatches.push(`${f.key}: ${JSON.stringify(got)} != ${JSON.stringify(v)}`);
      }
      expect(mismatches).toEqual([]);
      expect((stored.__notApplicableFields || []).slice().sort()).toEqual(usedNA.slice().sort());

      // ---- staff ----
      await page.setViewportSize({ width: 1440, height: 1000 });
      await signInStaff(page);
      await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
      await page.locator('form[action$="/start-review"] button[type="submit"]').click();
      await page.waitForURL(`**/staff/bi-forms/${submissionId}`);
      await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}/interactive`);
      await expect(page.locator(".fif--staff")).toBeVisible();
      await expect(page.locator("[data-fif-guide], [data-fif-staff-input], .fif-entries")).toHaveCount(0);
      const staffLayout = model.staff;
      let staffTyped = 0;
      for (const f of staffLayout.fields.filter((x) => x.owner === "staff")) {
        const input = page.locator(`[data-fif-input="${f.key}"]`);
        if (!(await input.count())) continue;
        if (f.kind === "checkbox") {
          // a staff-owned choice (e.g. Method of Application): pick the sample's option
          if (f.source.type === "checkboxOption" && model.sample[f.source.dataKey] === f.source.value) { await input.click(); staffTyped++; }
          continue;
        }
        let v = model.sample[f.key];
        if (blank(v) && f.source.type === "wrappedLine" && f.source.line === 1) v = model.sample[f.source.dataKey];
        if (blank(v)) continue;
        await input.fill(String(v));
        staffTyped++;
      }
      if (staffTyped) {
        await page.locator("[data-fif-staff-save]").click();
        await expect(page.locator('[data-fif-dirty="0"]')).toBeVisible({ timeout: 15_000 });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${slug(formId)}-2-staff-editor`);
      const attention = await page.locator("[data-fif-issues]").getAttribute("data-fif-issues");
      const issueTexts = await page.locator('.fif-issue:not([data-severity="info"])').allTextContents();
      expect(issueTexts, `staff issues left: ${issueTexts.join(" | ")}`).toEqual([]);
      expect(attention).toBe("0");
      await expect(page.locator("[data-fif-approve]")).toBeEnabled();
      await tickApprovalConfirmations(page);
      await page.locator("[data-fif-approve]").click();

      if (!hasRealOriginal(formId)) {
        await expect(page.locator("body")).toContainText(/Original BI template .* was not found/);
        expect(d1Json(`SELECT COUNT(*) AS n FROM documents WHERE bi_form_submission_id = '${submissionId}' AND kind IN ('staff_pdf', 'customer_preview')`)[0].n).toBe(0) // generated documents (the customer's passport upload is not one);
        test.info().annotations.push({ type: "skip-reason", description: "No original PDF: approval refused cleanly, nothing written; PDFs not generated." });
        return;
      }
      await page.waitForURL(`**/staff/bi-forms/${submissionId}`);
      expect(submissionRow(submissionId).status).toBe("approved");
      const docs = d1Json(`SELECT id, kind FROM documents WHERE bi_form_submission_id = '${submissionId}' ORDER BY kind`);
      // generated documents, plus the passport page the customer uploaded
      expect(docs.map((d) => d.kind).filter((k) => k !== "client_upload")).toEqual(["customer_preview", "staff_pdf"]);
      expect(d1Json(`SELECT COUNT(*) AS n FROM documents WHERE bi_form_submission_id = '${submissionId}' AND document_type = 'passport_bio'`)[0].n).toBe(1);
      const pdf = await (await page.request.get(`${WORKER_BASE}/staff/bi-forms/${submissionId}/documents/${docs.find((d) => d.kind === "staff_pdf").id}/download`)).body();
      const tmpPdf = path.join(os.tmpdir(), `fis-j19-${submissionId}.pdf`);
      fs.writeFileSync(tmpPdf, pdf);
      try {
        const text = execFileSync("pdftotext", ["-layout", tmpPdf, "-"], { encoding: "utf8" }).replace(/\s+/g, "");
        const nameKey = ["lastName", "fullName"].find((k) => !blank(model.sample[k]));
        const expected = String(model.sample[nameKey]).toUpperCase().replace(/\s+/g, "");
        expect(text.toUpperCase()).toContain(expected.slice(0, Math.min(expected.length, 12)));
        if (ARTIFACTS) execFileSync("pdftoppm", ["-png", "-r", "70", "-f", "1", "-l", "1", "-singlefile", tmpPdf, path.join(ARTIFACTS, `${slug(formId)}-3-staff-pdf`)]);
      } finally {
        fs.rmSync(tmpPdf, { force: true });
      }
    });

    test(`${formId}: phone shows one section of the form at a time, with the bottom-sheet editor`, async ({ browser }) => {
      test.setTimeout(120_000);
      const context = await browser.newContext({ ...devices["Pixel 7"] });
      const page = await context.newPage();
      await openInteractive(page, { formId, lang: "zh-CN", label: `${slug(formId).toLowerCase()}-m` });
      // forms whose yes/no answers govern printed fields ask them first
      if (await page.locator(".fif-supp").count()) {
        for (const sel of await page.locator(".fif-supp select").all()) await sel.selectOption("false");
        await page.locator("[data-fif-next]").tap();
      }
      const vp = page.locator("[data-fif-viewport]");
      await expect(vp).toHaveAttribute("data-crop", "true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // a field of the section on screen (the crop shows only that section)
      let hit = null;
      for (const key of model.customer.sections[0].fieldKeys) {
        const h = page.locator(`[data-fif-hit="${key}"]`);
        if (await h.count()) { hit = h; break; }
      }
      expect(hit, "section 1 has a tappable field").not.toBeNull();
      await hit.tap();
      await expect(page.locator("[data-fif-sheet]")).toBeVisible();
      await expect(page.locator("[data-fif-sheet-guide] .fif-g-label")).not.toHaveText("");
      await shot(page, `${slug(formId)}-4-mobile-zh`);
      await page.locator("[data-fif-sheet-close]").tap();
      await expect(page.locator("[data-fif-sheet]")).toBeHidden();
      expect(await vp.evaluate((v) => v.scrollTop)).toBe(0);
      await context.close();
    });
  });
}
