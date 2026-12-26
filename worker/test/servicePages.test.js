// Self-service catalogue management (Dec 2026): public photo library
// (validation, metadata stripping, isolation from private files), service
// page drafts / publication / revisions / preview links, mandatory order
// panel, permissions, dashboard, duplicate, display order, and the wider
// approval control. Fictional data and generated test images only.
import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createTestStaff, SITE_ORIGIN, createTestClient, createTestCheckoutService } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";
import { getServiceById, findOrCreateDraftOrder } from "../src/lib/checkout.js";
import { inspectAndStripJpeg } from "../src/lib/marketingMedia.js";
import { JPEGS } from "./fixtures-marketing-jpegs.js";

let keypair, restoreFetch;
beforeAll(async () => { keypair = await generateTestAccessKeypair(); restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks); });
afterAll(() => restoreFetch());
async function staffReq(path, staff, { method = "GET", json, body } = {}) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staff.email, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  const headers = { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN };
  if (json !== undefined) headers["Content-Type"] = "application/json";
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, { method, headers, body: json !== undefined ? JSON.stringify(json) : body }), env);
}
const pub = (path) => worker.fetch(new Request(`${SITE_ORIGIN}${path}`), env);
const dataUrl = (b64) => `data:image/jpeg;base64,${b64}`;
const b64bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const has = (bytes, ascii) => { const n = new TextEncoder().encode(ascii); outer: for (let i = 0; i <= bytes.length - n.length; i++) { for (let j = 0; j < n.length; j++) if (bytes[i + j] !== n[j]) continue outer; return true; } return false; };
async function upload(admin, variants = [JPEGS.w600, JPEGS.w300]) {
  const r = await staffReq("/staff/media", admin, { method: "POST", json: { title: "Fictional office", variants: variants.map((v) => ({ dataUrl: dataUrl(v) })), alt: { en: "Fictional office front" } } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { error: text }; }
  return { status: r.status, body };
}

describe("public photo library", () => {
  it("stores browser-made sizes without camera, GPS or comment metadata and serves them publicly by id", async () => {
    expect(has(b64bytes(JPEGS.w600), "FictionalCam")).toBe(true); // the fixture really carries EXIF
    const admin = await createTestStaff({ role: "admin" });
    const { status, body } = await upload(admin);
    expect(status).toBe(201);
    expect(body.media.variants.map((v) => v.w)).toEqual([300, 600]);
    const r = await pub(`/api/media/${body.media.id}/600.jpg`);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/jpeg");
    expect(r.headers.get("Cache-Control")).toMatch(/public/);
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect(has(bytes, "FictionalCam")).toBe(false);
    expect(has(bytes, "Exif")).toBe(false);
    expect(has(bytes, "secret comment")).toBe(false);
    expect(inspectAndStripJpeg(bytes)).toMatchObject({ width: 600, height: 400 });
    expect((await pub(`/api/media/${body.media.id}/999.jpg`)).status).toBe(404);
  });

  it("refuses non-JPEG data, tiny images, mismatched proportions, duplicate widths and non-admins", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const staff = await createTestStaff({ role: "staff" });
    expect((await staffReq("/staff/media", admin, { method: "POST", json: { variants: [{ dataUrl: "data:image/png;base64,iVBORw0KGgo=" }] } })).status).toBe(400);
    expect((await staffReq("/staff/media", admin, { method: "POST", json: { variants: [{ dataUrl: dataUrl(btoa("not really a jpeg")) }] } })).status).toBe(400);
    expect((await upload(admin, [JPEGS.w150])).status).toBe(400); // 150 px is below the minimum
    expect((await upload(admin, [JPEGS.w600, JPEGS.sq])).status).toBe(400); // different proportions
    expect((await upload(admin, [JPEGS.w600, JPEGS.w600])).status).toBe(400);
    expect((await upload(staff)).status).toBe(403);
  });

  it("is isolated from private files: no key-based access, archived or unknown images 404, private document ids never resolve", async () => {
    const admin = await createTestStaff({ role: "admin" });
    await env.CLIENT_FILES.put("applications/private-fictional/passport.jpg", b64bytes(JPEGS.w600));
    // a media row pointing outside its own prefix (tampered) is refused
    await env.DB.prepare("INSERT INTO marketing_media (id, width, height, variants_json, uploaded_by_staff_email) VALUES ('tampered1', 600, 400, ?, 'x')").bind(JSON.stringify([{ w: 600, h: 400, key: "applications/private-fictional/passport.jpg" }])).run();
    expect((await pub("/api/media/tampered1/600.jpg")).status).toBe(404);
    expect((await pub("/api/media/applications/600.jpg")).status).toBe(404);
    expect((await pub("/api/media/..%2Fapplications/600.jpg")).status).toBe(404);
    const { body } = await upload(admin);
    expect((await staffReq(`/staff/media/${body.media.id}/archive`, admin, { method: "POST", json: {} })).status).toBe(200);
    expect((await pub(`/api/media/${body.media.id}/600.jpg`)).status).toBe(404);
    const page = await (await staffReq("/staff/media", admin)).text();
    expect(page).toMatch(/Never upload passports, ID cards, application photographs or customer documents/);
  });
});

