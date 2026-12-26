import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createSubmission, transitionStatus, getSubmissionById } from "../src/lib/biForms.js";
import { meetSubmissionPrerequisites, createTestClient, createSessionCookieFor, createTestApplication, createTestStaff, authedRequest, SITE_ORIGIN, staffApprovalPrerequisites } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";

// Interactive official-form editor (prototype, form 2014-13-002): the
// layout/background endpoints' access control and audience boundary, the
// staff editor page, and that it adds no new write path.

const FORM = "2014-13-002";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let keypair;
let restoreFetch;
beforeAll(async () => {
  keypair = await generateTestAccessKeypair();
  restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks);
});
afterAll(() => restoreFetch());

async function staffRequest(path, { method = "GET", staffEmail, body, withJwt = true } = {}) {
  const headers = { Origin: SITE_ORIGIN };
  if (withJwt) {
    headers["Cf-Access-Jwt-Assertion"] = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffEmail, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  }
  let requestBody;
  if (body !== undefined) {
    requestBody = new URLSearchParams(body).toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, { method, headers, body: requestBody }), env);
}

async function setup(biFormId = FORM) {
  const client = await createTestClient();
  const cookie = await createSessionCookieFor(client);
  const application = await createTestApplication(client);
  const staff = await createTestStaff();
  const submission = await createSubmission(env.DB, { applicationId: application.id, clientId: client.id, biFormId, assignedByStaffEmail: staff.email });
  return { client, cookie, application, staff, submission };
}

async function clearBackgrounds() {
  await env.BI_FORMS_LIBRARY.delete(`backgrounds/${FORM}.png`);
  await env.BI_FORMS_LIBRARY.delete(`staff-backgrounds/${FORM}.png`);
}

describe("customer interactive layout and background", () => {
  it("owner gets the customer layout: customer-visible fields only, no staff/government data", async () => {
    await env.BI_FORMS_LIBRARY.put(`backgrounds/${FORM}.png`, PNG);
    const { cookie, submission } = await setup();
    const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-layout`, { cookie }), env);
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.enabled).toBe(true);
    expect(body.backgroundAvailable).toBe(true);
    expect(body.editable).toBe(true);
    const keys = body.layout.fields.map((f) => f.key);
    expect(keys).toContain("lastName");
    expect(keys).toContain("genderF");
    for (const staffOnly of ["landline", "mobile", "purposeLine1", "purposeLine2"]) expect(keys).not.toContain(staffOnly);
    expect(body.layout.fields.every((f) => f.owner === "customer")).toBe(true);
    expect(body.layout.audience).toBe("customer");
    expect(body.layout.restricted).toBeUndefined();
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/Claim Stub|CCS\) Window|staff-backgrounds|originals\//);
    // the canvas is the approved crop plus (round 4) the narrow signature
    // band and its divider -- never the full page
    expect(body.layout.canvas.heightPt).toBeCloseTo((936 - 480.4) + (403.68 - 366.48) + 22, 3);
    expect(body.layout.canvas.heightPt).toBeLessThan(936);
  });

  it("another customer gets 404 for both layout and background", async () => {
    await env.BI_FORMS_LIBRARY.put(`backgrounds/${FORM}.png`, PNG);
    const { submission } = await setup();
    const other = await createTestClient();
    const otherCookie = await createSessionCookieFor(other);
    for (const p of ["interactive-layout", "interactive-background"]) {
      const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/${p}`, { cookie: otherCookie }), env);
      expect(resp.status).toBe(404);
    }
  });

  it("signed-out requests are refused", async () => {
    const { submission } = await setup();
    for (const p of ["interactive-layout", "interactive-background"]) {
      const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/${p}`), env);
      expect(resp.status).toBe(401);
    }
  });

  it("owner can stream the cropped customer background as a private PNG", async () => {
    await env.BI_FORMS_LIBRARY.put(`backgrounds/${FORM}.png`, PNG);
    const { cookie, submission } = await setup();
    const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-background`, { cookie }), env);
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Content-Type")).toBe("image/png");
    expect(resp.headers.get("Cache-Control")).toMatch(/private/);
    expect(new Uint8Array(await resp.arrayBuffer())).toEqual(PNG);
  });

  it("the customer background route never serves the staff full-page background", async () => {
    await clearBackgrounds();
    await env.BI_FORMS_LIBRARY.put(`staff-backgrounds/${FORM}.png`, PNG);
    const { cookie, submission } = await setup();
    const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-background`, { cookie }), env);
    expect(resp.status).toBe(404);
  });

  it("missing background is reported (portal falls back to the classic questionnaire), not an error", async () => {
    await clearBackgrounds();
    const { cookie, submission } = await setup();
    const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-layout`, { cookie }), env);
    expect(resp.status).toBe(200);
    expect((await resp.json()).backgroundAvailable).toBe(false);
  });

  it("a form without the interactive editor answers 404 {enabled:false}", async () => {
    // Every configured form is enabled; an inventoried form without an engine
    // config (no coordinate map) never gets the editor.
    const { cookie, submission } = await setup("CCS-C-CPA-2016");
    const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-layout`, { cookie }), env);
    expect(resp.status).toBe(404);
    expect((await resp.json()).enabled).toBe(false);
    const bg = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-background`, { cookie }), env);
    expect(bg.status).toBe(404);
  });

  it("layout of a submitted form is read-only (editable:false) and drafts stay locked server-side", async () => {
    const { cookie, submission, client } = await setup();
    await transitionStatus(env.DB, submission, "submitted", { clientId: client.id });
    const resp = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/interactive-layout`, { cookie }), env);
    expect((await resp.json()).editable).toBe(false);
    const save = await worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/draft`, { method: "PATCH", cookie, body: { answers: { lastName: "X" } } }), env);
    expect(save.status).toBe(409);
  });
});

