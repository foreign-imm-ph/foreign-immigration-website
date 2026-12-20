// Journey 20: the owner's staging acceptance findings (Dec 2026), each
// reproduced through the real UI with fictional data, then verified fixed.
//
//   1. Travel Records: one "I'm not sure" marked all 24 travel cells and the
//      review said "everything filled in" while submission was refused.
//   2. Editing a character in the middle of an answer.
//   3. Long answers: two characters may share a box at one size; nothing cut.
//   4. E-mail boxes are continuous lines, not 20-character grids.
//   5. Accidental selections can be cleared; dates have a calendar picker.
//   6. FIS-controlled representative fields (server-enforced ownership).
//   7. Certification, consent and electronic signatures.
//   8. Mandatory passport page upload.
//   9. BOC04.QF.001 alias rows (first box, spouse rows).
//  10. BOC04.QF.001 more than two children.
//  11. Travel guidance, not-departed rows, additional trips.
//  12. Help-request markers, processing-option spacing.
//
// Real assets as in journey 19 (FIS_BI_* env vars, never committed).
const { test, expect } = require("@playwright/test");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ensureTestStaffAdmin, signInStaff, d1Json, WORKER_BASE, PUBLIC_ORIGIN_HEADERS, tickApprovalConfirmations } = require("../fixtures/testHelpers");
const { installFormAssets, hasRealOriginal, openInteractive, submissionRow, completeSubmissionPrerequisitesUi } = require("../fixtures/interactiveForms");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "uat") : null;
async function shot(page, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}
const answersOf = (id) => JSON.parse(submissionRow(id).customer_answers_json || "{}");
const api = (page, p, init) => page.evaluate(([p2, i]) => window.portalFetch(p2, i).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) })), [p, init || {}]);