function layoutWith(mediaId, extra = []) {
  return { version: 1, cover: { mediaId, text: { en: { alt: "Fictional cover" }, ko: { alt: "가상 표지" } } }, blocks: [
    { id: "h1", type: "heading", text: { en: { text: "Why choose this service" }, ko: { text: "이 서비스를 선택하는 이유" } } },
    { id: "o", type: "order" },
    { id: "g", type: "gallery", columns: 3, items: [{ mediaId, text: { en: { alt: "One" } } }, { mediaId, text: { en: { alt: "Two" } } }] },
    { id: "t", type: "text", width: "half", text: { en: { body: "**Fast** and *clear*.\n\n- one\n- two\n\n[Contact](/contact/)" } } },
    { id: "it", type: "image_text", width: "half", mediaId, imageSide: "right", text: { en: { heading: "Our office", body: "Fictional text." } } },
    { id: "e", type: "eligibility" }, { id: "s", type: "scope" }, { id: "r", type: "requirements" },
    ...extra,
  ], languages: { ko: { source: "owner_approved_ai" } } };
}

describe("service pages", () => {
  it("draft stays private; preview link shows it (even before activation); publishing makes it public; revisions restore earlier versions", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    await env.DB.prepare("UPDATE checkout_service_i18n SET inclusions_text = ?, exclusions_text = ? WHERE service_id = ? AND lang = 'en'").bind("Preparation\nFiling", "Government processing time", svc.id).run();
    const { body } = await upload(admin);
    const mid = body.media.id;
    // inactive service: no public page
    expect((await pub(`/api/instant-services/catalogue/${svc.id}/page`)).status).toBe(404);
    let r = await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/draft?revision=1`, admin, { method: "POST", json: { layout: layoutWith(mid) } });
    expect(r.status).toBe(200);
    const tok = (await (await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/preview-token`, admin, { method: "POST", json: {} })).json()).token;
    r = await pub(`/api/instant-services/catalogue/${svc.id}/page?lang=ko&preview=${tok}`);
    expect(r.status).toBe(200);
    const p = await r.json();
    expect(p.preview).toBe(true);
    expect(p.available).toBe(false);
    expect(p.page.cover).toMatchObject({ alt: "가상 표지" });
    expect(p.page.cover.srcset).toMatch(/300w.*600w/);
    expect(p.page.blocks.map((b) => b.type)).toEqual(["heading", "order", "gallery", "text", "image_text", "eligibility", "scope", "requirements"]);
    expect(p.page.blocks[0].text.text).toBe("이 서비스를 선택하는 이유");
    expect(p.page.blocks[3].text.body).toMatch(/Fast/); // English fallback where Korean is empty
    expect(p.service.inclusions).toEqual(["Preparation", "Filing"]);
    expect(p.service.exclusions).toEqual(["Government processing time"]);
    // a wrong token shows nothing
    expect((await pub(`/api/instant-services/catalogue/${svc.id}/page?preview=${"x".repeat(40)}`)).status).toBe(404);
    // activate the service; the public page is the standard one until published
    for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
    let pubPage = await (await pub(`/api/instant-services/catalogue/${svc.id}/page`)).json();
    expect(pubPage.customPage).toBe(false);
    expect(pubPage.page.blocks.map((b) => b.type)).toEqual(["order", "eligibility", "scope", "requirements"]);
    // publish
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/publish`, admin, { method: "POST", json: {} })).status).toBe(200);
    pubPage = await (await pub(`/api/instant-services/catalogue/${svc.id}/page`)).json();
    expect(pubPage.customPage).toBe(true);
    expect(pubPage.page.blocks).toHaveLength(8);
    // the catalogue card carries the cover
    const cat = await (await pub("/api/instant-services/catalogue?lang=en")).json();
    expect(cat.services.find((s) => s.id === svc.id).page.cover.alt).toBe("Fictional cover");
    // a new draft does not change the published page
    const second = layoutWith(mid); second.blocks.splice(0, 1);
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/draft?revision=1`, admin, { method: "POST", json: { layout: second } });
    expect((await (await pub(`/api/instant-services/catalogue/${svc.id}/page`)).json()).page.blocks).toHaveLength(8);
    // history and restore
    const info = await (await staffReq(`/staff/instant-services/catalogue/${svc.id}/page.json`, admin)).json();
    expect(info.revisions.map((x) => x.action)).toEqual(["saved", "published", "saved"]);
    const firstSaved = info.revisions[2].id;
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/revert/${firstSaved}`, admin, { method: "POST", json: {} })).status).toBe(200);
    expect(JSON.parse((await env.DB.prepare("SELECT draft_json FROM service_pages WHERE service_id = ?").bind(svc.id).first()).draft_json).blocks).toHaveLength(8);
    // a photograph in use cannot be archived
    expect((await staffReq(`/staff/media/${mid}/archive`, admin, { method: "POST", json: {} })).status).toBe(409);
    // unpublish returns to the standard page
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/unpublish`, admin, { method: "POST", json: {} });
    expect((await (await pub(`/api/instant-services/catalogue/${svc.id}/page`)).json()).customPage).toBe(false);
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });

  it("refuses a layout without the order panel, unknown blocks, unsafe links and missing photographs", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    const save = (layout) => staffReq(`/staff/instant-services/catalogue/${svc.id}/page/draft`, admin, { method: "POST", json: { layout } });
    let r = await save({ blocks: [{ type: "heading", text: { en: { text: "x" } } }] });
    expect(r.status).toBe(400);
    expect(await r.text()).toMatch(/order panel .* cannot be removed/);
    r = await save({ blocks: [{ type: "order" }, { type: "order" }] });
    expect(await r.text()).toMatch(/only one order panel/);
    r = await save({ blocks: [{ type: "order" }, { type: "script" }] });
    expect(await r.text()).toMatch(/unknown block type/);
    r = await save({ blocks: [{ type: "order" }, { type: "text", text: { en: { body: "[click](javascript:alert(1))" } } }] });
    expect(await r.text()).toMatch(/links must start with/);
    r = await save({ blocks: [{ type: "order" }, { type: "image", mediaId: "nope" }] });
    expect(await r.text()).toMatch(/not in the photo library/);
    r = await save({ blocks: [{ type: "order" }, { type: "heading", width: "huge" }] });
    expect(await r.text()).toMatch(/width must be one of/);
  });

  it("staff who are not administrators can view and preview but not save, publish or upload", async () => {
    const staff = await createTestStaff({ role: "staff" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/page`, staff)).status).toBe(200);
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/preview-token`, staff, { method: "POST", json: {} })).status).toBe(200);
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/draft`, staff, { method: "POST", json: { layout: { blocks: [{ type: "order" }] } } })).status).toBe(403);
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/publish`, staff, { method: "POST", json: {} })).status).toBe(403);
    expect((await staffReq(`/staff/instant-services/catalogue/${svc.id}/duplicate`, staff, { method: "POST", body: new URLSearchParams() })).status).toBe(403);
  });

  it("publishing a page never changes the service's terms, approval or availability", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
    const before = await getServiceById(env.DB, svc.id);
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/draft`, admin, { method: "POST", json: { layout: { blocks: [{ type: "order" }, { type: "heading", text: { en: { text: "Only FIS prepares and files; BI decides" } } }] } } });
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/page/publish`, admin, { method: "POST", json: {} });
    const after = await getServiceById(env.DB, svc.id);
    expect([after.active, after.approved_at, after.regular_price_php_centavos, after.updated_at]).toEqual([before.active, before.approved_at, before.regular_price_php_centavos, before.updated_at]);
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });
});

