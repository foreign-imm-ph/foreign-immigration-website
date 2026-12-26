// Catalogue compatibility (Dec 2026, before the commercial catalogue):
// official-form associations survive offering-type changes, translation
// publication vs native-speaker verification, six-language price labels,
// processing-time basis and Express/Regular notes, photograph sizes and
// de-duplication, enquiry-only document guidance, omitted services left
// alone, and direct Staff Portal changes clearing an approval.
// Fictional services and placeholder amounts only.
import { env } from "cloudflare:workers";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import worker from "../src/index.js";
import { createTestStaff, SITE_ORIGIN, createTestClient, createTestCheckoutService, createTestApplication } from "./helpers.js";
import { generateTestAccessKeypair, signTestAccessJwt, mockAccessJwksEndpoint } from "./access-jwt-helper.js";
import { validateImport } from "../src/lib/catalogueImport.js";
import { localizedPriceLabel, localizedProcessingBasis, findOrCreateDraftOrder, getServiceById, upsertServiceI18n } from "../src/lib/checkout.js";
import { createPhotoRequest } from "../src/lib/photos.js";
import { newId } from "../src/lib/crypto.js";

let keypair, restoreFetch;
beforeAll(async () => { keypair = await generateTestAccessKeypair(); restoreFetch = mockAccessJwksEndpoint(env.CF_ACCESS_TEAM_DOMAIN, keypair.jwks); });
afterAll(() => restoreFetch());
async function staffRequest(path, staffRow, { method = "GET", body } = {}) {
  const jwt = await signTestAccessJwt(keypair.keyPair, keypair.kid, { email: staffRow.email, aud: [env.CF_ACCESS_AUD], exp: Math.floor(Date.now() / 1000) + 300 });
  return worker.fetch(new Request(`${SITE_ORIGIN}${path}`, { method, headers: { "Cf-Access-Jwt-Assertion": jwt, Origin: SITE_ORIGIN }, body }), env);
}
const upload = (staff, obj) => { const fd = new FormData(); fd.append("file", new File([JSON.stringify(obj)], "c.json", { type: "application/json" })); return staffRequest("/staff/instant-services/catalogue/import", staff, { method: "POST", body: fd }); };
const L = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const content = (title, extra = {}) => Object.fromEntries(L.map((l) => [l, { title: `${title} (${l})`, shortDescription: "Fictional.", eligibilityText: "Test only.", postPurchaseInstructions: "Fictional next steps.", ...(l === "en" ? {} : { translationSource: "owner_approved_ai" }), ...(extra[l] || {}) }]));
const sfx = () => newId().slice(0, 6);
const tiers = (r = "1000.00", e = null) => ({ express: e ? { enabled: true, price: e, minBusinessDays: 2, maxBusinessDays: 3 } : { enabled: false }, regular: { enabled: true, price: r, minBusinessDays: 7, maxBusinessDays: 10 } });
async function applyFile(admin, file) {
  const r = await upload(admin, file);
  const id = r.headers.get("location").split("/").pop();
  const a = await staffRequest(`/staff/instant-services/catalogue/import/${id}/apply`, admin, { method: "POST" });
  return { id, status: a.status };
}
async function catalogueEntry(id, lang = "en") {
  const j = await (await worker.fetch(new Request(`${SITE_ORIGIN}/api/instant-services/catalogue?lang=${lang}`), env)).json();
  return (j.services || j).find((s) => s.id === id);
}
async function activate(admin, id) {
  for (const status of ["approved", "active"]) await staffRequest(`/staff/instant-services/catalogue/${id}/status`, admin, { method: "POST", body: new URLSearchParams({ status }) });
  return getServiceById(env.DB, id);
}

