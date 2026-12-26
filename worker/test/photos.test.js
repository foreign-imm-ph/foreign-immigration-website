// Application photographs (Dec 2026): form-specific requirement, customer
// options, staff preparation (no upscaling), approval, replacement and
// print output at physical size. Fictional data and synthetic JPEG headers.
import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createTestClient, createTestCheckoutService, createTestStaff, createSessionCookieFor, authedRequest, SITE_ORIGIN } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";
import { findOrCreateDraftOrder, startOrderApplication } from "../src/lib/checkout.js";
import { createSubmission, transitionStatus, getSubmissionById } from "../src/lib/biForms.js";
import { computeReadiness } from "../src/lib/biFormReadiness.js";
import { getFormConfig } from "../src/lib/biFormEngine.js";
import { jpegSize, withJfifDpi, createPhotoRequest } from "../src/lib/photos.js";

let keypair, restoreFetch;
beforeAll(async () => { keypair = await generateTestAccessKeypair(); restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks); });
afterAll(() => restoreFetch());

async function staffRequest(path, staffRow, { method = "GET", body, json } = {}) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffRow.email, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  const headers = { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN };
  if (json) headers["Content-Type"] = "application/json";
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, { method, headers, body: json ? JSON.stringify(json) : body }), env);
}
const form = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) (Array.isArray(v) ? v : [v]).forEach((x) => p.append(k, x)); return p; };

// A synthetic baseline JPEG header (SOI, APP0/JFIF, SOF0 with the given size,
// EOI) -- enough for dimension checks and PDF embedding; no real image.
function fakeJpeg(w, h) {
  const b = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9];
  return new Uint8Array(b);
}
const dataUrl = (bytes) => "data:image/jpeg;base64," + btoa(String.fromCharCode(...bytes));

async function orderApplication(biFormId, lang = "en") {
  const client = await createTestClient();
  if (lang !== "en") await env.DB.prepare("UPDATE clients SET preferred_communication_language = ? WHERE id = ?").bind(lang, client.id).run();
  const service = await createTestCheckoutService({ biFormId });
  const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: service.id });
  const { applicationId, submissionId } = await startOrderApplication(env.DB, order, service);
  return { client, applicationId, submissionId, cookie: await createSessionCookieFor(client) };
}
const photoRequests = async (applicationId) => (await env.DB.prepare("SELECT * FROM document_requests WHERE application_id = ? AND kind = 'photo'").bind(applicationId).all()).results;

describe("form-specific photograph requirement", () => {
  it("NTSP and CGAF-003 orders get a photo request; forms without a photograph do not; IRD04 is a staff decision", async () => {
    expect((await photoRequests((await orderApplication("CCS-A-NTSP-2016")).applicationId)).map((r) => r.photo_spec)).toEqual(["2x2"]);
    expect((await photoRequests((await orderApplication("CGAF-003-Rev 2")).applicationId)).length).toBe(1);
    expect((await photoRequests((await orderApplication("2014-13-002")).applicationId)).length).toBe(0);
    const ird = await orderApplication("IRD04.QF.004");
    expect((await photoRequests(ird.applicationId)).length).toBe(0); // only if the applicant overstayed 6+ months

    // readiness: a filing item (never blocking submission, payment or approval)
    const staff = await createTestStaff();
    let sub = await getSubmissionById(env.DB, ird.submissionId);
    sub = await transitionStatus(env.DB, sub, "submitted", { clientId: ird.client.id });
    sub = await transitionStatus(env.DB, sub, "under_review", { staffEmail: staff.email });
    let r = await computeReadiness(env, sub, getFormConfig("IRD04.QF.004"));
    const item = r.filing.find((i) => i.key === "photo.determine");
    expect(item.actions).toEqual(["photo_request", "not_applicable"]);
    expect(item.text).toMatch(/overstayed for six \(6\) months/);
    expect(r.blocking.some((b) => /photo/i.test(b))).toBe(false);
    expect((await staffRequest(`/staff/bi-forms/${sub.id}/filing-tasks`, staff, { method: "POST", body: form({ task: "photo.determine", action: "photo_request" }) })).status).toBe(303);
    expect((await photoRequests(ird.applicationId)).length).toBe(1);
    r = await computeReadiness(env, sub, getFormConfig("IRD04.QF.004"));
    const attach = r.filing.find((i) => i.key === "photo.attach");
    expect(attach.actions).toEqual(["done", "conventional_photo"]);
    expect(attach.text).toMatch(/owner confirmed on 26 Dec 2026 that BI accepts photographs FIS prepares and prints/);
    expect(attach.text).not.toMatch(/not verified/);
  });
});

