// Journey 22: owner decisions and corrections, round 4 (Dec 2026), through
// the real UI with fictional data only.
//
//   1. Phone: the section indicator always follows the field being edited
//      (Previous/Next across sections), and long answers wrap fully.
//   2. Review: one passport panel; consent survives the passport upload
//      finishing; "ready to submit" is separate from what FIS handles;
//      submission with open FIS-assistance requests.
//   3. Sworn application: no barrier, the oath is something FIS arranges.
//   4. Staff: accreditation & representative settings, assignment with a
//      snapshot, filing requirements (approved for preparation vs ready for
//      filing), secure petitioner link signed in a separate session; the
//      action bar does not cover the document.
//
// Real assets as in journey 19 (FIS_BI_* env vars, never committed).
const { test, expect, devices } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { ensureTestStaffAdmin, signInStaff, d1Json, WORKER_BASE } = require("../fixtures/testHelpers");
const { installFormAssets, openInteractive, submissionRow, completeSubmissionPrerequisitesUi } = require("../fixtures/interactiveForms");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "round4") : null;
async function shot(target, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await target.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}
const api = (page, p, init) => page.evaluate(([p2, i]) => window.portalFetch(p2, i).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) })), [p, init || {}]);
const FICTIONAL_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(120, 7)]);

