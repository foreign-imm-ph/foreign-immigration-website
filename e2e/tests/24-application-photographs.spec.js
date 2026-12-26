// Journey 24 (Dec 2026): complimentary application photograph. An NTSP
// order (the official form asks for a recent 2x2 colour photo) gets a
// photo request in the Client Portal: on a phone the customer sees the
// illustrated instructions and the three choices and takes the photo with
// the camera input; staff review it, crop to 2 x 2 in at 600 px without
// upscaling, approve against the form's checklist and download the print
// sheet. The "photo" is a drawn cartoon face (fictional, not a person).
const fs = require("fs");
const path = require("path");
const { test, expect, devices } = require("@playwright/test");
const { ensureTestStaffAdmin, uniqueSuffix, signInStaff, beginGuestOrderAndSignIn, createActiveCheckoutServiceDirect, d1Json, WORKER_BASE } = require("../fixtures/testHelpers");
const { installFormAssets } = require("../fixtures/interactiveForms");
const { pdfPageSizes } = require("../../bi-forms-library/engine/lib/photo-print.js");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "photos") : null;
async function shot(target, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await target.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}

async function cartoonJpeg(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 1500; c.height = 2000;
    const g = c.getContext("2d");
    g.fillStyle = "#f4f4f2"; g.fillRect(0, 0, 1500, 2000);
    g.fillStyle = "#2f5d8a"; g.beginPath(); g.ellipse(750, 1900, 520, 420, 0, 0, Math.PI * 2); g.fill(); // shoulders
    g.fillStyle = "#e7c29f"; g.beginPath(); g.ellipse(750, 900, 300, 380, 0, 0, Math.PI * 2); g.fill(); // face
    g.fillStyle = "#3a2a1a"; g.beginPath(); g.ellipse(750, 620, 320, 170, 0, Math.PI, 0); g.fill(); // hair
    g.fillStyle = "#222"; [620, 880].forEach((x) => { g.beginPath(); g.arc(x, 860, 28, 0, Math.PI * 2); g.fill(); });
    g.strokeStyle = "#7a3b2e"; g.lineWidth = 14; g.beginPath(); g.moveTo(670, 1080); g.lineTo(830, 1080); g.stroke();
    return c.toDataURL("image/jpeg", 0.92).split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

test.describe("Journey 24: application photographs", () => {
  test.beforeAll(() => { ensureTestStaffAdmin(); });

  test("phone: options and instructions, camera capture; staff prepare at 600 px, approve, print sheet", async ({ browser, page }) => {
    test.setTimeout(240_000);
    installFormAssets("CCS-A-NTSP-2016");
    const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-photo-${uniqueSuffix()}`, biFormId: "CCS-A-NTSP-2016", title: "E2E NTSP (photo)" });

    // --- customer on a phone (Chromium with the iPhone 13 profile)
    const { defaultBrowserType, ...iphone } = devices["iPhone 13"];
    const ctx = await browser.newContext(iphone);
    const phone = await ctx.newPage();
    try {
      const { orderId } = await beginGuestOrderAndSignIn(phone, { serviceId, fullName: "Ana Lim Santos", emailPrefix: "e2e-j24" });
      await expect(phone.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
      const order = d1Json(`SELECT o.application_id, a.reference FROM checkout_orders o JOIN applications a ON a.id = o.application_id WHERE o.id = '${orderId}'`)[0];
      const req = d1Json(`SELECT id, photo_spec FROM document_requests WHERE application_id = '${order.application_id}' AND kind = 'photo'`);
      expect(req).toEqual([{ id: req[0].id, photo_spec: "2x2" }]);

      await phone.goto("/portal/");
      await phone.locator(`.portal-application-item:has-text("${order.reference}")`).click();
      const panel = phone.locator(`[data-photo-request="${req[0].id}"]`);
      await expect(panel).toContainText("prepared and printed by FIS at no extra charge");
      await expect(panel.locator(".portal-photo-tip")).toHaveCount(6);
      await expect(panel.locator('input[data-photo-mode="camera"]')).toHaveAttribute("capture", "user");
      await expect(panel.locator(".portal-photo-later")).toBeVisible();
      await shot(phone, "01-phone-photo-options-and-instructions", { fullPage: true });
      // "take a photo now": the camera input
      await panel.locator('input[data-photo-mode="camera"]').setInputFiles({ name: "camera-photo.jpg", mimeType: "image/jpeg", buffer: await cartoonJpeg(phone) });
      await expect(phone.locator(`[data-photo-request="${req[0].id}"] .portal-photo-ok`)).toBeVisible({ timeout: 15_000 });
      await shot(phone.locator(`[data-photo-request="${req[0].id}"]`), "02-phone-photo-uploaded");

      // --- staff
      await signInStaff(page);
      await page.goto(`${WORKER_BASE}/staff/applications/${order.application_id}`);
      await page.locator(`[data-photo-row="${req[0].id}"] a`).click();
      await expect(page.locator("[data-photo-form-requirement]")).toContainText("A scanned copy photo");
      await expect(page.locator("[data-photo-confirmed]")).toContainText("26 Dec 2026");
      await expect(page.locator("[data-photo-unverified]")).toHaveCount(0);
      await expect(page.locator("#ph-orig-size")).toHaveText("1500 × 2000 px", { timeout: 15_000 });
      await page.locator("#ph-zoom").fill("75");
      await page.locator("#ph-y").fill("30");
      await page.locator("#ph-b").fill("104");
      await expect(page.locator("[data-photo-resolution]")).toHaveAttribute("data-dpi", "300");
      await shot(page.locator("[data-photo-editor]"), "03-staff-crop-and-adjust");
      await page.locator("[data-photo-save]").click();
      await expect(page.locator("[data-photo-prepared]")).toContainText("600 × 600 px — 300 DPI", { timeout: 15_000 });
      for (const box of await page.locator('form[data-photo-approve] input[name="check"]').all()) await box.check();
      await page.locator('form[data-photo-approve] button[type="submit"]').click();
      await expect(page.locator('[data-photo-prepared][data-photo-approved="true"]')).toBeVisible();
      await shot(page.locator("[data-photo-prepared]"), "04-staff-approved-for-printing");
      const sheetUrl = await page.locator("[data-photo-print-sheet]").getAttribute("href");
      const pdf = await page.request.get(`${WORKER_BASE}${sheetUrl}`);
      expect(pdf.headers()["content-type"]).toBe("application/pdf");
      expect(await pdfPageSizes(new Uint8Array(await pdf.body()))).toEqual([{ width: 288, height: 432 }]);
      if (ARTIFACTS) fs.writeFileSync(path.join(ARTIFACTS, "05-print-sheet-4x6.pdf"), await pdf.body());
      // the original upload is unchanged and kept separately
      const docs = d1Json(`SELECT size_bytes FROM documents WHERE document_request_id = '${req[0].id}'`);
      const prep = d1Json(`SELECT width_px, effective_dpi, meets_print_resolution, source_document_id FROM photo_preparations WHERE document_request_id = '${req[0].id}' AND superseded_at IS NULL`)[0];
      expect(docs.length).toBe(1);
      expect(prep).toMatchObject({ width_px: 600, effective_dpi: 300, meets_print_resolution: 1 });
    } finally {
      await ctx.close();
    }
  });
});
