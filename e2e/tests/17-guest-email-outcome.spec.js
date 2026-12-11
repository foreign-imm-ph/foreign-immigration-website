// Journey 17: guest checkout never claims a confirmation email was sent
// when it wasn't.
//
// The local Worker has no RESEND_API_KEY, so every send fails -- the
// page must say so honestly (with the address used, a retry, and a way
// to correct the address), never "We've sent a confirmation link".
const { test, expect } = require("@playwright/test");
const { SITE_BASE, routeApiToLocalWorker, createActiveCheckoutServiceDirect, uniqueSuffix } = require("../fixtures/testHelpers");

test("a failed confirmation send is reported honestly, with retry and change-email", async ({ page }) => {
  const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-email-outcome-${uniqueSuffix()}`, title: "E2E Email Outcome" });
  await routeApiToLocalWorker(page);
  await page.goto(`${SITE_BASE}/instant-services/apply/?service=${encodeURIComponent(serviceId)}`);

  const email = `e2e-j17-${uniqueSuffix()}@example.test`;
  await page.fill("#fullName", "E2E Email Outcome Tester");
  await page.fill("#email", email);
  await page.waitForTimeout(500);
  await page.click('#instant-services-guest-form button[type="submit"]');

  const state = page.locator(".instant-services-email-state");
  await expect(state).toHaveAttribute("data-email-sent", "false", { timeout: 15_000 });
  await expect(state.locator("h2")).toHaveText("We Couldn't Send Your Confirmation Email");
  await expect(state).toContainText(email);
  await expect(page.locator("body")).not.toContainText("We've sent a confirmation link");

  // Retrying still fails locally and stays on the honest screen.
  await page.click(".instant-services-resend");
  await expect(state).toHaveAttribute("data-email-sent", "false");

  // Changing the address returns to the guest details form.
  await page.click(".instant-services-change-email");
  await expect(page.locator("#instant-services-guest-form")).toBeVisible();
});

test("the email-link landing page speaks the customer's language, including for a bad link", async ({ page }) => {
  await routeApiToLocalWorker(page);
  await page.goto(`${SITE_BASE}/instant-services/verify/?token=not-a-real-token&order=nope&lang=ja`);
  await expect(page.locator("#instant-services-verify-status")).toHaveText(/無効か、有効期限が切れています/, { timeout: 15_000 });
  await expect(page.locator("h1")).toHaveText("お申し込みを確認しています");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");

  await page.goto(`${SITE_BASE}/instant-services/verify/?lang=ko`);
  await expect(page.locator("#instant-services-verify-status")).toHaveText(/온라인 주문·예약/);
});
