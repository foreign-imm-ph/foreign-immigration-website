// Catalogue bulk import: validation, duplicate detection, preview (no
// writes), atomic apply as inactive drafts with price history, approval
// cleared on change, rollback, export round trip. Fictional services and
// placeholder amounts only (not FIS prices).
import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createTestStaff, SITE_ORIGIN, createTestClient } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";
import { validateImport, exportCatalogue } from "../src/lib/catalogueImport.js";
import { newId } from "../src/lib/crypto.js";

let keypair, restoreFetch;
beforeAll(async () => { keypair = await generateTestAccessKeypair(); restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks); });
afterAll(() => restoreFetch());
async function staffRequest(path, staffRow, { method = "GET", body } = {}) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffRow.email, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, { method, headers: { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN }, body }), env);
}
const upload = (staff, obj, name = "catalogue.json") => { const fd = new FormData(); fd.append("file", new File([typeof obj === "string" ? obj : JSON.stringify(obj)], name, { type: "application/json" })); return staffRequest("/staff/instant-services/catalogue/import", staff, { method: "POST", body: fd }); };
const importIdFrom = (resp) => resp.headers.get("location").split("/").pop();

const L = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const content = (title) => Object.fromEntries(L.map((l) => [l, { title: `${title} (${l})`, shortDescription: "Fictional test service.", eligibilityText: "Test only.", postPurchaseInstructions: "Fictional next steps." }]));
const sfx = () => newId().slice(0, 6);
function catalogue(s) {
  return { formatVersion: 1, services: [
    { id: `imp-doc-${s}`, serviceSlug: "motions-blacklist", offeringType: "document_automated", biFormId: "CCS-A-NTSP-2016", processing: { express: { enabled: true, price: "1111.11", minBusinessDays: 2, maxBusinessDays: 3 }, regular: { enabled: true, price: "999.50", minBusinessDays: 10, maxBusinessDays: 15 } }, content: content(`Imported NTSP ${s}`), requirements: [{ kind: "photo", photoSpec: "2x2", label: { en: "2x2 photo (fictional)" } }, { kind: "document", label: { en: "Passport bio page (fictional)", ko: "여권 (예시)" } }] },
    { id: `imp-fixed-${s}`, serviceSlug: "status-review", offeringType: "fixed_price_service", priceComponents: [{ type: "service_fee", label: "Service fee", amount: "2345.67" }], content: content(`Imported review ${s}`) },
    { id: `imp-enq-${s}`, serviceSlug: "complex-tailored", offeringType: "enquiry_service", content: content(`Imported enquiry ${s}`) },
  ] };
}

describe("catalogue import validation", () => {
  it("reports exact-price, mechanism, language, duplicate and form errors without writing anything", async () => {
    const s = sfx();
    const bad = catalogue(s);
    bad.services[0].processing.express.price = 1111.111; // a float, not an exact amount
    bad.services[1].priceComponents[0].amount = "12.345";
    bad.services[2].priceComponents = [{ type: "service_fee", label: "x", amount: "1.00" }]; // enquiry must not be priced
    bad.services.push({ ...bad.services[1], content: content(`Imported review ${s}`) }); // same id + same title
    bad.services.push({ id: `imp-x-${s}`, serviceSlug: "nope", offeringType: "document_automated", biFormId: "NOT-A-FORM", processing: { regular: { enabled: true, price: "5.00" } }, content: { en: { title: "T" } } });
    const v = await validateImport(env.DB, JSON.stringify(bad));
    expect(v.ok).toBe(false);
    const errs = v.rows.map((r) => r.errors.join(" | "));
    expect(errs[0]).toMatch(/exact amount/);
    expect(errs[1]).toMatch(/not an exact PHP amount/);
    expect(errs[2]).toMatch(/must not carry prices/);
    expect(errs[3]).toMatch(/duplicate id/);
    expect(errs[3]).toMatch(/duplicate English title/);
    expect(errs[4]).toMatch(/not a website service category/);
    expect(errs[4]).toMatch(/not an automated form/);
    expect(errs[4]).toMatch(/needs price, minBusinessDays and maxBusinessDays/);
    expect(errs[4]).toMatch(/content.en.shortDescription is required/);
    expect(v.rows[4].warnings.join(" ")).toMatch(/content.zh-CN missing/);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM checkout_services WHERE id LIKE ?").bind(`imp-%-${s}`).first()).n).toBe(0);
  });
});

