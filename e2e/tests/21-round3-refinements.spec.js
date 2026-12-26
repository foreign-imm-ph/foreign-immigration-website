// Journey 21: owner acceptance round 3 (Dec 2026), through the real UI with
// fictional data only.
//
//   1. Long answers: the WHOLE line pairs two characters per box at one
//      size and one spacing (never a mix of one- and two-character boxes);
//      the caret still lands between the characters actually clicked.
//   2. Alias rows: each line selects itself and starts in its first box.
//   3. FOREIGN IMMIGRATION SERVICES shown read-only on the consent line.
//   4. Passport panel: the owner's wording.
//   5. Travel Records: "not departed" is a trip-level statement; an
//      application with fewer than three trips, no flight numbers and an
//      FIS-assisted cell submits; staff see readiness categories and must
//      confirm the additional trips explicitly at approval.
//   6. Phone (emulated): the same paired rendering in the bottom-sheet flow.
//
// Real assets as in journey 19 (FIS_BI_* env vars, never committed).
const { test, expect, devices } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { ensureTestStaffAdmin, signInStaff, d1Json, WORKER_BASE } = require("../fixtures/testHelpers");
const { installFormAssets, hasRealOriginal, openInteractive, submissionRow, completeSubmissionPrerequisitesUi } = require("../fixtures/interactiveForms");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "round3") : null;
async function shot(target, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await target.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}
const answersOf = (id) => JSON.parse(submissionRow(id).customer_answers_json || "{}");
const api = (page, p, init) => page.evaluate(([p2, i]) => window.portalFetch(p2, i).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) })), [p, init || {}]);

async function pairedState(page, key) {
  return page.locator(`.fif-field[data-field-key="${key}"] .fif-char`).evaluateAll((els) => {
    // a box is in use when it holds glyph slots (paired) or a character;
    // a word space keeps its slot but has no visible text
    const filled = els.filter((e) => e.querySelectorAll(".fif-slot").length || e.textContent.length);
    const slots = [];
    for (const e of filled) for (const s of e.querySelectorAll(".fif-slot")) if (s.textContent.trim()) { const r = s.getBoundingClientRect(); slots.push(r.left + r.width / 2); }
    return {
      filled: filled.length,
      paired: filled.filter((e) => e.getAttribute("data-paired") === "true").length,
      lengths: filled.map((e) => e.querySelectorAll(".fif-slot").length || e.textContent.length),
      sizes: [...new Set(els.map((e) => e.style.fontSize))],
      text: filled.map((e) => e.textContent).join(""),
      slotCentres: slots,
    };
  });
}

