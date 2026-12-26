// Video 4 — business administration and commercial controls (fictional
// services and orders only).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { Demo, titleCard, ASSETS, OUT, ensureTestStaffAdmin, WORKER_BASE, SITE_BASE, d1Json, uniqueSuffix } = require("./demo-helpers");
const { issueAuthTokenForClientId } = require("../fixtures/testHelpers");

async function statusClick(page, st) { await page.locator(`form[action$="/status"] input[value="${st}"]`).locator("xpath=..").locator("button").click(); await page.waitForLoadState("domcontentloaded"); }
async function saveCatalogue(page) { await page.locator('button:has-text("Save changes")').first().click(); await page.waitForLoadState("domcontentloaded"); }

test("Video 4 — business administration", async ({ browser }) => {
  ensureTestStaffAdmin();
  const state = JSON.parse(fs.readFileSync(path.join(OUT, "demo-state.json"), "utf8"));
  const sid = state.ids.travel;
  const app = d1Json(`SELECT application_id FROM checkout_orders WHERE id = '${state.orderId}'`)[0];
  const demo = await Demo.open(browser, { name: "video4-business-administration", title: "Video 4 — Business administration and commercial controls" });
  const page = demo.page;
  page.on("dialog", (d) => d.accept());
  await titleCard(page, ["Video 4 — Business administration and commercial controls", "Changing prices and terms, approval controls, price history, protected order snapshots, supplementary payment requests, reconciliation, staff accounts, pausing, export, import protections and rollback.", "Environment: isolated test environment, release-candidate code. Fictional services, orders and prices."]);

  demo.chapter("1–6. Editing price, Express, processing commitments and included quantities; approval invalidation; re-approval");
  await demo.go(`${WORKER_BASE}/staff/instant-services/catalogue/${sid}`, "An approved service that is on sale (the demo Travel Records service from Video 1).", 3200);
  await demo.scrollTo(page.locator("#section-tiers"));
  await page.locator('[name="regularPrice"]').fill("");
  await demo.type(page.locator('[name="regularPrice"]'), "4250.00", 80);
  await demo.caption("Changing the Regular price from 4,100.00 to 4,250.00 (fictional).", 2800);
  await saveCatalogue(page);
  await expect(page.locator("[data-approval-cleared]")).toBeVisible();
  await demo.caption("Saving a change to an approved price clears the approval and takes the service off sale immediately — it cannot be sold on unapproved terms.", 5000);
  await demo.scrollTo(page.locator("[data-approval-cleared]"));
  await demo.pause(1500);
  await demo.scrollTo(page.locator("#section-tiers"));
  await page.uncheck('[name="expressEnabled"]');
  await page.locator('[name="regularMaxDays"]').fill("12");
  await demo.caption("Disabling Express and changing the processing commitment (Regular 7–12 business days).", 3200);
  const inc = page.locator('[name="inclusionsText_en"]');
  await demo.scrollTo(inc);
  await inc.fill("Government fee for one certificate covering up to two periods\nPreparation and filing of the official request\nCollection and complimentary delivery within the Philippines");
  await demo.caption("Editing the included quantity (now up to two periods).", 3000);
  await saveCatalogue(page);
  await demo.scrollTo(page.locator("[data-approval-cleared]"));
  await demo.caption("The banner records exactly what changed, by whom and when.", 3600);
  await page.locator("#section-price-history summary").click();
  await demo.scrollTo(page.locator("#section-price-history"));
  await demo.caption("Price history: every price change with who, when and why.", 3200);
  await page.mouse.wheel(0, -8000);
  await statusClick(page, "approved");
  await demo.caption("An administrator re-approves the new terms…", 2400);
  await statusClick(page, "active");
  await demo.caption("…and the service is on sale again with the new price, Regular only.", 3000);

  demo.chapter("7–8. Audit trail; existing orders keep their price and scope");
  await demo.caption("Audit trail: approval changes, prices, payments, statuses, page versions and imports are recorded in the audit log. The Staff Portal shows them in context (banners, price history, order and status histories); a single audit-log screen is not implemented yet.", 6500);
  await demo.go(`${WORKER_BASE}/staff/instant-services/orders/${state.orderId}`, "Video 1's order still shows the Express price it was bought at (6,900.00) — the later price change does not touch existing orders.", 4800);
  await demo.slowScroll(700, 7);
  const raw = issueAuthTokenForClientId(state.clientId);
  await page.goto(`${SITE_BASE}/portal/verify/?token=${encodeURIComponent(raw)}`);
  await page.waitForSelector("#portal-app:not([hidden])", { timeout: 20000 });
  await page.goto(`${SITE_BASE}/instant-services/receipt/?order=${state.orderId}&lang=en`);
  const rs = page.locator("[data-receipt-scope]");
  await expect(rs).toBeVisible({ timeout: 20000 });
  await demo.scrollTo(rs);
  await demo.caption("The customer's receipt keeps the scope agreed at purchase (one period), although the catalogue now says two.", 4500);

  demo.chapter("9–11. Supplementary payment request: staff, customer, reconciliation");
  await demo.go(`${WORKER_BASE}/staff/applications/${app.application_id}`, "A genuinely additional, agreed charge — for example an extra certificate the customer asked for.", 3600);
  const pf = page.locator(`form[action="/staff/applications/${app.application_id}/payments"]`);
  await demo.scrollTo(pf);
  await demo.type(pf.locator('[name="amount"]'), "950.00", 80);
  await demo.type(pf.locator('[name="description"]'), "Additional certificate for a second period (agreed with the customer, demo)", 20);
  await demo.caption("Each request has an amount and a description; several items are created as separate requests.", 3600);
  await pf.locator('button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  await demo.pause(1500);
  await page.goto(`${SITE_BASE}/portal/`);
  await page.waitForSelector("#portal-app:not([hidden])", { timeout: 20000 });
  await page.locator(".portal-application-item").first().click();
  await page.waitForSelector(".portal-detail-card", { timeout: 20000 });
  const pay = page.locator(".portal-payment-proof-upload").first();
  await demo.scrollTo(pay);
  await demo.caption("The customer sees the request, its description and the QR Ph code in the Client Portal, and uploads proof only if they agree to pay.", 4500);
  await pay.setInputFiles(path.join(ASSETS, "simulated-payment-receipt.jpg"));
  await demo.pause(2500);
  await demo.go(`${WORKER_BASE}/staff/applications/${app.application_id}`, "Staff verify the supplementary payment against the bank record.", 2800);
  const mp = page.locator('form[action*="/mark-paid"]').first();
  if (await mp.count()) {
    await demo.scrollTo(mp);
    for (const [n, v] of [["paymentReference", `DEMO-${state.suffix}-02`.toUpperCase()], ["receivedAmount", "950.00"], ["receivedOn", "2026-12-26"]]) { const f = mp.locator(`[name="${n}"]`); if (await f.count()) await f.fill(v); }
    const via = mp.locator('[name="receivedVia"]'); if (await via.count()) { const tag = await via.evaluate((e) => e.tagName); if (tag === "SELECT") await via.selectOption({ index: 1 }); else await via.fill("QR Ph"); }
    await mp.locator('button[type="submit"]').click();
    await page.waitForLoadState("domcontentloaded");
    const sup = d1Json(`SELECT status FROM payment_requests WHERE application_id = '${app.application_id}' AND (purpose IS NULL OR purpose != 'checkout_service') ORDER BY created_at DESC LIMIT 1`)[0];
    if (!sup || sup.status !== "paid") throw new Error("supplementary payment not verified: " + (await page.locator("body").innerText()).slice(0, 300));
    await demo.caption("Verified and recorded.", 1800);
  } else demo.note("Video 4: no mark-paid form found for the supplementary payment.");
  await demo.go(`${WORKER_BASE}/staff/operations/payments`, "Reconciliation lists both payments with their statement references.", 3600);

  demo.chapter("12. Staff accounts and permissions");
  await demo.go(`${WORKER_BASE}/staff/team`, "Team: add people, change roles, deactivate accounts — administrators manage prices, approvals and settings; staff work on applications.", 4200);
  const add = page.locator('form[action="/staff/team"]');
  await demo.type(add.locator('[name="fullName"]'), "Fictional Processing Assistant", 30);
  await demo.type(add.locator('[name="email"]'), `assistant.${uniqueSuffix().toLowerCase()}@example.test`, 25);
  await add.locator('button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("Added as staff. (Signing in also requires the email to be allowed in Cloudflare Access.)", 3600);

  demo.chapter("13. Pausing and reactivating a service");
  await demo.go(`${WORKER_BASE}/staff/instant-services/catalogue/${state.ids.ntsp}`);
  await statusClick(page, "paused");
  await demo.caption("Paused: off sale at once.", 2400);
  await statusClick(page, "active");
  await demo.caption("Reactivated: back on sale, approval kept (nothing in its terms changed).", 3000);

  demo.chapter("14–17. Export, import preview, import protections, rollback");
  await demo.go(`${WORKER_BASE}/staff/instant-services/catalogue/import`, "Bulk import and export of the catalogue (a JSON file, normally prepared by Duet and checked with the dry run first).", 3800);
  const exp = await page.request.get(`${WORKER_BASE}/staff/instant-services/catalogue/export.json`);
  await demo.caption(`Export downloads every service in the import format (${(await exp.body()).length.toLocaleString()} bytes here).`, 3200);
  const bad = { formatVersion: 1, services: [
    { id: state.ids.ntsp, serviceSlug: "motions-blacklist", offeringType: "enquiry_service", content: { en: { title: "Not the Same Person Certificate (demo)", shortDescription: "x", eligibilityText: "y" } } },
    { id: `demo-import-${uniqueSuffix().toLowerCase()}`, serviceSlug: "status-review", offeringType: "fixed_price_service", priceComponents: [{ type: "service_fee", label: "Service fee", amount: "1500.00" }], content: { en: { title: `Imported demo consultation ${uniqueSuffix()}`, shortDescription: "A fictional imported service.", eligibilityText: "Demo only.", postPurchaseInstructions: "Demo." } } },
  ] };
  await page.setInputFiles('form[data-import-upload] input[type="file"]', { name: "sample-with-a-type-change.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(bad)) });
  await page.locator('form[data-import-upload] button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("Preview of a sample file: one row tries to turn an existing automated service into enquiry-only — refused. Nothing changes; the file cannot be applied.", 5200);
  await demo.slowScroll(500, 5);
  const good = { formatVersion: 1, services: [bad.services[1]] };
  await demo.go(`${WORKER_BASE}/staff/instant-services/catalogue/import`);
  await page.setInputFiles('form[data-import-upload] input[type="file"]', { name: "sample-corrected.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(good)) });
  await page.locator('form[data-import-upload] button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("The corrected sample: one new service, no errors. Applying imports it as an inactive draft.", 3600);
  await page.locator("form[data-import-apply] button").click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("Applied in one atomic step. Every import can be rolled back.", 3000);
  const rb = page.locator('form[action$="/rollback"] button').first();
  if (await rb.count()) { await demo.scrollTo(rb); await rb.click(); await page.waitForLoadState("domcontentloaded"); await demo.caption("Rolled back: the imported service is removed and anything it changed is restored.", 3600); }
  await demo.caption("End of Video 4.", 2000);
  await demo.finish();
});