test.describe("Journey 22: round 4 owner decisions", () => {
  test.beforeAll(() => { ensureTestStaffAdmin(); });

  test("phone: section indicator follows the edited field; long answers wrap fully in the sheet", async ({ browser }) => {
    test.setTimeout(180_000);
    const { defaultBrowserType, ...iphone } = devices["iPhone 13"]; // WebKit is not installed here: Chromium with the profile
    const ctx = await browser.newContext(iphone);
    const page = await ctx.newPage();
    try {
      installFormAssets("BOC04.QF.001");
      await openInteractive(page, { formId: "BOC04.QF.001", label: "r4-phone" });
      await page.locator(".fif-field .fif-hit").first().click();
      await expect(page.locator("[data-fif-sheet]")).toBeVisible();
      let crossed = 0, prevTitle = null;
      for (let i = 0; i < 14; i++) {
        const counter = (await page.locator("[data-fif-sheet] .fif-counter").innerText()).split(" · ")[0].trim();
        const current = (await page.locator("[data-fif-step][aria-current=step]").innerText()).trim();
        expect(current, `step ${i}`).toContain(counter);
        if (prevTitle && prevTitle !== counter) crossed++;
        prevTitle = counter;
        const next = page.locator("[data-fif-sheet-next]");
        if (!(await next.isEnabled())) break;
        await next.click();
      }
      expect(crossed).toBeGreaterThan(0); // the walk really crossed a section boundary
      await shot(page, "01-phone-section-follows-field");
      // a long answer wraps onto several lines in the sheet (fully visible)
      await page.locator("[data-fif-sheet-close]").click();
      const ln = page.locator('.fif-field[data-field-key="lastName"] .fif-hit');
      await ln.scrollIntoViewIfNeeded();
      await ln.click();
      const long = "DE LOS SANTOS-VILLANUEVA Y MONTEMAYOR-GUTIERREZ DEL CASTILLO";
      const ta = page.locator("textarea[data-fif-sheet-input]");
      await ta.fill(long);
      await expect(ta).toHaveValue(long);
      const dims = await ta.evaluate((t) => ({ h: t.clientHeight, sh: t.scrollHeight, lh: parseFloat(getComputedStyle(t).lineHeight) }));
      expect(dims.h).toBeGreaterThan(dims.lh * 1.8); // more than one line shown
      expect(dims.sh).toBeLessThanOrEqual(dims.h + 2); // nothing hidden
      await shot(page, "02-phone-long-answer-wraps");
    } finally { await ctx.close(); }
  });

  test("review: one passport panel, consent persists through the upload, FIS-handled items, submission with assistance requests", async ({ page }) => {
    test.setTimeout(240_000);
    installFormAssets("2014-13-006");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "2014-13-006", label: "r4-review" });
    const answers = {
      lastName: "OKAFOR", firstName: "CHIDINMA", middleName: "N/A", otherName1: "N/A", otherName2: "N/A",
      dobDay: "21", dobMonth: "SEP", dobYear: "1987", gender: "F", placeOfBirth: "LAGOS NIGERIA", citizenship: "NIGERIAN",
      passportNumber: "", address1: "8 MAGNOLIA AVE", barangay: "SAN LORENZO MAKATI", provinceZip: "METRO MANILA 1223",
      requestingAgencyApplies: false, courtLegalApplies: false,
      trips: [{ arrivalMonth: "OCT", arrivalYear: "2026", notDeparted: true }],
      additionalTrips: [{ arrivalYear: "2019" }],
      __unsureFields: ["passportNumber", "trips[0].arrivalFlight"],
    };
    expect((await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers }) })).status).toBe(200);
    await page.reload();
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
    await page.locator("[data-fif-step]").last().click();
    // exactly one passport upload control, inside the review
    await expect(page.locator(".portal-bi-form-passport-upload")).toHaveCount(1);
    await expect(page.locator("[data-fif-passport] .portal-bi-form-passport-upload")).toHaveCount(1);
    await expect(page.locator(".fif-passport")).toHaveCount(0);
    // tick consent FIRST, then the passport upload finishes: the tick stays
    await page.locator('[data-fif-consent="applicant"]').check();
    await page.locator(".portal-bi-form-passport-upload").setInputFiles({ name: "fictional-passport.jpg", mimeType: "image/jpeg", buffer: FICTIONAL_JPEG });
    await expect(page.locator('.portal-passport[data-passport="ok"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-fif-consent="applicant"]')).toBeChecked();
    await completeSubmissionPrerequisitesUi(page, { signerName: "CHIDINMA OKAFOR" });
    await expect(page.locator("[data-fif-ready]")).toBeVisible();
    const handles = page.locator("[data-fif-handles]");
    await expect(handles.locator('[data-fif-handle="assist"]')).toContainText("2 item(s)");
    await expect(handles.locator('[data-fif-handle="trips"]')).toBeVisible();
    await expect(handles).toContainText("You do not need to do anything else now");
    await shot(page.locator(".fif-summary").first(), "03-review-ready-and-fis-handles");
    await page.locator("[data-fif-submit]").click();
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 20_000 }).toBe("submitted");
  });

  test("sworn application: the certification explains that FIS arranges the oath (no barrier to submitting)", async ({ page }) => {
    test.setTimeout(120_000);
    installFormAssets("2021-03-001");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "2021-03-001", label: "r4-sworn" });
    const layout = (await page.evaluate((id) => window.portalFetch(`/api/bi-forms/${id}/interactive-layout`).then((r) => r.json()), submissionId)).layout;
    expect(layout.signing.sworn).toBe(true);
    const texts = await page.evaluate(() => ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"].map((l) => window.FisInteractiveForm.STRINGS[l].certSworn));
    expect(texts[0]).toContain("formal oath or affirmation is arranged separately by FIS");
    expect(new Set(texts).size).toBe(6); // translated in every language
  });

  test("staff: settings, representative snapshot, filing requirements, secure petitioner link", async ({ page, browser }) => {
    test.setTimeout(300_000);
    installFormAssets("BOC04.QF.001");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "BOC04.QF.001", label: "r4-staff" });
    await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers: { lastName: "TESTER", firstGivenName: "MARIA", petFirstGivenName: "PAT", petLastName: "PETITIONER", moreThanTwoChildren: true, additionalChildren: [{ childName: "TESTER, ANNA", childDobDay: "14", childDobMonth: "AUG", childDobYear: "2015" }] } }) });
    // (staff-side fixture: the submission is placed in review directly)
    d1Json(`UPDATE bi_form_submissions SET status = 'under_review' WHERE id = '${submissionId}'`);

    await signInStaff(page);
    // accreditation & representatives (admin)
    await page.goto(`${WORKER_BASE}/staff/settings/accreditation`);
    const acc = page.locator("[data-settings-accreditation] form");
    await acc.locator('[name="accreditationNumber"]').fill("FICTIONAL-0001");
    await acc.locator('[name="validFrom"]').fill("2026-01-01");
    await acc.locator('[name="validUntil"]').fill("2099-12-31");
    await acc.locator('[name="officeAddress"]').fill("FICTIONAL OFFICE ADDRESS, MAKATI");
    await acc.locator('button[type="submit"]').click();
    const add = page.locator('[data-rep-form="new"]');
    await add.locator('[name="lastName"]').fill("Representative");
    await add.locator('[name="firstName"]').fill("Fictional");
    await add.locator('[name="position"]').fill("Liaison officer");
    await add.locator('button[type="submit"]').click();
    await expect(page.locator("[data-settings-representatives]")).toContainText("REPRESENTATIVE, FICTIONAL");
    await shot(page, "04-staff-accreditation-settings", { fullPage: true });

    // assign on the application -> fields filled from the snapshot
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await page.locator("[data-rep-assign]").click();
    await expect(page.locator("[data-representative-card]")).toContainText("FICTIONAL-0001");
    const staffAnswers = JSON.parse(submissionRow(submissionId).staff_answers_json || "{}");
    expect(staffAnswers).toMatchObject({ biAccreditationNumber: "FICTIONAL-0001", nameOfAuthorizedRep: "REPRESENTATIVE, FICTIONAL", methodOfApplication: "Authorized Representative" });
    // readiness: filing requirements are separate from blocking items
    const card = page.locator(".readiness");
    await expect(card.locator('[data-readiness-id="supplementary.children"]')).toBeVisible();
    await expect(card.locator('[data-readiness-id="signature.petitioner"]')).toBeVisible();
    await shot(card, "05-staff-readiness-filing-requirements");
    // mark the supplementary form done (who / when / note recorded)
    const child = card.locator('[data-readiness-id="supplementary.children"]');
    await child.locator('input[name="note"]').fill("prepared");
    await child.locator('[data-readiness-action="done"]').click();
    await expect(page.locator('[data-readiness-done="supplementary.children"]')).toContainText("prepared");

    // secure petitioner link, signed in a separate, signed-out session
    await page.locator("[data-readiness-petitioner-link]").click();
    const url = await page.locator("[data-petitioner-link-url]").inputValue();
    await shot(page, "06-staff-petitioner-link");
    const pctx = await browser.newContext();
    const pp = await pctx.newPage();
    try {
      await pp.goto(url);
      await expect(pp.locator("[data-petitioner-page]")).toBeVisible();
      await expect(pp.locator('[data-fif-signer-name="petitioner"]')).toHaveValue("PAT PETITIONER");
      await pp.locator('[data-fif-consent="petitioner"]').check();
      await pp.locator('[data-fif-declare="petitioner"]').check();
      const pad = pp.locator('[data-fif-signatory="petitioner"] [data-fif-pad]');
      await pad.scrollIntoViewIfNeeded();
      const b = await pad.boundingBox();
      await pp.mouse.move(b.x + 20, b.y + b.height / 2); await pp.mouse.down();
      for (let i = 1; i <= 14; i++) await pp.mouse.move(b.x + 20 + i * 16, b.y + b.height / 2 + (i % 2 ? -18 : 18));
      await pp.mouse.up();
      await shot(pp, "07-petitioner-signing-page", { fullPage: true });
      await pp.locator('[data-fif-sign="petitioner"]').click();
      await expect(pp.locator("[data-petitioner-done]")).toBeVisible({ timeout: 15_000 });
      await pp.goto(url); // single use
      await expect(pp.locator("[data-petitioner-invalid]")).toBeVisible();
    } finally { await pctx.close(); }
    const sig = d1Json(`SELECT signed_via, signer_name FROM bi_form_signatures WHERE submission_id = '${submissionId}' AND role = 'petitioner' AND revoked_at IS NULL`)[0];
    expect(sig).toEqual({ signed_via: "petitioner_link", signer_name: "PAT PETITIONER" });
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await expect(page.locator('.readiness [data-readiness-id="signature.petitioner"]')).toHaveCount(0);
    await expect(page.locator(".readiness")).toContainText("Petitioner signed electronically through a secure petitioner link");

    // the interactive editor's action bar sits below the document
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}/interactive`);
    await expect(page.locator("[data-fif-staffbar]")).toBeVisible();
    expect(await page.locator("[data-fif-staffbar]").evaluate((n) => getComputedStyle(n).position)).toBe("static");
  });
});