describe("official-form association (CC: offering-type changes)", () => {
  it("an import keeps existing purchase mechanisms and form associations: omitted biFormId keeps the link; type changes and form changes or removals are refused", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const s = sfx();
    const id = `cc-form-${s}`;
    const base = { id, serviceSlug: "motions-blacklist", offeringType: "document_automated", biFormId: "CCS-A-NTSP-2016", processingBasis: "fis_preparation", processing: tiers(), content: content(`Form keep ${s}`) };
    expect((await applyFile(admin, { formatVersion: 1, services: [base] })).status).toBe(303);
    // omitted biFormId keeps the association
    const omitted = { ...base }; delete omitted.biFormId;
    const v0 = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [omitted] }));
    expect(v0.ok).toBe(true);
    // automated -> staff-prepared / enquiry-only: refused (owner decision: platform mechanisms are not changed by imports)
    for (const offeringType of ["document_manual", "enquiry_service"]) {
      const v = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...omitted, offeringType, ...(offeringType === "enquiry_service" ? { processing: undefined, processingBasis: undefined } : {}) }] }));
      expect(v.ok).toBe(false);
      expect(v.rows[0].errors.join(" ")).toMatch(/offering type cannot be changed by an import \(document_automated → /);
    }
    // removing or changing the form: refused
    let v = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...base, biFormId: "" }] }));
    expect(v.rows[0].errors.join(" ")).toMatch(/official form CCS-A-NTSP-2016 cannot be removed by an import/);
    v = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...base, biFormId: "CCS-A-CDR-2016" }] }));
    expect(v.rows[0].errors.join(" ")).toMatch(/cannot be changed to CCS-A-CDR-2016/);
    // a category change is flagged for owner approval
    v = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...base, serviceSlug: "status-review" }] }));
    expect(v.rows[0].warnings.join(" ")).toMatch(/category changes motions-blacklist → status-review — needs owner approval/);
    expect((await getServiceById(env.DB, id)).bi_form_id).toBe("CCS-A-NTSP-2016");
    // bookings never store a form
    const book = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ id: `cc-book-${s}`, serviceSlug: "airport-vip", offeringType: "bookable_service", biFormId: "CCS-A-NTSP-2016", priceComponents: [{ type: "service_fee", label: "Fee", amount: "10.00" }], content: content(`Book ${s}`) }] }));
    expect(book.rows[0].warnings.join(" ")).toMatch(/not used by bookings/);
  });

  it("a Staff Portal save that changes the offering type keeps the form reference", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_automated", biFormId: "CCS-A-CDR-2016", active: 0 });
    const page = await (await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin)).text();
    expect(page).toMatch(/name="biFormId" id="biFormId" value="CCS-A-CDR-2016"/);
    const fd = new URLSearchParams({ offeringType: "document_manual", serviceSlug: "motions-blacklist", biFormId: "CCS-A-CDR-2016", title_en: "Test Service", shortDescription_en: "Test service description", eligibilityText_en: "Eligible for testing",
      regularEnabled: "on", regularPrice: "5000.00", regularMinDays: "10", regularMaxDays: "15", expressEnabled: "on", expressPrice: "8000.00", expressMinDays: "2", expressMaxDays: "3" });
    expect((await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: fd })).status).toBe(303);
    const after = await getServiceById(env.DB, svc.id);
    expect([after.offering_type, after.bi_form_id]).toEqual(["document_manual", "CCS-A-CDR-2016"]);
  });
});