describe("catalogue dashboard, duplicate and display order", () => {
  it("filters by search, category, type, status and availability", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const a = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0, title: "Zebra fictional permit", serviceSlug: "work-visas" });
    const html = await (await staffReq("/staff/instant-services/catalogue/?q=zebra+fictional&category=work-visas&type=document_manual&status=draft&availability=not_on_sale", admin)).text();
    expect(html).toContain(`data-dashboard-service="${a.id}"`);
    expect((html.match(/data-dashboard-service=/g) || []).length).toBe(1);
    const none = await (await staffReq("/staff/instant-services/catalogue/?q=zebra+fictional&type=enquiry_service", admin)).text();
    expect(none).not.toContain(`data-dashboard-service="${a.id}"`);
  });

  it("duplicates a service as an unapproved, inactive draft with a readable ID, its prices, content, requirements and page draft", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const src = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0, title: "Fictional source service" });
    await env.DB.prepare("INSERT INTO checkout_service_requirements (id, service_id, label_en, labels_json, display_order, created_by_staff_email) VALUES ('rq-dup-1', ?, 'Fictional document', '{}', 10, 'x')").bind(src.id).run();
    for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${src.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
    await staffReq(`/staff/instant-services/catalogue/${src.id}/page/draft`, admin, { method: "POST", json: { layout: { blocks: [{ type: "order" }, { type: "heading", text: { en: { text: "Fictional" } } }] } } });
    const r = await staffReq(`/staff/instant-services/catalogue/${src.id}/duplicate`, admin, { method: "POST", body: new URLSearchParams() });
    expect(r.status).toBe(303);
    const id = r.headers.get("location").split("/").pop();
    expect(id).toMatch(/^svc-fictional-source-service-copy(-\d+)?$/);
    const copy = await getServiceById(env.DB, id);
    expect([copy.active, copy.offering_status, copy.approved_at, copy.regular_price_php_centavos]).toEqual([0, "draft", null, 500000]);
    expect((await env.DB.prepare("SELECT title FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en'").bind(id).first()).title).toBe("Fictional source service (copy)");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM checkout_service_requirements WHERE service_id = ?").bind(id).first()).n).toBe(1);
    expect((await env.DB.prepare("SELECT draft_json, published_json FROM service_pages WHERE service_id = ?").bind(id).first())).toMatchObject({ published_json: null });
    expect((await getServiceById(env.DB, src.id)).active).toBe(1); // source untouched
    await staffReq(`/staff/instant-services/catalogue/${src.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });

  it("moves a service up or down without touching its approval", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
    const ids = async () => (await env.DB.prepare("SELECT id FROM checkout_services ORDER BY display_order, id").all()).results.map((x) => x.id);
    const before = await ids();
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/move`, admin, { method: "POST", body: new URLSearchParams({ direction: "up" }) });
    const after = await ids();
    expect(after.indexOf(svc.id)).toBe(Math.max(0, before.indexOf(svc.id) - 1));
    expect((await getServiceById(env.DB, svc.id)).approved_at).toBeTruthy();
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });

  it("guided creation accepts a readable service ID and refuses a duplicate one", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const form = (id) => new URLSearchParams({ serviceId: id, serviceIdTyped: "1", offeringType: "enquiry_service", serviceSlug: "complex-tailored", biFormId: "", title_en: "Fictional guided enquiry", shortDescription_en: "Fictional.", eligibilityText_en: "Test only.", displayOrder: "0" });
    const id = `svc-guided-${Math.random().toString(36).slice(2, 8)}`;
    let r = await staffReq("/staff/instant-services/catalogue", admin, { method: "POST", body: form(id) });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toMatch(new RegExp(`/catalogue/${id}$`));
    r = await staffReq("/staff/instant-services/catalogue", admin, { method: "POST", body: form(id) });
    expect(r.status).toBe(400);
    expect(await r.text()).toMatch(/already used/);
    // a suggested (not typed) ID that is taken moves to the next free one
    const auto = new URLSearchParams(form(id)); auto.set("serviceIdTyped", "");
    r = await staffReq("/staff/instant-services/catalogue", admin, { method: "POST", body: auto });
    expect(r.headers.get("location")).toMatch(new RegExp(`/catalogue/${id}-2$`));
    const page = await (await staffReq("/staff/instant-services/catalogue/new", admin)).text();
    expect(page).toContain("data-guided-steps");
  });
});

