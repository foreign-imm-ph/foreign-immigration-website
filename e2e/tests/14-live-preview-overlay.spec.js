// Journey 14: the live official-form preview panel must never trap the
// customer or show a broken placeholder.
//
// Regression coverage for three defects found in December 2026:
//   1. `.portal-bi-form-preview-img { display: block }` overrode the
//      HTML `hidden` attribute, so an unavailable preview's empty <img>
//      rendered its alt text ("Official Form Preview") as a stray label.
//   2. The "Enlarge" overlay is a fixed full-viewport layer that covered
//      the only control able to close it (no close button, Escape or
//      backdrop click) -- opened with no image, it was an inescapable dark
//      grey screen.
//   3. On mobile, once expanded, the "Hide preview" toggle was hidden by
//      CSS, so the panel could not be collapsed again.
const { test, expect } = require("@playwright/test");
const { execFileSync } = require("child_process");
const path = require("path");
const {
  beginGuestOrderAndSignIn,
  createActiveCheckoutServiceDirect,
  uniqueSuffix,
  uploadSyntheticBiFormBackground,
  chooseClassicQuestionnaire,
} = require("../fixtures/testHelpers");

const WORKER_DIR = path.join(__dirname, "..", "..", "worker");

// No other journey uploads a background for this form; delete any left
// over from a manual run so "unavailable" is deterministic.
const UNAVAILABLE_FORM_ID = "2014-13-002";
const AVAILABLE_FORM_ID = "CCS-A-CDR-2016";

function deleteLocalBackground(formId) {
  try {
    execFileSync("npx", ["wrangler", "r2", "object", "delete", `fis-bi-forms-library/backgrounds/${formId}.png`, "--local"], {
      cwd: WORKER_DIR,
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch {
    // Already absent.
  }
}

async function openSelfServiceWizard(page, { formId, label }) {
  const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-preview-overlay-${uniqueSuffix()}`, biFormId: formId, title: `E2E Preview Overlay ${label}` });
  await beginGuestOrderAndSignIn(page, { serviceId, fullName: "E2E Preview Overlay Tester", emailPrefix: `e2e-j14-${label}` });
  await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
  await chooseClassicQuestionnaire(page);
}

test.describe("Journey 14: live preview panel never traps the customer", () => {
  test.beforeAll(() => {
    deleteLocalBackground(UNAVAILABLE_FORM_ID);
    uploadSyntheticBiFormBackground(AVAILABLE_FORM_ID);
  });

  test("unavailable preview: no stray label, enlarge disabled, questionnaire still usable", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openSelfServiceWizard(page, { formId: UNAVAILABLE_FORM_ID, label: "unavail" });

    const status = page.locator(".portal-bi-form-preview-status");
    await expect(status).toHaveText(/isn't available/i, { timeout: 15_000 });
    await expect(page.locator(".portal-bi-form-preview-img")).toBeHidden();
    await expect(page.locator(".portal-bi-form-preview-enlarge")).toBeDisabled();
    await expect(page.locator(".portal-bi-form-preview-imgwrap.is-enlarged")).toHaveCount(0);

    // The questionnaire itself is unaffected.
    const firstField = page.locator(".portal-wizard-step-form [data-answer-key]").first();
    await firstField.fill("Santos");
    await expect(firstField).toHaveValue("Santos");
  });

  test("desktop: enlarge opens a closable dialog (button, Escape, backdrop)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openSelfServiceWizard(page, { formId: AVAILABLE_FORM_ID, label: "desk" });

    const enlarge = page.locator(".portal-bi-form-preview-enlarge");
    await expect(enlarge).toBeEnabled({ timeout: 15_000 });
    const wrap = page.locator(".portal-bi-form-preview-imgwrap");
    const close = page.locator(".portal-bi-form-preview-close");

    await enlarge.click();
    await expect(wrap).toHaveClass(/is-enlarged/);
    await expect(wrap).toHaveAttribute("role", "dialog");
    await expect(close).toBeVisible();
    await expect(close).toBeFocused();
    await close.click();
    await expect(wrap).not.toHaveClass(/is-enlarged/);
    await expect(enlarge).toBeFocused();

    await enlarge.click();
    await expect(wrap).toHaveClass(/is-enlarged/);
    await page.keyboard.press("Escape");
    await expect(wrap).not.toHaveClass(/is-enlarged/);

    await enlarge.click();
    await expect(wrap).toHaveClass(/is-enlarged/);
    await wrap.click({ position: { x: 5, y: 5 } });
    await expect(wrap).not.toHaveClass(/is-enlarged/);
  });

  test("mobile: preview can be expanded and collapsed again", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSelfServiceWizard(page, { formId: AVAILABLE_FORM_ID, label: "mob" });

    const panel = page.locator(".portal-bi-form-live-preview");
    const toggle = page.locator(".portal-bi-form-preview-toggle");
    await expect(panel).not.toHaveClass(/is-expanded/);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    await expect(panel).toHaveClass(/is-expanded/);
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await toggle.click();
    await expect(panel).not.toHaveClass(/is-expanded/);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