describe("translations: publication is not linguistic verification", () => {
  it("records owner-approved AI translations as published but unverified; verification needs a named native speaker", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const s = sfx();
    const id = `cc-tr-${s}`;
    const bad = { formatVersion: 1, services: [{ id, serviceSlug: "status-review", offeringType: "fixed_price_service", priceComponents: [{ type: "service_fee", label: "Fee", amount: "10.00" }],
      content: content(`Tr ${s}`, { ko: { linguisticVerification: "native_speaker_verified" }, vi: { translationSource: "machine_unreviewed" } }) }] };
    const v = await validateImport(env.DB, JSON.stringify(bad));
    expect(v.ok).toBe(false);
    expect(v.rows[0].errors.join(" | ")).toMatch(/content.ko.linguisticVerifiedBy is required/);
    expect(v.rows[0].errors.join(" | ")).toMatch(/content.vi: unreviewed machine translation cannot be imported/);
    const good = { formatVersion: 1, services: [{ ...bad.services[0], content: content(`Tr ${s}`, { ko: { linguisticVerification: "native_speaker_verified", linguisticVerifiedBy: "Fictional Reviewer" } }) }] };
    expect((await applyFile(admin, good)).status).toBe(303);
    const rows = Object.fromEntries(((await env.DB.prepare("SELECT lang, translation_status, translation_source, linguistic_verification, linguistic_verified_by FROM checkout_service_i18n WHERE service_id = ?").bind(id).all()).results).map((r) => [r.lang, r]));
    expect(rows.ja).toMatchObject({ translation_status: "ready", translation_source: "owner_approved_ai", linguistic_verification: "unverified", linguistic_verified_by: null });
    expect(rows.ko).toMatchObject({ linguistic_verification: "native_speaker_verified", linguistic_verified_by: "Fictional Reviewer" });
    expect(rows.en).toMatchObject({ translation_source: "original" });
    // staff page shows both facts; staff can record verification
    const page = await (await staffRequest(`/staff/instant-services/catalogue/${id}`, admin)).text();
    expect(page).toMatch(/data-translation-lang="ja"[\s\S]*?AI, approved by the owner[\s\S]*?data-linguistic-verification="unverified"/);
    expect((await staffRequest(`/staff/instant-services/catalogue/${id}/translations/ja/verification`, admin, { method: "POST", body: new URLSearchParams({ verification: "native_speaker_verified" }) })).status).toBe(400);
    expect((await staffRequest(`/staff/instant-services/catalogue/${id}/translations/ja/verification`, admin, { method: "POST", body: new URLSearchParams({ verification: "native_speaker_verified", verifiedBy: "Fictional JA Reviewer" }) })).status).toBe(303);
    expect((await env.DB.prepare("SELECT linguistic_verification, linguistic_verified_by FROM checkout_service_i18n WHERE service_id = ? AND lang = 'ja'").bind(id).first())).toMatchObject({ linguistic_verification: "native_speaker_verified", linguistic_verified_by: "Fictional JA Reviewer" });
    // re-saving the same text keeps the verification; changed text withdraws it
    const ja = await env.DB.prepare("SELECT * FROM checkout_service_i18n WHERE service_id = ? AND lang = 'ja'").bind(id).first();
    await upsertServiceI18n(env.DB, id, "ja", { title: ja.title, shortDescription: ja.short_description, eligibilityText: ja.eligibility_text, noticesText: ja.notices_text });
    expect((await env.DB.prepare("SELECT linguistic_verification FROM checkout_service_i18n WHERE service_id = ? AND lang = 'ja'").bind(id).first()).linguistic_verification).toBe("native_speaker_verified");
    await upsertServiceI18n(env.DB, id, "ja", { title: ja.title + "（改）", shortDescription: ja.short_description, eligibilityText: ja.eligibility_text, noticesText: ja.notices_text });
    expect(await env.DB.prepare("SELECT translation_source, linguistic_verification, linguistic_verified_by FROM checkout_service_i18n WHERE service_id = ? AND lang = 'ja'").bind(id).first()).toEqual({ translation_source: "staff_edited", linguistic_verification: "unverified", linguistic_verified_by: null });
  });
});

