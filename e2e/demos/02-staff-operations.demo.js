// Video 2 — Staff Portal and application fulfilment (continues Video 1's
// fictional application), plus a separate photograph-preparation case.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { test, expect } = require("@playwright/test");
const { Demo, titleCard, ASSETS, OUT, ensureTestStaffAdmin, WORKER_BASE, SITE_BASE, d1Json, uniqueSuffix } = require("./demo-helpers");
const { issueAuthTokenForClientId, beginGuestOrderAndSignIn } = require("../fixtures/testHelpers");

async function showPdfPage(demo, pdfBytes, label) {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "fis-demo-pdf-"));
  fs.writeFileSync(path.join(dir, "f.pdf"), pdfBytes);
  execFileSync("pdftoppm", ["-png", "-r", "110", "-f", "1", "-l", "1", path.join(dir, "f.pdf"), path.join(dir, "p")]);
  const png = fs.readdirSync(dir).find((f) => f.endsWith(".png"));
  const b64 = fs.readFileSync(path.join(dir, png)).toString("base64");
  await demo.page.setContent(`<html><body style="margin:0;background:#555;display:flex;flex-direction:column;align-items:center;font-family:sans-serif"><p style="color:#fff;margin:10px 0">${label}</p><img src="data:image/png;base64,${b64}" style="max-height:820px;box-shadow:0 4px 20px rgba(0,0,0,.5);background:#fff"></body></html>`);
  fs.rmSync(dir, { recursive: true, force: true });
}

