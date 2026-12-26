// Round 4 (Dec 2026) owner decisions, server side, fictional data only:
// operational stages and filing requirements, staff amendments without
// customer re-signing, sworn applications, accreditation/representative
// settings with historical snapshots, secure petitioner signing.
import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createSubmission, transitionStatus, getSubmissionById } from "../src/lib/biForms.js";
import { createTestClient, createTestApplication, createTestStaff, createSessionCookieFor, SITE_ORIGIN, meetSubmissionPrerequisites, staffApprovalPrerequisites, authedRequest, fictionalSignaturePng } from "./helpers.js";
import { signatureTextPlan } from "../../bi-forms-library/engine/lib/signature-config.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";
import { getFormConfig } from "../src/lib/biFormEngine.js";
import { computeReadiness, readinessHtml } from "../src/lib/biFormReadiness.js";

let keypair, restoreFetch;
beforeAll(async () => {
  keypair = await generateTestAccessKeypair();
  restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks);
});
afterAll(() => restoreFetch());

async function staffRequest(path, { method = "GET", staffEmail, body } = {}) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffEmail, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  const headers = { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN };
  let requestBody;
  if (body !== undefined) { requestBody = new URLSearchParams(body).toString(); headers["Content-Type"] = "application/x-www-form-urlencoded"; }
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, { method, headers, body: requestBody, redirect: "manual" }), env);
}
const readiness = async (id) => { const s = await getSubmissionById(env.DB, id); return computeReadiness(env, s, getFormConfig(s.bi_form_id)); };

const TRAVEL = {
  lastName: "SMITH", firstName: "JONATHAN", gender: "M", middleName: "M", otherName1: "N/A", otherName2: "N/A",
  dobDay: "15", dobMonth: "MAR", dobYear: "1985", placeOfBirth: "X", citizenship: "X", address1: "X", barangay: "X",
  provinceZip: "X", passportNumber: "PA1", requestingAgencyApplies: false, courtLegalApplies: false,
  trips: [{ arrivalMonth: "MAR", arrivalYear: "2024", notDeparted: true }],
};

async function setup(biFormId, answers, { sign = true } = {}) {
  const client = await createTestClient();
  const cookie = await createSessionCookieFor(client);
  const application = await createTestApplication(client);
  const staff = await createTestStaff();
  let submission = await createSubmission(env.DB, { applicationId: application.id, clientId: client.id, biFormId, assignedByStaffEmail: staff.email });
  await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify(answers), submission.id).run();
  if (sign) await meetSubmissionPrerequisites(worker, env, submission.id, cookie);
  submission = await transitionStatus(env.DB, submission, "submitted", { clientId: client.id });
  submission = await transitionStatus(env.DB, submission, "under_review", { staffEmail: staff.email });
  return { client, cookie, staff, submission };
}

