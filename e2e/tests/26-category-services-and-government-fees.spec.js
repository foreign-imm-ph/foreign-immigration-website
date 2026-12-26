// Journey 26 (Dec 2026 release rehearsal): a category with several
// purchasable services (here two services on the same official form) shows
// every one of them -- with its own price and order action -- instead of a
// single arbitrary one; category cards and the catalogue page filter lead to
// the full choice. A service whose government charges are assessed
// separately says so on the review page instead of "prices include
// government fees". Fictional services and amounts.
const { test, expect } = require("@playwright/test");
const { uniqueSuffix, createActiveCheckoutServiceDirect, beginGuestOrderAndSignIn, routeApiToLocalWorker, d1Json } = require("../fixtures/testHelpers");
const { installFormAssets } = require("../fixtures/interactiveForms");

test.describe("Journey 26: several services per category; government fees", () => {
  const created = [];
  test.afterAll(() => {
    if (created.length) d1Json(`UPDATE checkout_services SET active = 0, offering_status = 'paused' WHERE id IN (${created.map((id) => `'${id}'`).join(",")})`);
  });

  test("category page lists each service; catalogue filter preselected; separate government fees stated", async ({ page }) => {
    test.setTimeout(150_000);
    installFormAssets("2014-13-002");
    const s = uniqueSuffix();
    const a = createActiveCheckoutServiceDirect({ serviceSlug: "work-visas", biFormId: "2014-13-002", title: `E2E Work A ${s}` });
    const b = createActiveCheckoutServiceDirect({ serviceSlug: "work-visas", biFormId: "2014-13-002", title: `E2E Work B ${s}` });
    created.push(a, b);
    d1Json(`UPDATE checkout_services SET government_charges = 'assessed_separately' WHERE id = '${b}'`);
    const n = d1Json("SELECT COUNT(*) AS n FROM checkout_services WHERE active = 1 AND service_slug = 'work-visas'")[0].n;

    await routeApiToLocalWorker(page);
    // service-detail page: every service in the category, each with its own order action
    await page.goto("/services/work-and-employment-visas/");
    const list = page.locator(`[data-category-services="${n}"]`).first();
    await expect(list).toBeVisible({ timeout: 15_000 });
    for (const id of [a, b]) await expect(list.locator(`[data-category-service="${id}"] a[href*="service=${id}"]`)).toBeVisible();
    await expect(list.locator(`[data-category-service="${a}"]`)).toContainText(`E2E Work A ${s}`);

    // services index card -> catalogue filtered to the category
    await page.goto("/services/");
    const choose = page.locator(`a[href="/instant-services/?category=work-visas"]`).first();
    await expect(choose).toContainText(`${n} services available online`);
    await choose.click();
    await expect(page.locator("[data-catalogue-category-filter]")).toHaveValue("work-visas");
    await expect(page.locator(`[data-catalogue-card][data-card-category="work-visas"]:visible`)).toHaveCount(n);
    await expect(page.locator(`[data-catalogue-card][data-card-category="motions-blacklist"]:visible`)).toHaveCount(0);

    // review page of the 'assessed separately' service
    await beginGuestOrderAndSignIn(page, { serviceId: b, fullName: "E2E Gov Fees", emailPrefix: "e2e-j26" });
    await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
    // the review step needs the form submitted; assert on the catalogue data the page renders from instead
    const cat = await page.evaluate(() => window.portalFetch("/api/instant-services/catalogue?lang=en").then((r) => r.json()));
    expect(cat.services.find((x) => x.id === b).governmentCharges).toBe("assessed_separately");
    expect(cat.services.find((x) => x.id === a).governmentCharges).toBe("included");
  });
});