describe("approval control: other customer-facing wording", () => {
  const body = (extra = {}) => new URLSearchParams({ offeringType: "document_manual", serviceSlug: "motions-blacklist", biFormId: "CCS-A-CDR-2016", title_en: "Test Service", shortDescription_en: "Test service description", eligibilityText_en: "Eligible for testing",
    regularEnabled: "on", regularPrice: "5000.00", regularMinDays: "10", regularMaxDays: "15", expressEnabled: "on", expressPrice: "8000.00", expressMinDays: "2", expressMaxDays: "3", displayOrder: "0", supportsDelivery: "on", ...extra });
  it("notices, included / not included, processing and Express notes, price label and instructions clear an approval; a plain re-save does not; notices are no longer erased", async () => {
    const admin = await createTestStaff({ role: "admin" });
    for (const [field, value] of [["noticesText_en", "Changed notice"], ["inclusionsText_en", "One more item"], ["expressNote_en", "Express now covers filing"], ["priceLabel_en", "Price per page"], ["instructions", "New instructions"]]) {
      const svc = await createTestCheckoutService({ offeringType: "document_manual", active: 0 });
      await env.DB.prepare("UPDATE checkout_service_i18n SET notices_text = 'Original notice' WHERE service_id = ?").bind(svc.id).run();
      for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
      // an unchanged save (no notices field on the form) keeps the approval and the notices
      await staffReq(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: body() });
      expect((await getServiceById(env.DB, svc.id)).approved_at).toBeTruthy();
      expect((await env.DB.prepare("SELECT notices_text FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en'").bind(svc.id).first()).notices_text).toBe("Original notice");
      if (field === "instructions") await staffReq(`/staff/instant-services/catalogue/${svc.id}/instructions`, admin, { method: "POST", body: new URLSearchParams({ instructions_en: value }) });
      else await staffReq(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: body({ [field]: value }) });
      const after = await getServiceById(env.DB, svc.id);
      expect([field, after.active, after.approved_at]).toEqual([field, 0, null]);
    }
  });

  it("an existing order keeps its agreed price snapshot after the service is repriced", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", active: 0 });
    for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
    const client = await createTestClient();
    const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: svc.id });
    await env.DB.prepare("UPDATE checkout_orders SET price_snapshot_json = ?, status = 'awaiting_payment' WHERE id = ?").bind(JSON.stringify({ totalPhpCentavos: 500000 }), order.id).run();
    await staffReq(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: body({ regularPrice: "7000.00" }) });
    expect((await env.DB.prepare("SELECT price_snapshot_json, status FROM checkout_orders WHERE id = ?").bind(order.id).first())).toEqual({ price_snapshot_json: JSON.stringify({ totalPhpCentavos: 500000 }), status: "awaiting_payment" });
    // pause and reactivate after re-approval
    for (const status of ["approved", "active"]) await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
    expect((await getServiceById(env.DB, svc.id)).active).toBe(0);
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "active" }) });
    expect((await getServiceById(env.DB, svc.id)).active).toBe(1); // pausing does not need a fresh approval
    await staffReq(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });
});