describe("operational stages: approval prepares documents; filing needs the work actually done", () => {
  it("assistance requests reach staff; filing requirements stay outstanding after approval until marked done", async () => {
    const { staff, submission } = await setup("2014-13-006", { ...TRAVEL, __unsureFields: ["trips[0].arrivalFlight"], additionalTrips: [{ arrivalYear: "2019" }] });
    let r = await readiness(submission.id);
    expect(r.stage).toBe("staff_review_required");
    expect(r.blocking.some((t) => /asked FIS to complete/.test(t))).toBe(true);
    expect(r.filingOutstanding.map((f) => f.key)).toContain("supplementary.trips");
    const html = await (await staffRequest(`/staff/bi-forms/${submission.id}`, { staffEmail: staff.email })).text();
    expect(html).toContain('data-readiness-stage="staff_review_required"');
    expect(html).toContain('data-readiness-id="supplementary.trips"');
    expect(html).not.toMatch(/No outstanding issues/);
    expect(html).not.toContain('name="confirm"'); // approval takes no tick boxes any more

    // staff resolve the assistance request and their own fields
    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { "__group.trips": JSON.stringify([{ arrivalMonth: "MAR", arrivalYear: "2024", arrivalFlight: "PR427", notDeparted: true }]), __correctionBasis: "customer_correspondence" } });
    await staffRequest(`/staff/bi-forms/${submission.id}/staff-fields`, { method: "POST", staffEmail: staff.email, body: { landline1: "N/A", mobile1: "09170000000", signatureLineContactNumber: "09170000000" } });
    r = await readiness(submission.id);
    expect(r.blocking).toEqual([]);
    expect(r.stage).toBe("ready_for_final_approval");

    // documents prepared (status as approval leaves it) -> not yet filing-ready
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "approved", { staffEmail: staff.email });
    r = await readiness(submission.id);
    expect(r.stage).toBe("approved_for_preparation");
    // an action the item does not offer is refused
    let resp = await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: "supplementary.trips", action: "applicant_confirmed", note: "x" } });
    expect(resp.status).toBe(400);
    resp = await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: "supplementary.trips", action: "done", note: "included in the BI request" } });
    expect(resp.status).toBe(303);
    r = await readiness(submission.id);
    // staff completed the flight number after the applicant signed: staff
    // decide about the signature (the customer is not asked to re-sign)
    expect(r.stage).toBe("approved_for_preparation");
    const decision = r.filingOutstanding.find((f) => f.key.startsWith("signature.applicant.amended:"));
    expect(decision).toBeTruthy();
    // the flight number completes the applicant's own assistance request:
    // the basis shown is that request
    expect(r.sections.find((s) => s.key === "signatures").items.find((i) => i.level === "info").text).toMatch(/Recorded basis: customer correspondence/);
    await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: decision.key, action: "applicant_confirmed", note: "e-mail 26 Dec, ref FIS-TEST-1" } });
    r = await readiness(submission.id);
    expect(r.stage).toBe("ready_for_filing");
    const row = await env.DB.prepare("SELECT * FROM bi_form_filing_tasks WHERE submission_id = ? AND task_key = 'supplementary.trips' AND withdrawn_at IS NULL").bind(submission.id).first();
    expect(row).toMatchObject({ task_key: "supplementary.trips", status: "done", note: "included in the BI request", completed_by_staff_email: staff.email });
    // undo is recorded too (the row is withdrawn, not deleted)
    await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: "supplementary.trips", action: "withdraw" } });
    expect((await readiness(submission.id)).stage).toBe("approved_for_preparation");
  });
});

describe("staff amendments never ask the customer to sign again; provenance is kept", () => {
  it("a staff correction keeps the signature record; it prints only once staff record that it stands", async () => {
    const { staff, submission } = await setup("2014-13-002", { lastName: "DOE", firstName: "JANE", middleName: "N/A", otherName1: "N/A", otherName2: "N/A" });
    const before = await env.DB.prepare("SELECT * FROM bi_form_signatures WHERE submission_id = ? AND revoked_at IS NULL").bind(submission.id).first();
    expect(JSON.parse(before.signed_answers_json).lastName).toBe("DOE");
    expect(before.signed_via).toBe("customer_session");
    let r = await readiness(submission.id);
    expect(r.printable[0].imagePngBase64).toBeTruthy(); // unchanged since signing
    // FIS corrects the surname spelling
    const resp = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { lastName: "DOE-SMITH", __correctionBasis: "document_verified" } });
    expect(resp.status).toBe(303);
    const after = await env.DB.prepare("SELECT * FROM bi_form_signatures WHERE id = ?").bind(before.id).first();
    expect(after.revoked_at).toBeNull(); // not withdrawn, the customer is not asked to re-sign
    r = await readiness(submission.id);
    const info = r.sections.find((s) => s.key === "signatures").items.find((i) => i.level === "info");
    expect(info.text).toMatch(/FIS amended the answers afterwards: Last Name/);
    const decision = r.filing.find((i) => i.key.startsWith("signature.applicant.amended:"));
    expect(decision.actions).toEqual(["applicant_confirmed", "fis_determination", "reexecuted_offline"]);
    expect(info.text).toMatch(/Recorded basis: document verified/);
    expect(r.printable[0].imagePngBase64).toBeNull(); // never silently shown as signing the amended version
    // the printed name is the form's own (the corrected name), the record
    // keeps the name signed
    expect(r.printable[0].signerName).toMatch(/DOE/);
    // an FIS determination needs its reason; it is recorded as FIS's, not the applicant's
    const noReason = await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: decision.key, action: "fis_determination" } });
    expect(noReason.status).toBe(400);
    await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: decision.key, action: "fis_determination", note: "spelling only" } });
    r = await readiness(submission.id);
    expect(r.printable[0].imagePngBase64).toBeTruthy();
    expect(r.filingOutstanding.find((f) => f.key === decision.key)).toBeUndefined();
  });

  it("sworn applications: submission and payment are not blocked; formal execution is a filing requirement and no e-signature prints as an oath", async () => {
    const { submission } = await setup("2021-03-001", { lastName: "DOE", firstName: "JANE" });
    expect(submission.status).toBe("under_review"); // submitted normally
    const r = await readiness(submission.id);
    expect(r.filingOutstanding.map((f) => f.key)).toContain("execution.sworn");
    expect(r.printable.every((p) => p.imagePngBase64 === null)).toBe(true);
  });
});

