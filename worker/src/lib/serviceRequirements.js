// Service-specific supporting documents and post-purchase instructions
// (migration 0025). Content is owner-approved catalogue text per language
// -- nothing here invents a requirement. When an order's application is
// created, each active requirement becomes a document request the customer
// sees in the Client Portal (the existing document-request workflow:
// upload, staff review, received/rejected). Outstanding requirements never
// block purchase or payment.

import { newId } from "./crypto.js";
import { escapeHtml } from "./staffHtml.js";

export const REQUIREMENT_LANGS = ["zh-CN", "zh-Hant", "ko", "ja", "vi"];

export async function listRequirements(db, serviceId, { activeOnly = false } = {}) {
  const { results } = await db.prepare(`SELECT * FROM checkout_service_requirements WHERE service_id = ?${activeOnly ? " AND active = 1" : ""} ORDER BY display_order, created_at`).bind(serviceId).all();
  return (results || []).map((r) => ({ ...r, labels: JSON.parse(r.labels_json || "{}") }));
}

/**
 * Creates the document requests for a new order application. In the
 * customer's language when an approved translation exists (published at
 * once); otherwise an English-only request is published for English
 * customers, and for other languages a draft is left for staff to
 * translate and publish through the existing document-request controls.
 * Idempotent per application.
 */
export async function createRequirementRequests(db, { applicationId, serviceId }) {
  const reqs = await listRequirements(db, serviceId, { activeOnly: true });
  if (!reqs.length) return 0;
  const existing = await db.prepare("SELECT service_requirement_id FROM document_requests WHERE application_id = ? AND service_requirement_id IS NOT NULL").bind(applicationId).all();
  const have = new Set((existing.results || []).map((r) => r.service_requirement_id));
  const client = await db.prepare("SELECT c.preferred_communication_language AS lang FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?").bind(applicationId).first();
  const lang = (client && client.lang) || "en";
  let n = 0;
  for (const r of reqs) {
    if (have.has(r.id)) continue;
    if (r.kind === "photo") {
      const { createPhotoRequest } = await import("./photos.js");
      await createPhotoRequest(db, { applicationId, spec: r.photo_spec || "2x2", serviceRequirementId: r.id });
      n++;
      continue;
    }
    const translated = lang !== "en" ? r.labels[lang] : null;
    const visible = lang === "en" || !!translated;
    await db.prepare(
      `INSERT INTO document_requests (id, application_id, label, requested_by_staff_email, client_visible, label_translated, label_target_language, label_translation_status, service_requirement_id)
       VALUES (?, ?, ?, 'system:service-requirements', ?, ?, ?, ?, ?)`
    ).bind(newId(), applicationId, r.label_en, visible ? 1 : 0, translated || null, lang === "en" ? null : lang, lang === "en" ? "not_required" : translated ? "ready" : "pending", r.id).run();
    n++;
  }
  return n;
}

// Post-purchase instructions in the customer's language (English fallback).
export async function postPurchaseInstructions(db, serviceId, lang) {
  const row = await db.prepare("SELECT post_purchase_instructions AS t FROM checkout_service_i18n WHERE service_id = ? AND lang = ? AND post_purchase_instructions IS NOT NULL AND post_purchase_instructions != ''").bind(serviceId, lang || "en").first();
  if (row) return { text: row.t, lang: lang || "en" };
  const en = await db.prepare("SELECT post_purchase_instructions AS t FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en' AND post_purchase_instructions IS NOT NULL AND post_purchase_instructions != ''").bind(serviceId).first();
  return en ? { text: en.t, lang: "en" } : null;
}

// Staff Portal section on the catalogue entry page.
export function requirementsSectionHtml(serviceId, reqs, i18nByLang) {
  const list = reqs.map((r) => `<li data-service-requirement="${r.id}"${r.active ? "" : ' class="muted"'}>${r.kind === "photo" ? `📷 [${escapeHtml(r.photo_spec || "2x2")}] ` : ""}${escapeHtml(r.label_en)}${REQUIREMENT_LANGS.filter((l) => r.labels[l]).length ? ` <span class="muted">(${REQUIREMENT_LANGS.filter((l) => r.labels[l]).join(", ")})</span>` : ' <span class="muted">(English only — other languages get a staff-translated draft)</span>'}${r.active ? "" : " — inactive"}
      <form method="POST" action="/staff/instant-services/catalogue/${serviceId}/requirements/${r.id}/toggle" class="inline"><button type="submit" class="secondary">${r.active ? "Deactivate" : "Reactivate"}</button></form></li>`).join("");
  const langInputs = REQUIREMENT_LANGS.map((l) => `<label>${l} <input type="text" name="label_${l}" maxlength="200"></label>`).join("");
  const instr = ["en", ...REQUIREMENT_LANGS].map((l) => `<label>${l}${i18nByLang[l] ? "" : " (no listing in this language yet — saved once it exists)"}<textarea name="instructions_${l}" rows="3" maxlength="2000">${escapeHtml((i18nByLang[l] && i18nByLang[l].post_purchase_instructions) || "")}</textarea></label>`).join("");
  return `<div class="card" data-service-requirements>
    <h2>H. Supporting documents required</h2>
    <p class="muted">Each becomes a document request in the customer's portal as soon as the order starts. They never block purchase or payment. For an enquiry-only service they are shown as guidance only — nothing is requested until FIS takes the case on. Enter only owner-approved requirements.</p>
    ${list ? `<ul>${list}</ul>` : '<p class="muted">None configured.</p>'}
    <form method="POST" action="/staff/instant-services/catalogue/${serviceId}/requirements">
      <label>Kind <select name="kind"><option value="">Supporting document</option><option value="photo:2x2">ID photograph 2 × 2 inch (FIS prepares and prints it — complimentary)</option><option value="photo:1x1">ID photograph 1 × 1 inch (complimentary)</option><option value="photo:35x45mm">ID photograph 35 × 45 mm (complimentary)</option><option value="photo:staff_confirms">ID photograph — size confirmed by FIS staff per case (complimentary)</option></select></label>
      <p class="muted">An automated form that already requires a photograph (NTSP, CGAF-003; IRD04 when staff decide) requests it itself — do not add it again here.</p>
      <label>Requirement (English) <input type="text" name="label_en" required maxlength="200"></label>
      <details><summary>Approved translations (optional)</summary>${langInputs}</details>
      <label>Order <input type="number" name="displayOrder" value="${reqs.length * 10 + 10}"></label>
      <button type="submit">Add requirement</button>
    </form>
  </div>
  <div class="card" data-service-instructions>
    <h2>I. After purchase — instructions to the customer</h2>
    <p class="muted">Shown on the order confirmation and receipt and included in the confirmation email. Languages left blank show the English text.</p>
    <form method="POST" action="/staff/instant-services/catalogue/${serviceId}/instructions">${instr}<button type="submit">Save instructions</button></form>
  </div>`;
}
