// Fixes from the Dec 2026 release rehearsal: complimentary delivery only
// for Philippine addresses, bookings never create an application form,
// per-service government-charge presentation (import + customer data).
import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import worker from "../src/index.js";
import { createTestClient, createTestCheckoutService, createSessionCookieFor, authedRequest, selectProcessingTier } from "./helpers.js";
import { findOrCreateDraftOrder, startOrderApplication, computeAndSnapshotPrice, getServiceById } from "../src/lib/checkout.js";
import { validateImport } from "../src/lib/catalogueImport.js";

async function orderFor(service) {
  const client = await createTestClient();
  const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: service.id });
  return { client, order, cookie: await createSessionCookieFor(client) };
}

describe("complimentary domestic delivery", () => {
  it("an address outside the Philippines is international even if the box was not ticked", async () => {
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", supportsDelivery: 1 });
    for (const [country, intl] of [["Japan", true], ["  philippines ", false], ["Republic of the Philippines", false], ["PH", false]]) {
      const { order, cookie } = await orderFor(service);
      const r = await worker.fetch(authedRequest(`/api/instant-services/orders/${order.id}/delivery-address`, { method: "POST", cookie, body: { recipientName: "Fictional", phone: "+63 900 000 0000", country, isInternational: false, city: "X", addressLine1: "1 Fictional St" } }), env);
      expect(r.status).toBe(200);
      const row = await env.DB.prepare("SELECT is_international FROM checkout_delivery_addresses WHERE order_id = ?").bind(order.id).first();
      expect([country, !!row.is_international]).toEqual([country, intl]);
      if (country === "Japan") {
        await selectProcessingTier(await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first(), "regular");
        const snap = await computeAndSnapshotPrice(env.DB, await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first());
        expect(snap.delivery).toMatchObject({ isInternational: true, domesticFree: false, internationalQuotationRequired: true });
      }
    }
  });
});

describe("bookings", () => {
  it("starting a booking order never creates an application form", async () => {
    const service = await createTestCheckoutService({ offeringType: "bookable_service", priceComponents: [{ type: "service_fee", label: "Fee", amountPhpCentavos: 100000 }] });
    const { order } = await orderFor(service);
    const { applicationId, submissionId } = await startOrderApplication(env.DB, order, service);
    expect(applicationId).toBeTruthy();
    expect(submissionId).toBeNull();
    expect((await env.DB.prepare("SELECT bi_form_submission_id FROM checkout_orders WHERE id = ?").bind(order.id).first()).bi_form_submission_id).toBeNull();
  });
});

describe("government charges presentation", () => {
  it("defaults to included; 'assessed_separately' reaches the customer data; the importer validates it", async () => {
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "" });
    expect((await getServiceById(env.DB, service.id)).government_charges).toBe("included");
    await env.DB.prepare("UPDATE checkout_services SET government_charges = 'assessed_separately' WHERE id = ?").bind(service.id).run();
    const cat = await (await worker.fetch(authedRequest("/api/instant-services/catalogue"), env)).json();
    expect(cat.services.find((s) => s.id === service.id).governmentCharges).toBe("assessed_separately");
    const { order, cookie } = await orderFor(service);
    const receipt = await (await worker.fetch(authedRequest(`/api/instant-services/orders/${order.id}/receipt`, { cookie }), env)).json();
    expect(receipt.service.governmentCharges).toBe("assessed_separately");
    const base = { id: "gov-check-x1", serviceSlug: "other", offeringType: "fixed_price_service", priceComponents: [{ type: "service_fee", label: "Fee", amount: "100.00" }], content: { en: { title: "Gov check", shortDescription: "x", eligibilityText: "x" } } };
    const bad = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...base, governmentCharges: "sometimes" }] }));
    expect(bad.rows[0].errors.join(" ")).toMatch(/governmentCharges/);
    const good = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...base, governmentCharges: "assessed_separately" }] }));
    expect(good.rows[0].errors).toEqual([]);
  });
});
