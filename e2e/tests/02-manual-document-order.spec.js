// Journey 2: a staff-processed ("manual") document order -- no automated
// questionnaire exists for this offering type, so once the guest's
// request exists it goes straight to the processing-option step (this
// offering type also uses processing tiers, like Journey 1's), then
// delivery address, review, and a simulated payment-proof upload.
const { test, expect } = require("@playwright/test");
const {
  ensureTestStaffAdmin,
  uniqueSuffix,
  signInStaff,
  createAndActivateOffering,
  beginGuestOrderAndSignIn,
  selectProcessingTierIfPresent,
  uploadSyntheticPaymentProof,
  d1Json,
  SITE_BASE,
} = require("../fixtures/testHelpers");

test.describe("Journey 2: manual document order", () => {
  test.beforeAll(() => {
    ensureTestStaffAdmin();
  });

  test("guest orders a staff-processed document with no automated questionnaire", async ({ page }) => {
    const slug = `e2e-manual-doc-${uniqueSuffix()}`;

    await signInStaff(page);
    const serviceId = await createAndActivateOffering(page, {
      offeringType: "document_manual",
      slug,
      biFormId: "e2e-manual-reference",
      serviceFeeAmount: "2800.00",
      title: "E2E Staff-Processed Document",
      supportsDelivery: true,
    });

    // stated scope of the all-inclusive price (owner decision IMP-04; fictional wording)
    d1Json(`UPDATE checkout_service_i18n SET inclusions_text = 'Government fee for one fictional document', exclusions_text = 'Additional fictional documents' WHERE service_id = '${serviceId}' AND lang = 'en'`);

    const { orderId } = await beginGuestOrderAndSignIn(page, {
      serviceId,
      fullName: "E2E Journey2 Tester",
      emailPrefix: "e2e-j2",
    });

    // No questionnaire -- straight to the processing-option step, then delivery address.
    await selectProcessingTierIfPresent(page);
    await page.waitForSelector("#instant-services-delivery-form", { timeout: 15_000 });
    await page.fill("#recipientName", "E2E Test Recipient Two");
    await page.fill("#phone", "+63 900 000 0001");
    await page.fill("#country", "Philippines");
    await page.fill("#city", "Quezon City");
    await page.fill("#addressLine1", "456 Test Avenue");
    await page.click('#instant-services-delivery-form button[type="submit"]');

    await expect(page.locator("text=Request Submitted")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-review-scope]")).toContainText("Government fee for one fictional document");
    await expect(page.locator("[data-review-scope]")).toContainText("quoted and agreed with you before any additional charge");
    await page.click("#instant-services-confirm-pay");
    await expect(page.locator("#instant-services-qr-image")).toBeVisible({ timeout: 15_000 });

    await uploadSyntheticPaymentProof(page);
    await expect(page.locator("text=Your Payment Has Been Submitted for Verification")).toBeVisible({ timeout: 15_000 });

    const orderRows = d1Json(`SELECT status, bi_form_submission_id, application_id FROM checkout_orders WHERE id = '${orderId}'`);
    expect(orderRows[0].status).toBe("awaiting_verification");
    expect(orderRows[0].bi_form_submission_id).toBeFalsy(); // manual document: no automated form at all
    expect(orderRows[0].application_id).toBeTruthy();
    // the receipt shows the scope as agreed when the price was frozen
    await page.goto(`${SITE_BASE}/instant-services/receipt/?order=${orderId}&lang=en`);
    await expect(page.locator("[data-receipt-scope]")).toContainText("Additional fictional documents");
  });
});
