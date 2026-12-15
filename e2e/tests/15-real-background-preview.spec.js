// Journey 15: the live official-form preview renders with the REAL
// pre-rendered backgrounds, including every two-page form.
//
// Every other journey uses a synthetic 1x1 background, which can never
// reproduce resource problems. In October 2026 the real 300 DPI
// two-page backgrounds crashed the Worker during preview composition;
// commit 593c4ec lowered the preview DPI to 144. This journey exercises
// the real assets so that regression can't come back unnoticed.
//
// Confidential-asset policy (same as journeys 9/10/12/13): the real
// backgrounds are generated locally from the private BI originals
// (bi-forms-library/engine/scripts/generate-blank-backgrounds.js) and
// are never committed. Set FIS_BI_BACKGROUNDS_DIR to a directory of
// <formId>.png files to run it; without it, every test skips.
const { test, expect } = require("@playwright/test");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { beginGuestOrderAndSignIn, createActiveCheckoutServiceDirect, uniqueSuffix,
  chooseClassicQuestionnaire,
} = require("../fixtures/testHelpers");

const WORKER_DIR = path.join(__dirname, "..", "..", "worker");
const BACKGROUNDS_DIR = process.env.FIS_BI_BACKGROUNDS_DIR;

// All four two-page forms, plus one single-page control.
const FORMS = ["BOC04.QF.001", "BOC04.QF.002", "CGAF-002-Rev3", "CGAF-003-Rev 2", "CCS-A-CDR-2016"];

function backgroundPath(formId) {
  return BACKGROUNDS_DIR && path.join(BACKGROUNDS_DIR, `${formId}.png`);
}

for (const formId of FORMS) {
  const bg = backgroundPath(formId);
  const skipReason = !bg ? "FIS_BI_BACKGROUNDS_DIR not set" : !fs.existsSync(bg) ? `no background at ${bg}` : null;

  test(`${formId}: live preview renders with the real background`, async ({ page }) => {
    test.skip(!!skipReason, skipReason || "");
    test.setTimeout(90_000);
    execFileSync(
      "npx",
      ["wrangler", "r2", "object", "put", `fis-bi-forms-library/backgrounds/${formId}.png`, "--local", "--file", bg, "--content-type", "image/png"],
      { cwd: WORKER_DIR, encoding: "utf8", stdio: "pipe" }
    );
    const serviceId = createActiveCheckoutServiceDirect({ serviceSlug: `e2e-real-bg-${uniqueSuffix()}`, biFormId: formId, title: `E2E Real Background ${formId}` });
    await page.setViewportSize({ width: 1280, height: 900 });
    await beginGuestOrderAndSignIn(page, { serviceId, fullName: "E2E Real Background Tester", emailPrefix: "e2e-j15" });
    await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
    await chooseClassicQuestionnaire(page);

    const img = page.locator(".portal-bi-form-preview-img");
    await expect(img).toBeVisible({ timeout: 45_000 });
    // A real 144 DPI background is 1224px wide; the synthetic stand-in is 1px.
    await expect.poll(() => img.evaluate((el) => el.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(1000);
    await expect(page.locator(".portal-bi-form-preview-status")).toHaveText("");
    await expect(page.locator(".portal-bi-form-preview-enlarge")).toBeEnabled();
  });
}
