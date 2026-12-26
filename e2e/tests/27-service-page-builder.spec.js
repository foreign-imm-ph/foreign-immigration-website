// Journey 27 (Dec 2026): self-service catalogue management -- guided
// creation, dashboard, the visual service-page builder (photo upload,
// drag-and-drop and button reordering, galleries, cover photograph,
// languages, drafts reopened, desktop / mobile / card previews), publication,
// and the public service page and catalogue card. Fictional service,
// placeholder amounts and generated test images only.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { ensureTestStaffAdmin, uniqueSuffix, signInStaff, routeApiToLocalWorker, d1Json, WORKER_BASE } = require("../fixtures/testHelpers");

const ARTIFACTS = process.env.FIS_E2E_ARTIFACT_DIR ? path.join(process.env.FIS_E2E_ARTIFACT_DIR, "service-page-builder") : null;
async function shot(target, name, opts = {}) {
  if (!ARTIFACTS) return;
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await target.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), ...opts });
}
const IMG = (n) => path.join(__dirname, "..", "fixtures", "marketing", n);
const types = (page) => page.locator("[data-pb-blocks] > li").evaluateAll((els) => els.map((e) => e.getAttribute("data-type")));

test.describe("Journey 27: catalogue management and service-page builder", () => {
  let serviceId = null;
  test.beforeAll(() => ensureTestStaffAdmin());
  test.afterAll(() => { if (serviceId) d1Json(`UPDATE checkout_services SET active = 0, offering_status = 'paused' WHERE id = '${serviceId}'`); });

  test("guided creation, builder with photographs, drafts, previews, publication, public page", async ({ page }) => {
    test.setTimeout(300_000);
    page.on("dialog", (d) => d.accept());
    const s = uniqueSuffix().toLowerCase().replace(/[^a-z0-9]/g, "").slice(-6);
    await signInStaff(page);
    await page.setViewportSize({ width: 1440, height: 1000 });

    // ---- guided creation: one step at a time, only the relevant pricing section
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/new`);
    await expect(page.locator("[data-guided-steps]")).toBeVisible();
    await page.fill('[name="title_en"]', `E2E Builder Service ${s}`);
    await expect(page.locator('[name="serviceId"]')).toHaveValue(`svc-e2e-builder-service-${s}`);
    serviceId = await page.inputValue('[name="serviceId"]');
    await page.fill('[name="shortDescription_en"]', "A fictional service used to test the page builder.");
    await page.fill('[name="eligibilityText_en"]', "Fictional applicants only.");
    await page.fill('[name="inclusionsText_en"]', "Preparation of the application\nFiling at the office");
    await page.fill('[name="exclusionsText_en"]', "Government processing time");
    await shot(page, "01-guided-identity", { fullPage: true });
    await page.click("[data-guided-next]");
    await page.selectOption('[name="offeringType"]', "document_manual");
    await page.fill('[name="serviceSlug"]', "work-visas");
    await page.selectOption('[name="processingBasis"]', "fis_preparation_and_filing");
    await page.click("[data-guided-next]");
    await expect(page.locator("#section-tiers")).toBeVisible();
    await expect(page.locator("#section-components")).toBeHidden();
    await page.check('[name="regularEnabled"]');
    await page.fill('[name="regularPrice"]', "1234.00");
    await page.fill('[name="regularMinDays"]', "3");
    await page.fill('[name="regularMaxDays"]', "5");
    await page.uncheck('[name="expressEnabled"]');
    await shot(page, "02-guided-prices", { fullPage: true });
    await page.click("[data-guided-next]");
    await page.click("[data-guided-next]");
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`/catalogue/${serviceId}$`));

    // ---- dashboard search and filters
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/?q=${encodeURIComponent(`E2E Builder Service ${s}`)}&type=document_manual`);
    await expect(page.locator(`[data-dashboard-service="${serviceId}"]`)).toContainText("₱1,234.00");
    await shot(page, "03-dashboard", { fullPage: true });

    // ---- builder: default layout, upload three photographs
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/${serviceId}/page`);
    await expect(page.locator("[data-pb-blocks] > li")).toHaveCount(4);
    expect(await types(page)).toEqual(["order", "eligibility", "scope", "requirements"]);
    const before = await page.locator("[data-pb-library] [data-pick]").count();
    await page.setInputFiles("[data-pb-files]", [IMG("fictional-office.jpg"), IMG("fictional-desk.jpg"), IMG("fictional-team.jpg")]);
    await expect(page.locator("[data-pb-msg]")).toContainText("3 uploaded", { timeout: 30_000 });
    await expect(page.locator("[data-pb-library] [data-pick]")).toHaveCount(before + 3);
    const thumbs = page.locator("[data-pb-library] [data-pick]");

    // cover photograph by keyboard-accessible "Choose photo"
    await page.locator('[data-pb-cover] [data-choose="cover"]').click();
    await thumbs.nth(2).click();
    await expect(page.locator('[data-pb-cover] [data-slot="cover"] img')).toBeVisible();
    await page.fill('[data-pb-cover] [data-text="alt"]', "Fictional office front");

    // heading, gallery (drag two photographs in), photograph (drag one onto it)
    await page.click('[data-add="heading"]');
    await page.fill('[data-block="4"] [data-text="text"]', "Why choose FIS for this fictional service");
    await page.click('[data-add="gallery"]');
    await thumbs.nth(0).dragTo(page.locator('[data-slot="add:5"]'));
    await thumbs.nth(1).dragTo(page.locator('[data-slot="add:5"]'));
    await expect(page.locator('[data-block="5"] .pb-item')).toHaveCount(2);
    await page.click('[data-add="image"]');
    await thumbs.nth(2).dragTo(page.locator('[data-slot="block:6"]'));
    await expect(page.locator('[data-slot="block:6"] img')).toBeVisible();
    await page.fill('[data-block="6"] [data-text="alt"]', "Fictional team at work");
    await page.selectOption('[data-block="6"] [data-opt="width"]', "half");

    // reorder: heading to the top with the buttons, photograph next to it by dragging
    for (let i = 4; i > 0; i--) await page.locator(`[data-block="${i}"] [data-move][data-dir="-1"]`).click();
    expect((await types(page))[0]).toBe("heading");
    // collapse the open blocks so source and target are on screen together, then drag
    for (const t of ["heading", "gallery", "image"]) { const tg = page.locator(`[data-pb-blocks] > li[data-type="${t}"] [data-toggle]`); if ((await tg.getAttribute("aria-expanded")) === "true") await tg.click(); }
    await page.locator('[data-drag-block="6"] .pb-handle').dragTo(page.locator('[data-block="1"]'));
    expect(await types(page)).toEqual(["heading", "image", "order", "eligibility", "scope", "requirements", "gallery"]);
    // gallery: second photograph first (button), the order panel cannot be removed
    await page.click('[data-pb-blocks] > li[data-type="gallery"] [data-toggle]');
    const gal = page.locator('[data-pb-blocks] > li[data-type="gallery"]');
    const firstSrc = await gal.locator(".pb-item img").first().getAttribute("src");
    await gal.locator(".pb-item").first().locator('[data-item-move][data-dir="1"]').click();
    expect(await page.locator('[data-pb-blocks] > li[data-type="gallery"] .pb-item img').nth(1).getAttribute("src")).toBe(firstSrc);
    await expect(page.locator('[data-pb-blocks] > li[data-type="order"] [data-del]')).toHaveCount(0);

    // save a draft, reopen it
    await page.click("[data-pb-save]");
    await expect(page.locator("[data-pb-status]")).toContainText("Draft saved", { timeout: 15_000 });
    await page.reload();
    await expect(page.locator("[data-pb-blocks] > li")).toHaveCount(7);
    expect(await types(page)).toEqual(["heading", "image", "order", "eligibility", "scope", "requirements", "gallery"]);
    await expect(page.locator('[data-pb-cover] [data-slot="cover"] img')).toBeVisible();

    // languages: Korean heading; a very long Vietnamese heading must not overflow on a phone
    await page.click('[data-lang="ko"]');
    await page.click('[data-pb-blocks] > li[data-type="heading"] [data-toggle]');
    await page.fill('[data-block="0"] [data-text="text"]', "이 가상 서비스를 FIS에 맡기는 이유");
    await page.click('[data-lang="vi"]');
    await page.fill('[data-block="0"] [data-text="text"]', "Vì sao chọn FIS cho dịch vụ hư cấu này: " + "Khôngkhoảngtrắngtrongtừrấtdài".repeat(4));
    await page.click("[data-pb-save]");
    await expect(page.locator("[data-pb-status]")).toContainText("Draft saved", { timeout: 15_000 });

    // previews: desktop, mobile (Vietnamese), catalogue card
    const frame = page.frameLocator("[data-pb-frame]");
    await page.selectOption("[data-pb-preview-lang]", "en");
    await expect(frame.locator("h1")).toHaveText(`E2E Builder Service ${s}`, { timeout: 20_000 });
    await expect(frame.locator(".svc-preview-banner")).toBeVisible();
    await expect(frame.locator("[data-order-panel]")).toContainText("₱1,234.00");
    await expect(frame.locator("[data-included]")).toContainText("Filing at the office");
    await shot(page, "04-builder-desktop-preview", { fullPage: false });
    await page.click('[data-device="mobile"]');
    await page.selectOption("[data-pb-preview-lang]", "vi");
    await expect(frame.locator("h2.svc-h").first()).toContainText("Vì sao chọn FIS", { timeout: 20_000 });
    const overflow = await page.frame({ url: /instant-services\/service/ }).evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await shot(page, "05-builder-mobile-preview-vi", { fullPage: false });
    await page.click('[data-device="card"]');
    await page.selectOption("[data-pb-preview-lang]", "en");
    await expect(frame.locator("[data-card-preview] img")).toBeVisible({ timeout: 20_000 });
    await shot(page, "06-builder-card-preview", { fullPage: false });

    // admin on a phone: still usable with the buttons
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('[data-block="1"] [data-move][data-dir="-1"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await shot(page, "07-builder-on-phone", { fullPage: false });
    await page.setViewportSize({ width: 1440, height: 1000 });

    // publish the page, approve and activate the service (existing workflow)
    await page.click("[data-pb-publish]");
    await expect(page.locator("[data-pb-published]")).toContainText("Published", { timeout: 15_000 });
    await page.goto(`${WORKER_BASE}/staff/instant-services/catalogue/${serviceId}`);
    for (const st of ["approved", "active"]) await page.locator(`form[action$="/status"] input[value="${st}"]`).locator("xpath=..").locator("button").click();
    await expect(page.locator(".status").first()).toHaveText("active");

    // public service page and catalogue card
    await routeApiToLocalWorker(page);
    await page.goto(`/instant-services/service/?id=${serviceId}&lang=en`);
    await expect(page.locator("h1")).toHaveText(`E2E Builder Service ${s}`, { timeout: 20_000 });
    await expect(page.locator(".svc-preview-banner")).toHaveCount(0);
    await expect(page.locator('[data-order-panel] a[data-order-link]')).toBeVisible();
    await expect(page.locator('[data-order-panel] [data-processing-basis="fis_preparation_and_filing"]')).toBeVisible();
    await expect(page.locator(".svc-gallery img")).toHaveCount(2);
    await expect.poll(() => page.locator(".svc-hero__img img").evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
    await shot(page, "08-public-page-desktop", { fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/instant-services/service/?id=${serviceId}&lang=ko`);
    await expect(page.locator("h2.svc-h").first()).toHaveText("이 가상 서비스를 FIS에 맡기는 이유", { timeout: 20_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await shot(page, "09-public-page-mobile-ko", { fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/instant-services/?category=work-visas");
    const card = page.locator(`[data-catalogue-card]:has(a[href*="service=${serviceId}"])`).first();
    await expect(card.locator(".instant-service-card__cover img")).toBeVisible({ timeout: 20_000 });
    await expect(card.locator("[data-service-details]")).toHaveAttribute("href", new RegExp(`id=${serviceId}`));
    await shot(card, "10-catalogue-card");
  });
});
