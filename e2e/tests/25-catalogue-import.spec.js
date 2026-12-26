// Journey 25 (Dec 2026): catalogue bulk import through the Staff Portal --
// upload, preview with errors, corrected upload, apply as inactive drafts,
// export, roll back. Fictional services and placeholder amounts only.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { ensureTestStaffAdmin, uniqueSuffix, signInStaff, d1Json, WORKER_BASE } = require("../fixtures/testHelpers");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "catalogue-import") : null;
async function shot(target, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await target.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}
const L = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const content = (t) => Object.fromEntries(L.map((l) => [l, { title: `${t} [${l}]`, shortDescription: "Fictional service for import testing.", eligibilityText: "Testing only.", postPurchaseInstructions: "Fictional next steps." }]));

test.describe("Journey 25: catalogue import", () => {
  test.beforeAll(() => { ensureTestStaffAdmin(); });

  test("upload, preview, apply as inactive drafts, export, roll back", async ({ page }) => {
    test.setTimeout(120_000);
    const s = uniqueSuffix().toLowerCase().replace(/[^a-z0-9]/g, "").slice(-8);
    const services = [
      { id: `e2e-imp-doc-${s}`, serviceSlug: "motions-blacklist", offeringType: "document_automated", biFormId: "CCS-A-NTSP-2016", processing: { express: { enabled: false }, regular: { enabled: true, price: "1000.00", minBusinessDays: 5, maxBusinessDays: 7 } }, content: content(`E2E import NTSP ${s}`), requirements: [{ kind: "photo", photoSpec: "2x2", label: { en: "2x2 photo" } }, { kind: "document", label: { en: "Passport bio page (fictional)" } }] },
      { id: `e2e-imp-enq-${s}`, serviceSlug: "complex-tailored", offeringType: "enquiry_service", content: content(`E2E import enquiry ${s}`) },
    ];
    await signInStaff(page);
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/`);
    await page.locator("[data-catalogue-import-link]").click();

    // a file with an error: preview only, nothing applied
    const bad = { formatVersion: 1, services: [{ ...services[0], processing: { regular: { enabled: true, price: "1000.005", minBusinessDays: 5, maxBusinessDays: 7 } } }] };
    await page.setInputFiles('form[data-import-upload] input[type="file"]', { name: "catalogue-with-error.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(bad)) });
    await page.locator('form[data-import-upload] button[type="submit"]').click();
    await expect(page.locator('[data-import-error="true"]')).toContainText("not an exact PHP amount");
    await expect(page.locator("[data-import-apply]")).toHaveCount(0);
    await shot(page, "01-preview-with-error", { fullPage: true });

    // corrected file
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/import`);
    await page.setInputFiles('form[data-import-upload] input[type="file"]', { name: "catalogue.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ formatVersion: 1, services })) });
    await page.locator('form[data-import-upload] button[type="submit"]').click();
    await expect(page.locator("[data-import-counts]")).toContainText("2 new");
    // NTSP requests its own 2x2 photograph: the service-level duplicate is flagged and not stored
    await expect(page.locator("body")).toContainText("already requires this photograph");
    await shot(page, "02-preview-ok", { fullPage: true });
    await page.locator('form[data-import-apply] button').click();
    await expect(page.locator("[data-import-status]")).toHaveText("applied");
    const rows = d1Json(`SELECT id, active, offering_status, regular_price_php_centavos FROM checkout_services WHERE id LIKE 'e2e-imp-%-${s}' ORDER BY id`);
    expect(rows).toEqual([
      { id: `e2e-imp-doc-${s}`, active: 0, offering_status: "draft", regular_price_php_centavos: 100000 },
      { id: `e2e-imp-enq-${s}`, active: 0, offering_status: "draft", regular_price_php_centavos: null },
    ]);
    // the catalogue page shows the imported draft with its requirement
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/e2e-imp-doc-${s}`);
    await expect(page.locator("[data-service-requirements]")).toContainText("Passport bio page (fictional)");
    await expect(page.locator("[data-service-requirements]")).not.toContainText("2x2 photo");
    // export contains it
    const exp = await (await page.request.get(`${WORKER_BASE}/staff/instant-services/catalogue/export.json`)).json();
    expect(exp.services.find((x) => x.id === `e2e-imp-doc-${s}`).processing.regular.price).toBe("1000.00");

    // roll back
    await page.goBack();
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/import`);
    await page.locator(`tr[data-import-status="applied"] a`).first().click();
    await page.locator('form[data-import-rollback] button').click();
    await expect(page.locator("[data-import-rollback-report]")).toContainText("2 new services removed");
    expect(d1Json(`SELECT COUNT(*) AS n FROM checkout_services WHERE id LIKE 'e2e-imp-%-${s}'`)[0].n).toBe(0);
    await shot(page, "03-rolled-back", { fullPage: true });
  });
});
