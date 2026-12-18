// Owner acceptance corrections (Dec 2026), server-side rules: ownership,
// passport requirement, certification / consent / electronic signatures,
// staff-owned choices, the shared fitting script served to staff.
import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import worker from "../src/index.js";
import { createSubmission, getSubmissionById, transitionStatus } from "../src/lib/biForms.js";
import { createTestClient, createSessionCookieFor, createTestApplication, createTestStaff, authedRequest, SITE_ORIGIN, fictionalSignaturePng, meetSubmissionPrerequisites } from "./helpers.js";

async function setup(biFormId) {
  const client = await createTestClient();
  const cookie = await createSessionCookieFor(client);
  const application = await createTestApplication(client);
  const staff = await createTestStaff();
  const submission = await createSubmission(env.DB, { applicationId: application.id, clientId: client.id, biFormId, assignedByStaffEmail: staff.email });
  return { client, cookie, staff, submission };
}
const call = (path, { cookie, method = "GET", body } = {}) => worker.fetch(authedRequest(path, { cookie, method, body }), env);
async function upload(submissionId, cookie, bytes, query = "") {
  return worker.fetch(new Request(`${SITE_ORIGIN}/api/bi-forms/${submissionId}/documents${query}`, { method: "POST", headers: { Origin: SITE_ORIGIN, Cookie: cookie, "X-Filename": "f.jpg" }, body: bytes }), env);
}
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(1)]);

describe("ownership is enforced by the server", () => {
  it("a customer save keeps only the form's own customer answers and preserves server history", async () => {
    const { cookie, submission } = await setup("BOC04.QF.001");
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify({ __originalSubmission: { lastName: "ORIGINAL" } }), submission.id).run();
    const r = await call(`/api/bi-forms/${submission.id}/draft`, { cookie, method: "PATCH", body: { answers: { lastName: "TESTER", biAccreditationNumber: "FORGED", methodOfApplication: "Personal", nameOfAuthorizedRep: "FORGED", __originalSubmission: { lastName: "FAKE" }, __unsureFields: ["lastName", "not-a-field"] } } });
    expect(r.status).toBe(200);
    const stored = JSON.parse((await getSubmissionById(env.DB, submission.id)).customer_answers_json);
    expect(stored.lastName).toBe("TESTER");
    expect(stored.biAccreditationNumber).toBeUndefined();
    expect(stored.methodOfApplication).toBeUndefined();
    expect(stored.nameOfAuthorizedRep).toBeUndefined();
    expect(stored.__originalSubmission).toEqual({ lastName: "ORIGINAL" });
    expect(stored.__unsureFields).toEqual(["lastName"]);
  });
});

describe("passport information page is required before submission", () => {
  it("a generic supporting document does not satisfy it; the dedicated passport upload does", async () => {
    const { cookie, submission } = await setup("2014-13-002");
    expect((await upload(submission.id, cookie, JPEG)).status).toBe(201); // ordinary document
    let r = await call(`/api/bi-forms/${submission.id}/submit`, { cookie, method: "POST" });
    expect(r.status).toBe(422);
    let body = await r.json();
    expect(body.problems.map((p) => p.code)).toContain("passportRequired");
    const up = await upload(submission.id, cookie, JPEG, "?documentType=passport_bio");
    expect(up.status).toBe(201);
    expect((await up.json()).documentType).toBe("passport_bio");
    r = await call(`/api/bi-forms/${submission.id}/submit`, { cookie, method: "POST" });
    body = await r.json();
    expect(body.problems.map((p) => p.code)).not.toContain("passportRequired");
    const listed = await (await call(`/api/bi-forms/${submission.id}/documents`, { cookie })).json();
    expect(listed.uploads.filter((u) => u.documentType === "passport_bio").length).toBe(1);
  });

  it("a non-image, non-PDF passport upload is refused", async () => {
    const { cookie, submission } = await setup("2014-13-002");
    const r = await upload(submission.id, cookie, new TextEncoder().encode("hello, not an image"), "?documentType=passport_bio");
    expect(r.status).toBe(415);
  });
});