test("Video 2 — staff operations", async ({ browser, request }) => {
  ensureTestStaffAdmin();
  const state = JSON.parse(fs.readFileSync(path.join(OUT, "demo-state.json"), "utf8"));
  const app = d1Json(`SELECT application_id FROM checkout_orders WHERE id = '${state.orderId}'`)[0];
  const ref = d1Json(`SELECT reference FROM applications WHERE id = '${app.application_id}'`)[0].reference;
  const payment = d1Json(`SELECT id FROM payment_requests WHERE checkout_order_id = '${state.orderId}' ORDER BY created_at DESC LIMIT 1`)[0];

  const demo = await Demo.open(browser, { name: "video2-staff-operations", title: "Video 2 — Staff Portal and application fulfilment" });
  const page = demo.page;
  await titleCard(page, ["Video 2 — Staff Portal and application fulfilment", "The fictional application from Video 1, handled from payment verification to the printable Bureau of Immigration PDF, filing, delivery and the customer's view; then a separate case with photograph preparation.", "Environment: isolated test environment, release-candidate code. In production the Staff Portal is reached through Cloudflare Access sign-in; here a local test sign-in is used.", "Fictional data only. Nothing is filed with the Bureau of Immigration."]);

  demo.chapter("1–3. Staff Portal, Today dashboard, the new order");
  await demo.go(`${WORKER_BASE}/staff/`, "The Staff Portal opens on Today: payments to verify, new orders and work waiting for FIS.", 3800);
  await demo.slowScroll(700, 7);
  await page.mouse.wheel(0, -3000);
  await demo.go(`${WORKER_BASE}/staff/instant-services/orders/`, "All online orders.", 2400);
  await demo.go(`${WORKER_BASE}/staff/instant-services/orders/${state.orderId}`, `The order from Video 1 (${ref}): service, Express option, price snapshot, delivery address and the payment proof.`, 4000);
  await demo.slowScroll(600, 6);

  demo.chapter("4–5. Payment evidence, verification, reconciliation");
  if (payment) {
    const proofPage = await page.context().newPage();
    await proofPage.close();
    await demo.go(`${WORKER_BASE}/staff/instant-services/orders/${state.orderId}/payments/${payment.id}/proof`, "The customer's payment screenshot (simulated).", 3200);
    await demo.go(`${WORKER_BASE}/staff/instant-services/orders/${state.orderId}`);
  }
  const vf = page.locator('form[action$="/verify"]').first();
  if (!(await vf.count())) throw new Error("payment already verified -- re-run Video 1 first for a fresh application");
  await demo.scrollTo(vf);
  await demo.caption("Verification: staff record the bank statement reference, amount and date — the payment is only confirmed against the bank record.", 4200);
  const ref1 = `DEMO-${state.suffix}-01`.toUpperCase();
  await demo.type(vf.locator('[name="paymentReference"]'), ref1, 60);
  if (await vf.locator('[name="receivedAmount"]').count()) await vf.locator('[name="receivedAmount"]').fill("6900.00");
  if (await vf.locator('[name="receivedOn"]').count()) await vf.locator('[name="receivedOn"]').fill("2026-12-26");
  if (await vf.locator('[name="receivedVia"]').count()) { const t = await vf.locator('[name="receivedVia"]').evaluate((e) => e.tagName); if (t === "SELECT") await vf.locator('[name="receivedVia"]').selectOption({ index: 1 }); else await vf.locator('[name="receivedVia"]').fill("QR Ph"); }
  await demo.pause(800);
  await vf.locator('button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  const paidNow = d1Json(`SELECT status FROM payment_requests WHERE checkout_order_id = '${state.orderId}' ORDER BY created_at DESC LIMIT 1`)[0];
  if (!paidNow || paidNow.status !== "paid") throw new Error("payment verification did not complete: " + (await page.locator("body").innerText()).slice(0, 300));
  await demo.caption("Payment verified: the customer is notified and the order moves to paid. (A statement reference already used on another payment would be refused.)", 3600);
  await demo.go(`${WORKER_BASE}/staff/operations/payments`, "QR Ph reconciliation: verified payments with their statement references, ready to match against the bank statement (CSV export available).", 4500);
  await demo.slowScroll(500, 5);

  demo.chapter("6–10. The application: documents, assistance requests, corrections, requesting documents");
  await demo.go(`${WORKER_BASE}/staff/applications/${app.application_id}`, "The application: status, documents the customer uploaded, document requests, messages and payments.", 4000);
  await demo.slowScroll(900, 9);
  const reqForm = page.locator('form[action$="/documents/request"]').first();
  if (await reqForm.count()) {
    await demo.scrollTo(reqForm);
    await demo.caption("Requesting an additional document from the customer (it appears in their portal).", 3000);
    await demo.type(reqForm.locator('[name="label"]'), "Copy of your latest visa page (demo request)", 35);
    await reqForm.locator('button[type="submit"]').click();
    await page.waitForLoadState("domcontentloaded");
    await demo.pause(2000);
  }
  await demo.go(`${WORKER_BASE}/staff/bi-forms/${state.submissionId}`, "The submitted Bureau of Immigration form: readiness, the customer's help request, passport page and signature.", 4200);
  const start = page.locator('form[action$="/start-review"] button[type="submit"]');
  if (await start.count()) { await start.click(); await page.waitForLoadState("domcontentloaded"); await demo.caption("Staff start the review.", 2000); }
  await demo.slowScroll(700, 7);
  await page.mouse.wheel(0, -4000);
  const interactiveLink = page.locator(`a[href="/staff/bi-forms/${state.submissionId}/interactive"]`).first();
  await interactiveLink.click();
  await expect(page.locator(".fif--staff")).toBeVisible({ timeout: 20000 });
  await expect.poll(() => page.locator(".fif-bg").evaluate((img) => img.naturalWidth), { timeout: 20000 }).toBeGreaterThan(1000);
  await demo.caption("The same official form, staff view: issues are listed; government-only areas are protected; staff-only fields are editable here.", 4500);
  const issue = page.locator('[data-fif-issue="q:placeOfBirth"]');
  if (await issue.count()) {
    await issue.click();
    await demo.caption("The customer asked FIS to help with Place of Birth: staff complete it, which resolves the request.", 3600);
    await page.keyboard.type("MANILA PHILIPPINES", { delay: 60 });
    await demo.pause(1500);
  } else demo.note("Video 2: the placeOfBirth help request chip was not shown.");
  // a correction to a customer answer needs a recorded basis
  const addr = page.locator('[data-fif-input="address1"]');
  if (await addr.count()) {
    await addr.click(); await addr.fill(""); await page.keyboard.type("12A DEMO STREET", { delay: 50 });
    await demo.caption("Correcting a customer answer (house number): the customer's original answer stays visible.", 3400);
  }
  await page.click("[data-fif-staff-save]");
  await demo.pause(1500);
  const basis = page.locator("[data-fif-basis]");
  if (await basis.isVisible().catch(() => false)) {
    await demo.caption("The applicant signed these answers, so a correction needs its basis — recorded with the amendment.", 3600);
    const opts = await basis.locator("option").evaluateAll((o) => o.map((x) => x.value).filter(Boolean));
    await basis.selectOption(opts.includes("document_verified") ? "document_verified" : opts[0]);
    await demo.pause(800);
    await page.click("[data-fif-staff-save]");
  }
  await demo.pause(2500);

  demo.chapter("11–14. Signature after a correction, readiness, representative, final approval");
  await demo.go(`${WORKER_BASE}/staff/bi-forms/${state.submissionId}`, "Readiness: what must be done before final approval and what FIS handles at filing.", 3600);
  const card = page.locator(".readiness").first();
  await demo.scrollTo(card);
  await demo.pause(1500);
  const sff = page.locator('form[action$="/staff-fields"]').first();
  if (await sff.count()) {
    await demo.scrollTo(sff);
    await demo.caption("Staff-only fields: details FIS provides, such as the contact numbers on this form.", 3200);
    for (const [label, value] of [["Landline (subject's own", "N/A"], ["Mobile (subject's own", "09170000000"], ["Contact Number (on the signature line)", "09170000000"]]) {
      const f = sff.getByLabel(label, { exact: false });
      if (await f.count()) { await f.first().fill(""); await f.first().pressSequentially(value, { delay: 40 }); }
    }
    await sff.locator('button[type="submit"]').click();
    await page.waitForLoadState("domcontentloaded");
    await demo.pause(1200);
  }
  const sigItem = page.locator('[data-readiness-action="applicant_confirmed"], [data-readiness-action="reexecuted_offline"]').first();
  if (await sigItem.count()) {
    await demo.scrollTo(sigItem);
    await demo.caption("After a substantive correction the signature is flagged. Staff record how it is resolved: applicant confirmed, FIS determination, or re-signed on paper. (An online re-signing request to the customer is not implemented.)", 6000);
    const f = sigItem.locator("xpath=ancestor::form[1]");
    const note = f.locator('input[name="note"]');
    if (await note.count()) await note.fill("Confirmed by the applicant by phone, demo reference 001");
    await sigItem.click();
    await page.waitForLoadState("domcontentloaded");
    await demo.pause(1500);
  } else {
    const info = page.locator(".readiness").getByText("FIS amended the answers afterwards").first();
    if (await info.count()) { await demo.scrollTo(info); await demo.caption("The signature record shows what FIS amended after the applicant signed and the recorded basis (here: document verified). Where the basis is not documentary, staff record applicant confirmation, an FIS determination, or a paper re-signature. (An online re-signing request to the customer is not implemented.)", 6500); }
  }
  const rep = page.locator("[data-rep-assign]");
  if (await rep.count()) {
    await demo.scrollTo(rep);
    await demo.caption("Assigning the accredited representative fills the representative fields from the accreditation settings.", 3600);
    await rep.click();
    await page.waitForLoadState("domcontentloaded");
    await demo.pause(1500);
  }
  for (const btn of await page.locator('[data-readiness-action="done"]').all()) {
    const f = btn.locator("xpath=ancestor::form[1]");
    const note = f.locator('input[name="note"]');
    if (await note.count()) await note.fill("Prepared (demo)");
    await demo.scrollTo(btn);
    await demo.caption("Filing requirements are marked done, with who and when recorded.", 2600);
    await btn.click();
    await page.waitForLoadState("domcontentloaded");
    break;
  }
  const approveForm = page.locator('form[action$="/approve"]').first();
  await demo.scrollTo(approveForm);
  await demo.caption("Final approval: each operational item is confirmed once.", 3000);
  for (const b of await approveForm.locator("input[data-readiness-ack]").all()) await b.check();
  await demo.pause(1000);
  await approveForm.locator('button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  await demo.pause(1500);
  const blocked = await page.locator("body").innerText();
  if (/cannot|not ready|still needs|refused/i.test(blocked.slice(0, 400))) demo.note("Video 2: approval message: " + blocked.slice(0, 300).replace(/\s+/g, " "));
  await demo.caption("Approved: FIS generates the final printable PDF from the official original.", 3200);

  demo.chapter("15–16. The generated Bureau of Immigration PDF");
  const doc = d1Json(`SELECT id FROM documents WHERE bi_form_submission_id = '${state.submissionId}' AND kind = 'staff_pdf' ORDER BY created_at DESC LIMIT 1`)[0];
  if (doc) {
    const r = await page.request.get(`${WORKER_BASE}/staff/bi-forms/${state.submissionId}/documents/${doc.id}/download`);
    await showPdfPage(demo, await r.body(), "Generated PDF — page 1 (rendered as an image for this recording)");
    await demo.caption("The completed official form, ready to print, sign where needed and file.", 5000);
  } else {
    demo.note("Video 2: no generated PDF was found (approval did not complete).");
    await demo.caption("(The PDF was not generated in this run — see the handover notes.)", 3000);
  }

  demo.chapter("17–21. Filing, status, delivery and the customer's view");
  await demo.go(`${WORKER_BASE}/staff/applications/${app.application_id}`, "Filing and collection are recorded as status updates with notes; the customer sees each update.", 3600);
  const sf = page.locator(`form[action="/staff/applications/${app.application_id}/status"]`).first();
  await demo.scrollTo(sf);
  for (const [st, note] of [["submitted", "Filed at the Bureau of Immigration main office (demo)."], ["completed", "Certificate collected; delivery arranged (demo)."]]) {
    await sf.locator('[name="status"]').selectOption(st);
    await demo.type(sf.locator('[name="note"]'), note, 25);
    await sf.locator('button[type="submit"]').click();
    await page.waitForLoadState("domcontentloaded");
    await demo.pause(1500);
  }
  await demo.caption("Status history shows who changed what and when.", 2600);
  await demo.go(`${WORKER_BASE}/staff/instant-services/orders/${state.orderId}`, "Delivery: staff record the delivery status on the order.", 2800);
  const df = page.locator('form[action$="/delivery-status"]').first();
  if (await df.count()) {
    await demo.scrollTo(df);
    const opts = await df.locator('select[name="status"] option').evaluateAll((o) => o.map((x) => x.value));
    const pick = opts.find((v) => /deliver/i.test(v) && !/out/i.test(v)) || opts[opts.length - 1];
    await df.locator('select[name="status"]').selectOption(pick);
    const tn = df.locator('input[name="trackingNumber"], input[name="note"]').first();
    if (await tn.count()) await tn.fill("DEMO-TRACK-001");
    await df.locator('button[type="submit"]').click();
    await page.waitForLoadState("domcontentloaded");
    await demo.pause(1500);
  }
  // the customer's view
  const raw = issueAuthTokenForClientId(state.clientId);
  await page.goto(`${SITE_BASE}/portal/verify/?token=${encodeURIComponent(raw)}`);
  await page.waitForURL(/\/portal\//, { timeout: 20000 });
  await page.waitForSelector("#portal-app:not([hidden])", { timeout: 20000 });
  await demo.caption("The customer's Client Portal now shows the latest status and the history of updates.", 3200);
  await page.locator(".portal-application-item").first().click();
  await page.waitForSelector(".portal-detail-card", { timeout: 20000 });
  await demo.slowScroll(900, 9);
  await demo.pause(1500);

  demo.chapter("Photograph preparation (separate fictional case)");
  installFormAssetsQuiet();
  const ntsp = state.ids.ntsp;
  const o2 = await beginGuestOrderAndSignIn(page, { serviceId: ntsp, fullName: "Kenji Demo Tanaka", emailPrefix: "demo-photo" });
  await demo.caption("A second fictional customer orders the Not the Same Person certificate, which needs a 2 × 2 photograph.", 3600);
  const app2 = d1Json(`SELECT o.application_id, a.reference FROM checkout_orders o JOIN applications a ON a.id = o.application_id WHERE o.id = '${o2.orderId}'`)[0];
  const req = d1Json(`SELECT id FROM document_requests WHERE application_id = '${app2.application_id}' AND kind = 'photo'`)[0];
  await page.goto(`${SITE_BASE}/portal/`);
  await page.locator(`.portal-application-item:has-text("${app2.reference}")`).click();
  const panel = page.locator(`[data-photo-request="${req.id}"]`);
  await demo.scrollTo(panel);
  await demo.caption("The photograph request with instructions: upload a photo, take one now, or let FIS take it later — preparation and printing are free.", 4500);
  const fileInput = panel.locator('input[data-photo-mode="upload"], input[data-photo-mode="file"], input[type="file"]').first();
  await fileInput.setInputFiles(path.join(ASSETS, "illustrated-id-photo.jpg"));
  await expect(page.locator(`[data-photo-request="${req.id}"] .portal-photo-ok`)).toBeVisible({ timeout: 20000 });
  await demo.caption("Uploaded (an illustration, not a real person).", 2400);
  await demo.go(`${WORKER_BASE}/staff/applications/${app2.application_id}`, "Staff open the photograph request.", 2200);
  await page.locator(`[data-photo-row="${req.id}"] a`).click();
  await expect(page.locator("#ph-orig-size")).not.toHaveText("", { timeout: 20000 });
  await demo.caption("Photo preparation: the form's own photo rules, the original kept unchanged, and the 2 × 2 inch print size.", 4000);
  await page.locator("#ph-zoom").fill("80"); await demo.pause(700);
  await page.locator("#ph-y").fill("25"); await demo.pause(700);
  await page.locator("#ph-b").fill("104"); await demo.pause(700);
  await demo.caption("Cropping and small whole-image corrections only — no retouching, no AI, never enlarged. The resolution check confirms print quality.", 4500);
  await page.locator("[data-photo-save]").click();
  await expect(page.locator("[data-photo-prepared]")).toBeVisible({ timeout: 20000 });
  for (const box of await page.locator('form[data-photo-approve] input[name="check"]').all()) await box.check();
  await demo.caption("The checklist from the form's photo requirements is confirmed before printing.", 3000);
  await page.locator('form[data-photo-approve] button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  const sheetUrl = await page.locator("[data-photo-print-sheet]").getAttribute("href");
  const pdf = await page.request.get(`${WORKER_BASE}${sheetUrl}`);
  await showPdfPage(demo, await pdf.body(), "Print sheet — 4 × 6 inch paper at actual size (rendered as an image for this recording)");
  await demo.caption("The print sheet: copies at exact physical size with cut guides. Other sizes (1 × 1, 35 × 45 mm, staff-confirmed) work the same way.", 5000);
  await demo.caption("Manual by design: physical filing, collection, delivery hand-off and wet-ink signatures where BI requires them. End of Video 2.", 4500);
  await demo.finish();
});

function installFormAssetsQuiet() {
  try { require("../fixtures/interactiveForms").installFormAssets("CCS-A-NTSP-2016"); } catch { /* assets already present */ }
}
