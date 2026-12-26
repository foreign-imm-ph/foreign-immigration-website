// Launch operations (Dec 2026): QR Ph verification record + reconciliation,
// transactional email log, staff dashboard, service requirements and
// post-purchase instructions, enquiry-based offerings. Fictional data only.
import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createTestClient, createTestCheckoutService, createTestStaff, createSessionCookieFor, authedRequest, SITE_ORIGIN, selectProcessingTier } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";
import { findOrCreateDraftOrder, startOrderApplication, computeAndSnapshotPrice, transitionOrder, usesProcessingTiers, setOfferingStatus } from "../src/lib/checkout.js";
import { newId } from "../src/lib/crypto.js";
import { sendMagicLink, sendPaymentConfirmation } from "../src/lib/email.js";

let keypair;
let restoreFetch;
beforeAll(async () => {
  keypair = await generateTestAccessKeypair();
  restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks);
});
afterAll(() => restoreFetch());

async function staffRequest(path, staffRow, { method = "GET", body, envOverride } = {}) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffRow.email, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  const init = { method, headers: { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN } };
  if (body !== undefined) init.body = body;
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, init), envOverride || env);
}
const form = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) (Array.isArray(v) ? v : [v]).forEach((x) => p.append(k, x)); return p; };
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

async function orderAwaitingVerification(service) {
  const client = await createTestClient();
  let order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: service.id });
  const { applicationId } = await startOrderApplication(env.DB, order, service);
  order = await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first();
  if (usesProcessingTiers(service.offering_type)) order = await selectProcessingTier(order, "regular");
  const snapshot = await computeAndSnapshotPrice(env.DB, order);
  const paymentId = newId();
  await env.DB.prepare("INSERT INTO payment_requests (id, application_id, amount_php, description, checkout_order_id, purpose, status, submitted_at) VALUES (?, ?, ?, ?, ?, 'checkout_service', 'submitted', datetime('now'))")
    .bind(paymentId, applicationId, snapshot.totalPhpCentavos / 100, "Fictional order", order.id).run();
  await transitionOrder(env.DB, await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first(), "awaiting_payment");
  await transitionOrder(env.DB, await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first(), "awaiting_verification");
  return { client, order, applicationId, paymentId, amount: snapshot.totalPhpCentavos / 100 };
}

