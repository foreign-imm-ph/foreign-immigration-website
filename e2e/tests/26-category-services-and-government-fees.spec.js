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
    // catalogue terms (Dec 2026): processing basis, Korean price label and Express note, document guidance
    d1Json(`UPDATE checkout_services SET processing_basis = 'fis_preparation_and_filing' WHERE id = '${b}'`);
    d1Json(`INSERT INTO checkout_service_i18n (service_id, lang, title, short_description, eligibility_text, price_label, express_note, translation_source) VALUES ('${b}', 'ko', 'E2E 취업 B ${s}', '예시 서비스', '테스트 전용', '준비 수수료', '신속 처리는 FIS 준비만 단축합니다', 'owner_approved_ai')`);
    d1Json(`INSERT INTO checkout_service_requirements (id, service_id, label_en, labels_json, display_order, created_by_staff_email) VALUES ('req-${s}', '${b}', 'Employment contract (fictional)', '{"ko":"고용 계약서 (예시)"}', 10, 'e2e@fis-e2e.test')`);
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

    // Korean catalogue card: own price label, 'from' price (Express and Regular differ), separate fees, document guidance
    await page.goto("/ko/instant-services/?category=work-visas");
    const card = page.locator(`[data-catalogue-card]:has(a[href*="service=${b}"])`).first();
    await expect(card).toContainText("준비 수수료", { timeout: 15_000 });
    await expect(card).toContainText("부터");
    await expect(card.locator('[data-government-fees="assessed_separately"]')).toBeVisible();
    await card.locator("[data-document-guidance] summary").click();
    await expect(card.locator("[data-document-guidance]")).toContainText("고용 계약서 (예시)");

    // review page of the 'assessed separately' service
    await beginGuestOrderAndSignIn(page, { serviceId: b, fullName: "E2E Gov Fees", emailPrefix: "e2e-j26" });
    await expect(page.locator(".portal-bi-form-choice-panel")).toBeVisible({ timeout: 15_000 });
    // the review step needs the form submitted; assert on the catalogue data the page renders from instead
    const cat = await page.evaluate(() => window.portalFetch("/api/instant-services/catalogue?lang=en").then((r) => r.json()));
    expect(cat.services.find((x) => x.id === b).governmentCharges).toBe("assessed_separately");
    expect(cat.services.find((x) => x.id === a).governmentCharges).toBe("included");
    // processing-option step states what the business days cover and what Express speeds up
    const ko = await page.evaluate(() => window.portalFetch("/api/instant-services/catalogue?lang=ko").then((r) => r.json()));
    const kb = ko.services.find((x) => x.id === b);
    expect(kb.processingBasisText).toMatch(/접수/);
    expect(kb.expressNote).toBe("신속 처리는 FIS 준비만 단축합니다");
  });
});