describe("six-language price labels and processing commitments", () => {
  it("standard labels and processing-basis wording exist in all six languages", () => {
    for (const l of L) {
      for (const t of ["document_automated", "fixed_price_service", "enquiry_service"]) expect(localizedPriceLabel(t, l)).toBeTruthy();
      for (const b of ["fis_preparation", "fis_preparation_and_filing", "appointment_arrangement", "complete_fulfilment", "government_dependent"]) expect(localizedProcessingBasis(b, l)).toBeTruthy();
    }
    expect(localizedPriceLabel("document_manual", "ja")).toBe("書類の料金");
    expect(new Set(L.map((l) => localizedProcessingBasis("fis_preparation", l))).size).toBe(6);
  });

  it("customers see the service's own label, a 'from' price, what the days cover and what Express speeds up — in their language", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const s = sfx();
    const id = `cc-pr-${s}`;
    const file = { formatVersion: 1, services: [{ id, serviceSlug: "motions-blacklist", offeringType: "document_manual", processingBasis: "fis_preparation_and_filing", processing: tiers("1000.00", "1500.00"),
      content: content(`Pr ${s}`, { en: { expressNote: "Express shortens FIS preparation only.", regularNote: "Standard preparation." }, ko: { priceLabel: "준비 수수료", expressNote: "신속 처리는 FIS 준비 기간만 단축합니다." } }) }] };
    const v = await validateImport(env.DB, JSON.stringify(file));
    expect(v.ok).toBe(true);
    const noBasis = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ ...file.services[0], processingBasis: "whenever" }] }));
    expect(noBasis.rows[0].errors.join(" ")).toMatch(/processingBasis: one of/);
    await applyFile(admin, file);
    await activate(admin, id);
    const ko = await catalogueEntry(id, "ko");
    expect(ko).toMatchObject({ priceLabel: "준비 수수료", priceIsFrom: true, totalPhpCentavos: 100000, processingBasis: "fis_preparation_and_filing", expressNote: "신속 처리는 FIS 준비 기간만 단축합니다." });
    expect(ko.processingBasisText).toMatch(/접수/);
    const ja = await catalogueEntry(id, "ja");
    expect(ja.priceLabel).toBe("書類の料金"); // no Japanese label supplied: the standard Japanese label, never English
    expect(ja.processingBasisText).toMatch(/入国管理局/);
    await staffRequest(`/staff/instant-services/catalogue/${id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });
});

describe("government charges assessed separately", () => {
  it("are disclosed in the catalogue data before purchase", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const s = sfx();
    const id = `cc-gov-${s}`;
    await applyFile(admin, { formatVersion: 1, services: [{ id, serviceSlug: "motions-blacklist", offeringType: "document_manual", governmentCharges: "assessed_separately", processingBasis: "fis_preparation", processing: tiers(), content: content(`Gov ${s}`) }] });
    await activate(admin, id);
    expect((await catalogueEntry(id, "vi")).governmentCharges).toBe("assessed_separately");
    await staffRequest(`/staff/instant-services/catalogue/${id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });
});

describe("photograph sizes and de-duplication", () => {
  it("accepts other sizes and 'staff confirms'; refuses a contradiction of the form's own rule; drops an exact duplicate", async () => {
    const s = sfx();
    const ok = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [
      { id: `cc-ph1-${s}`, serviceSlug: "motions-blacklist", offeringType: "document_manual", processingBasis: "fis_preparation", processing: tiers(), content: content(`Ph1 ${s}`), requirements: [{ kind: "photo", photoSpec: "35x45mm", label: { en: "35x45 photo" } }] },
      { id: `cc-ph2-${s}`, serviceSlug: "motions-blacklist", offeringType: "document_manual", processingBasis: "fis_preparation", processing: tiers(), content: content(`Ph2 ${s}`), requirements: [{ kind: "photo", photoSpec: "staff_confirms", label: { en: "ID photo (size confirmed by FIS)" } }] },
      { id: `cc-ph3-${s}`, serviceSlug: "motions-blacklist", offeringType: "document_automated", biFormId: "CCS-A-NTSP-2016", processingBasis: "fis_preparation", processing: tiers(), content: content(`Ph3 ${s}`), requirements: [{ kind: "photo", photoSpec: "2x2", label: { en: "2x2 photo" } }] },
    ] }));
    expect(ok.ok).toBe(true);
    expect(ok.rows[2].warnings.join(" ")).toMatch(/already requires this photograph — the customer receives one request/);
    const bad = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [
      { id: `cc-ph4-${s}`, serviceSlug: "motions-blacklist", offeringType: "document_automated", biFormId: "CCS-A-NTSP-2016", processingBasis: "fis_preparation", processing: tiers(), content: content(`Ph4 ${s}`), requirements: [{ kind: "photo", photoSpec: "1x1", label: { en: "1x1 photo" } }] },
    ] }));
    expect(bad.rows[0].errors.join(" ")).toMatch(/itself requires a 2x2 photograph — a 1x1 requirement would contradict it/);
  });

  it("one photograph request per application: a 'staff confirms' request and a sized request never both appear", async () => {
    const client = await createTestClient();
    const app = await createTestApplication(client);
    const a = await createPhotoRequest(env.DB, { applicationId: app.id, spec: "2x2", staffEmail: "system" });
    const b = await createPhotoRequest(env.DB, { applicationId: app.id, spec: "staff_confirms", staffEmail: "system" });
    expect(b).toBe(a);
    const app2 = await createTestApplication(client);
    const c = await createPhotoRequest(env.DB, { applicationId: app2.id, spec: "staff_confirms", staffEmail: "system" });
    const d = await createPhotoRequest(env.DB, { applicationId: app2.id, spec: "35x45mm", staffEmail: "system" });
    expect(d).toBe(c);
    const label = await env.DB.prepare("SELECT label FROM document_requests WHERE id = ?").bind(c).first();
    expect(label.label).toMatch(/FIS will confirm the exact size/);
  });
});