describe("QR Ph verification and reconciliation", () => {
  it("verification records the statement reference, amount and date; refuses duplicates, unexplained differences and shortfalls", async () => {
    const staff = await createTestStaff();
    const service = await createTestCheckoutService();
    const a = await orderAwaitingVerification(service);
    const path = (x) => `/staff/instant-services/orders/${x.order.id}/payments/${x.paymentId}/verify`;
    // no reference
    expect((await staffRequest(path(a), staff, { method: "POST", body: form({ receivedAmount: String(a.amount), receivedOn: today() }) })).status).toBe(400);
    // over-payment without a note
    expect((await staffRequest(path(a), staff, { method: "POST", body: form({ paymentReference: "QRPH-TEST-001", receivedAmount: String(a.amount + 10), receivedOn: today() }) })).status).toBe(400);
    // short payment is never marked paid
    expect((await staffRequest(path(a), staff, { method: "POST", body: form({ paymentReference: "QRPH-TEST-001", receivedAmount: String(a.amount - 100), receivedOn: today(), verificationNote: "partial" }) })).status).toBe(409);
    const ok = await staffRequest(path(a), staff, { method: "POST", body: form({ paymentReference: "QRPH-TEST-001", receivedAmount: String(a.amount), receivedOn: today(), receivedVia: "Fictional Bank" }) });
    expect(ok.status).toBe(303);
    const row = await env.DB.prepare("SELECT * FROM payment_requests WHERE id = ?").bind(a.paymentId).first();
    expect(row).toMatchObject({ status: "paid", payment_reference: "QRPH-TEST-001", received_amount_php: a.amount, received_on: today(), received_via: "Fictional Bank", verified_by_staff_email: staff.email });
    // the same statement line cannot pay a second request
    const b = await orderAwaitingVerification(await createTestCheckoutService());
    const dup = await staffRequest(path(b), staff, { method: "POST", body: form({ paymentReference: "qrph-test-001", receivedAmount: String(b.amount), receivedOn: today() }) });
    expect(dup.status).toBe(409);
  });

  it("reconciliation lists verified payments with totals, exports CSV, and only admins mark them reconciled", async () => {
    const staff = await createTestStaff();
    const admin = await createTestStaff({ role: "admin" });
    const a = await orderAwaitingVerification(await createTestCheckoutService());
    const ref = `QRPH-REC-${Date.now()}`;
    await staffRequest(`/staff/instant-services/orders/${a.order.id}/payments/${a.paymentId}/verify`, staff, { method: "POST", body: form({ paymentReference: ref, receivedAmount: String(a.amount), receivedOn: today() }) });
    const page = await (await staffRequest(`/staff/operations/payments?from=${today()}&to=${today()}`, staff)).text();
    expect(page).toContain(ref);
    expect(page).toContain(`data-recon-payment="${a.paymentId}"`);
    const csv = await staffRequest(`/staff/operations/payments.csv?from=${today()}&to=${today()}`, staff);
    expect(csv.headers.get("content-type")).toMatch(/text\/csv/);
    expect(await csv.text()).toMatch(new RegExp(`${ref},${a.amount.toFixed(2)},${a.amount.toFixed(2)}`));
    expect((await staffRequest("/staff/operations/payments/reconcile", staff, { method: "POST", body: form({ payment: a.paymentId }) })).status).toBe(403);
    expect((await staffRequest("/staff/operations/payments/reconcile", admin, { method: "POST", body: form({ payment: a.paymentId, from: today(), to: today() }) })).status).toBe(303);
    const row = await env.DB.prepare("SELECT reconciled_at, reconciled_by_staff_email FROM payment_requests WHERE id = ?").bind(a.paymentId).first();
    expect(row.reconciled_by_staff_email).toBe(admin.email);
    expect(row.reconciled_at).toBeTruthy();
  });
});

describe("transactional email log", () => {
  it("records failures for staff, never stores sign-in links, and resends a failed message", async () => {
    const staff = await createTestStaff();
    const to = `fictional-${newId().slice(0, 6)}@example.test`;
    await expect(sendPaymentConfirmation(env, { to, applicationReference: "FIS-TEST", amountPhp: 100, lang: "en" })).rejects.toThrow();
    await expect(sendMagicLink(env, { to, url: "https://example.test/secret-token", lang: "en" })).rejects.toThrow();
    const logs = (await env.DB.prepare("SELECT * FROM email_log WHERE to_email = ? ORDER BY template").bind(to).all()).results;
    expect(logs.map((l) => [l.template, l.status])).toEqual([["magic_link", "not_configured"], ["payment_confirmation", "not_configured"]]);
    expect(logs.find((l) => l.template === "magic_link").payload_json).toBeNull();
    expect(logs.find((l) => l.template === "payment_confirmation").payload_json).toContain("FIS-TEST");
    const page = await (await staffRequest("/staff/operations/emails", staff)).text();
    expect(page).toContain('data-email-provider="missing"');
    expect(page).toContain(to);
    // resend with a working provider
    const failed = logs.find((l) => l.template === "payment_confirmation");
    const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => (String(url) === "https://api.resend.com/emails" ? new Response(JSON.stringify({ id: "fictional-msg-1" }), { status: 200 }) : inner(url, init));
    try {
      expect((await staffRequest(`/staff/operations/emails/${failed.id}/resend`, staff, { method: "POST", envOverride: { ...env, RESEND_API_KEY: "test-key" } })).status).toBe(303);
    } finally {
      globalThis.fetch = inner;
    }
    const retry = await env.DB.prepare("SELECT * FROM email_log WHERE retry_of = ?").bind(failed.id).first();
    expect(retry).toMatchObject({ status: "sent", provider_message_id: "fictional-msg-1", payload_json: null });
  });
});