describe("customer photograph options", () => {
  it("lists the photo request in the customer's language, records 'later', accepts only images, and allows a replacement upload", async () => {
    const a = await orderApplication("CCS-A-NTSP-2016", "ko");
    const [req] = await photoRequests(a.applicationId);
    let list = await (await worker.fetch(authedRequest(`/api/applications/${a.applicationId}/documents`, { cookie: a.cookie }), env)).json();
    expect(list.documentRequests[0]).toMatchObject({ kind: "photo", photoSpec: "2x2", labelTranslated: "2×2인치 증명사진 (컬러, 흰색 배경)" });
    expect((await worker.fetch(authedRequest(`/api/applications/${a.applicationId}/document-requests/${req.id}/later`, { method: "POST", cookie: a.cookie }), env)).status).toBe(200);
    list = await (await worker.fetch(authedRequest(`/api/applications/${a.applicationId}/documents`, { cookie: a.cookie }), env)).json();
    expect(list.documentRequests[0].customerChoice).toBe("later");
    const up = (bytes, name) => worker.fetch(new Request(`${SITE_ORIGIN}/api/applications/${a.applicationId}/documents?documentRequestId=${req.id}`, { method: "POST", headers: { Origin: SITE_ORIGIN, Cookie: a.cookie, "X-Filename": name }, body: bytes }), env);
    expect((await up(new TextEncoder().encode("%PDF-1.4 fictional"), "photo.pdf")).status).toBe(400);
    const jpeg = new Uint8Array(400); jpeg.set(fakeJpeg(1200, 1600));
    expect((await up(jpeg, "fictional-photo.jpg")).status).toBe(201);
    const row = await env.DB.prepare("SELECT status, customer_choice FROM document_requests WHERE id = ?").bind(req.id).first();
    expect(row).toEqual({ status: "submitted", customer_choice: null });
  });
});

describe("staff preparation, approval, replacement and print", () => {
  it("never upscales, approves only at print resolution with the form's checklist, prints at physical size, keeps the original", async () => {
    const staff = await createTestStaff();
    const a = await orderApplication("CCS-A-NTSP-2016", "vi");
    const [req] = await photoRequests(a.applicationId);
    const orig = new Uint8Array(500); orig.set(fakeJpeg(1500, 2000));
    await worker.fetch(new Request(`${SITE_ORIGIN}/api/applications/${a.applicationId}/documents?documentRequestId=${req.id}`, { method: "POST", headers: { Origin: SITE_ORIGIN, Cookie: a.cookie, "X-Filename": "fictional.jpg" }, body: orig }), env);
    const doc = await env.DB.prepare("SELECT * FROM documents WHERE document_request_id = ?").bind(req.id).first();
    const base = `/staff/applications/${a.applicationId}/photos/${req.id}`;
    const page = await (await staffRequest(base, staff)).text();
    expect(page).toContain("data-photo-form-requirement");
    expect(page).toContain("A scanned copy photo and photo wearing eyewear");
    expect(page).toContain("data-photo-confirmed"); // owner confirmation, 26 Dec 2026
    expect(page).not.toContain("data-photo-unverified");

    // larger than the selected crop = upscaling: refused
    expect((await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(600, 600)), crop: { x: 0, y: 0, side: 400 }, adjustments: {} } })).status).toBe(400);
    // adjustments beyond the conservative range: refused
    expect((await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(600, 600)), crop: { x: 0, y: 0, side: 1200 }, adjustments: { brightness: 140 } } })).status).toBe(400);
    // a small source: saved at its own size, flagged, cannot be approved
    let res = await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(400, 400)), crop: { x: 10, y: 10, side: 400 }, adjustments: { brightness: 105 } } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ widthPx: 400, effectiveDpi: 200, meetsPrintResolution: false });
    expect((await staffRequest(`${base}/approve`, staff, { method: "POST", body: form({}) })).status).toBe(409);
    // full resolution
    res = await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(600, 600)), crop: { x: 100, y: 200, side: 1300 }, adjustments: { brightness: 102, contrast: 100, saturate: 100 } } });
    expect(await res.json()).toMatchObject({ widthPx: 600, effectiveDpi: 300, meetsPrintResolution: true });
    expect((await staffRequest(`${base}/print.pdf`, staff)).status).toBe(409); // not approved yet
    const checks = ["faceClear", "colour", "whiteBackground", "recent3Months", "noEyewear", "notScanned"];
    expect((await staffRequest(`${base}/approve`, staff, { method: "POST", body: form({ check: checks.slice(0, 3) }) })).status).toBe(400);
    expect((await staffRequest(`${base}/approve`, staff, { method: "POST", body: form({ check: checks }) })).status).toBe(303);
    const jpg = new Uint8Array(await (await staffRequest(`${base}/prepared.jpg`, staff)).arrayBuffer());
    expect(jpegSize(jpg)).toEqual({ width: 600, height: 600 });
    expect([jpg[13], (jpg[14] << 8) | jpg[15]]).toEqual([1, 300]); // JFIF: 300 dots per inch
    // the print PDFs (pdf-lib) cannot load in this harness (see
    // biFormRaster.test.js); their physical sizes are checked in
    // bi-forms-library/tests/photo-print.test.js and journey 24 downloads
    // them from the real Worker
    // the original is untouched and separate
    const after = await env.DB.prepare("SELECT * FROM documents WHERE id = ?").bind(doc.id).first();
    expect(after.r2_key).toBe(doc.r2_key);
    expect(new Uint8Array(await (await env.CLIENT_FILES.get(doc.r2_key)).arrayBuffer())).toEqual(orig);
    const preps = (await env.DB.prepare("SELECT r2_key FROM photo_preparations WHERE document_request_id = ?").bind(req.id).all()).results;
    expect(preps.every((p) => p.r2_key !== doc.r2_key)).toBe(true);

    // replacement: the customer sees the reason in their language and can upload again
    expect((await staffRequest(`${base}/replace`, staff, { method: "POST", body: form({ reason: "background" }) })).status).toBe(303);
    const list = await (await worker.fetch(authedRequest(`/api/applications/${a.applicationId}/documents`, { cookie: a.cookie }), env)).json();
    expect(list.documentRequests[0]).toMatchObject({ status: "requested", replacementReason: "Nền không phải màu trắng trơn hoặc có bóng phía sau." });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM photo_preparations WHERE document_request_id = ? AND superseded_at IS NULL").bind(req.id).first()).n).toBe(0);
  });

  it("writes the print density into a JPEG without a JFIF header", () => {
    const noApp0 = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x02, 0x58, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9]);
    const out = withJfifDpi(noApp0, 300);
    expect([out[13], (out[14] << 8) | out[15]]).toEqual([1, 300]);
    expect(jpegSize(out)).toEqual({ width: 600, height: 600 });
  });
});