describe("team (staff accounts)", () => {
  it("an administrator adds a person, changes the role and deactivates; own account protected; staff cannot manage; deactivated people lose access", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const staff = await createTestStaff({ role: "staff" });
    const email = `fictional-${Math.random().toString(36).slice(2, 8)}@fis-e2e.test`;
    expect((await staffReq("/staff/team", admin, { method: "POST", body: new URLSearchParams({ fullName: "Fictional Person", email, role: "staff" }) })).status).toBe(303);
    const row = await env.DB.prepare("SELECT * FROM staff WHERE email = ?").bind(email).first();
    expect(row).toMatchObject({ role: "staff", active: 1, full_name: "Fictional Person" });
    let r = await staffReq("/staff/team", admin, { method: "POST", body: new URLSearchParams({ fullName: "Again", email, role: "admin" }) });
    expect(decodeURIComponent(r.headers.get("location"))).toMatch(/already has an account/);
    await staffReq(`/staff/team/${row.id}`, admin, { method: "POST", body: new URLSearchParams({ role: "admin", active: "1" }) });
    expect((await env.DB.prepare("SELECT role FROM staff WHERE id = ?").bind(row.id).first()).role).toBe("admin");
    r = await staffReq(`/staff/team/${admin.id}`, admin, { method: "POST", body: new URLSearchParams({ role: "staff", active: "0" }) });
    expect(decodeURIComponent(r.headers.get("location"))).toMatch(/cannot change your own account/);
    expect((await env.DB.prepare("SELECT role, active FROM staff WHERE id = ?").bind(admin.id).first())).toEqual({ role: "admin", active: 1 });
    expect((await staffReq("/staff/team", staff, { method: "POST", body: new URLSearchParams({ fullName: "X", email: "x@fis-e2e.test" }) })).status).toBe(403);
    await staffReq(`/staff/team/${row.id}`, admin, { method: "POST", body: new URLSearchParams({ role: "staff", active: "0" }) });
    const gone = await env.DB.prepare("SELECT * FROM staff WHERE id = ?").bind(row.id).first();
    expect((await staffReq("/staff/", gone)).status).toBe(401);
    expect(await (await staffReq("/staff/team", admin)).text()).toContain(`data-staff-row="${email}"`);
  });
});

