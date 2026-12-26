// Video 1 — complete customer journey (fictional customer, fictional prices).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { Demo, titleCard, ASSETS, OUT, configureDemoQr, seedDemoCatalogue, staffPost, ensureTestStaffAdmin, WORKER_BASE, SITE_BASE, d1Json, uniqueSuffix, PUBLIC_ORIGIN_HEADERS } = require("./demo-helpers");
const { installFormAssets } = require("../fixtures/interactiveForms");
const { issueAuthTokenForClientId: issueToken } = require("../fixtures/testHelpers");

test("Video 1 — customer journey", async ({ browser, request }) => {
  ensureTestStaffAdmin();
  const suffix = uniqueSuffix().toLowerCase().replace(/[^a-z0-9]/g, "").slice(-6);
  await configureDemoQr(request);
  installFormAssets("2014-13-006");
  installFormAssets("CCS-A-NTSP-2016");
  const ids = await seedDemoCatalogue(request, suffix);
  // a published service page for the demo service (standard blocks plus questions and answers)
  const layout = { blocks: [{ type: "order" }, { type: "eligibility" }, { type: "scope" }, { type: "requirements" },
    { type: "faq", items: [{ text: { en: { q: "Do I need to visit the Bureau of Immigration?", a: "No. FIS files the request and collects the certificate for you (demo wording)." } } }, { text: { en: { q: "What if I need more than one period?", a: "Additional periods are quoted and agreed with you before any additional charge." } } }] }] };
  await request.post(`${WORKER_BASE}/staff/instant-services/catalogue/${ids.travel}/page/draft`, { data: { layout }, headers: PUBLIC_ORIGIN_HEADERS });
  await request.post(`${WORKER_BASE}/staff/instant-services/catalogue/${ids.travel}/page/publish`, { data: {}, headers: PUBLIC_ORIGIN_HEADERS });

  const demo = await Demo.open(browser, { name: "video1-customer-journey", title: "Video 1 — Complete customer journey" });
  const page = demo.page;
  await titleCard(page, ["Video 1 — Complete customer journey", "A fictional foreign national finds a service, completes the official Bureau of Immigration form online, signs it, pays by QR Ph and follows the application in the Client Portal.", "Environment: isolated test environment running the release-candidate code (local Worker, local database and storage, local website build). Staging's Staff Portal sits behind Cloudflare Access, so all five videos use this environment for continuity.", "All names, documents, prices and payments are fictional. No real payment is made and nothing is sent to the Bureau of Immigration."]);

  demo.chapter("1–4. Homepage, language, navigation, categories");
  await page.goto(`${SITE_BASE}/`);
  const gateway = page.locator("#language-gateway");
  if (await gateway.isVisible().catch(() => false)) {
    await demo.caption("First visit: the website asks for a preferred language (six languages).", 2600);
    await page.locator('.language-gateway__option[data-locale="ko"]').click();
    await page.waitForLoadState("domcontentloaded");
    await demo.caption("Korean chosen: the whole site, navigation and catalogue switch language.", 3000);
  } else {
    await demo.caption("The FIS homepage.", 2000);
  }
  await demo.slowScroll(700, 7);
  await page.locator(".lang-switcher__toggle:visible").first().click();
  await demo.caption("The language can be changed at any time from the header.", 1800);
  await page.locator('.lang-switcher__list a[hreflang="en"]:visible').first().click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("Back to English for the rest of the demonstration.", 1800);
  await demo.slowScroll(900, 8);
  await page.mouse.wheel(0, -3000); await demo.pause(600);
  await page.locator('.site-nav a[href="/services/"]').first().click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("Services: the service categories FIS offers.", 2400);
  await demo.slowScroll(600, 6);
  await page.locator('a[href="/services/visa-and-immigration-document-verification/"]').first().click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("A category page lists every service available online in that category, with its price and order button.", 3200);
  const cat = page.locator(`[data-category-service="${ids.travel}"]`).first();
  if (await cat.count()) await demo.scrollTo(cat);
  await demo.pause(1500);

  demo.chapter("5–7. Finding the service; description, eligibility, documents, included / not included");
  await page.locator('.site-nav a[href="/instant-services/"]').first().click();
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("Order & Book Online: the full catalogue with search and filters.", 2200);
  await demo.type(page.locator("[data-catalogue-search]"), "Travel");
  await demo.pause(1200);
  const card = page.locator(`[data-catalogue-card]:has(a[href*="${ids.travel}"])`).first();
  await demo.scrollTo(card);
  await demo.caption("Each card shows the price (a “from” price when Express and Regular differ). “Details” opens the service page.", 3200);
  await card.locator("[data-service-details]").click();
  await page.waitForSelector("[data-order-panel]", { timeout: 20000 });
  await demo.caption("The service page: description, then the order panel.", 2400);
  await demo.scrollTo(page.locator("[data-order-panel]"));
  await demo.caption("8. Express and Regular side by side — Express first, nothing preselected. Each shows the all-inclusive price and business days.", 4200);
  await demo.scrollTo(page.locator("[data-processing-basis]"));
  await demo.caption("What the business days cover, what Express speeds up, government fees, free delivery in the Philippines, international delivery quoted separately.", 4500);
  await demo.scrollTo(page.locator("[data-eligibility]"));
  await demo.caption("Who the service is for.", 2000);
  await demo.scrollTo(page.locator("[data-scope]"));
  await demo.caption("Stated quantities: what the price includes and what it does not.", 3200);
  await demo.scrollTo(page.locator("[data-requirements]"));
  await demo.caption("Documents the customer will need (requested after purchase, never a barrier to ordering).", 3000);
  await demo.slowScroll(500, 5);
  await demo.scrollTo(page.locator("[data-order-panel]"));

  demo.chapter("11. Ordering: name and email, then the secure link");
  await page.locator("[data-order-link]").click();
  await page.waitForSelector("#instant-services-guest-form", { timeout: 20000 });
  await demo.caption("Ordering starts with a name and an email address — no password.", 2200);
  const email = `isabella.demo.${suffix}@example.test`;
  await demo.type(page.locator("#fullName"), "Isabella Margarita De Los Santos-Villanueva", 30);
  await demo.type(page.locator("#email"), email, 30);
  await page.locator('#instant-services-guest-form button[type="submit"]').click();
  await demo.pause(2500);
  await demo.caption("FIS emails a secure sign-in link. In this demonstration the link is opened directly (no email is sent from the test environment).", 4200);
  const client = d1Json(`SELECT id FROM clients WHERE email = '${email}'`)[0];
  const order = d1Json(`SELECT id FROM checkout_orders WHERE client_id = '${client.id}' ORDER BY created_at DESC LIMIT 1`)[0];
  await page.goto(`${SITE_BASE}/instant-services/verify/?token=${issueToken(client.id)}&order=${order.id}&lang=en`);
  await page.waitForURL(/instant-services\/apply\/\?order=/, { timeout: 20000 });
  await page.waitForSelector(".portal-bi-form-choice-panel", { timeout: 20000 });
  await demo.caption("The customer chooses: fill in the official form themselves, or ask FIS to help.", 3000);

  demo.chapter("16–18. The interactive official BI form; long names; correcting characters; asking FIS for help");
  await page.click(".portal-bi-form-choice-self");
  await page.waitForSelector("[data-fif-root]", { timeout: 20000 });
  await expect.poll(() => page.locator(".fif-bg").evaluate((img) => img.naturalWidth), { timeout: 20000 }).toBeGreaterThan(1000);
  await demo.caption("The real Bureau of Immigration form is the editor: the customer types straight into its boxes.", 3200);
  const submissionId = d1Json(`SELECT bi_form_submission_id AS id FROM checkout_orders WHERE id = '${order.id}'`)[0].id;
  // most answers are pre-filled for brevity; the key interactions are shown live
  await page.evaluate(async ({ id }) => {
    const answers = { middleName: "N/A", otherName1: "N/A", otherName2: "N/A", dobDay: "14", dobMonth: "FEB", dobYear: "1990", gender: "F", citizenship: "FICTIONAL",
      passportNumber: "X0000000", address1: "12 DEMO STREET", barangay: "POBLACION MAKATI", provinceZip: "METRO MANILA 1210", requestingAgencyApplies: false, courtLegalApplies: false,
      trips: [{ arrivalMonth: "OCT", arrivalYear: "2026", notDeparted: true }] };
    await window.portalFetch(`/api/bi-forms/${id}/draft`, { method: "PATCH", body: JSON.stringify({ answers }) });
  }, { id: submissionId });
  await page.reload();
  await page.waitForSelector("[data-fif-root]", { timeout: 20000 });
  await expect.poll(() => page.locator(".fif-bg").evaluate((img) => img.naturalWidth), { timeout: 20000 }).toBeGreaterThan(1000);
  await demo.caption("(Most answers are pre-filled to keep the video short; the key interactions follow.)", 2600);
  const ln = page.locator('[data-fif-input="lastName"]');
  await demo.scrollTo(ln);
  await demo.caption("A long surname is typed directly into the official boxes.", 1600);
  await demo.type(ln, "De Los Santos-Villanueva", 70);
  await demo.pause(1500);
  const fn = page.locator('[data-fif-input="firstName"]');
  await demo.type(fn, "Isabella Margaritta", 70);
  await demo.caption("A typo (“Margaritta”): the cursor is moved back and one character is corrected.", 2400);
  await page.keyboard.press("End"); await demo.pause(400);
  await page.keyboard.press("ArrowLeft"); await demo.pause(500);
  await page.keyboard.press("Backspace"); await demo.pause(1500);
  await demo.caption("Corrected to “Margarita”. Guidance for each box appears beside it.", 2600);
  const pob = page.locator('[data-fif-input="placeOfBirth"]');
  await demo.scrollTo(pob);
  await pob.click();
  await demo.pause(800);
  const unsure = page.locator('[data-fif-unsure="placeOfBirth"]');
  if (await unsure.count()) {
    await demo.caption("Not sure what to write? “Ask FIS to help” leaves the question for FIS staff.", 2400);
    await unsure.check();
    await demo.pause(1800);
  } else demo.note("Video 1: the in-form 'ask FIS' control was not found for placeOfBirth.");
  await page.keyboard.press("Escape");
  await demo.caption("Sections are completed one at a time; answers save automatically.", 2400);
  for (let i = 0; i < 6; i++) {
    const steps = page.locator("[data-fif-step]");
    const last = steps.last();
    if ((await last.getAttribute("aria-current")) === "step") break;
    const next = page.locator("[data-fif-next]");
    if (!(await next.count()) || !(await next.isEnabled())) break;
    await next.click();
    await demo.pause(1300);
    // a section that still wants an answer: mark it for FIS help so the walk can continue
    const pop = page.locator("[data-fif-pop] [data-fif-missing]");
    if (await pop.count()) { const u = page.locator("[data-fif-pop] [data-fif-unsure]"); if (await u.count()) await u.first().check(); else { const na = page.locator("[data-fif-pop] [data-fif-na]"); if (await na.count()) await na.first().click(); } await demo.pause(600); }
  }
  await page.locator("[data-fif-step]").last().click();
  await demo.pause(1500);

  demo.chapter("19, 22–24. Passport specimen, electronic signature, review and submission");
  await demo.caption("Review: everything in one place before submitting.", 2400);
  const pp = page.locator(".portal-bi-form-passport-upload");
  await demo.scrollTo(pp);
  await demo.caption("The passport information page is required for this form — a fictional specimen is uploaded.", 2800);
  await pp.setInputFiles(path.join(ASSETS, "fictional-passport-specimen.jpg"));
  await expect(page.locator('.portal-passport[data-passport="ok"]')).toBeVisible({ timeout: 20000 });
  await demo.pause(1500);
  const consent = page.locator('[data-fif-consent="applicant"]');
  await demo.scrollTo(consent);
  await demo.caption("Certification: consent to sign electronically; the printed name comes from the form.", 3000);
  await consent.check();
  const nameBox = page.locator('[data-fif-signer-name="applicant"]');
  if (!(await nameBox.inputValue())) await nameBox.fill("ISABELLA MARGARITA DE LOS SANTOS-VILLANUEVA");
  const pad = page.locator('[data-fif-signatory="applicant"] [data-fif-pad]');
  await demo.scrollTo(pad);
  const b = await pad.boundingBox();
  await page.mouse.move(b.x + 30, b.y + b.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 22; i++) await page.mouse.move(b.x + 30 + i * 13, b.y + b.height * 0.6 + Math.sin(i / 2) * 22, { steps: 2 });
  await page.mouse.up();
  await demo.caption("A drawn electronic signature.", 1400);
  await page.click('[data-fif-sign="applicant"]');
  await expect(page.locator('[data-fif-signatory="applicant"] [data-fif-signed]')).toBeVisible({ timeout: 20000 });
  await demo.pause(1200);
  const handles = page.locator("[data-fif-handles]");
  if (await handles.count()) { await demo.scrollTo(handles); await demo.caption("Ready to submit. Questions left for FIS and documents still to come are listed — they do not block submission.", 4200); }
  await page.locator("[data-fif-submit]").click();
  await demo.pause(2500);

  demo.chapter("9–10, 12–14. Processing option, delivery, all-inclusive review, QR Ph payment");
  await page.waitForSelector("#instant-services-tier-form", { timeout: 30000 });
  await demo.caption("Choose Express or Regular — neither is preselected; the customer must choose.", 3200);
  await page.locator('#instant-services-tier-form input[name="processingTier"][value="express"]').check();
  await demo.pause(1200);
  await page.click('#instant-services-tier-form button[type="submit"]');
  const deliveryForm = page.locator("#instant-services-delivery-form");
  if (await deliveryForm.waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    await demo.caption("Delivery address: delivery within the Philippines is complimentary; an overseas address is quoted separately.", 3200);
    await demo.type(page.locator("#recipientName"), "Isabella De Los Santos-Villanueva", 25);
    await page.fill("#phone", "+63 900 000 0000");
    await page.fill("#country", "Philippines");
    await page.fill("#city", "Makati");
    await demo.type(page.locator("#addressLine1"), "12 Demo Street, Poblacion", 25);
    await page.click('#instant-services-delivery-form button[type="submit"]');
  }
  await expect(page.locator("text=Request Submitted")).toBeVisible({ timeout: 20000 });
  await demo.caption("Review before paying: the exact Express price, the business days and what they cover.", 3200);
  const scope = page.locator("[data-review-scope]");
  if (await scope.count()) { await demo.scrollTo(scope); await demo.caption("Stated quantities at checkout: what this price includes, what it does not, and that extras are always agreed first.", 4200); }
  await demo.scrollTo(page.locator("[data-government-fees]"));
  await demo.caption("All-inclusive pricing: applicable government fees are included; international delivery is quoted separately.", 3200);
  await page.click("#instant-services-confirm-pay");
  await expect(page.locator("#instant-services-qr-image")).toBeVisible({ timeout: 20000 });
  await demo.caption("QR Ph payment: the QR code and instructions (this one is a DEMO image — not a real payment code).", 3600);
  await demo.slowScroll(400, 4);
  await page.setInputFiles("#instant-services-proof-upload", path.join(ASSETS, "simulated-payment-receipt.jpg"));
  await expect(page.locator("text=Your Payment Has Been Submitted for Verification")).toBeVisible({ timeout: 20000 });
  await demo.caption("A simulated payment screenshot is uploaded. FIS verifies it against the bank record (Video 2).", 3600);

  demo.chapter("Receipt with the agreed scope");
  await page.goto(`${SITE_BASE}/instant-services/receipt/?order=${order.id}&lang=en`);
  await page.waitForLoadState("domcontentloaded");
  await demo.caption("The receipt: price, processing option, what happens next, and the scope agreed at purchase.", 3200);
  const rs = page.locator("[data-receipt-scope]");
  if (await rs.count()) await demo.scrollTo(rs);
  await demo.pause(2500);

  demo.chapter("15, 20, 25. Client Portal: status, supporting documents, the submitted form");
  await page.goto(`${SITE_BASE}/portal/`);
  await page.waitForSelector("#portal-app:not([hidden])", { timeout: 20000 });
  await demo.caption("The Client Portal: every application, its status and anything FIS needs.", 3000);
  await page.locator(".portal-application-item").first().click();
  await page.waitForSelector(".portal-detail-card", { timeout: 20000 });
  await demo.pause(1500);
  await demo.slowScroll(500, 5);
  const upload = page.locator(".portal-doc-upload").first();
  if (await upload.count()) {
    await demo.scrollTo(upload);
    await demo.caption("Supporting documents requested by FIS can be uploaded now or later — they never block the order.", 3200);
    await upload.setInputFiles(path.join(ASSETS, "fictional-travel-stamps.jpg"));
    await demo.pause(3000);
  } else demo.note("Video 1: no supporting-document upload control found in the portal detail.");
  await demo.slowScroll(800, 8);
  await demo.caption("The application shows its current status; FIS updates it as the work progresses.", 3000);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "demo-state.json"), JSON.stringify({ suffix, ids, orderId: order.id, submissionId, clientId: client.id, email }, null, 2));
  await demo.caption("End of Video 1. Video 2 continues this application in the Staff Portal.", 3000);
  await demo.finish();
});
