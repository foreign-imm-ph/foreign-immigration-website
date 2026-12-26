// Video 5 — the customer experience on a phone-sized screen in all six
// languages. Chromium with the iPhone 13 device profile (browser
// emulation; not a physical device and not Safari).
const fs = require("fs");
const path = require("path");
const { test, expect, devices } = require("@playwright/test");
const { Demo, titleCard, ASSETS, OUT, ensureTestStaffAdmin, WORKER_BASE, SITE_BASE, d1Json, uniqueSuffix, PUBLIC_ORIGIN_HEADERS } = require("./demo-helpers");
const { issueAuthTokenForClientId } = require("../fixtures/testHelpers");

const LANGS = [["en", "", "English"], ["zh-CN", "/zh-cn", "简体中文"], ["zh-Hant", "/zh-hant", "繁體中文"], ["ko", "/ko", "한국어"], ["ja", "/ja", "日本語"], ["vi", "/vi", "Tiếng Việt"]];

test("Video 5 — mobile and multilingual", async ({ browser, request }) => {
  ensureTestStaffAdmin();
  const state = JSON.parse(fs.readFileSync(path.join(OUT, "demo-state.json"), "utf8"));
  const sid = state.ids.travel;
  // a photo-rich published page for the demo service (photographs from the library uploaded in Video 3)
  const media = d1Json("SELECT id FROM marketing_media WHERE archived_at IS NULL ORDER BY created_at DESC LIMIT 3").map((r) => r.id);
  if (media.length >= 2) {
    const layout = { cover: { mediaId: media[0], text: { en: { alt: "Fictional office" } } }, blocks: [
      { type: "heading", text: { en: { text: "Your travel records, handled for you" }, ko: { text: "출입국 기록, FIS가 처리해 드립니다" }, ja: { text: "出入国記録の手続きはFISにお任せください" }, vi: { text: "Hồ sơ xuất nhập cảnh của quý khách, FIS lo trọn gói từ chuẩn bị đến nhận kết quả" }, "zh-CN": { text: "出入境记录，交给 FIS 办理" }, "zh-Hant": { text: "出入境紀錄，交給 FIS 辦理" } } },
      { type: "order" },
      { type: "image_text", mediaId: media[1], text: { en: { heading: "No queue at the Bureau", body: "FIS files and collects for you (demo)." } } },
      { type: "scope" }, { type: "requirements" }, { type: "eligibility" },
      { type: "gallery", columns: 3, items: media.map((m) => ({ mediaId: m, text: { en: { alt: "Fictional photograph" } } })) }] };
    await request.post(`${WORKER_BASE}/staff/instant-services/catalogue/${sid}/page/draft`, { data: { layout }, headers: PUBLIC_ORIGIN_HEADERS });
    await request.post(`${WORKER_BASE}/staff/instant-services/catalogue/${sid}/page/publish`, { data: {}, headers: PUBLIC_ORIGIN_HEADERS });
  }
  const { defaultBrowserType, ...iphone } = devices["iPhone 13"];
  const demo = await Demo.open(browser, { name: "video5-mobile-multilingual", title: "Video 5 — Mobile and multilingual customer experience", position: "top", contextOptions: { ...iphone, viewport: { width: 390, height: 844 } } });
  const page = demo.page;
  const overflow = async (label) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); demo.note(`overflow ${label}: ${o}px`); return o; };
  await titleCard(page, ["Video 5 — Phone and six languages", "Chromium with the iPhone 13 profile (390 × 844). Browser emulation — not a physical phone and not Safari.", "Isolated test environment, release-candidate code, fictional data."], 5500);

  demo.chapter("Homepage and navigation on a phone");
  await page.goto(`${SITE_BASE}/`);
  if (await page.locator("#language-gateway").isVisible().catch(() => false)) { await demo.caption("Language choice on first visit.", 2200); await page.locator('.language-gateway__option[data-locale="en"]').click(); }
  await demo.caption("Homepage on a phone.", 1800);
  await demo.slowScroll(900, 9);
  await page.mouse.wheel(0, -4000);
  await page.locator(".nav-toggle__label").click();
  await demo.caption("The menu opens from the header.", 2200);
  await page.locator(".nav-toggle__label").click();
  await overflow("homepage en");

  demo.chapter("Six languages: homepage, catalogue and a service page");
  for (const [code, prefix, name] of LANGS) {
    await page.goto(`${SITE_BASE}${prefix}/`);
    await demo.caption(`${name}: homepage`, 1800);
    await overflow(`homepage ${code}`);
    await page.goto(`${SITE_BASE}${prefix}/instant-services/`);
    await page.waitForSelector("[data-catalogue-card]", { timeout: 20000 }).catch(() => {});
    await demo.caption(`${name}: online catalogue — labels and notices in ${name}`, 2000);
    await demo.slowScroll(700, 6);
    await overflow(`catalogue ${code}`);
    await page.goto(`${SITE_BASE}/instant-services/service/?id=${sid}&lang=${code}`);
    await page.waitForSelector("[data-order-panel]", { timeout: 20000 });
    await demo.caption(`${name}: service page${code === "vi" ? " — the longest translated title and heading wrap cleanly" : ""}`, 2400);
    await demo.slowScroll(1400, 10);
    await overflow(`service page ${code}`);
  }

  demo.chapter("Service discovery, processing choice and checkout on a phone");
  await page.goto(`${SITE_BASE}/instant-services/service/?id=${sid}&lang=en`);
  await page.waitForSelector("[data-order-panel]");
  await demo.caption("English service page with photographs: blocks stack into one column on a phone.", 2600);
  await demo.slowScroll(2600, 18);
  await page.mouse.wheel(0, -8000);
  await demo.scrollTo(page.locator("[data-order-link]"));
  await page.locator("[data-order-link]").click();
  await page.waitForSelector("#instant-services-guest-form", { timeout: 20000 });
  const email = `minh.demo.${uniqueSuffix().toLowerCase()}@example.test`;
  await demo.type(page.locator("#fullName"), "Nguyễn Thị Minh Khai Demo", 40);
  await demo.type(page.locator("#email"), email, 25);
  await page.locator('#instant-services-guest-form button[type="submit"]').click();
  await demo.pause(2000);
  await demo.caption("The sign-in link would arrive by email; opened directly for the demo.", 2600);
  const client = d1Json(`SELECT id FROM clients WHERE email = '${email}'`)[0];
  const order = d1Json(`SELECT id FROM checkout_orders WHERE client_id = '${client.id}' ORDER BY created_at DESC LIMIT 1`)[0];
  await page.goto(`${SITE_BASE}/instant-services/verify/?token=${issueAuthTokenForClientId(client.id)}&order=${order.id}&lang=en`);
  await page.waitForSelector(".portal-bi-form-choice-panel", { timeout: 20000 });
  await page.click(".portal-bi-form-choice-self");
  await page.waitForSelector("[data-fif-root]", { timeout: 20000 });
  const submissionId = d1Json(`SELECT bi_form_submission_id AS id FROM checkout_orders WHERE id = '${order.id}'`)[0].id;
  await page.evaluate(async (id) => {
    const answers = { middleName: "N/A", otherName1: "N/A", otherName2: "N/A", dobDay: "03", dobMonth: "MAR", dobYear: "1992", gender: "F", citizenship: "VIETNAMESE", passportNumber: "C0000000", address1: "8 DEMO AVENUE", barangay: "SAN LORENZO MAKATI", provinceZip: "METRO MANILA 1223", placeOfBirth: "HANOI VIETNAM", requestingAgencyApplies: false, courtLegalApplies: false, trips: [{ arrivalMonth: "NOV", arrivalYear: "2026", notDeparted: true }] };
    await window.portalFetch(`/api/bi-forms/${id}/draft`, { method: "PATCH", body: JSON.stringify({ answers }) });
  }, submissionId);
  await page.reload();
  await page.waitForSelector("[data-fif-root]", { timeout: 20000 });
  await demo.caption("The official form on a phone: tap a row of boxes to edit it in a panel at the bottom.", 3000);
  const ln = page.locator('.fif-field[data-field-key="lastName"] .fif-hit');
  await ln.scrollIntoViewIfNeeded();
  await ln.click();
  const ta = page.locator("[data-fif-sheet-input]");
  await expect(ta).toBeVisible();
  await demo.type(ta, "Nguyen Thi Minh Khai Tran Le Hoang Phuongg", 55);
  await demo.caption("A long name wraps fully in the editing panel; a typo at the end (“Phuongg”) is corrected one character at a time.", 3600);
  await page.keyboard.press("End"); await page.keyboard.press("Backspace"); await demo.pause(1500);
  await page.locator("[data-fif-sheet-next]").click();
  await demo.pause(1200);
  const u = page.locator("[data-fif-sheet-unsure]");
  if (await u.count()) { await u.check(); await demo.caption("“Ask FIS to help” for this question.", 2400); }
  await page.locator("[data-fif-sheet-close]").click();
  await overflow("interactive form");
  // section by section with "Next", as on a phone
  const atReview = async () => (await page.locator('[data-fif-consent="applicant"]:visible').count()) > 0;
  for (let i = 0; i < 6; i++) {
    if (await atReview()) break;
    const next = page.locator("[data-fif-next]:visible").first();
    if (!(await next.count())) break;
    await next.click(); await demo.pause(900);
    const miss = page.locator("[data-fif-sheet] [data-fif-sheet-unsure]:visible, [data-fif-pop] [data-fif-unsure]:visible").first();
    if (await page.locator("[data-fif-section-alert] .fif-alert:visible").count() && await miss.count()) { await miss.check(); const c = page.locator("[data-fif-sheet-close]:visible"); if (await c.count()) await c.click(); }
  }
  if (!(await atReview())) { await page.locator("[data-fif-step]").last().evaluate((el) => el.click()); await demo.pause(1200); }
  await demo.caption("Review on the phone: passport page, consent and signature.", 2200);
  const pp = page.locator(".portal-bi-form-passport-upload");
  await demo.scrollTo(pp);
  await pp.setInputFiles(path.join(ASSETS, "fictional-passport-specimen.jpg"));
  await expect(page.locator('.portal-passport[data-passport="ok"]')).toBeVisible({ timeout: 20000 });
  await demo.caption("Passport page uploaded from the phone (fictional specimen).", 2400);
  await page.locator('[data-fif-consent="applicant"]').check();
  const pad = page.locator('[data-fif-signatory="applicant"] [data-fif-pad]');
  await demo.scrollTo(pad);
  const b = await pad.boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height * 0.6); await page.mouse.down();
  for (let i = 1; i <= 16; i++) await page.mouse.move(b.x + 20 + i * 14, b.y + b.height * 0.6 + Math.sin(i / 2) * 18, { steps: 2 });
  await page.mouse.up();
  await page.click('[data-fif-sign="applicant"]');
  await expect(page.locator('[data-fif-signatory="applicant"] [data-fif-signed]')).toBeVisible({ timeout: 20000 });
  await demo.caption("Signed on the phone screen.", 2000);
  await page.locator("[data-fif-submit]").click();
  await page.waitForSelector("#instant-services-tier-form", { timeout: 30000 });
  await demo.caption("Processing choice on a phone — nothing preselected.", 2400);
  await overflow("processing choice");
  await page.locator('#instant-services-tier-form input[name="processingTier"][value="regular"]').check();
  await page.click('#instant-services-tier-form button[type="submit"]');
  if (await page.locator("#instant-services-delivery-form").waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    await page.fill("#recipientName", "Nguyen Thi Minh Khai"); await page.fill("#phone", "+63 900 000 0002"); await page.fill("#country", "Philippines"); await page.fill("#city", "Makati"); await page.fill("#addressLine1", "8 Demo Avenue");
    await page.click('#instant-services-delivery-form button[type="submit"]');
  }
  await expect(page.locator("text=Request Submitted")).toBeVisible({ timeout: 20000 });
  await demo.caption("Review before paying, including what the price covers.", 2400);
  await demo.slowScroll(900, 8);
  await overflow("review");
  await page.click("#instant-services-confirm-pay");
  await expect(page.locator("#instant-services-qr-image")).toBeVisible({ timeout: 20000 });
  await demo.caption("QR Ph code and instructions on the phone (demo image).", 2400);
  await page.setInputFiles("#instant-services-proof-upload", path.join(ASSETS, "simulated-payment-receipt.jpg"));
  await expect(page.locator("text=Your Payment Has Been Submitted for Verification")).toBeVisible({ timeout: 20000 });
  await demo.caption("Submitted.", 1800);

  demo.chapter("Client Portal on a phone, in Vietnamese");
  await page.goto(`${SITE_BASE}/portal/`);
  await page.waitForSelector("#portal-app:not([hidden])", { timeout: 20000 });
  await page.selectOption("#portal-lang-switcher", "vi").catch(() => {});
  await demo.pause(1500);
  await demo.caption("The Client Portal on a phone, switched to Vietnamese.", 2600);
  await page.locator(".portal-application-item").first().click();
  await page.waitForSelector(".portal-detail-card", { timeout: 20000 });
  await demo.slowScroll(1500, 12);
  await overflow("portal vi");
  const worst = demo.notes.filter((n) => n.startsWith("overflow")).map((n) => parseInt(n.split(": ")[1], 10) || 0).reduce((a, x) => Math.max(a, x), 0);
  await demo.caption(`Horizontal overflow checked on every page shown: largest ${worst}px. Real-device and Safari testing are still to be done. End of Video 5.`, 4500);
  await demo.finish();
});