describe("staff interactive editor", () => {
  it("requires Cloudflare Access (no JWT -> refused) for page, background and script", async () => {
    const { submission } = await setup();
    for (const p of [`/staff/bi-forms/${submission.id}/interactive`, `/staff/bi-forms/${submission.id}/interactive-background`, "/staff/assets/interactive-form.js"]) {
      const resp = await staffRequest(p, { withJwt: false });
      expect([401, 403]).toContain(resp.status);
    }
  });

  it("serves the shared renderer script (the same file the public site serves)", async () => {
    const staff = await createTestStaff();
    const resp = await staffRequest("/staff/assets/interactive-form.js", { staffEmail: staff.email });
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Content-Type")).toMatch(/javascript/);
    const js = await resp.text();
    expect(js).toContain("FisInteractiveForm");
    expect(js).toContain("function mount(");
  });

  it("page embeds the staff layout (staff fields + protected areas) and current answers", async () => {
    await env.BI_FORMS_LIBRARY.put(`staff-backgrounds/${FORM}.png`, PNG);
    const { submission, staff, client } = await setup();
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ?, staff_answers_json = ? WHERE id = ?")
      .bind(JSON.stringify({ lastName: "REYES</script><script>alert(1)</script>" }), JSON.stringify({ mobile: "09170000000" }), submission.id)
      .run();
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id });
    const resp = await staffRequest(`/staff/bi-forms/${submission.id}/interactive`, { staffEmail: staff.email });
    expect(resp.status).toBe(200);
    const html = await resp.text();
    const m = html.match(/<script type="application\/json" id="fif-data">([\s\S]*?)<\/script>/);
    expect(m).toBeTruthy();
    expect(m[1]).not.toContain("</script>");
    const data = JSON.parse(m[1]);
    expect(data.layout.audience).toBe("staff");
    const keys = data.layout.fields.map((f) => f.key);
    for (const k of ["lastName", "mobile", "landline", "purposeLine1"]) expect(keys).toContain(k);
    expect(data.layout.restricted.areas.length).toBe(3);
    expect(data.customerAnswers.lastName).toContain("REYES");
    expect(data.staffAnswers.mobile).toBe("09170000000");
    expect(data.canEdit).toBe(false); // submitted: staff must start review first
  });

  it("missing staff background shows guidance instead of a broken editor", async () => {
    await clearBackgrounds();
    const { submission, staff } = await setup();
    const resp = await staffRequest(`/staff/bi-forms/${submission.id}/interactive`, { staffEmail: staff.email });
    expect(resp.status).toBe(200);
    const html = await resp.text();
    expect(html).toContain("staff background for this form is not installed");
    expect(html).not.toContain('id="fif-data"');
  });

  it("classic staff view links to the interactive editor for every configured form", async () => {
    for (const id of [FORM, "CCS-A-CDR-2016", "BOC04.QF.001", "2014-13-006"]) {
      const { submission, staff } = await setup(id);
      const html = await (await staffRequest(`/staff/bi-forms/${submission.id}`, { staffEmail: staff.email })).text();
      expect(html).toContain(`/staff/bi-forms/${submission.id}/interactive`);
    }
  });

  it("all 14 configured forms are enabled, each with a layout built from its own presentation", async () => {
    const { INTERACTIVE_FORM_IDS, interactiveLayout } = await import("../src/lib/biFormInteractive.js");
    expect(INTERACTIVE_FORM_IDS.length).toBe(14);
    for (const id of INTERACTIVE_FORM_IDS) {
      const customer = interactiveLayout(id, "customer");
      const staff = interactiveLayout(id, "staff");
      // FIS-owned fields may be visible on the customer's form (drawn as
      // completed by FIS) but are never in a customer step
      const inSteps = new Set(customer.sections.flatMap((s) => s.fieldKeys));
      expect(customer.fields.filter((f) => f.owner !== "customer").every((f) => !inSteps.has(f.key))).toBe(true);
      expect(customer.sections.every((s) => s.labels && s.labels.en && s.labels["zh-CN"])).toBe(true); // authored, translated
      expect(customer.sections.some((s) => /^extra/.test(s.id))).toBe(false); // every field placed in a section
      expect(staff.fields.length).toBeGreaterThanOrEqual(customer.fields.length);
    }
  });

  it("the editor saves through the existing audited routes: corrections + staff fields land in the existing shapes", async () => {
    const { submission, staff, client } = await setup();
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?")
      .bind(JSON.stringify({ lastName: "REYEZ", firstName: "MARIA", __unsureFields: ["middleName"] }), submission.id)
      .run();
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id });
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "under_review", { staffEmail: staff.email });

    const c = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { lastName: "REYES", middleName: "SANTOS" } });
    expect(c.status).toBe(303);
    const s = await staffRequest(`/staff/bi-forms/${submission.id}/staff-fields`, { method: "POST", staffEmail: staff.email, body: { mobile: "09281234567", purposeLine1: "EMPLOYMENT VISA RENEWAL" } });
    expect(s.status).toBe(303);

    const after = await getSubmissionById(env.DB, submission.id);
    const customer = JSON.parse(after.customer_answers_json);
    expect(customer.lastName).toBe("REYES");
    expect(customer.middleName).toBe("SANTOS");
    expect(customer.__unsureFields).toEqual([]);
    expect(JSON.parse(after.staff_answers_json)).toEqual({ mobile: "09281234567", purposeLine1: "EMPLOYMENT VISA RENEWAL" });
    const audit = await env.DB.prepare("SELECT metadata FROM audit_log WHERE target_id = ? AND action = 'completed_or_corrected_bi_form_customer_answers'").bind(submission.id).first();
    expect(JSON.parse(audit.metadata).fields.sort()).toEqual(["lastName", "middleName"]);

    // a staff-only key can never be written through the customer-fields route
    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { mobile: "000" } });
    const again = await getSubmissionById(env.DB, submission.id);
    expect(JSON.parse(again.customer_answers_json).mobile).toBeUndefined();
  });

  it("staff resolve assistance requests and confirm N/A through the same audited route; keys only in the audit row", async () => {
    await env.BI_FORMS_LIBRARY.put(`staff-backgrounds/${FORM}.png`, PNG);
    const { submission, staff, client } = await setup();
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?")
      .bind(JSON.stringify({ lastName: "REYES", firstName: "MARIA", otherName1: "MARY", __unsureFields: ["placeOfBirth", "citizenship"], __notApplicableFields: ["otherName2"] }), submission.id)
      .run();
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id });
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "under_review", { staffEmail: staff.email });

    const resp = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, {
      method: "POST",
      staffEmail: staff.email,
      body: {
        __resolveAssistance: "citizenship",
        // middleName confirmed N/A; otherName2 withdrawn; otherName1 has a real
        // answer (never N/A); lastName/passportNumber are not N/A fields on this form.
        __notApplicableFields: "middleName,otherName1,lastName,passportNumber",
      },
    });
    expect(resp.status).toBe(303);
    const customer = JSON.parse((await getSubmissionById(env.DB, submission.id)).customer_answers_json);
    expect(customer.__unsureFields).toEqual(["placeOfBirth"]);
    expect(customer.__notApplicableFields).toEqual(["middleName"]);
    expect(customer.otherName1).toBe("MARY");
    expect(customer.middleName).toBeUndefined(); // nothing typed into the stored answers

    const audit = await env.DB.prepare("SELECT metadata FROM audit_log WHERE target_id = ? AND action = 'completed_or_corrected_bi_form_customer_answers'").bind(submission.id).first();
    const meta = JSON.parse(audit.metadata);
    expect(meta).toEqual({ fields: [], resolvedAssistanceRequests: ["citizenship"], notApplicable: { confirmed: ["middleName"], withdrawn: ["otherName2"] } });
    expect(audit.metadata).not.toContain("REYES");

    // The editor shows that history (keys, staff email, time).
    const html = await (await staffRequest(`/staff/bi-forms/${submission.id}/interactive`, { staffEmail: staff.email })).text();
    const data = JSON.parse(html.match(/<script type="application\/json" id="fif-data">([\s\S]*?)<\/script>/)[1]);
    expect(data.history.citizenship[0]).toMatchObject({ kind: "assistanceResolved", by: staff.email });
    expect(data.history.middleName[0]).toMatchObject({ kind: "naConfirmed" });
    expect(data.history.otherName2[0]).toMatchObject({ kind: "naWithdrawn" });
    expect(data.layout.notApplicable).toMatchObject({ value: "N/A", dataKeys: ["middleName", "otherName1", "otherName2"] });
  });

  it("N/A confirmations are ignored for a form without an officialNotApplicable rule", async () => {
    const { submission, staff, client } = await setup("CCS-A-NTSP-2016");
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify({ lastName: "REYES" }), submission.id).run();
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id });
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "under_review", { staffEmail: staff.email });
    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { __notApplicableFields: "middleName" } });
    const customer = JSON.parse((await getSubmissionById(env.DB, submission.id)).customer_answers_json);
    expect(customer.__notApplicableFields).toBeUndefined();
  });

  it("ARD04.QF.003 (form says write N/A, do not leave blank): a blank required field is refused; an explicit N/A confirmation is accepted", async () => {
    const sample = (await import("../../bi-forms-library/configs/ARD04.QF.003/sample-data.json", { with: { type: "json" } })).default;
    const { questionnaire } = (await import("../src/lib/biFormEngine.js")).getFormConfig("ARD04.QF.003");
    const answers = {};
    for (const q of questionnaire.questions) if (q.dataKey && sample[q.dataKey] !== undefined) answers[q.dataKey] = sample[q.dataKey];
    const { client, cookie, submission } = await setup("ARD04.QF.003");
    const save = (a) => worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/draft`, { cookie, method: "PATCH", body: JSON.stringify({ answers: a }) }), env);
    const submit = () => worker.fetch(authedRequest(`/api/bi-forms/${submission.id}/submit`, { cookie, method: "POST" }), env);
    expect((await save({ ...answers, spouseName: "" })).status).toBe(200);
    const refused = await submit();
    expect(refused.status).toBe(422);
    expect(await refused.text()).toMatch(/spouse/i);
    expect((await save({ ...answers, spouseName: "", __notApplicableFields: ["spouseName"] })).status).toBe(200);
    await meetSubmissionPrerequisites(worker, env, submission.id, cookie);
    expect((await submit()).status).toBe(200);
    expect((await getSubmissionById(env.DB, submission.id)).status).toBe("submitted");
    void client;
  });

  it("approval (same route for the classic and interactive staff views) is blocked until N/A decisions and help requests are resolved", async () => {
    const sample = (await import("../../bi-forms-library/configs/2014-13-002/sample-data.json", { with: { type: "json" } })).default;
    const { questionnaire } = (await import("../src/lib/biFormEngine.js")).getFormConfig(FORM);
    const answers = {};
    for (const q of questionnaire.questions) if (q.dataKey && sample[q.dataKey] !== undefined) answers[q.dataKey] = sample[q.dataKey];
    Object.assign(answers, { middleName: "", otherName1: "", otherName2: "", placeOfBirth: "", __unsureFields: ["placeOfBirth"] });
    const { submission, staff, client } = await setup();
    await env.BI_FORMS_LIBRARY.put(`originals/${FORM}.pdf`, new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    await env.BI_FORMS_LIBRARY.put(`backgrounds/${FORM}.png`, PNG);
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify(answers), submission.id).run();
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id }); // checkout continues with a help request
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "under_review", { staffEmail: staff.email });
    await staffRequest(`/staff/bi-forms/${submission.id}/staff-fields`, { method: "POST", staffEmail: staff.email, body: { landline: "0288881234", mobile: "09281234567", purposeLine1: "EMPLOYMENT" } });

    let resp = await staffRequest(`/staff/bi-forms/${submission.id}/approve`, { method: "POST", staffEmail: staff.email });
    expect(resp.status).toBe(422);
    let text = await resp.text();
    expect(text).toMatch(/open assistance request.*Place of Birth/);
    expect(text).toMatch(/write N\/A.*Middle Name.*Other Name\(s\)\/Alias\(es\) 1.*Other Name\(s\)\/Alias\(es\) 2/);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM documents WHERE bi_form_submission_id = ?").bind(submission.id).first()).toMatchObject({ n: 0 });

    // staff supply the place of birth (closes the help request) and confirm N/A for two names, one still pending
    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { placeOfBirth: "MADRID SPAIN", __notApplicableFields: "middleName,otherName1" } });
    resp = await staffRequest(`/staff/bi-forms/${submission.id}/approve`, { method: "POST", staffEmail: staff.email });
    expect(resp.status).toBe(422);
    text = await resp.text();
    expect(text).not.toMatch(/Place of Birth/);
    expect(text).toMatch(/Other Name\(s\)\/Alias\(es\) 2/);

    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { __notApplicableFields: "middleName,otherName1,otherName2" } });
    resp = await staffRequest(`/staff/bi-forms/${submission.id}/approve`, { method: "POST", staffEmail: staff.email, body: await staffApprovalPrerequisites(env, submission.id) });
    expect(resp.status).not.toBe(422); // completeness passes; generation itself needs pdf-lib (harness limitation: 500)
  });

  it("government-only fields are refused by the staff route, whatever is posted", async () => {
    const { submission, staff, client } = await setup("BOC04.QF.001");
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id });
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "under_review", { staffEmail: staff.email });
    await staffRequest(`/staff/bi-forms/${submission.id}/staff-fields`, { method: "POST", staffEmail: staff.email, body: { applicationNumber: "APP-123" } });
    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { applicationNumber: "APP-123" } });
    const row = await getSubmissionById(env.DB, submission.id);
    expect(JSON.parse(row.staff_answers_json || "{}").applicationNumber).toBeUndefined();
    expect(JSON.parse(row.customer_answers_json || "{}").applicationNumber).toBeUndefined();
  });

  it("staff correct travel rows and yes/no answers through the audited route; the original submission is kept", async () => {
    const { submission, staff, client } = await setup("2014-13-006");
    const original = { lastName: "TANAKA", courtLegalApplies: true, courtName: "RTC MANILA", trips: [{ arrivalDay: "14", arrivalMonth: "FEB", arrivalYear: "2025", arrivalFlight: "PR0431" }], __unsureFields: ["trips"] };
    await env.DB.prepare("UPDATE bi_form_submissions SET customer_answers_json = ? WHERE id = ?").bind(JSON.stringify(original), submission.id).run();
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "submitted", { clientId: client.id });
    await transitionStatus(env.DB, await getSubmissionById(env.DB, submission.id), "under_review", { staffEmail: staff.email });
    const rows = [{ arrivalDay: "14", arrivalMonth: "FEB", arrivalYear: "2025", arrivalFlight: "PR0431", departureDay: "28", departureMonth: "FEB", departureYear: "2025", departureFlight: "PR0432" }, { arrivalDay: "", arrivalMonth: "" }];
    const resp = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, {
      method: "POST", staffEmail: staff.email,
      body: { "__group.trips": JSON.stringify(rows), courtLegalApplies: "false", __correctionBasis: "customer_correspondence" },
    });
    expect(resp.status).toBe(303);
    const saved = JSON.parse((await getSubmissionById(env.DB, submission.id)).customer_answers_json);
    expect(saved.trips).toEqual([rows[0]]); // trailing empty row dropped
    expect(saved.courtLegalApplies).toBe(false);
    expect(saved.courtName).toBe("RTC MANILA"); // kept as history; never printed while the gate is "no"
    expect(saved.__unsureFields).toEqual([]);
    expect(saved.__originalSubmission.trips).toEqual(original.trips);
    expect(saved.__originalSubmission.courtLegalApplies).toBe(true);
    const audit = await env.DB.prepare("SELECT metadata FROM audit_log WHERE target_id = ? AND action = 'completed_or_corrected_bi_form_customer_answers'").bind(submission.id).first();
    expect(JSON.parse(audit.metadata)).toEqual({ fields: ["courtLegalApplies", "trips"], resolvedAssistanceRequests: ["trips"], basis: "customer_correspondence", substantive: ["courtLegalApplies"] });

    // a second correction never overwrites the original snapshot
    await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { lastName: "TANAKA-SATO" } });
    expect(JSON.parse((await getSubmissionById(env.DB, submission.id)).customer_answers_json).__originalSubmission.lastName).toBe("TANAKA");

    // malformed rows are refused
    for (const bad of [JSON.stringify([{ notAColumn: "x" }]), JSON.stringify(new Array(5).fill({})), "not json"]) {
      const r = await staffRequest(`/staff/bi-forms/${submission.id}/customer-fields`, { method: "POST", staffEmail: staff.email, body: { "__group.trips": bad } });
      expect(r.status).toBe(400);
    }
  });

  it("customers cannot reach staff backgrounds, originals or staff assets through direct, manipulated or alternate requests", async () => {
    await env.BI_FORMS_LIBRARY.put(`backgrounds/${FORM}.png`, PNG);
    await env.BI_FORMS_LIBRARY.put(`staff-backgrounds/${FORM}.png`, new Uint8Array([...PNG, 1, 2, 3]));
    await env.BI_FORMS_LIBRARY.put(`originals/${FORM}.pdf`, new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    const { cookie, submission } = await setup();
    const other = await setup();
    const get = (p) => worker.fetch(authedRequest(p, { cookie }), env);
    // own customer background: exactly the restricted customer asset
    const own = await get(`/api/bi-forms/${submission.id}/interactive-background`);
    expect(new Uint8Array(await own.arrayBuffer())).toEqual(PNG);
    // another customer's submission id, encoded traversal, staff paths with a customer session
    for (const p of [
      `/api/bi-forms/${other.submission.id}/interactive-background`,
      `/api/bi-forms/${submission.id}%2F..%2F..%2Fstaff-backgrounds%2F${FORM}.png/interactive-background`,
      `/api/bi-forms/..%2Fstaff-backgrounds/interactive-background`,
      `/api/bi-forms/${submission.id}/original`,
      `/api/bi-forms/${submission.id}/staff-background`,
    ]) {
      const r = await get(p);
      expect([400, 401, 403, 404]).toContain(r.status);
      const body = new Uint8Array(await r.arrayBuffer());
      expect(body.slice(0, 4)).not.toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46])); // never a PDF original
    }
    for (const p of [`/staff/bi-forms/${submission.id}/interactive-background`, `/staff/bi-forms/${submission.id}/interactive`, "/staff/assets/interactive-form.js"]) {
      const r = await get(p); // customer cookie, no Cloudflare Access token
      expect([401, 403]).toContain(r.status);
    }
  });
});
