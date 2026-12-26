// Journey 23 (Dec 2026 launch): a staff-fulfilled service with supporting-
// document requirements and post-purchase instructions is bought online;
// staff see it on the "Today" dashboard, verify the QR Ph payment with the
// statement reference, and find it on the reconciliation page; the order
// confirmation email attempt is in the email log. Fictional data only.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const {
  ensureTestStaffAdmin, uniqueSuffix, signInStaff, createAndActivateOffering, beginGuestOrderAndSignIn,
  selectProcessingTierIfPresent, uploadSyntheticPaymentProof, d1Json, WORKER_BASE, SITE_BASE,
} = require("../fixtures/testHelpers");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "launch") : null;
async function shot(target, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await target.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}

test.describe("Journey 23: launch operations", () => {
  test.beforeAll(() => { ensureTestStaffAdmin(); });

  test("requirements and instructions, dashboard, QR Ph verification and reconciliation, email log", async ({ page }) => {
    test.setTimeout(240_000);
    const slug = `e2e-launch-${uniqueSuffix()}`;
    await signInStaff(page);
    const serviceId = await createAndActivateOffering(page, { offeringType: "document_manual", slug, biFormId: "e2e-manual-reference", serviceFeeAmount: "1500.00", title: "E2E Staff-Fulfilled Service", supportsDelivery: false });

    // catalogue: a supporting-document requirement and the after-purchase instructions
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/${serviceId}`);
    const reqForm = page.locator('form[action$="/requirements"]');
    await reqForm.locator('input[name="label_en"]').fill("Copy of your current visa (fictional requirement)");
    await reqForm.locator("button").click();
    await page.locator('textarea[name="instructions_en"]').fill("FIS will review your documents and contact you within one business day. (Fictional instructions for testing.)");
    await page.locator('form[action$="/instructions"] button').click();
    await expect(page.locator("[data-service-requirements]")).toContainText("Copy of your current visa");
    await shot(page.locator("[data-service-requirements]"), "01-catalogue-requirements");
    // the English after-purchase instructions are an approved term (Dec 2026): changing them on a
    // live service takes it off sale until an administrator approves the new wording
    await expect(page.locator("[data-approval-cleared]")).toContainText("post-purchase instructions");
    for (const st of ["approved", "active"]) await page.locator(`form[action$="/status"] input[value="${st}"]`).locator("xpath=..").locator("button").click();
    await expect(page.locator("[data-approval-cleared]")).toHaveCount(0);

    // the customer buys it online (no questionnaire), uploads the payment proof
    const { orderId } = await beginGuestOrderAndSignIn(page, { serviceId, fullName: "Ana Lim Santos", emailPrefix: "e2e-j23" });
    await selectProcessingTierIfPresent(page);
    await expect(page.locator("text=Request Submitted")).toBeVisible({ timeout: 15_000 });
    await page.click("#instant-services-confirm-pay");
    await expect(page.locator("#instant-services-qr-image")).toBeVisible({ timeout: 15_000 });
    await uploadSyntheticPaymentProof(page);
    await expect(page.locator("text=Your Payment Has Been Submitted for Verification")).toBeVisible({ timeout: 15_000 });
    const order = d1Json(`SELECT application_id FROM checkout_orders WHERE id = '${orderId}'`)[0];
    const reqs = d1Json(`SELECT label, client_visible FROM document_requests WHERE application_id = '${order.application_id}'`);
    expect(reqs).toEqual([{ label: "Copy of your current visa (fictional requirement)", client_visible: 1 }]);
    // receipt: what happens next
    await page.goto(`${SITE_BASE}/instant-services/receipt/?order=${orderId}&lang=en`);
    await expect(page.locator("[data-receipt-next-steps]")).toContainText("contact you within one business day");
    await shot(page.locator("[data-receipt-next-steps]"), "02-receipt-next-steps");

    // staff: the dashboard lists the payment; verification records the statement line
    await signInStaff(page);
    await page.goto(`${WORKER_BASE}/staff/`);
    // oldest first (the local database keeps earlier test orders): the
    // queue counts it, and the full list links to the order
    const payments = page.locator('[data-dash="payments"]');
    await expect(payments.locator("[data-dash-count]")).not.toHaveText("0");
    await shot(page, "03-staff-today-dashboard", { fullPage: true });
    await payments.locator('a:has-text("Open the full list")').click();
    await expect(page.locator(`a[href="/staff/instant-services/orders/${orderId}"]`)).toBeVisible();
    await page.goto(`${WORKER_BASE}/staff/instant-services/orders/${orderId}`);
    const verify = page.locator('form[action$="/verify"]');
    await expect(verify.locator('input[name="receivedAmount"]')).toHaveValue("1500.00");
    const ref = `QRPH-E2E-${Date.now()}`;
    await verify.locator('input[name="paymentReference"]').fill(ref);
    await verify.locator('input[name="receivedVia"]').fill("Fictional Bank");
    await shot(verify, "04-verify-with-statement-reference");
    await verify.locator('button[type="submit"]').click();
    await expect(page.locator("[data-payment-recorded]")).toContainText(ref);

    // reconciliation: listed, exported, marked reconciled by an admin
    await page.goto(`${WORKER_BASE}/staff/operations/payments`);
    const row = page.locator(`tr:has-text("${ref}")`);
    await expect(row).toContainText("₱1500.00");
    await row.locator('input[type="checkbox"]').check();
    await page.locator('#recon-form button').click();
    await expect(page.locator(`tr:has-text("${ref}")`)).toHaveAttribute("data-reconciled", "true");
    await shot(page, "05-qrph-reconciliation", { fullPage: true });

    // the order confirmation attempt is in the email log (no provider key locally)
    await page.goto(`${WORKER_BASE}/staff/operations/emails`);
    await expect(page.locator('[data-email-provider="missing"]')).toBeVisible();
    await expect(page.locator('tr[data-email-status="not_configured"]').filter({ hasText: "instant_services_confirmation" }).first()).toBeVisible();
    await shot(page, "06-email-log", { fullPage: true });
  });
});