describe("enquiry-only services", () => {
  it("show supporting-document guidance before enquiry, request no uploads and cannot be ordered", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const s = sfx();
    const id = `cc-enq-${s}`;
    const v = await validateImport(env.DB, JSON.stringify({ formatVersion: 1, services: [{ id, serviceSlug: "complex-tailored", offeringType: "enquiry_service", content: content(`Enq ${s}`), requirements: [{ kind: "document", label: { en: "Previous BI orders (fictional)", ko: "이전 명령서 (예시)" } }] }] }));
    expect(v.rows[0].warnings.join(" ")).toMatch(/shown as guidance; customers upload nothing to enquire/);
    await applyFile(admin, { formatVersion: 1, services: [{ id, serviceSlug: "complex-tailored", offeringType: "enquiry_service", content: content(`Enq ${s}`), requirements: [{ kind: "document", label: { en: "Previous BI orders (fictional)", ko: "이전 명령서 (예시)" } }] }] });
    await activate(admin, id);
    const ko = await catalogueEntry(id, "ko");
    expect(ko.documentGuidance).toEqual([{ kind: "document", photoSpec: null, label: "이전 명령서 (예시)" }]);
    expect(ko.priceLabel).toBe("문의 후 견적");
    const client = await createTestClient();
    await expect(findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: id })).rejects.toThrow();
    await staffRequest(`/staff/instant-services/catalogue/${id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });
});

describe("services omitted from an import", () => {
  it("are left exactly as they were (live or paused)", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const live = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    await activate(admin, live.id);
    const before = await env.DB.prepare("SELECT * FROM checkout_services WHERE id = ?").bind(live.id).first();
    const s = sfx();
    expect((await applyFile(admin, { formatVersion: 1, services: [{ id: `cc-other-${s}`, serviceSlug: "status-review", offeringType: "fixed_price_service", priceComponents: [{ type: "service_fee", label: "Fee", amount: "10.00" }], content: content(`Other ${s}`) }] })).status).toBe(303);
    const after = await env.DB.prepare("SELECT * FROM checkout_services WHERE id = ?").bind(live.id).first();
    expect(after).toEqual(before);
    await staffRequest(`/staff/instant-services/catalogue/${live.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });
});