test.describe("Journey 20: owner acceptance corrections", () => {
  test.beforeAll(() => { ensureTestStaffAdmin(); });

  test("Travel Records: help requests are per field, not-departed is not applicable, review and server agree, staff resolve", async ({ page }) => {
    test.setTimeout(240_000);
    const model = installFormAssets("2014-13-006");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "2014-13-006", label: "uat-tr" });

    // personal sections from the fictional sample, then the travel table
    const S = model.sample;
    const typeInto = async (key, value) => { const i = page.locator(`[data-fif-input="${key}"]`); await i.focus(); await i.fill(String(value)); };
    for (const [k, v] of Object.entries({ lastName: S.lastName, firstName: S.firstName })) await typeInto(k, v);
    await page.locator("[data-fif-input=\"middleName\"]").focus();
    await page.keyboard.press("Escape");
    await page.locator("[data-fif-next]").click();
    await typeInto("dobDay", "05"); await page.selectOption('[data-fif-input="dobMonth"]', "MAR"); await typeInto("dobYear", "1988");
    await page.locator('[data-fif-input="genderF"]').click();
    await typeInto("placeOfBirth", "MADRID SPAIN"); await typeInto("citizenship", "SPANISH");
    await page.keyboard.press("Escape"); await page.locator("[data-fif-next]").click();
    await typeInto("passportNumber", "XA1234567");
    await page.keyboard.press("Escape"); await page.locator("[data-fif-next]").click();
    await typeInto("address1", "12 ORCHID ST"); await typeInto("barangay", "BEL AIR MAKATI"); await typeInto("provinceZip", "METRO MANILA 1209");
    await page.keyboard.press("Escape"); await page.locator("[data-fif-next]").click();

    // travel section: guidance shown before the travel-record fields
    await expect(page.locator("[data-fif-intro]")).toContainText("three most recent trips");
    // trip 1: arrived, not departed yet; trip 2: complete; trip 1 arrival flight unknown
    await typeInto("arrivalDay_1", "02"); await page.selectOption('[data-fif-input="arrivalMonth_1"]', "NOV"); await typeInto("arrivalYear_1", "2026");
    await page.locator('[data-fif-input="arrivalFlight_1"]').focus();
    await page.locator('[data-fif-unsure]').check();
    // only that one cell is delegated -- not the other 23 travel cells
    await expect(page.locator('.fif-field[data-assist="true"]')).toHaveCount(1);
    await expect(page.locator('.fif-field[data-assist="true"]')).toHaveAttribute("data-field-key", "arrivalFlight_1");
    // existing answers intact
    await expect(page.locator('[data-fif-input="arrivalYear_1"]')).toHaveValue("2026");
    // reversible: cancel, then ask again
    await page.locator("[data-fif-unsure-cancel]").click();
    await expect(page.locator('.fif-field[data-assist="true"]')).toHaveCount(0);
    await page.locator('[data-fif-unsure]').check();
    await expect(page.locator('.fif-field[data-assist="true"]')).toHaveCount(1);
    await shot(page, "01-travel-one-cell-delegated");
    // "not yet departed" makes the departure cells of row 1 not applicable
    await page.locator('[data-fif-input="arrivalDay_1"]').focus();
    await page.locator('[data-fif-rowflag="notDeparted"]').check();
    await expect(page.locator('[data-field-key="departureDay_1"]')).toHaveAttribute("data-rowna", "true");
    await expect(page.locator('[data-fif-input="departureDay_1"]')).toBeDisabled();
    // trip 2: no flight numbers (optional), no day (optional)
    await page.selectOption('[data-fif-input="arrivalMonth_2"]', "JAN"); await typeInto("arrivalYear_2", "2025");
    await page.selectOption('[data-fif-input="departureMonth_2"]', "FEB"); await typeInto("departureYear_2", "2025");
    await page.keyboard.press("Escape");
    // an additional trip beyond the form's three rows (below the form)
    await page.locator('[data-fif-row-add="additionalTrips"]').click();
    const card = page.locator('[data-fif-rows="additionalTrips"] [data-fif-row="0"]');
    await card.locator('[data-fif-sub="arrivalMonth"]').selectOption("JUN");
    await card.locator('[data-fif-sub="arrivalYear"]').fill("2019");
    await card.locator('[data-fif-sub="departureMonth"]').selectOption("JUL");
    await card.locator('[data-fif-sub="departureYear"]').fill("2019");
    await shot(page, "02-travel-section", { fullPage: true });
    await page.locator("[data-fif-next]").click();
    // supplementary: institution / court questions (preserved)
    await page.locator("#fif-supp-requestingAgencyApplies").selectOption("false");
    await page.locator("#fif-supp-courtLegalApplies").selectOption("false");
    await page.locator("[data-fif-next]").click();

    // review: consistent -- passport and signature still needed, then ready
    await expect(page.locator("[data-fif-submit]")).toBeVisible();
    await expect(page.locator(".fif-alert--ok")).toHaveCount(0);
    await expect(page.locator('[data-fif-passport="missing"]')).toBeVisible();
    // server refuses without the passport (same rule, specific reason)
    const refused = await api(page, `/api/bi-forms/${submissionId}/submit`, { method: "POST" });
    expect(refused.status).toBe(422);
    expect(refused.body.problems.map((p) => p.code)).toEqual(expect.arrayContaining(["passportRequired", "signatureRequired"]));
    expect(refused.body.problems.some((p) => /trips/.test(p.key))).toBe(false); // the travel table itself is complete
    await completeSubmissionPrerequisitesUi(page);
    await expect(page.locator(".fif-alert--ok")).toBeVisible();
    await shot(page, "03-review-ready", { fullPage: true });
    await page.locator("[data-fif-submit]").click();
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 20_000 }).toBe("submitted");
    const stored = answersOf(submissionId);
    expect(stored.__unsureFields).toEqual(["trips[0].arrivalFlight"]);
    expect(stored.trips[0].notDeparted).toBe(true);
    expect(stored.trips[0].arrivalYear).toBe("2026");
    expect(stored.additionalTrips[0]).toMatchObject({ arrivalMonth: "JUN", arrivalYear: "2019", departureMonth: "JUL" });

    // staff: one identifiable request; approval blocked until resolved
    await signInStaff(page);
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await page.locator('form[action$="/start-review"] button[type="submit"]').click();
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}/interactive`);
    await expect(page.locator(".fif--staff")).toBeVisible();
    await expect(page.locator('[data-fif-task="additionalTrips"]')).toBeVisible();
    await expect(page.locator('[data-fif-staff-passport="ok"]')).toBeVisible();
    await expect(page.locator('[data-fif-staff-sig="applicant"] img')).toBeVisible();
    const assistIssues = page.locator('.fif-issue[data-severity="assist"]');
    await expect(assistIssues).toHaveCount(1);
    await expect(assistIssues.first()).toContainText("Arrival Flight Number (1)");
    const blocked = await page.request.post(`${WORKER_BASE}/staff/bi-forms/${submissionId}/approve`, { maxRedirects: 0, headers: { Origin: WORKER_BASE } });
    if (hasRealOriginal("2014-13-006")) {
      expect(blocked.status()).toBe(422);
      expect(await blocked.text()).toMatch(/entry 1: Arrival Flight Number/);
    } else {
      expect([422, 501]).toContain(blocked.status()); // CI: no original installed
    }
    // staff fill the flight number from correspondence -> request closes
    await page.locator('[data-fif-input="arrivalFlight_1"]').focus();
    await page.locator('[data-fif-input="arrivalFlight_1"]').fill("PR427");
    await page.locator("[data-fif-basis]").selectOption("customer_correspondence");
    await page.locator("[data-fif-staff-save]").click();
    await expect(page.locator('[data-fif-dirty="0"]')).toBeVisible({ timeout: 15_000 });
    expect(answersOf(submissionId).__unsureFields).toEqual([]);
    await shot(page, "04-staff-travel");
  });

  test("Editing and fitting: caret anywhere in the boxes, two-per-box for long names, e-mail lines, clearing selections, date picker", async ({ page }) => {
    test.setTimeout(180_000);
    installFormAssets("BOC04.QF.001");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "BOC04.QF.001", label: "uat-edit" });
    // focusing a field opens its section
    const ln = page.locator('[data-fif-input="lastName"]');
    await ln.focus();
    await ln.fill("SANTOS");
    // click on the third box (index 2) and type: inserted in the middle
    const box = page.locator('.fif-field[data-field-key="lastName"]');
    await box.scrollIntoViewIfNeeded();
    const bb = await box.boundingBox();
    const boxW = bb.width / 42;
    await page.mouse.click(bb.x + boxW * 2 + 1, bb.y + bb.height / 2);
    await page.keyboard.type("X");
    await expect(ln).toHaveValue("SAXNTOS");
    // Backspace and Delete in the middle, arrows
    await page.keyboard.press("Backspace");
    await expect(ln).toHaveValue("SANTOS");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Delete");
    await expect(ln).toHaveValue("SANOS");
    await expect(page.locator('.fif-field[data-field-key="lastName"] .fif-caret')).toBeVisible();
    // select a range with shift+click and replace it
    await page.mouse.click(bb.x + boxW * 1 + 1, bb.y + bb.height / 2);
    await page.keyboard.down("Shift");
    await page.mouse.click(bb.x + boxW * 3 + 1, bb.y + bb.height / 2);
    await page.keyboard.up("Shift");
    await page.keyboard.type("ZZ");
    await expect(ln).toHaveValue("SZZOS");
    await shot(page, "05-caret-editing");

    // a name longer than the 42 boxes: two characters share boxes, one size
    const long = "DE LOS SANTOS-VILLANUEVA Y MONTEMAYOR GUTIERREZ";
    await ln.fill(long);
    const sizes = await page.locator('.fif-field[data-field-key="lastName"] .fif-char').evaluateAll((els) => [...new Set(els.map((e) => e.style.fontSize))]);
    expect(sizes.length).toBe(1);
    const shared = await page.locator('.fif-field[data-field-key="lastName"] .fif-char').evaluateAll((els) => els.filter((e) => e.textContent.length === 2).length);
    expect(shared).toBeGreaterThan(0);
    await expect(page.locator('[data-fif-overflow="lastName"]')).toHaveCount(0);
    const printedAll = await page.locator('.fif-field[data-field-key="lastName"] .fif-char').evaluateAll((els) => els.map((e) => e.textContent).join(""));
    expect(printedAll.replace(/\s/g, "")).toBe(long.replace(/\s/g, ""));
    await shot(page, "06-long-name-fitted");

    // BOC04 e-mail: a continuous line, case preserved, long address fits
    const email = "maria.concepcion.delossantos-villanueva@example-mail.test";
    const em = page.locator('[data-fif-input="emailAddress"]');
    await em.scrollIntoViewIfNeeded();
    await em.focus();
    await em.fill(email);
    await expect(page.locator('.fif-field[data-field-key="emailAddress"]')).toHaveAttribute("data-kind", "line");
    await expect(page.locator('[data-fif-overflow="emailAddress"]')).toHaveCount(0);
    await expect.poll(() => answersOf(submissionId).emailAddress, { timeout: 10_000 }).toBe(email);
    await shot(page, "07-email-line");

    // clearing an accidental selection
    const male = page.locator('[data-fif-input="sexM"]');
    await male.scrollIntoViewIfNeeded();
    await male.click();
    await expect.poll(() => answersOf(submissionId).sex, { timeout: 10_000 }).toBe("M");
    await male.click(); // the same choice again clears it
    await expect.poll(() => answersOf(submissionId).sex || "", { timeout: 10_000 }).toBe("");
    // date of birth from the calendar picker -> DD / MMM / YYYY
    await page.locator('[data-fif-input="dobDay"]').focus();
    await page.locator("[data-fif-datepick]").fill("1990-02-28");
    await expect.poll(() => { const a = answersOf(submissionId); return [a.dobDay, a.dobMonth, a.dobYear].join(" "); }, { timeout: 10_000 }).toBe("28 FEB 1990");
    // an impossible date is refused by the server's rule too
    await page.locator('[data-fif-input="dobDay"]').fill("31");
    await page.keyboard.press("Escape");
    await expect.poll(() => answersOf(submissionId).dobDay, { timeout: 10_000 }).toBe("31");
    const bad = await api(page, `/api/bi-forms/${submissionId}/submit`, { method: "POST" });
    expect(bad.body.problems.some((p) => p.key === "dobDay" && p.code === "invalidDate")).toBe(true);
  });

  test("BOC04.QF.001: FIS-owned fields, alias rows, more than two children, consent names and signatures on the PDF", async ({ page }) => {
    test.setTimeout(300_000);
    const model = installFormAssets("BOC04.QF.001");
    await page.setViewportSize({ width: 1440, height: 950 });
    const { submissionId } = await openInteractive(page, { formId: "BOC04.QF.001", label: "uat-boc" });
    const layout = (await page.evaluate((id) => window.portalFetch(`/api/bi-forms/${id}/interactive-layout`).then((r) => r.json()), submissionId)).layout;
    // FIS-owned: shown as completed by FIS, never editable, never in a step
    for (const k of ["methodPersonal", "methodAuthorizedRep", "biAccreditationNumber", "nameOfAuthorizedRep"]) {
      const f = layout.fields.find((x) => x.key === k);
      expect(f.owner).toBe("staff");
      expect(layout.sections.some((s) => s.fieldKeys.includes(k))).toBe(false);
      await expect(page.locator(`.fif-field[data-field-key="${k}"]`)).toHaveAttribute("data-fis", "true");
      await expect(page.locator(`[data-fif-input="${k}"]`)).toHaveCount(0);
    }
    // server-side: a forged customer value is dropped
    const saved = await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers: { lastName: "TESTER", biAccreditationNumber: "FORGED-123", methodOfApplication: "Personal", nameOfAuthorizedRep: "FORGED" } }) });
    expect(saved.status).toBe(200);
    const st = answersOf(submissionId);
    expect(st.biAccreditationNumber).toBeUndefined();
    expect(st.methodOfApplication).toBeUndefined();
    expect(st.lastName).toBe("TESTER");
    // alias rows: first character in the FIRST box; spouse rows on their own rows
    const a1 = layout.fields.find((x) => x.key === "otherAlias1");
    expect(a1.colsPt[0]).toBeCloseTo(48.5, 1);
    expect(a1.nBoxes).toBe(41);
    const s1 = layout.fields.find((x) => x.key === "spouseAlias1"), s2 = layout.fields.find((x) => x.key === "spouseAlias2"), c1 = layout.fields.find((x) => x.key === "child1Name");
    expect(s1.rect.yPt + s1.rect.hPt).toBeLessThanOrEqual(s2.rect.yPt + 0.6);
    expect(s2.rect.yPt + s2.rect.hPt).toBeLessThan(c1.rect.yPt - 5); // clear of the children heading
    await page.reload();
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });

    // fill the whole form from the fictional sample (journey 19's approach)
    const S = model.sample;
    const fields = layout.fields.filter((f) => f.owner === "customer");
    const qs = Object.fromEntries(layout.questions.map((q) => [q.id, q]));
    const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const answers = {};
    for (const f of fields) {
      const q = qs[f.questionId] || {};
      if (f.source.type === "checkboxOption") { if (S[f.source.dataKey] === f.source.value) answers[f.source.dataKey] = f.source.value; continue; }
      const v = S[f.source.dataKey];
      if (v === undefined || v === null || v === "") continue;
      answers[f.source.dataKey] = q.datePart === "month" ? (MONTHS.find((m) => String(v).toUpperCase().startsWith(m)) || v) : v;
    }
    for (const q of layout.questions) if (q.type === "yesno" && typeof S[q.dataKey] === "boolean") answers[q.dataKey] = S[q.dataKey];
    Object.assign(answers, { otherAlias1: "MARIA DELA PAZ", spouseAlias1: "JUAN DELA PAZ", spouseAlias2: "JD PAZ", moreThanTwoChildren: true,
      additionalChildren: [{ childName: "TESTER, ANNA MARIE", childDobDay: "14", childDobMonth: "AUG", childDobYear: "2015" }, { childName: "TESTER, LUIS", childDobDay: "09", childDobMonth: "JAN", childDobYear: "2018" }] });
    let put = await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers }) });
    expect(put.status).toBe(200);
    // the sample data does not cover every required answer: fill fictional
    // placeholders for whatever the server still lists (same rule as submit)
    for (let round = 0; round < 3; round++) {
      const probe = await api(page, `/api/bi-forms/${submissionId}/submit`, { method: "POST" });
      const keys = (probe.body.problems || []).map((p) => p.key).filter((k) => !k.startsWith("__"));
      if (!keys.length) break;
      for (const k of keys) {
        const q = layout.questions.find((x) => x.dataKey === k || x.id === k);
        if (!q) continue;
        answers[q.dataKey] = q.type === "yesno" ? false : q.type === "select" ? q.options[0] : q.datePart === "day" ? "01" : q.datePart === "month" ? "JAN" : q.datePart === "year" ? "2000" : "TEST";
      }
      put = await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers }) });
    }
    await page.reload();
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
    // alias text starts in the first box
    await expect(page.locator('.fif-field[data-field-key="otherAlias1"] .fif-char[data-i="0"]')).toHaveText("M");
    // review: passport + signature, then submit
    await page.locator("[data-fif-step]").last().click();
    await completeSubmissionPrerequisitesUi(page, { signerName: "TESTER MARIA" });
    // signing binds to these answers: a change withdraws the signature
    await api(page, `/api/bi-forms/${submissionId}/draft`, { method: "PATCH", body: JSON.stringify({ answers: { ...answers, profession: "ENGINEER" } }) });
    const sigs = await api(page, `/api/bi-forms/${submissionId}/signatures`);
    expect(sigs.body.signatures).toEqual([]);
    await page.reload();
    await expect(page.locator("[data-fif-root]")).toBeVisible({ timeout: 15_000 });
    await page.locator("[data-fif-step]").last().click();
    await completeSubmissionPrerequisitesUi(page, { signerName: "TESTER MARIA" });
    const left = await api(page, `/api/bi-forms/${submissionId}/submit`, { method: "POST" });
    expect(left.body.problems || [], JSON.stringify(left.body.problems)).toEqual([]);
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 10_000 }).toBe("submitted");
    await shot(page, "08-boc-review-signed", { fullPage: true });

    // staff: tasks, FIS fields, approval, PDF
    await signInStaff(page);
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}`);
    await page.locator('form[action$="/start-review"] button[type="submit"]').click();
    await page.goto(`${WORKER_BASE}/staff/bi-forms/${submissionId}/interactive`);
    await expect(page.locator('[data-fif-task="supplementaryForm"]')).toContainText("2 additional children");
    await expect(page.locator('[data-fif-task="signature"]')).toContainText("Petitioner");
    await page.locator('[data-fif-input="methodAuthorizedRep"]').click();
    await page.locator('[data-fif-input="biAccreditationNumber"]').fill("CA-000000000");
    await page.locator('[data-fif-input="nameOfAuthorizedRep"]').fill("STAFF, FICTIONAL");
    await page.locator("[data-fif-staff-save]").click();
    await expect(page.locator('[data-fif-dirty="0"]')).toBeVisible({ timeout: 15_000 });
    await shot(page, "09-staff-boc", { fullPage: true });
    if (!hasRealOriginal("BOC04.QF.001")) return;
    await tickApprovalConfirmations(page);
    await page.locator("[data-fif-approve]").click();
    await expect.poll(() => submissionRow(submissionId).status, { timeout: 30_000 }).toBe("approved");
    const doc = d1Json(`SELECT id FROM documents WHERE bi_form_submission_id = '${submissionId}' AND kind = 'staff_pdf'`)[0];
    const pdf = await (await page.request.get(`${WORKER_BASE}/staff/bi-forms/${submissionId}/documents/${doc.id}/download`)).body();
    const tmp = path.join(os.tmpdir(), `fis-j20-${submissionId}.pdf`);
    fs.writeFileSync(tmp, pdf);
    try {
      const text = execFileSync("pdftotext", ["-layout", tmp, "-"], { encoding: "utf8" });
      expect(text).toContain("FOREIGN IMMIGRATION SERVICES"); // consent representative blank
      const signer = d1Json(`SELECT signer_name FROM bi_form_signatures WHERE submission_id = '${submissionId}' AND role = 'applicant' AND revoked_at IS NULL`)[0].signer_name;
      expect(text).toContain(signer.toUpperCase()); // printed name (signature line + consent blank)
      const squashed = text.replace(/\s+/g, "");
      expect(squashed).toContain("MARIADELAPAZ"); // alias, first box onwards
      expect(squashed).toContain("CA-000000000"); // staff-entered accreditation no.
      const images = execFileSync("pdfimages", ["-list", tmp], { encoding: "utf8" }).split("\n").filter((l) => /^\s*\d+\s+\d+\s+image/.test(l)).length;
      expect(images).toBeGreaterThanOrEqual(1); // the drawn signature
      if (ARTIFACTS) { fs.mkdirSync(ARTIFACTS, { recursive: true }); fs.copyFileSync(tmp, path.join(ARTIFACTS, "BOC04.QF.001-staff.pdf")); }
    } finally { fs.rmSync(tmp, { force: true }); }
  });

  test("Processing option: the radio and its label are clearly separated", async ({ page }) => {
    await page.goto("/instant-services/");
    const gap = await page.evaluate(() => {
      const label = document.createElement("label");
      label.className = "processing-tier-option";
      label.innerHTML = '<input type="radio" name="x"><span class="processing-tier-option__body"><span class="processing-tier-option__label">Express Processing</span></span>';
      const form = document.createElement("form"); form.className = "enquiry-form"; form.appendChild(label); document.body.appendChild(form);
      const r = label.querySelector("input").getBoundingClientRect(), t = label.querySelector(".processing-tier-option__label").getBoundingClientRect();
      return t.left - r.right;
    });
    expect(gap).toBeGreaterThanOrEqual(10);
  });
});

void PUBLIC_ORIGIN_HEADERS;