describe("accreditation and representative settings", () => {
  it("admins configure; assignment snapshots and fills the form; later changes leave the application unchanged", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const plain = await createTestStaff();
    let resp = await staffRequest("/staff/settings/accreditation", { method: "POST", staffEmail: plain.email, body: { accreditationNumber: "X" } });
    expect(resp.status).toBe(403);
    resp = await staffRequest("/staff/settings/accreditation", { method: "POST", staffEmail: admin.email, body: { businessName: "Foreign Immigration Services", accreditationNumber: "FICT-0001", validFrom: "2026-01-01", validUntil: "2099-12-31", officeAddress: "FICTIONAL OFFICE, MAKATI" } });
    expect(resp.status).toBe(303);
    resp = await staffRequest("/staff/settings/accreditation/representatives", { method: "POST", staffEmail: admin.email, body: { lastName: "Tester", firstName: "Fictional", middleName: "Rep", position: "Liaison officer", contactNumber: "09170000000" } });
    expect(resp.status).toBe(303);
    const rep = await env.DB.prepare("SELECT id FROM fis_representatives WHERE last_name = 'TESTER' ORDER BY created_at DESC").first();
    const page = await (await staffRequest("/staff/settings/accreditation", { staffEmail: plain.email })).text();
    expect(page).toContain("FICT-0001");
    expect(page).toContain("FOREIGN IMMIGRATION SERVICES"); // stored in capitals, never abbreviated

    const { staff, submission } = await setup("BOC04.QF.001", { lastName: "DOE" }, { sign: false });
    resp = await staffRequest(`/staff/bi-forms/${submission.id}/representative`, { method: "POST", staffEmail: staff.email, body: { representativeId: rep.id } });
    expect(resp.status).toBe(303);
    let staffAnswers = JSON.parse((await getSubmissionById(env.DB, submission.id)).staff_answers_json);
    expect(staffAnswers).toMatchObject({ biAccreditationNumber: "FICT-0001", nameOfAuthorizedRep: "TESTER, FICTIONAL REP", methodOfApplication: "Authorized Representative" });
    // the settings change later: the application keeps its snapshot
    await staffRequest("/staff/settings/accreditation", { method: "POST", staffEmail: admin.email, body: { businessName: "FOREIGN IMMIGRATION SERVICES", accreditationNumber: "FICT-0002", validFrom: "2026-01-01", validUntil: "2099-12-31" } });
    staffAnswers = JSON.parse((await getSubmissionById(env.DB, submission.id)).staff_answers_json);
    expect(staffAnswers.biAccreditationNumber).toBe("FICT-0001");
    const snap = JSON.parse((await env.DB.prepare("SELECT snapshot_json FROM bi_form_representative_assignments WHERE submission_id = ? AND superseded_at IS NULL").bind(submission.id).first()).snapshot_json);
    expect(snap.accreditation.accreditationNumber).toBe("FICT-0001");
    const view = await (await staffRequest(`/staff/bi-forms/${submission.id}`, { staffEmail: staff.email })).text();
    expect(view).toContain("data-representative-card");
    expect(view).toContain("TESTER, FICTIONAL REP");
  });
});