describe("direct Staff Portal changes to approved terms", () => {
  const editBody = (price, extra = {}) => new URLSearchParams({ offeringType: "document_manual", serviceSlug: "motions-blacklist", biFormId: "CCS-A-CDR-2016", title_en: "Test Service", shortDescription_en: "Test service description", eligibilityText_en: "Eligible for testing",
    // the test helper's default form reference
    regularEnabled: "on", regularPrice: price, regularMinDays: "10", regularMaxDays: "15", expressEnabled: "on", expressPrice: "8000.00", expressMinDays: "2", expressMaxDays: "3", displayOrder: "0", supportsDelivery: "on", ...extra });

  it("a price change clears the approval and stops sale; existing orders keep their price; re-approval restores sale", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    const approved = await activate(admin, svc.id);
    expect([approved.offering_status, approved.active, !!approved.approved_at]).toEqual(["active", 1, true]);
    // an existing order with its own snapshot
    const client = await createTestClient();
    const order = await findOrCreateDraftOrder(env.DB, { clientId: client.id, serviceId: svc.id });
    await env.DB.prepare("UPDATE checkout_orders SET price_snapshot_json = ?, processing_tier = 'regular' WHERE id = ?").bind(JSON.stringify({ totalPhpCentavos: 500000 }), order.id).run();
    // non-material edit (display order) keeps the approval
    expect((await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: editBody("5000.00", { displayOrder: "7" }) })).status).toBe(303);
    expect((await getServiceById(env.DB, svc.id)).approved_at).toBeTruthy();
    // price change
    expect((await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: editBody("5500.00", { displayOrder: "7" }) })).status).toBe(303);
    const after = await getServiceById(env.DB, svc.id);
    expect([after.offering_status, after.active, after.approved_at, after.approved_by_staff_email]).toEqual(["ready_for_review", 0, null, null]);
    expect(after.approval_invalidated_reason).toMatch(/Regular price changed after approval by/);
    expect(await catalogueEntry(svc.id)).toBeUndefined(); // off sale
    expect((await env.DB.prepare("SELECT price_snapshot_json FROM checkout_orders WHERE id = ?").bind(order.id).first()).price_snapshot_json).toBe(JSON.stringify({ totalPhpCentavos: 500000 }));
    const audit = await env.DB.prepare("SELECT metadata FROM audit_log WHERE action = 'cleared_catalogue_approval_after_terms_change' AND target_id = ?").bind(svc.id).first();
    expect(JSON.parse(audit.metadata).changed).toContain("Regular price");
    const page = await (await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin)).text();
    expect(page).toMatch(/data-approval-cleared/);
    // cannot be activated straight away; an administrator approves the new terms
    await staffRequest(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "active" }) }).catch(() => {});
    expect((await getServiceById(env.DB, svc.id)).active).toBe(0);
    const re = await activate(admin, svc.id);
    expect([re.active, re.approved_by_staff_email, re.regular_price_php_centavos]).toEqual([1, admin.email, 550000]);
    await staffRequest(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });

  it("re-saving unchanged multi-line text keeps the approval (browsers submit line breaks as CRLF)", async () => {
    const admin = await createTestStaff({ role: "admin" });
    const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
    // stored as an import stores it: LF line breaks
    await env.DB.prepare("UPDATE checkout_service_i18n SET inclusions_text = ?, exclusions_text = ?, notices_text = ? WHERE service_id = ? AND lang = 'en'").bind("One certificate\nCourier within the Philippines", "Overseas courier", "Line one\nLine two", svc.id).run();
    const lines = { inclusionsText_en: "One certificate\r\nCourier within the Philippines", exclusionsText_en: "Overseas courier", noticesText_en: "Line one\r\nLine two" };
    const approved = await activate(admin, svc.id);
    expect(approved.active).toBe(1);
    // the same text again, exactly as a browser sends it
    expect((await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body: editBody("5000.00", { ...lines, displayOrder: "3" }) })).status).toBe(303);
    const after = await getServiceById(env.DB, svc.id);
    expect([after.active, !!after.approved_at, after.approval_invalidated_reason || null]).toEqual([1, true, null]);
    const stored = await env.DB.prepare("SELECT inclusions_text, notices_text FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en'").bind(svc.id).first();
    expect(stored).toEqual({ inclusions_text: "One certificate\nCourier within the Philippines", notices_text: "Line one\nLine two" });
    await staffRequest(`/staff/instant-services/catalogue/${svc.id}/status`, admin, { method: "POST", body: new URLSearchParams({ status: "paused" }) });
  });

  it("changing scope text, delivery or government charges also clears the approval", async () => {
    const admin = await createTestStaff({ role: "admin" });
    for (const change of ["scope", "delivery", "government"]) {
      const svc = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "", active: 0 });
      await activate(admin, svc.id);
      if (change === "government") await staffRequest(`/staff/instant-services/catalogue/${svc.id}/government-charges`, admin, { method: "POST", body: new URLSearchParams({ governmentCharges: "assessed_separately" }) });
      else {
        const body = editBody("5000.00", change === "scope" ? { eligibilityText_en: "Now covers two applicants" } : {});
        if (change === "delivery") body.delete("supportsDelivery");
        await staffRequest(`/staff/instant-services/catalogue/${svc.id}`, admin, { method: "POST", body });
      }
      const after = await getServiceById(env.DB, svc.id);
      expect([change, after.active, after.approved_at]).toEqual([change, 0, null]);
    }
  });
});