test.describe("Journey 21: round 3 refinements", () => {
  test.beforeAll(() => { ensureTestStaffAdmin(); });

  test("uniform two-per-box line, caret editing in it, alias rows, fixed FIS text, passport wording", async ({ page }) => {
    test.setTimeout(240_000);
    installFormAssets("BOC04.QF.001");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "BOC04.QF.001", label: "r3-boc" });

    // 1. a 49-character compound surname in 42 boxes: every filled box
    //    holds two characters (the last may hold one), one size, even pitch
    const long = "DE LOS SANTOS-VILLANUEVA Y MONTEMAYOR-GUTIERREZ";
    const ln = page.locator('[data-fif-input="lastName"]');
    await ln.focus();
    await ln.fill(long);
    const st = await pairedState(page, "lastName");
    expect(st.paired).toBe(st.filled);
    expect(st.lengths.slice(0, -1).every((n) => n === 2)).toBe(true);
    expect(st.sizes.length).toBe(1);
    expect(st.text).toBe(long.replace(/ /g, ""));
    const gaps = st.slotCentres.slice(1).map((x, i) => x - st.slotCentres[i]).filter((g) => g > 0);
    const unit = Math.min(...gaps);
    for (const g of gaps) expect(Math.abs(g / unit - Math.round(g / unit))).toBeLessThan(0.08); // every gap a whole number of slots
    await expect(page.locator('[data-fif-overflow="lastName"]')).toHaveCount(0);
    const box = page.locator('.fif-field[data-field-key="lastName"]');
    await box.scrollIntoViewIfNeeded();
    await shot(box, "01-uniform-paired-line", { scale: "device" });

    // caret: click the RIGHT half of box 3 (characters 6|7) and insert
    const bb = await box.boundingBox();
    const boxW = bb.width / 42;
    await page.mouse.click(bb.x + boxW * 3 + boxW * 0.62, bb.y + bb.height / 2);
    await page.keyboard.type("Q");
    await expect(ln).toHaveValue(long.slice(0, 7) + "Q" + long.slice(7));
    await page.keyboard.press("Backspace");
    await expect(ln).toHaveValue(long);
    // select two characters with Shift+Arrow and replace them
    await page.keyboard.press("Shift+ArrowRight");
    await page.keyboard.press("Shift+ArrowRight");
    await page.keyboard.type("XY");
    await expect(ln).toHaveValue(long.slice(0, 7) + "XY" + long.slice(9));
    await ln.fill("DELA CRUZ");
    const single = await pairedState(page, "lastName");
    expect(single.paired).toBe(0); // fits: one character per box again
    expect(single.lengths.every((n) => n === 1)).toBe(true);

    // 2. alias rows: clicking a line's first box selects THAT line, and the
    //    first character goes into its first box
    for (const key of ["otherAlias1", "otherAlias2", "spouseAlias1", "spouseAlias2"]) {
      const f = page.locator(`.fif-field[data-field-key="${key}"]`);
      await f.scrollIntoViewIfNeeded();
      const r = await f.boundingBox();
      await page.mouse.click(r.x + 3, r.y + r.height / 2);
      await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-fif-input"))).toBe(key);
      await page.keyboard.type("K");
      await expect(page.locator(`[data-fif-input="${key}"]`)).toHaveValue("K");
      await expect(f.locator('.fif-char[data-i="0"]')).toHaveText("K");
      await page.keyboard.press("Escape");
    }
    await shot(page.locator('.fif-field[data-field-key="spouseAlias1"]').locator(".."), "02-alias-rows-first-box");

    // 3. the representative consent line: FIS's name, read-only
    const layout = (await page.evaluate((id) => window.portalFetch(`/api/bi-forms/${id}/interactive-layout`).then((r) => r.json()), submissionId)).layout;
    if ((layout.fixedTexts || []).length) {
      const fixed = page.locator('[data-fif-fixed="fis"]').first();
      await expect(fixed).toContainText("FOREIGN IMMIGRATION SERVICES");
      await fixed.scrollIntoViewIfNeeded();
      await shot(page, "03-fis-representative-line");
    }

    // 4. the passport upload panel (the review step repeats the same text)
    await expect(page.locator(".portal-passport")).toContainText("biographical information page");
    await expect(page.locator(".portal-passport")).toContainText("Other supporting documents may be uploaded now or provided later through your Client Portal");
    await expect(page.locator(".portal-passport")).toContainText("This is the page containing your photograph, full name, passport number and other personal details.");
    await page.locator(".portal-passport").scrollIntoViewIfNeeded();
    await shot(page.locator(".portal-passport"), "04-passport-required");
  });

  test("Travel Records: fewer than three trips, no flight numbers, one FIS-assisted cell -> submitted; staff readiness and confirmed approval", async ({ page }) => {
    test.setTimeout(300_000);
    installFormAssets("2014-13-006");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "2014-13-006", label: "r3-tr" });
    const answers = {
      lastName: "OKAFOR", firstName: "CHIDINMA", middleName: "N/A", otherName1: "N/A", otherName2: "N/A",
      dobDay: "21", dobMonth: "SEP", dobYear: "1987", gender: "F", placeOfBirth: "LAGOS NIGERIA", citizenship: "NIGERIAN",
      passportNumber: "A01234567", address1: "8 MAGNOLIA AVE", barangay: "SAN LORENZO MAKATI", provinceZip: "METRO MANILA 1223",
      requestingAgencyApplies: false, courtLegalApplies: false,
      // two trips; no flight numbers at all; the latest not yet departed
      trips: [
        { arrivalDay: "03", arrivalMonth: "OCT", arrivalYear: "2026", notDeparted: true },
        { arrivalMonth: "JAN", arrivalYear: "2025", departureMonth: "FEB", departureYear: "2025" },
      ],
      additionalTrips: [{ arrivalYear: "2019" }], // partial but useful: only the year remembered
      __unsureFields: ["trips[1].arrivalDay"],
    };
    expect((await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers }) })).status).toBe(200);
    await page.reload();
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
    // the not-departed statement belongs to the trip, in its own block
    await page.locator('[data-fif-input="arrivalDay_1"]').focus();
    const tripBlock = page.locator('[data-fif-rowflag-entry="1"]');
    await expect(tripBlock).toContainText("Entry 1 as a whole");
    await expect(tripBlock.locator('[data-fif-rowflag="notDeparted"]')).toBeChecked();
    await page.locator('[data-fif-input="arrivalFlight_2"]').focus();
    await expect(page.locator('[data-fif-rowflag-entry="2"] [data-fif-rowflag="notDeparted"]')).not.toBeChecked();
    await page.locator('[data-fif-input="arrivalDay_1"]').focus();
    await shot(page.locator(".fif-pop"), "05-travel-trip-level-flag");
    await page.keyboard.press("Escape");
    await page.locator("[data-fif-step]").last().click();
    await completeSubmissionPrerequisitesUi(page, { signerName: "CHIDINMA OKAFOR" });
    await expect(page.locator("[data-fif-ready]")).toBeVisible();
    await shot(page, "06-travel-review-ready", { fullPage: true });
    await page.locator("[data-fif-submit]").click();
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 20_000 }).toBe("submitted");
    expect(answersOf(submissionId).__unsureFields).toEqual(["trips[1].arrivalDay"]);

    // staff: readiness categories; approval needs the assistance resolved,
    // the staff fields, and an explicit confirmation of the additional trip
    await signInStaff(page);
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await page.locator('form[action$="/start-review"] button[type="submit"]').click();
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    const card = page.locator(".readiness");
    await expect(card).toHaveAttribute("data-readiness-stage", "staff_review_required");
    await expect(card.locator('[data-readiness-section="assistance"]')).toContainText("entry 2: Arrival Date - DD");
    await expect(card.locator('[data-readiness-section="staff"]')).toBeVisible();
    await expect(card.locator('[data-readiness-section="supplementary"]')).toContainText("1 additional trip");
    await expect(page.locator("text=No outstanding issues")).toHaveCount(0);
    await shot(card, "07-staff-readiness-review-required");
    // staff complete their fields and resolve the help request
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}/interactive`);
    await page.locator('[data-fif-input="arrivalDay_2"]').focus();
    await page.locator('[data-fif-input="arrivalDay_2"]').fill("12");
    await page.locator("[data-fif-basis]").selectOption("customer_correspondence");
    for (const [k, v] of [["landline1", "N/A"], ["mobile1", "09170000000"], ["signatureLineContactNumber", "09170000000"]]) {
      const i = page.locator(`[data-fif-input="${k}"]`);
      if (await i.count()) { await i.focus(); await i.fill(v); }
    }
    await page.locator("[data-fif-staff-save]").click();
    await expect(page.locator('[data-fif-dirty="0"]')).toBeVisible({ timeout: 15_000 });
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await expect(card).toHaveAttribute("data-readiness-stage", "ready_for_final_approval");
    // round 4: the extra trip is a filing requirement (not a tick box at
    // approval); approval prepares the documents
    await expect(page.locator('[data-readiness-id="supplementary.trips"]')).toBeVisible();
    await expect(page.locator('input[name="confirm"]')).toHaveCount(0);
    await shot(card, "08-staff-readiness-ready-for-final-approval");
    if (!hasRealOriginal("2014-13-006")) return;
    await page.locator('form[action$="/approve"] button[type="submit"]').click();
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 30_000 }).toBe("approved");
    const note = d1Json(`SELECT note FROM bi_form_status_history WHERE bi_form_submission_id = '${submissionId}' AND status = 'approved'`)[0].note;
    expect(note).toMatch(/Approved for preparation. Outstanding before BI filing: .*additional trip/);
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await expect(page.locator(".readiness")).toHaveAttribute("data-readiness-stage", "approved_for_preparation");
    // staff completed a cell after the applicant signed: record that the
    // signature stands (the customer is not asked to sign again), and that
    // the extra trip went into the request -> ready for BI filing
    // completing the applicant's own assistance request: an FIS
    // determination with its reason (never recorded as the applicant's
    // confirmation; the reason is required)
    const decision = page.locator('[data-readiness-id^="signature.applicant.amended"] [data-readiness-action="fis_determination"]');
    if (await decision.count()) {
      await decision.locator("xpath=..").locator('input[name="note"]').fill("Completed the flight number the applicant asked FIS to provide");
      await decision.click();
      await expect(page.locator('[data-readiness-id^="signature.applicant.amended"]')).toContainText("not applicant confirmation");
    }
    await page.locator('[data-readiness-id="supplementary.trips"] [data-readiness-action="done"]').click();
    await expect(page.locator(".readiness")).toHaveAttribute("data-readiness-stage", "ready_for_filing");
  });

  test("phone (Chromium with the iPhone 13 profile): the bottom-sheet editor shows the same uniform paired line", async ({ browser }) => {
    test.setTimeout(180_000);
    const { defaultBrowserType, ...iphone } = devices["iPhone 13"]; // WebKit is not installed here
    const ctx = await browser.newContext(iphone);
    const page = await ctx.newPage();
    try {
      installFormAssets("BOC04.QF.001");
      await openInteractive(page, { formId: "BOC04.QF.001", label: "r3-phone" });
      const long = "DE LOS SANTOS-VILLANUEVA Y MONTEMAYOR-GUTIERREZ";
      await page.locator('.fif-field[data-field-key="lastName"] .fif-hit').click();
      const input = page.locator("[data-fif-sheet-input]");
      await expect(input).toBeVisible();
      await input.fill(long);
      const st = await pairedState(page, "lastName");
      expect(st.paired).toBe(st.filled);
      expect(st.sizes.length).toBe(1);
      expect(st.text).toBe(long.replace(/ /g, ""));
      await shot(page, "09-phone-paired-line");
    } finally { await ctx.close(); }
  });
});