describe("secure petitioner signing", () => {
  it("only forms with a petitioner; single-use, expiring, same-origin, audited; never blocks the applicant", async () => {
    const { staff, submission } = await setup("BOC04.QF.001", { lastName: "DOE", petFirstGivenName: "PAT", petLastName: "PETITIONER" });
    expect((await readiness(submission.id)).filingOutstanding.map((f) => f.key)).toContain("signature.petitioner");
    // not for a form without a petitioner
    const other = await setup("2014-13-002", { lastName: "DOE" }, { sign: false });
    expect((await staffRequest(`/staff/bi-forms/${other.submission.id}/petitioner-link`, { method: "POST", staffEmail: other.staff.email, body: {} })).status).toBe(400);

    const created = await (await staffRequest(`/staff/bi-forms/${submission.id}/petitioner-link`, { method: "POST", staffEmail: staff.email, body: {} })).text();
    const url = /data-petitioner-link-url[^>]*value="([^"]+)"|value="([^"]+)"[^>]*data-petitioner-link-url/.exec(created);
    const link = new URL((url[1] || url[2]).replace(/&amp;/g, "&"));
    const stored = await env.DB.prepare("SELECT * FROM bi_form_petitioner_links WHERE submission_id = ?").bind(submission.id).first();
    expect(stored.token_hash).not.toContain(link.pathname.split("/").pop()); // only a hash is kept
    const pageResp = await worker.fetch(new Request(link.href), env);
    expect(pageResp.status).toBe(200);
    expect(pageResp.headers.get("Referrer-Policy")).toBe("no-referrer");
    const page = await pageResp.text();
    expect(page).toContain("data-petitioner-page");
    expect(page).not.toContain("PA1"); // no unrelated application data
    const info = await (await worker.fetch(new Request(`${link.href}/info`), env)).json();
    expect(info.prefill).toEqual({ petFirstGivenName: "PAT", petMiddleName: undefined, petLastName: "PETITIONER" });
    const png = (await import("./helpers.js")).fictionalSignaturePng();
    const body = JSON.stringify({ role: "petitioner", method: "electronic", consent: true, declaration: true, signerName: "PAT PETITIONER", imagePng: png });
    // cross-origin refused
    expect((await worker.fetch(new Request(`${link.href}/signatures`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body }), env)).status).toBe(403);
    // the applicant role cannot be signed through this link
    expect((await worker.fetch(new Request(`${link.href}/signatures`, { method: "POST", headers: { "Content-Type": "application/json", Origin: link.origin }, body: body.replace('"petitioner"', '"applicant"') }), env)).status).toBe(400);
    const ok = await worker.fetch(new Request(`${link.href}/signatures`, { method: "POST", headers: { "Content-Type": "application/json", Origin: link.origin }, body }), env);
    expect(ok.status).toBe(201);
    const sig = await env.DB.prepare("SELECT * FROM bi_form_signatures WHERE submission_id = ? AND role = 'petitioner' AND revoked_at IS NULL").bind(submission.id).first();
    expect(sig).toMatchObject({ signed_via: "petitioner_link", signer_name: "PAT PETITIONER" });
    // single use
    expect((await worker.fetch(new Request(link.href), env)).status).toBe(410);
    const audit = await env.DB.prepare("SELECT action FROM audit_log WHERE target_id = ? AND action LIKE '%petitioner%' ORDER BY created_at").bind(submission.id).all();
    expect(audit.results.map((a) => a.action)).toEqual(expect.arrayContaining(["created_petitioner_signing_link", "opened_petitioner_signing_link", "petitioner_signed_via_link"]));
    expect((await readiness(submission.id)).filingOutstanding.map((f) => f.key)).not.toContain("signature.petitioner");

    // expiry and revocation
    const c2 = await (await staffRequest(`/staff/bi-forms/${other.submission.id}`, { staffEmail: other.staff.email })).status;
    expect(c2).toBe(200);
    const s3 = await setup("CGAF-002-Rev3", { lastName: "DOE" });
    const t2 = await (await staffRequest(`/staff/bi-forms/${s3.submission.id}/petitioner-link`, { method: "POST", staffEmail: s3.staff.email, body: {} })).text();
    const u2 = new URL(/value="(http[^"]+\/sign\/petitioner\/[^"]+)"/.exec(t2)[1]);
    await env.DB.prepare("UPDATE bi_form_petitioner_links SET expires_at = '2000-01-01 00:00:00' WHERE submission_id = ?").bind(s3.submission.id).run();
    expect((await worker.fetch(new Request(u2.href), env)).status).toBe(410);
    const t3 = await (await staffRequest(`/staff/bi-forms/${s3.submission.id}/petitioner-link`, { method: "POST", staffEmail: s3.staff.email, body: {} })).text();
    const u3 = new URL(/value="(http[^"]+\/sign\/petitioner\/[^"]+)"/.exec(t3)[1]);
    await staffRequest(`/staff/bi-forms/${s3.submission.id}/petitioner-link/revoke`, { method: "POST", staffEmail: s3.staff.email, body: {} });
    expect((await worker.fetch(new Request(u3.href), env)).status).toBe(410);
  });
});

