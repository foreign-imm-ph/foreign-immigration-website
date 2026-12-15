import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import worker from "../src/index.js";
import { authedRequest, createTestCheckoutService } from "./helpers.js";

// "Preview Official BI Form" (directive section 5): the original blank
// government PDF, watermarked, shown BEFORE the customer starts the
// questionnaire -- a public, unauthenticated route, since this is the
// same blank form a prospective customer could find elsewhere, and
// requiring sign-in to see it first would defeat the point.
//
// Note on what ISN'T tested here: the actual pdf-lib watermarking step
// (buildWatermarkedFormPreview) cannot be exercised through worker.fetch()
// in this harness -- @cloudflare/vitest-plugin's simulated Workers isolate
// fails to resolve pdf-lib's CJS/ESM interop the same documented way
// biForms-staff.test.js's own top-of-file comment already records for
// approveBiForm's identical dynamic-import-of-pdf-lib code path (verified
// directly: even importing pdf-lib straight from this test file's own
// module scope throws the same "Cannot read properties of undefined
// (reading '__exportStar')" error). Every precondition/guard this route
// enforces BEFORE that point -- which is what actually matters for
// correctness and security -- is covered below.
describe("Public 'Preview Official BI Form' route", () => {
  it("404s for a service whose offering type doesn't use the BI Forms engine at all (e.g. a bookable service)", async () => {
    const service = await createTestCheckoutService({ offeringType: "bookable_service", supportsDelivery: 0 });
    const resp = await worker.fetch(authedRequest(`/api/instant-services/catalogue/${service.id}/preview-form`), env);
    expect(resp.status).toBe(404);
  });

  it("404s for a document service whose BI form is reproduction-restricted (2015-08-006), regardless of offering type", async () => {
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "2015-08-006", supportsDelivery: 0 });
    const resp = await worker.fetch(authedRequest(`/api/instant-services/catalogue/${service.id}/preview-form`), env);
    expect(resp.status).toBe(404);
  });

  // Directive section 8.2 once allowed a blank preview of an unmapped form
  // straight from its original PDF. Superseded (15 Dec 2026): the public
  // preview must never send the full original -- it is built from the
  // form's APPROVED customer regions (restricted customer background), so
  // a form without an engine config has no public preview.
  it("404s for a previewable form without approved customer regions (no engine config) -- the full original is never served", async () => {
    await env.BI_FORMS_LIBRARY.put("originals/CCS-C-CPA-2016.pdf", new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]));
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "CCS-C-CPA-2016", supportsDelivery: 0 });
    const resp = await worker.fetch(authedRequest(`/api/instant-services/catalogue/${service.id}/preview-form`), env);
    expect(resp.status).toBe(404);
  });

  it("an engine-mapped form with its original in R2 but no restricted customer background answers 501 -- it never falls back to the original", async () => {
    await env.BI_FORMS_LIBRARY.put("originals/2014-01-011.pdf", new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]));
    await env.BI_FORMS_LIBRARY.delete("backgrounds/2014-01-011.png");
    const service = await createTestCheckoutService({ offeringType: "document_manual", biFormId: "2014-01-011", supportsDelivery: 0 });
    const resp = await worker.fetch(authedRequest(`/api/instant-services/catalogue/${service.id}/preview-form`), env);
    expect(resp.status).toBe(501);
    expect(resp.headers.get("Content-Type") || "").not.toMatch(/pdf/);
  });

  it("404s for an inactive service -- discoverability is refused, same as the existing catalogue-detail route", async () => {
    const service = await createTestCheckoutService({ active: 0 });
    const resp = await worker.fetch(authedRequest(`/api/instant-services/catalogue/${service.id}/preview-form`), env);
    expect(resp.status).toBe(404);
  });

  it("404s for an unknown service id", async () => {
    const resp = await worker.fetch(authedRequest("/api/instant-services/catalogue/not-a-real-id/preview-form"), env);
    expect(resp.status).toBe(404);
  });

  it("returns 501 (not a crash, not a silent placeholder) when the engine-mapped form's original PDF isn't actually in R2 yet", async () => {
    const service = await createTestCheckoutService({ biFormId: "CCS-A-CDR-2016" }); // no env.BI_FORMS_LIBRARY.put() in this test
    const resp = await worker.fetch(authedRequest(`/api/instant-services/catalogue/${service.id}/preview-form`), env);
    expect(resp.status).toBe(501);
  });

  it("the public catalogue flags hasOfficialFormPreview only for forms with approved customer regions, never for an unmapped or restricted one", async () => {
    const mapped = await createTestCheckoutService({ serviceSlug: "mapped-form-service", biFormId: "CCS-A-CDR-2016" });
    const unmappedButPreviewable = await createTestCheckoutService({ serviceSlug: "unmapped-form-service", offeringType: "document_manual", biFormId: "CCS-C-CPA-2016", supportsDelivery: 0 });
    const restricted = await createTestCheckoutService({ serviceSlug: "restricted-form-service", offeringType: "document_manual", biFormId: "2015-08-006", supportsDelivery: 0 });

    const resp = await worker.fetch(authedRequest("/api/instant-services/catalogue"), env);
    const { services } = await resp.json();
    expect(services.find((s) => s.id === mapped.id).hasOfficialFormPreview).toBe(true);
    expect(services.find((s) => s.id === unmappedButPreviewable.id).hasOfficialFormPreview).toBe(false);
    expect(services.find((s) => s.id === restricted.id).hasOfficialFormPreview).toBe(false);
  });
});
