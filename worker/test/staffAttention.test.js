import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createSubmission, transitionStatus } from "../src/lib/biForms.js";
import { createTestClient, createTestApplication, createTestStaff, createTestCheckoutService, SITE_ORIGIN } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";

let keypair;
let restoreFetch;
beforeAll(async () => {
  keypair = await generateTestAccessKeypair();
  restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks);
});
afterAll(() => restoreFetch());

async function staffGet(path, staffEmail) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffEmail, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  return worker.fetch(new Request(`${SITE_ORIGIN}/staff/`, { headers: { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN } }), env);
}

function tileCount(html, label) {
  const m = html.match(new RegExp(`<strong>(\\d+)</strong><span>${label}</span>`));
  return m ? Number(m[1]) : null;
}

describe("Staff home: 'Needs your attention' summary", () => {
  it("counts each queue and links to the existing list where the work is done", async () => {
    const staff = await createTestStaff();
    const client = await createTestClient();
    const application = await createTestApplication(client);

    await env.DB.prepare(
      "INSERT INTO enquiries (id, reference, full_name, email, nationality, service_slug, description, status) VALUES ('enq-attn-1', 'FIS-ATTN-1', 'A', 'a@example.test', 'X', 'other', 'd', 'new')"
    ).run();
    await env.DB.prepare(
      "INSERT INTO enquiries (id, reference, full_name, email, nationality, service_slug, description, status) VALUES ('enq-attn-2', 'FIS-ATTN-2', 'B', 'b@example.test', 'X', 'other', 'd', 'converted')"
    ).run();

    const service = await createTestCheckoutService();
    await env.DB.prepare("INSERT INTO checkout_orders (id, client_id, service_id, status) VALUES ('ord-attn-1', ?, ?, 'awaiting_verification')").bind(client.id, service.id).run();
    await env.DB.prepare("INSERT INTO checkout_orders (id, client_id, service_id, status) VALUES ('ord-attn-2', ?, ?, 'paid')").bind(client.id, service.id).run();

    let submission = await createSubmission(env.DB, { applicationId: application.id, clientId: client.id, biFormId: "CCS-A-CDR-2016", assignedByStaffEmail: staff.email });
    await transitionStatus(env.DB, submission, "submitted", { clientId: client.id });

    // One conversation whose latest message is the client's (awaiting a
    // reply) and one the staff already answered.
    await env.DB.prepare("INSERT INTO conversations (id, client_id, application_id) VALUES ('conv-attn-1', ?, ?)").bind(client.id, application.id).run();
    await env.DB.prepare(
      "INSERT INTO communication_messages (id, conversation_id, sender_type, channel, source_language, source_text, target_language, created_at) VALUES ('m1', 'conv-attn-1', 'client', 'web', 'en', 'Hello?', 'en', '2026-01-01 10:00:00')"
    ).run();
    const application2 = await createTestApplication(client);
    await env.DB.prepare("INSERT INTO conversations (id, client_id, application_id) VALUES ('conv-attn-2', ?, ?)").bind(client.id, application2.id).run();
    await env.DB.prepare(
      "INSERT INTO communication_messages (id, conversation_id, sender_type, channel, source_language, source_text, target_language, created_at) VALUES ('m2', 'conv-attn-2', 'client', 'web', 'en', 'Q', 'en', '2026-01-01 10:00:00'), ('m3', 'conv-attn-2', 'staff', 'web', 'en', 'A', 'en', '2026-01-01 11:00:00')"
    ).run();

    const resp = await staffGet("/staff/", staff.email);
    expect(resp.status).toBe(200);
    const html = await resp.text();

    expect(html).toContain("Needs your attention");
    expect(tileCount(html, "New enquiries")).toBe(1);
    expect(tileCount(html, "Order payments to verify")).toBe(1);
    expect(tileCount(html, "BI forms awaiting review")).toBe(1);
    expect(tileCount(html, "Customer messages awaiting reply")).toBe(1);
    expect(html).toContain('href="/staff/instant-services/orders/?status=awaiting_verification"');
    expect(html).toContain('href="/staff/bi-forms/?status=submitted"');
  });
});