describe("catalogue import apply and rollback", () => {
  it("previews, applies atomically as inactive drafts with price history, clears approval on change, rolls back", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const staff = await createTestStaff();
    const s = sfx();
    const cat = catalogue(s);
    expect((await upload(staff, cat)).status).toBe(403); // administrators only

    // preview: nothing written to the catalogue
    let resp = await upload(admin, cat);
    expect(resp.status).toBe(303);
    const id = importIdFrom(resp);
    const preview = await (await staffRequest(`/staff/instant-services/catalogue/import/${id}`, admin)).text();
    expect(preview).toContain("3 new · 0 updated");
    expect(preview).toContain("data-import-apply");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM checkout_services WHERE id LIKE ?").bind(`imp-%-${s}`).first()).n).toBe(0);

    // apply
    expect((await staffRequest(`/staff/instant-services/catalogue/import/${id}/apply`, admin, { method: "POST" })).status).toBe(303);
    expect((await staffRequest(`/staff/instant-services/catalogue/import/${id}/apply`, admin, { method: "POST" })).status).toBe(409); // once
    const doc = await env.DB.prepare("SELECT * FROM checkout_services WHERE id = ?").bind(`imp-doc-${s}`).first();
    expect(doc).toMatchObject({ active: 0, offering_status: "draft", approved_at: null, express_price_php_centavos: 111111, regular_price_php_centavos: 99950, regular_min_business_days: 10, bi_form_id: "CCS-A-NTSP-2016" });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM checkout_service_i18n WHERE service_id = ?").bind(`imp-doc-${s}`).first()).n).toBe(6);
    const instr = await env.DB.prepare("SELECT post_purchase_instructions AS p, auto_generated AS a FROM checkout_service_i18n WHERE service_id = ? AND lang = 'ja'").bind(`imp-doc-${s}`).first();
    expect(instr).toEqual({ p: "Fictional next steps.", a: 0 });
    const reqs = (await env.DB.prepare("SELECT kind, photo_spec, label_en, labels_json FROM checkout_service_requirements WHERE service_id = ? AND active = 1 ORDER BY display_order").bind(`imp-doc-${s}`).all()).results;
    // NTSP requests its own 2x2 photograph; the duplicate service-level photo is not stored
    expect(reqs.map((r) => [r.kind, r.photo_spec, r.label_en])).toEqual([[null, null, "Passport bio page (fictional)"]]);
    const fixedPrice = await env.DB.prepare("SELECT amount_php_centavos AS a FROM checkout_price_components WHERE service_id = ?").bind(`imp-fixed-${s}`).first();
    expect(fixedPrice.a).toBe(234567);
    const hist = await env.DB.prepare("SELECT changed_by_staff_email, reason, total_php_centavos FROM checkout_price_history WHERE service_id = ?").bind(`imp-fixed-${s}`).first();
    expect(hist).toMatchObject({ changed_by_staff_email: admin.email, total_php_centavos: 234567 });
    expect(hist.reason).toMatch(/Catalogue import/);
    // the enquiry offering has no price but is listed once activated; the others stay inactive
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM checkout_services WHERE id LIKE ? AND active = 1").bind(`imp-%-${s}`).first()).n).toBe(0);

    // a second import changes an approved (not live) service: approval cleared, price history kept
    await env.DB.prepare("UPDATE checkout_services SET offering_status = 'paused', approved_at = datetime('now'), approved_by_staff_email = ? WHERE id = ?").bind(admin.email, `imp-fixed-${s}`).run();
    const cat2 = { formatVersion: 1, services: [{ ...cat.services[1], priceComponents: [{ type: "service_fee", label: "Service fee", amount: "2500.00" }] }] };
    const id2 = importIdFrom(await upload(admin, cat2));
    const p2 = await (await staffRequest(`/staff/instant-services/catalogue/import/${id2}`, admin)).text();
    expect(p2).toContain("₱2345.67 → ₱2500.00");
    expect(p2).toContain("clears that approval");
    await staffRequest(`/staff/instant-services/catalogue/import/${id2}/apply`, admin, { method: "POST" });
    let fixed = await env.DB.prepare("SELECT offering_status, approved_at FROM checkout_services WHERE id = ?").bind(`imp-fixed-${s}`).first();
    expect(fixed).toEqual({ offering_status: "draft", approved_at: null });
    // a live service is never changed by import
    await env.DB.prepare("UPDATE checkout_services SET offering_status = 'active', active = 1, approved_at = datetime('now') WHERE id = ?").bind(`imp-enq-${s}`).run();
    const v = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [cat.services[2]] }));
    expect(v.rows[0].action).toBe("blocked");
    await env.DB.prepare("UPDATE checkout_services SET offering_status = 'draft', active = 0 WHERE id = ?").bind(`imp-enq-${s}`).run();

    // rollback order: the later import first
    expect((await staffRequest(`/staff/instant-services/catalogue/import/${id}/rollback`, admin, { method: "POST" })).status).toBe(409);
    expect((await staffRequest(`/staff/instant-services/catalogue/import/${id2}/rollback`, admin, { method: "POST" })).status).toBe(303);
    fixed = await env.DB.prepare("SELECT offering_status, approved_at FROM checkout_services WHERE id = ?").bind(`imp-fixed-${s}`).first();
    expect(fixed.offering_status).toBe("paused");
    expect(fixed.approved_at).toBeTruthy(); // the earlier approval is restored
    expect((await env.DB.prepare("SELECT amount_php_centavos AS a FROM checkout_price_components WHERE service_id = ?").bind(`imp-fixed-${s}`).first()).a).toBe(234567);
    const histCount = (await env.DB.prepare("SELECT COUNT(*) AS n FROM checkout_price_history WHERE service_id = ?").bind(`imp-fixed-${s}`).first()).n;
    expect(histCount).toBe(3); // import, import, rollback -- append-only

    // first import: a created service with an order is archived, the others removed
    const client = await createTestClient();
    await env.DB.prepare("INSERT INTO checkout_orders (id, client_id, service_id, status) VALUES (?, ?, ?, 'draft')").bind(newId(), client.id, `imp-doc-${s}`).run();
    expect((await staffRequest(`/staff/instant-services/catalogue/import/${id}/rollback`, admin, { method: "POST" })).status).toBe(303);
    expect((await env.DB.prepare("SELECT offering_status, active FROM checkout_services WHERE id = ?").bind(`imp-doc-${s}`).first())).toEqual({ offering_status: "archived", active: 0 });
    expect(await env.DB.prepare("SELECT id FROM checkout_services WHERE id = ?").bind(`imp-enq-${s}`).first()).toBeNull();
    const page = await (await staffRequest(`/staff/instant-services/catalogue/import/${id}`, admin)).text();
    expect(page).toContain("data-import-rollback-report");
  });

  it("exports the catalogue in import format; the export validates as unchanged", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const s = sfx();
    const id = importIdFrom(await upload(admin, catalogue(s)));
    await staffRequest(`/staff/instant-services/catalogue/import/${id}/apply`, admin, { method: "POST" });
    const exp = await exportCatalogue(env.DB);
    const mine = { formatVersion: 1, services: exp.services.filter((x) => x.id.endsWith(`-${s}`)) };
    expect(mine.services.length).toBe(3);
    expect(mine.services.find((x) => x.id === `imp-doc-${s}`).processing.express.price).toBe("1111.11");
    const v = await validateImport(env.DB, JSON.stringify(mine));
    expect(v.rows.map((r) => r.action)).toEqual(["unchanged", "unchanged", "unchanged"]);
    const resp = await staffRequest("/staff/instant-services/catalogue/export.json", admin);
    expect(resp.headers.get("content-disposition")).toMatch(/fis-catalogue-/);
  });
});