describe("staff dashboard", () => {
  it("the Staff Portal home lists actionable work (payments to verify, emails not delivered)", async () => {
    const staff = await createTestStaff();
    const a = await orderAwaitingVerification(await createTestCheckoutService());
    const html = await (await staffRequest("/staff/", staff)).text();
    expect(html).toContain("<h1>Today</h1>");
    expect(html).toContain('data-dash="payments"');
    expect(html).toContain(`/staff/instant-services/orders/${a.order.id}`);
    for (const k of ["messages", "documents-received", "start-work", "bi-review", "bi-filing", "enquiries", "vip", "deliveries", "awaiting-customer", "emails"]) expect(html).toContain(`data-dash="${k}"`);
  });
});

describe("service requirements, post-purchase instructions, enquiry-based offerings", () => {
  it("requirements become document requests when the order starts (customer's language when approved), instructions show on the receipt", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "" });
    expect((await staffRequest(`/staff/instant-services/catalogue/${service.id}/requirements`, admin, { method: "POST", body: form({ label_en: "Copy of passport bio page (fictional requirement)", label_ko: "여권 정보면 사본 (예시)", displayOrder: "10" }) })).status).toBe(303);
    expect((await staffRequest(`/staff/instant-services/catalogue/${service.id}/requirements`, admin, { method: "POST", body: form({ label_en: "Proof of address (fictional requirement)" }) })).status).toBe(303);
    expect((await staffRequest(`/staff/instant-services/catalogue/${service.id}/instructions`, admin, { method: "POST", body: form({ instructions_en: "FIS will contact you within one business day (fictional text)." }) })).status).toBe(303);
    const staffPage = await (await staffRequest(`/staff/instant-services/catalogue/${service.id}`, admin)).text();
    expect(staffPage).toContain("data-service-requirements");
    expect(staffPage).toContain("Proof of address (fictional requirement)");

    const client = await createTestClient();
    await env.DB.prepare("UPDATE clients SET preferred_communication_language = 'ko' WHERE id = ?").bind(client.id).run();
    const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: service.id });
    const { applicationId } = await startOrderApplication(env.DB, order, service);
    await startOrderApplication(env.DB, await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first(), service); // idempotent
    const reqs = (await env.DB.prepare("SELECT label, label_translated, client_visible, label_translation_status FROM document_requests WHERE application_id = ? ORDER BY label").bind(applicationId).all()).results;
    expect(reqs).toEqual([
      { label: "Copy of passport bio page (fictional requirement)", label_translated: "여권 정보면 사본 (예시)", client_visible: 1, label_translation_status: "ready" },
      // no approved Korean text: a draft for staff to translate and publish
      { label: "Proof of address (fictional requirement)", label_translated: null, client_visible: 0, label_translation_status: "pending" },
    ]);
    const cookie = await createSessionCookieFor(client);
    const receipt = await (await worker.fetch(authedRequest(`/api/instant-services/orders/${order.id}/receipt`, { cookie }), env)).json();
    expect(receipt.postPurchaseInstructions).toBe("FIS will contact you within one business day (fictional text).");
  });

  it("an enquiry-based offering can be activated without a price and cannot be ordered online", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const service = await createTestCheckoutService({ offeringType: "enquiry_service", biFormId: "", active: 0, priceComponents: [] });
    await env.DB.prepare("UPDATE checkout_services SET approved_at = datetime('now'), approved_by_staff_email = ? WHERE id = ?").bind(admin.email, service.id).run();
    await setOfferingStatus(env.DB, service.id, "active", admin.email);
    const catalogue = await (await worker.fetch(authedRequest("/api/instant-services/catalogue"), env)).json();
    const listed = catalogue.services.find((s) => s.id === service.id);
    expect(listed).toMatchObject({ offeringType: "enquiry_service", hasApprovedPrice: false });
    const client = await createTestClient();
    await expect(findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: service.id })).rejects.toThrow(/quoted on enquiry/);
  });
});