describe("stated quantities (owner decision IMP-04)", () => {
  it("the scope the price covers is shown to the customer and frozen into the order in every language", async () => {
    const { computeAndSnapshotPrice, publicPriceSnapshot } = await import("../src/lib/checkout.js");
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 1 });
    await env.DB.prepare("UPDATE checkout_service_i18n SET inclusions_text = ?, exclusions_text = ? WHERE service_id = ? AND lang = 'en'").bind("Government fee for one document of up to 10 pages", "Additional pages (quoted and agreed before any charge)", svc.id).run();
    await env.DB.prepare("INSERT INTO checkout_service_i18n (service_id, lang, title, short_description, eligibility_text, inclusions_text) VALUES (?, 'ko', '가상 서비스', '예시', '테스트', '최대 10쪽 문서 1건의 정부 수수료')").bind(svc.id).run();
    const shaped = await (await pub(`/api/instant-services/catalogue/${svc.id}?lang=ko`)).json();
    expect(shaped.service.inclusions).toEqual(["최대 10쪽 문서 1건의 정부 수수료"]);
    expect(shaped.service.exclusions).toEqual(["Additional pages (quoted and agreed before any charge)"]); // English fallback per field
    const client = await createTestClient();
    const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: svc.id });
    await env.DB.prepare("UPDATE checkout_orders SET processing_tier = 'regular' WHERE id = ?").bind(order.id).run();
    const snap = await computeAndSnapshotPrice(env.DB, await env.DB.prepare("SELECT * FROM checkout_orders WHERE id = ?").bind(order.id).first());
    expect(snap.scope.en.inclusions).toEqual(["Government fee for one document of up to 10 pages"]);
    expect(snap.scope.ko).toEqual({ inclusions: ["최대 10쪽 문서 1건의 정부 수수료"], exclusions: ["Additional pages (quoted and agreed before any charge)"] });
    // the catalogue wording changes later; the order keeps what was agreed
    await env.DB.prepare("UPDATE checkout_service_i18n SET inclusions_text = 'Government fee for one document of up to 5 pages' WHERE service_id = ? AND lang = 'en'").bind(svc.id).run();
    const stored = JSON.parse((await env.DB.prepare("SELECT price_snapshot_json FROM checkout_orders WHERE id = ?").bind(order.id).first()).price_snapshot_json);
    expect(publicPriceSnapshot(stored).scope.en.inclusions).toEqual(["Government fee for one document of up to 10 pages"]);
    await env.DB.prepare("UPDATE checkout_services SET active = 0 WHERE id = ?").bind(svc.id).run();
  });
});