describe("customer submission is not blocked by matters FIS handles", () => {
  it("open assistance requests and an outstanding petitioner signature do not stop submission", async () => {
    const client = await createTestClient();
    const cookie = await createSessionCookieFor(client);
    const application = await createTestApplication(client);
    const staff = await createTestStaff();
    const submission = await createSubmission(env.DB, { applicationId: application.id, clientId: client.id, biFormId: "2014-13-006", assignedByStaffEmail: staff.email });
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify({ ...TRAVEL, passportNumber: "", __unsureFields: ["passportNumber", "trips[0].arrivalFlight"] }), submission.id).run();
    await meetSubmissionPrerequisites(worker, env, submission.id, cookie);
    const r = await worker.fetch(new Request(`${SITE_ORIGIN}/api/bi-forms/${submission.id}/submit`, { method: "POST", headers: { Origin: SITE_ORIGIN, Cookie: cookie } }), env);
    expect(r.status).toBe(200);
    expect((await getSubmissionById(env.DB, submission.id)).status).toBe("submitted");
    void staffApprovalPrerequisites;
  });
});

describe("identity binding and amendment authority (Dec 2026 launch review)", () => {
  it("the applicant signs in the name the form gives; the documents print the form's name", async () => {
    const client = await createTestClient();
    const cookie = await createSessionCookieFor(client);
    const application = await createTestApplication(client);
    const staff = await createTestStaff();
    const submission = await createSubmission(env.DB, { applicationId: application.id, clientId: client.id, biFormId: "IRD04.QF.004", assignedByStaffEmail: staff.email });
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify({ lastName: "FERREIRA SILVA", firstName: "MATEO", middleName: "N/A" }), submission.id).run();
    const png = fictionalSignaturePng();
    const wrong = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/signatures`, { method: "POST", cookie, body: { role: "applicant", method: "electronic", consent: true, signerName: "MARIA ISABEL VICTORIA DE LOS SANTOS", imagePng: png } }), env);
    expect(wrong.status).toBe(400);
    expect(await wrong.text()).toMatch(/MATEO FERREIRA SILVA/);
    const ok = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/signatures`, { method: "POST", cookie, body: { role: "applicant", method: "electronic", consent: true, signerName: "mateo  ferreira silva", imagePng: png } }), env);
    expect(ok.status).toBe(201);
    const { coordinateMap } = getFormConfig("IRD04.QF.004");
    const plan = signatureTextPlan(coordinateMap, [{ role: "applicant", signerName: "SOMEONE ELSE" }], { answers: { lastName: "FERREIRA SILVA", firstName: "MATEO", middleName: "N/A" } });
    // signature line and consent "I, ____" both carry the applicant's own name
    expect(plan.filter((p) => !p.id.startsWith("consentBlank.1")).map((p) => p.text)).toEqual(["MATEO FERREIRA SILVA", "MATEO FERREIRA SILVA"]);
  });

  it("a substantive correction of signed answers needs a basis; completing an assistance request does not", async () => {
    const { staff, submission } = await setup("2014-13-002", { lastName: "REYES", firstName: "MARIA", middleName: "SANTOS", otherName1: "N/A", otherName2: "N/A", placeOfBirth: "", __unsureFields: ["placeOfBirth"] });
    const noBasis = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { lastName: "REYES-CRUZ" } });
    expect(noBasis.status).toBe(400);
    expect(await noBasis.text()).toMatch(/basis/);
    const assist = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { placeOfBirth: "MANILA" } });
    expect(assist.status).toBe(303);
    const withBasis = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { lastName: "REYES-CRUZ", __correctionBasis: "document_verified" } });
    expect(withBasis.status).toBe(303);
    const r = await computeReadiness(env, await getSubmissionById(env.DB, submission.id), getFormConfig("2014-13-002"));
    const info = r.sections.find((s) => s.key === "signatures").items.find((i) => i.level === "info").text;
    expect(info).toMatch(/completion of the applicant's assistance request/);
    expect(info).toMatch(/document verified/);
    // applicant confirmation needs how + reference; it is labelled as recorded by FIS
    const decision = r.filing.find((i) => i.key.startsWith("signature.applicant.amended:"));
    expect((await staffRequest(`/staff/bi-forms/${submission.id}/filing-tasks`, { method: "POST", staffEmail: staff.email, body: { task: decision.key, action: "applicant_confirmed" } })).status).toBe(400);
    const html = readinessHtml(r, { base: `/staff/bi-forms/${submission.id}` });
    expect(html).toContain("FIS determination: signature stands (not applicant confirmation)");
    expect(html).toMatch(/placeholder="How confirmed \+ reference \(required\)" maxlength="300" required/);
  });
});