describe("photograph sizes other than 2 x 2", () => {
  it("a 'size confirmed by FIS staff' request: staff choose the size; the crop and print follow it; no size, no save", async () => {
    const staff = await createTestStaff();
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "" });
    const client = await createTestClient();
    const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: service.id });
    const { applicationId } = await startOrderApplication(env.DB, order, service);
    const reqId = await createPhotoRequest(env.DB, { applicationId, spec: "staff_confirms", staffEmail: staff.email });
    const cookie = await createSessionCookieFor(client);
    const orig = new Uint8Array(500); orig.set(fakeJpeg(1500, 2000));
    await worker.fetch(new Request(`${SITE_ORIGIN}/api/applications/${applicationId}/documents?documentRequestId=${reqId}`, { method: "POST", headers: { Origin: SITE_ORIGIN, Cookie: cookie, "X-Filename": "fictional.jpg" }, body: orig }), env);
    const doc = await env.DB.prepare("SELECT * FROM documents WHERE document_request_id = ?").bind(reqId).first();
    const base = `/staff/applications/${applicationId}/photos/${reqId}`;
    const page = await (await staffRequest(`${base}?size=35x45mm`, staff)).text();
    expect(page).toContain("data-photo-size-choice");
    expect(page).toContain("var PX=413");
    // no size chosen -> refused
    expect((await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(413, 531)), crop: { x: 0, y: 0, w: 1000, h: 1286 }, adjustments: {} } })).status).toBe(400);
    // square image for a 35 x 45 mm photograph -> wrong proportions
    expect((await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { spec: "35x45mm", sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(413, 413)), crop: { x: 0, y: 0, w: 1000, h: 1000 }, adjustments: {} } })).status).toBe(400);
    const ok = await staffRequest(`${base}/prepare`, staff, { method: "POST", json: { spec: "35x45mm", sourceDocumentId: doc.id, imageJpeg: dataUrl(fakeJpeg(413, 531)), crop: { x: 0, y: 0, w: 1000, h: 1286 }, adjustments: {} } });
    expect(ok.status).toBe(201);
    expect((await ok.json()).meetsPrintResolution).toBe(true);
    const prep = await env.DB.prepare("SELECT spec, width_px, height_px, effective_dpi FROM photo_preparations WHERE document_request_id = ?").bind(reqId).first();
    expect(prep).toEqual({ spec: "35x45mm", width_px: 413, height_px: 531, effective_dpi: 300 });
    // the page now prepares at the chosen size
    expect(await (await staffRequest(base, staff)).text()).toContain("var PX=413");
  });
});