describe("certification, consent and electronic signatures", () => {
  it("refuses signing without consent, for an unknown role, with an empty or non-PNG image", async () => {
    const { cookie, submission } = await setup("2014-13-002");
    const sign = (body) => call(`/api/bi-forms/${submission.id}/signatures`, { cookie, method: "POST", body });
    expect((await sign({ role: "applicant", signerName: "A", imagePng: fictionalSignaturePng() })).status).toBe(400); // no consent
    expect((await sign({ role: "petitioner", consent: true, signerName: "A", imagePng: fictionalSignaturePng() })).status).toBe(400); // no petitioner on this form
    expect((await sign({ role: "applicant", consent: true, signerName: "A", imagePng: "data:image/png;base64,iVBORw0KGgo=" })).status).toBe(400); // empty
    expect((await sign({ role: "applicant", consent: true, signerName: "A", imagePng: "data:image/jpeg;base64,/9j/4AAQ" })).status).toBe(400); // not PNG
    expect((await sign({ role: "applicant", consent: true, signerName: "", imagePng: fictionalSignaturePng() })).status).toBe(400); // no name
    const ok = await sign({ role: "applicant", consent: true, signerName: "Jane Tester", imagePng: fictionalSignaturePng() });
    expect(ok.status).toBe(201);
    const row = await env.DB.prepare("SELECT * FROM bi_form_signatures WHERE submission_id = ?").bind(submission.id).first();
    expect(row.consent_given).toBe(1);
    expect(row.method).toBe("electronic");
    expect(row.answers_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("a petitioner signs only with their own declaration (no impersonation)", async () => {
    const { cookie, submission } = await setup("BOC04.QF.001");
    const sign = (body) => call(`/api/bi-forms/${submission.id}/signatures`, { cookie, method: "POST", body });
    expect((await sign({ role: "petitioner", consent: true, signerName: "Pat Petitioner", imagePng: fictionalSignaturePng() })).status).toBe(400);
    expect((await sign({ role: "petitioner", consent: true, declaration: true, signerName: "Pat Petitioner", imagePng: fictionalSignaturePng() })).status).toBe(201);
    const row = await env.DB.prepare("SELECT declaration FROM bi_form_signatures WHERE submission_id = ? AND role = 'petitioner'").bind(submission.id).first();
    expect(row.declaration).toMatch(/Pat Petitioner, the petitioner, and I am signing personally/);
  });

  it("a signature belongs to the answers it was given against: changing them withdraws it (kept as history)", async () => {
    const { cookie, submission } = await setup("2014-13-002");
    await call(`/api/bi-forms/${submission.id}/draft`, { cookie, method: "PATCH", body: { answers: { lastName: "ONE" } } });
    await call(`/api/bi-forms/${submission.id}/signatures`, { cookie, method: "POST", body: { role: "applicant", consent: true, signerName: "One", imagePng: fictionalSignaturePng() } });
    // the same answers again: kept
    let r = await call(`/api/bi-forms/${submission.id}/draft`, { cookie, method: "PATCH", body: { answers: { lastName: "ONE" } } });
    expect((await r.json()).signaturesWithdrawn).toBe(0);
    r = await call(`/api/bi-forms/${submission.id}/draft`, { cookie, method: "PATCH", body: { answers: { lastName: "TWO" } } });
    expect((await r.json()).signaturesWithdrawn).toBe(1);
    const list = await (await call(`/api/bi-forms/${submission.id}/signatures`, { cookie })).json();
    expect(list.signatures).toEqual([]);
    const all = await env.DB.prepare("SELECT revoked_reason FROM bi_form_signatures WHERE submission_id = ?").bind(submission.id).all();
    expect(all.results.map((x) => x.revoked_reason)).toEqual(["answers_changed"]);
  });

  it("the applicant may choose to sign in person instead; withdrawing removes it", async () => {
    const { cookie, submission } = await setup("2014-13-006");
    const r = await call(`/api/bi-forms/${submission.id}/signatures`, { cookie, method: "POST", body: { role: "applicant", method: "in_person", consent: true, signerName: "Jane Tester" } });
    expect(r.status).toBe(201);
    expect((await r.json()).signatures[0].method).toBe("in_person");
    expect((await call(`/api/bi-forms/${submission.id}/signatures/applicant`, { cookie, method: "DELETE" })).status).toBe(200);
    expect((await (await call(`/api/bi-forms/${submission.id}/signatures`, { cookie })).json()).signatures).toEqual([]);
  });

  it("submission needs consent + the applicant's signing choice; another customer cannot sign or read", async () => {
    const { cookie, submission } = await setup("2014-13-002");
    const other = await setup("2014-13-002");
    expect((await call(`/api/bi-forms/${submission.id}/signatures`, { cookie: other.cookie })).status).toBe(404);
    expect((await call(`/api/bi-forms/${submission.id}/signatures`, { cookie: other.cookie, method: "POST", body: { role: "applicant", consent: true, signerName: "X", imagePng: fictionalSignaturePng() } })).status).toBe(404);
    const r = await call(`/api/bi-forms/${submission.id}/submit`, { cookie, method: "POST" });
    expect((await r.json()).problems.map((p) => p.code)).toContain("signatureRequired");
    await meetSubmissionPrerequisites(worker, env, submission.id, cookie);
    const again = await (await call(`/api/bi-forms/${submission.id}/submit`, { cookie, method: "POST" })).json();
    expect((again.problems || []).map((p) => p.code)).not.toContain("signatureRequired");
  });
});

describe("staff", () => {
  it("the shared fitting script served to the staff editor runs and exposes the same rules", async () => {
    const r = await worker.fetch(new Request(`${SITE_ORIGIN}/staff/assets/char-fit.js`), env);
    // behind Cloudflare Access in deployment; the test harness allows the request or refuses it -- if served, it must run
    if (r.status !== 200) { expect([401, 403]).toContain(r.status); return; }
    const src = await r.text();
    const self = {};
    new Function("self", src)(self);
    expect(typeof self.FisCharFit.fitGrid).toBe("function");
    expect(self.FisCharFit.fitGrid("AB", [0, 13, 26], 12, "strict").fits).toBe(true);
  });

  it("customer submit errors are listed per field (key, code, label) for the form to point at", async () => {
    const { cookie, submission } = await setup("2014-13-006");
    await call(`/api/bi-forms/${submission.id}/draft`, { cookie, method: "PATCH", body: { answers: { trips: [{ arrivalMonth: "MAR", arrivalYear: "2026" }] } } });
    const body = await (await call(`/api/bi-forms/${submission.id}/submit`, { cookie, method: "POST" })).json();
    const dep = body.problems.find((p) => p.key === "trips[0].departureMonth");
    expect(dep).toMatchObject({ code: "required", label: "Travel entries (up to 3) — entry 1: Departure Date - MMM" });
    void transitionStatus;
  });
});
