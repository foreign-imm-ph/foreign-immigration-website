// Catalogue bulk import (Dec 2026). Loads the owner-approved commercial
// catalogue (JSON, docs/FIS_CATALOGUE_IMPORT_FORMAT.md) into the existing
// catalogue tables in one validated, previewed, atomic, reversible step:
//   upload -> validate + preview (nothing written to the catalogue)
//   -> apply (one D1 batch: services, six-language content, prices with
//      price history, supporting documents, post-purchase instructions)
//   -> rollback (restores the before-state recorded at apply).
// Imported services are always inactive drafts; changing an existing
// service through import clears its earlier approval (kept in the
// snapshot), so every imported price is approved and activated explicitly
// on its catalogue page through the existing approval workflow.

import { newId, sha256Hex } from "./crypto.js";
import { HttpError } from "./storage.js";
import { OFFERING_TYPES, PROCESSING_TIERS, usesProcessingTiers, ENQUIRY_OFFERING_TYPE, getServiceById } from "./checkout.js";
import { KNOWN_BI_FORM_IDS } from "./biFormEngine.js";
import { SERVICE_SLUGS } from "../routes/enquiries.js";
import { PHOTO_SPECS, photoRequirementForForm } from "../../../bi-forms-library/engine/lib/photo-specs.js";
import { PROCESSING_BASES } from "./checkout.js";

const TRANSLATION_SOURCES = ["original", "owner_approved_ai", "professional", "machine_unreviewed"];
const VERIFICATION = ["unverified", "native_speaker_verified"];

export const IMPORT_FORMAT_VERSION = 1;
export const LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const COMPONENT_TYPES = ["service_fee", "government_fee", "other"];
// services in these states may be (re)configured by import; approved or
// live offerings are changed only on their own catalogue page
const UPDATABLE = ["draft", "ready_for_review", "paused", "archived"];
const MAX_SERVICES = 300;

const isStr = (v, max = 4000) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
// exact decimal PHP: "1500", "1500.00", "1,500.50" -> centavos; never floats
function priceToCentavos(v) {
  if (typeof v !== "string") return { error: "price must be a string such as \"1500.00\" (exact amount, no rounding)" };
  const s = v.replace(/,/g, "").trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return { error: `"${v}" is not an exact PHP amount (up to 2 decimals)` };
  const [p, c = ""] = s.split(".");
  return { centavos: Number(p) * 100 + Number((c + "00").slice(0, 2)) };
}

/** Normalises and validates one service; returns { svc, errors, warnings }. */
// cur: the service's current state (null for a new service) -- an omitted
// biFormId keeps the existing association; only an explicit "" clears it.
function checkService(raw, idx, cur = null) {
  const errors = [], warnings = [];
  const where = `services[${idx}]${raw && raw.id ? ` (${raw.id})` : ""}`;
  if (!raw || typeof raw !== "object") return { svc: null, errors: [`${where}: not an object`], warnings };
  const currentForm = cur ? cur.service.bi_form_id || "" : "";
  const svc = { id: raw.id, serviceSlug: raw.serviceSlug, offeringType: raw.offeringType, biFormId: raw.biFormId === undefined || raw.biFormId === null ? currentForm : String(raw.biFormId).trim(), processingBasis: raw.processingBasis === undefined ? (cur ? cur.service.processing_basis || null : null) : raw.processingBasis || null, serviceGroup: raw.serviceGroup || null, customerPriceLabel: raw.customerPriceLabel || null, supportsDelivery: !!raw.supportsDelivery, governmentCharges: raw.governmentCharges || "included", displayOrder: Number.isInteger(raw.displayOrder) ? raw.displayOrder : 0, tiers: null, components: null, content: {}, requirements: [] };
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(String(raw.id || ""))) errors.push("id: 3–64 lowercase letters, digits or hyphens (stable service ID)");
  if (!SERVICE_SLUGS.has(raw.serviceSlug)) errors.push(`serviceSlug: "${raw.serviceSlug}" is not a website service category (${[...SERVICE_SLUGS].join(", ")})`);
  if (!OFFERING_TYPES.includes(raw.offeringType)) errors.push(`offeringType: one of ${OFFERING_TYPES.join(", ")}`);
  // official-form association: required (and automated) for automated
  // documents; kept as the service's form reference for staff-prepared and
  // enquiry-only services; never silently dropped
  if (raw.offeringType === "document_automated" && !KNOWN_BI_FORM_IDS.includes(svc.biFormId)) errors.push(`biFormId: "${svc.biFormId}" is not an automated form (${KNOWN_BI_FORM_IDS.join(", ")})`);
  if (raw.offeringType === "bookable_service" && svc.biFormId) { warnings.push(`biFormId "${svc.biFormId}" is not used by bookings and is not stored`); svc.biFormId = ""; }
  if (["document_manual", "fixed_price_service", "enquiry_service"].includes(raw.offeringType) && svc.biFormId && !KNOWN_BI_FORM_IDS.includes(svc.biFormId)) warnings.push(`biFormId "${svc.biFormId}" is kept as a reference code (not one of the automated forms)`);
  // Existing purchase mechanisms and official-form associations are the
  // platform's, not the file's (owner decision, Dec 2026): an import never
  // changes them. An administrator changes them on the service's own page,
  // where the change is approval-controlled.
  if (cur && currentForm && svc.biFormId !== currentForm) errors.push(`official form ${currentForm} cannot be ${svc.biFormId ? `changed to ${svc.biFormId}` : "removed"} by an import — omit biFormId (or repeat ${currentForm}); an owner-approved change is made on the service's catalogue page`);
  if (cur && !currentForm && svc.biFormId) warnings.push(`adds official form ${svc.biFormId} to an existing service — needs owner approval`);
  if (cur && cur.service.offering_type !== raw.offeringType) errors.push(`offering type cannot be changed by an import (${cur.service.offering_type} → ${raw.offeringType}) — keep "${cur.service.offering_type}"; an owner-approved change is made on the service's catalogue page`);
  if (cur && cur.service.service_slug !== raw.serviceSlug) warnings.push(`category changes ${cur.service.service_slug} → ${raw.serviceSlug} — needs owner approval`);
  if (svc.processingBasis && !PROCESSING_BASES.includes(svc.processingBasis)) errors.push(`processingBasis: one of ${PROCESSING_BASES.join(", ")}`);
  if (!svc.processingBasis && usesProcessingTiers(raw.offeringType)) warnings.push(`processingBasis missing — customers are not told what the business days cover (${PROCESSING_BASES.join(" / ")})`);
  if (raw.displayOrder !== undefined && !Number.isInteger(raw.displayOrder)) errors.push("displayOrder must be a whole number");
  if (!["included", "assessed_separately"].includes(svc.governmentCharges)) errors.push('governmentCharges: "included" (all-inclusive price) or "assessed_separately"');
  if (svc.governmentCharges === "assessed_separately" && raw.offeringType === ENQUIRY_OFFERING_TYPE) warnings.push("governmentCharges is not shown for enquiry-only offerings");

  // purchase mechanism and prices
  if (usesProcessingTiers(raw.offeringType)) {
    const p = raw.processing || {};
    svc.tiers = {};
    for (const tier of PROCESSING_TIERS) {
      const t = p[tier] || { enabled: false };
      const out = { enabled: !!t.enabled, priceCentavos: null, minDays: null, maxDays: null };
      if (t.price !== undefined && t.price !== null) { const r = priceToCentavos(t.price); if (r.error) errors.push(`processing.${tier}.price: ${r.error}`); else out.priceCentavos = r.centavos; }
      for (const [k, key] of [["minBusinessDays", "minDays"], ["maxBusinessDays", "maxDays"]]) {
        if (t[k] !== undefined && t[k] !== null) { if (!Number.isInteger(t[k]) || t[k] < 1) errors.push(`processing.${tier}.${k}: a positive whole number of business days`); else out[key] = t[k]; }
      }
      if (out.minDays && out.maxDays && out.maxDays < out.minDays) errors.push(`processing.${tier}: maxBusinessDays is below minBusinessDays`);
      if (out.enabled && (out.priceCentavos === null || !out.minDays || !out.maxDays)) errors.push(`processing.${tier}: an enabled tier needs price, minBusinessDays and maxBusinessDays`);
      svc.tiers[tier] = out;
    }
    if (!PROCESSING_TIERS.some((t) => svc.tiers[t].enabled)) errors.push("processing: enable Express and/or Regular");
    if (raw.priceComponents) warnings.push("priceComponents are ignored for document offerings (they use Express/Regular processing prices)");
  } else if (raw.offeringType === ENQUIRY_OFFERING_TYPE) {
    if (raw.priceComponents || raw.processing) errors.push("an enquiry-based offering is quoted individually and must not carry prices");
    svc.components = [];
  } else if (OFFERING_TYPES.includes(raw.offeringType)) {
    const list = Array.isArray(raw.priceComponents) ? raw.priceComponents : [];
    if (!list.length) errors.push("priceComponents: at least one price component");
    svc.components = list.map((c, i) => {
      if (!COMPONENT_TYPES.includes(c && c.type)) errors.push(`priceComponents[${i}].type: one of ${COMPONENT_TYPES.join(", ")}`);
      if (!isStr(c && c.label, 120)) errors.push(`priceComponents[${i}].label is required`);
      const r = priceToCentavos(c && c.amount);
      if (r.error) errors.push(`priceComponents[${i}].amount: ${r.error}`);
      return { type: c && c.type, label: c && c.label, amountPhpCentavos: r.centavos ?? null };
    });
    if (svc.components.length && svc.components.every((c) => !c.amountPhpCentavos)) errors.push("priceComponents: the total must be above zero");
  }

  // six-language content
  const content = raw.content || {};
  for (const lang of Object.keys(content)) if (!LANGS.includes(lang)) errors.push(`content.${lang}: unsupported language (${LANGS.join(", ")})`);
  const missingSource = [];
  for (const lang of LANGS) {
    const c = content[lang];
    if (!c) { if (lang === "en") errors.push("content.en is required"); else warnings.push(`content.${lang} missing — that language will show no translated listing until it is added`); continue; }
    for (const f of ["title", "shortDescription", "eligibilityText"]) if (!isStr(c[f], f === "title" ? 200 : 2000)) errors.push(`content.${lang}.${f} is required`);
    if (c.noticesText !== undefined && c.noticesText !== null && !isStr(c.noticesText, 2000)) errors.push(`content.${lang}.noticesText must be text`);
    if (c.postPurchaseInstructions !== undefined && c.postPurchaseInstructions !== null && !isStr(c.postPurchaseInstructions, 2000)) errors.push(`content.${lang}.postPurchaseInstructions must be text`);
    for (const f of ["inclusions", "exclusions"]) {
      if (c[f] === undefined || c[f] === null) continue;
      if (!Array.isArray(c[f]) || c[f].length > 30 || c[f].some((x) => !isStr(x, 300))) errors.push(`content.${lang}.${f} must be a list of up to 30 items (each up to 300 characters)`);
    }
    for (const f of ["priceLabel", "processingNote", "expressNote", "regularNote"]) if (c[f] !== undefined && c[f] !== null && !isStr(c[f], f === "priceLabel" ? 60 : 1000)) errors.push(`content.${lang}.${f} must be text`);
    const source = c.translationSource || (lang === "en" ? "original" : null);
    if (source && !TRANSLATION_SOURCES.includes(source)) errors.push(`content.${lang}.translationSource: one of ${TRANSLATION_SOURCES.join(", ")}`);
    if (lang !== "en" && !c.translationSource) missingSource.push(lang);
    const verification = c.linguisticVerification || "unverified";
    if (!VERIFICATION.includes(verification)) errors.push(`content.${lang}.linguisticVerification: unverified or native_speaker_verified`);
    if (verification === "native_speaker_verified" && !isStr(c.linguisticVerifiedBy, 120)) errors.push(`content.${lang}.linguisticVerifiedBy is required when native_speaker_verified (who verified it)`);
    if (source === "machine_unreviewed") errors.push(`content.${lang}: unreviewed machine translation cannot be imported for publication — the owner must approve it first (owner_approved_ai)`);
    const trim = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
    svc.content[lang] = { title: (c.title || "").trim(), shortDescription: (c.shortDescription || "").trim(), eligibilityText: (c.eligibilityText || "").trim(), noticesText: trim(c.noticesText), postPurchaseInstructions: trim(c.postPurchaseInstructions),
      inclusionsText: Array.isArray(c.inclusions) && c.inclusions.length ? c.inclusions.map((x) => String(x).trim()).filter(Boolean).join("\n") : null,
      exclusionsText: Array.isArray(c.exclusions) && c.exclusions.length ? c.exclusions.map((x) => String(x).trim()).filter(Boolean).join("\n") : null,
      priceLabel: trim(c.priceLabel), processingNote: trim(c.processingNote), expressNote: trim(c.expressNote), regularNote: trim(c.regularNote),
      translationSource: source, linguisticVerification: verification, linguisticVerifiedBy: verification === "native_speaker_verified" ? trim(c.linguisticVerifiedBy) : null };
  }
  if (missingSource.length) warnings.push(`translationSource missing for ${missingSource.join(", ")} — recorded as unknown provenance (use owner_approved_ai, professional or original)`);
  if (svc.tiers && svc.tiers.express && svc.tiers.express.enabled && content.en && !content.en.expressNote) warnings.push("content.en.expressNote missing — say what Express actually accelerates (e.g. FIS preparation only)");
  if (content.en && !content.en.postPurchaseInstructions && raw.offeringType !== ENQUIRY_OFFERING_TYPE) warnings.push("content.en.postPurchaseInstructions missing — customers get no 'what happens next' text");

  // supporting documents
  (Array.isArray(raw.requirements) ? raw.requirements : []).forEach((r, i) => {
    const kind = (r && r.kind) || "document";
    if (!["document", "photo"].includes(kind)) errors.push(`requirements[${i}].kind: document or photo`);
    if (kind === "photo" && !PHOTO_SPECS[(r && r.photoSpec) || "2x2"]) errors.push(`requirements[${i}].photoSpec: ${Object.keys(PHOTO_SPECS).join(", ")}`);
    // the automated form's own photograph rule governs (no duplicate or contradictory request)
    const formPhoto = kind === "photo" && svc.biFormId ? photoRequirementForForm(svc.biFormId) : null;
    if (formPhoto && ((r && r.photoSpec) || "2x2") !== formPhoto.spec) errors.push(`requirements[${i}]: ${svc.biFormId} itself requires a ${formPhoto.spec} photograph — a ${(r && r.photoSpec) || "2x2"} requirement would contradict it`);
    else if (formPhoto && formPhoto.when === "always") warnings.push(`requirements[${i}]: ${svc.biFormId} already requires this photograph — the customer receives one request (not stored twice)`);
    else if (formPhoto && formPhoto.when === "staff_determines") warnings.push(`requirements[${i}]: ${svc.biFormId} needs a photograph only if ${formPhoto.condition}; this makes it required for every order of this service`);
    const label = (r && r.label) || {};
    if (!isStr(label.en, 200)) errors.push(`requirements[${i}].label.en is required`);
    for (const l of Object.keys(label)) if (!LANGS.includes(l)) errors.push(`requirements[${i}].label.${l}: unsupported language`);
    if (formPhoto && formPhoto.when === "always" && ((r && r.photoSpec) || "2x2") === formPhoto.spec) return;
    svc.requirements.push({ kind: kind === "photo" ? "photo" : null, photoSpec: kind === "photo" ? (r.photoSpec || "2x2") : null, labelEn: (label.en || "").trim(), labels: Object.fromEntries(Object.entries(label).filter(([l, v]) => l !== "en" && isStr(v, 200)).map(([l, v]) => [l, v.trim()])) });
  });
  if (raw.offeringType === ENQUIRY_OFFERING_TYPE && svc.requirements.length) warnings.push("requirements on an enquiry-only service are shown as guidance; customers upload nothing to enquire");
  return { svc, errors, warnings };
}

async function currentState(db, id) {
  const service = await db.prepare("SELECT * FROM checkout_services WHERE id = ?").bind(id).first();
  if (!service) return null;
  const all = async (sql) => ((await db.prepare(sql).bind(id).all()).results || []);
  return {
    service,
    i18n: await all("SELECT * FROM checkout_service_i18n WHERE service_id = ? ORDER BY lang"),
    components: await all("SELECT * FROM checkout_price_components WHERE service_id = ? ORDER BY display_order"),
    requirements: await all("SELECT * FROM checkout_service_requirements WHERE service_id = ? ORDER BY display_order"),
    orders: (await db.prepare("SELECT COUNT(*) AS n FROM checkout_orders WHERE service_id = ?").bind(id).first()).n,
  };
}

const money = (c) => (c === null || c === undefined ? "—" : `₱${(c / 100).toFixed(2)}`);

function describeChanges(svc, cur) {
  if (!cur) return ["new service"];
  const s = cur.service, out = [];
  if (s.offering_type !== svc.offeringType) out.push(`type ${s.offering_type} → ${svc.offeringType}`);
  if (s.service_slug !== svc.serviceSlug) out.push(`category ${s.service_slug} → ${svc.serviceSlug}`);
  if ((s.bi_form_id || "") !== svc.biFormId) out.push(`form ${s.bi_form_id || "—"} → ${svc.biFormId || "—"}`);
  if ((s.government_charges || "included") !== svc.governmentCharges) out.push(`government charges ${s.government_charges || "included"} → ${svc.governmentCharges}`);
  if ((s.processing_basis || null) !== (svc.processingBasis || null)) out.push(`processing basis ${s.processing_basis || "—"} → ${svc.processingBasis || "—"}`);
  if (svc.tiers) for (const t of PROCESSING_TIERS) {
    const a = { e: !!s[`${t}_enabled`], p: s[`${t}_price_php_centavos`], mn: s[`${t}_min_business_days`], mx: s[`${t}_max_business_days`] };
    const b = svc.tiers[t];
    if (a.e !== b.enabled || a.p !== b.priceCentavos || a.mn !== b.minDays || a.mx !== b.maxDays) out.push(`${t}: ${a.e ? `${money(a.p)}, ${a.mn}–${a.mx} days` : "off"} → ${b.enabled ? `${money(b.priceCentavos)}, ${b.minDays}–${b.maxDays} days` : "off"}`);
  }
  if (svc.components) {
    const before = cur.components.map((c) => `${c.component_type}:${c.label}:${c.amount_php_centavos}`).join("|");
    const after = svc.components.map((c) => `${c.type}:${c.label}:${c.amountPhpCentavos}`).join("|");
    if (before !== after) out.push(`price ${money(cur.components.reduce((t, c) => t + c.amount_php_centavos, 0))} → ${money(svc.components.reduce((t, c) => t + (c.amountPhpCentavos || 0), 0))}`);
  }
  const en = cur.i18n.find((r) => r.lang === "en");
  if (!en || en.title !== svc.content.en.title || en.short_description !== svc.content.en.shortDescription || en.eligibility_text !== svc.content.en.eligibilityText) out.push("English content");
  const sameLang = (l) => { const r = cur.i18n.find((x) => x.lang === l); const c = svc.content[l]; return r && r.title === c.title && r.short_description === c.shortDescription && r.eligibility_text === c.eligibilityText && (r.notices_text || null) === c.noticesText && (r.post_purchase_instructions || null) === c.postPurchaseInstructions && (r.price_label || null) === c.priceLabel && (r.processing_note || null) === c.processingNote && (r.express_note || null) === c.expressNote && (r.regular_note || null) === c.regularNote && (r.inclusions_text || null) === c.inclusionsText && (r.exclusions_text || null) === c.exclusionsText && (r.translation_source || null) === c.translationSource && (r.linguistic_verification || "unverified") === c.linguisticVerification; };
  const langs = LANGS.filter((l) => svc.content[l] && !sameLang(l) && (l !== "en" || !out.includes("English content")));
  if (langs.length) out.push(`content: ${langs.join(", ")}`);
  const reqBefore = cur.requirements.filter((r) => r.active).map((r) => `${r.kind || ""}:${r.label_en}`).join("|");
  const reqAfter = svc.requirements.map((r) => `${r.kind || ""}:${r.labelEn}`).join("|");
  if (reqBefore !== reqAfter) out.push(`supporting documents (${svc.requirements.length})`);
  return out;
}

/** Validates the whole file against the catalogue; writes nothing. */
export async function validateImport(db, text) {
  let payload;
  try { payload = JSON.parse(text); } catch (e) { return { ok: false, fileErrors: [`Not valid JSON: ${e.message}`], rows: [] }; }
  const fileErrors = [];
  if (!payload || payload.formatVersion !== IMPORT_FORMAT_VERSION) fileErrors.push(`formatVersion must be ${IMPORT_FORMAT_VERSION}`);
  const list = payload && Array.isArray(payload.services) ? payload.services : [];
  if (!list.length) fileErrors.push("services: no services in the file");
  if (list.length > MAX_SERVICES) fileErrors.push(`services: at most ${MAX_SERVICES} per import`);
  const rows = [];
  const seenId = new Map(), seenTitle = new Map(), seenForm = new Map();
  const existingTitles = new Map(((await db.prepare("SELECT service_id, title FROM checkout_service_i18n WHERE lang = 'en'").all()).results || []).map((r) => [r.title.trim().toLowerCase(), r.service_id]));
  const existingForms = ((await db.prepare("SELECT id, bi_form_id FROM checkout_services WHERE offering_type = 'document_automated' AND offering_status != 'archived'").all()).results || []);
  // display order: duplicates within the file or with services the file leaves alone
  const fileIds = new Set(list.map((x) => x && x.id));
  const orderOwners = new Map();
  for (const r of ((await db.prepare("SELECT id, display_order FROM checkout_services WHERE offering_status != 'archived'").all()).results || [])) if (!fileIds.has(r.id)) orderOwners.set(r.display_order, r.id);
  for (let i = 0; i < list.length && i < MAX_SERVICES; i++) {
    const rawId = list[i] && typeof list[i].id === "string" && /^[a-z0-9][a-z0-9-]{2,63}$/.test(list[i].id) ? list[i].id : null;
    const cur = rawId ? await currentState(db, rawId) : null;
    const { svc, errors, warnings } = checkService(list[i], i, cur);
    const row = { index: i, id: svc && svc.id, title: svc && svc.content.en ? svc.content.en.title : null, errors, warnings, action: "create", changes: [] };
    if (svc && svc.id) {
      if (seenId.has(svc.id)) errors.push(`duplicate id — also services[${seenId.get(svc.id)}]`); else seenId.set(svc.id, i);
      const t = row.title && row.title.toLowerCase();
      if (t) {
        if (seenTitle.has(t)) errors.push(`duplicate English title — also services[${seenTitle.get(t)}]`); else seenTitle.set(t, i);
        const other = existingTitles.get(t);
        if (other && other !== svc.id) warnings.push(`an existing service (${other}) already has this English title — possible duplicate`);
      }
      if (Number.isInteger(list[i].displayOrder)) {
        const owner = orderOwners.get(list[i].displayOrder);
        if (owner) warnings.push(`displayOrder ${list[i].displayOrder} is also used by ${owner}`);
        else orderOwners.set(list[i].displayOrder, svc.id);
      }
      if (svc.offeringType === "document_automated" && svc.biFormId) {
        if (seenForm.has(svc.biFormId)) warnings.push(`form ${svc.biFormId} is also used by services[${seenForm.get(svc.biFormId)}]`); else seenForm.set(svc.biFormId, i);
        const other = existingForms.find((f) => f.bi_form_id === svc.biFormId && f.id !== svc.id);
        if (other) warnings.push(`existing service ${other.id} already uses form ${svc.biFormId}`);
      }
      if (cur) {
        if (!UPDATABLE.includes(cur.service.offering_status)) { row.action = "blocked"; errors.push(`existing service is "${cur.service.offering_status}" — approved or live offerings are changed on their own catalogue page (set it to draft or paused first)`); }
        else {
          row.changes = describeChanges(svc, cur);
          row.action = row.changes.length ? "update" : "unchanged";
          if (row.action === "update" && cur.service.approved_at) warnings.push(`was approved ${cur.service.approved_at} by ${cur.service.approved_by_staff_email}; the import clears that approval — approve the new details again`);
        }
      } else row.changes = ["new service"];
    }
    rows.push(row);
  }
  const ok = !fileErrors.length && rows.every((r) => !r.errors.length);
  return { ok, fileErrors, rows, counts: { create: rows.filter((r) => r.action === "create").length, update: rows.filter((r) => r.action === "update").length, unchanged: rows.filter((r) => r.action === "unchanged").length, blocked: rows.filter((r) => r.action === "blocked").length, errors: rows.filter((r) => r.errors.length).length, warnings: rows.reduce((t, r) => t + r.warnings.length, 0) }, payload };
}

export async function createImportPreview(db, { filename, text, staffEmail }) {
  if (text.length > 2 * 1024 * 1024) throw new HttpError(413, "The catalogue file is larger than 2 MB.");
  const v = await validateImport(db, text);
  const id = newId();
  await db.prepare("INSERT INTO catalogue_imports (id, filename, sha256, payload_json, summary_json, uploaded_by_staff_email) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, String(filename || "catalogue.json").slice(0, 120), await sha256Hex(text), text, JSON.stringify({ ok: v.ok, fileErrors: v.fileErrors, rows: v.rows, counts: v.counts }), staffEmail).run();
  return { id, ...v };
}

/** Applies a previewed import in one atomic D1 batch. */
export async function applyImport(db, importId, staffEmail) {
  const imp = await db.prepare("SELECT * FROM catalogue_imports WHERE id = ?").bind(importId).first();
  if (!imp) throw new HttpError(404, "Import not found");
  if (imp.status !== "previewed") throw new HttpError(409, `This import is already ${imp.status}.`);
  // re-validated against the catalogue as it is now (it may have changed since the preview)
  const v = await validateImport(db, imp.payload_json);
  if (!v.ok) throw new HttpError(409, "The catalogue changed since the preview or the file has errors — upload it again to see the current preview.");
  const stmts = [], snapshot = { created: [], updated: [] };
  const reason = `Catalogue import ${importId.slice(0, 8)} (${imp.filename})`;
  for (const raw of v.payload.services) {
    const cur = await currentState(db, raw.id);
    const { svc } = checkService(raw, 0, cur);
    const row = v.rows.find((r) => r.id === svc.id);
    if (row.action === "unchanged") continue;
    if (cur) {
      snapshot.updated.push({ id: svc.id, service: cur.service, i18n: cur.i18n, components: cur.components, requirements: cur.requirements.map((r) => ({ id: r.id, active: r.active })) });
      // inactive draft; an earlier approval no longer covers the imported details
      stmts.push(db.prepare(`UPDATE checkout_services SET service_slug = ?, bi_form_id = ?, offering_type = ?, service_group = ?, customer_price_label = ?, supports_delivery = ?, display_order = ?, government_charges = ?, processing_basis = ?,
          offering_status = 'draft', active = 0, approved_at = NULL, approved_by_staff_email = NULL,
          approval_invalidated_at = datetime('now'), approval_invalidated_by = ?, approval_invalidated_reason = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(svc.serviceSlug, svc.biFormId, svc.offeringType, svc.serviceGroup, svc.customerPriceLabel, svc.supportsDelivery ? 1 : 0, svc.displayOrder, svc.governmentCharges, svc.processingBasis, staffEmail, cur.service.approved_at ? reason : null, svc.id));
    } else {
      snapshot.created.push(svc.id);
      stmts.push(db.prepare(`INSERT INTO checkout_services (id, service_slug, bi_form_id, offering_type, service_group, customer_price_label, supports_delivery, display_order, government_charges, processing_basis, active, offering_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'draft')`)
        .bind(svc.id, svc.serviceSlug, svc.biFormId, svc.offeringType, svc.serviceGroup, svc.customerPriceLabel, svc.supportsDelivery ? 1 : 0, svc.displayOrder, svc.governmentCharges, svc.processingBasis));
    }
    if (svc.tiers) {
      const t = svc.tiers;
      stmts.push(db.prepare(`UPDATE checkout_services SET express_enabled = ?, express_price_php_centavos = ?, express_min_business_days = ?, express_max_business_days = ?,
          regular_enabled = ?, regular_price_php_centavos = ?, regular_min_business_days = ?, regular_max_business_days = ?, regular_price_migrated_from_legacy = 0 WHERE id = ?`)
        .bind(t.express.enabled ? 1 : 0, t.express.priceCentavos, t.express.minDays, t.express.maxDays, t.regular.enabled ? 1 : 0, t.regular.priceCentavos, t.regular.minDays, t.regular.maxDays, svc.id));
      stmts.push(db.prepare("DELETE FROM checkout_price_components WHERE service_id = ?").bind(svc.id));
      const hist = PROCESSING_TIERS.filter((k) => t[k].enabled).map((k) => ({ type: `${k}_processing`, label: `${k === "express" ? "Express" : "Regular"} Processing (${t[k].minDays}–${t[k].maxDays} business days)`, amountPhpCentavos: t[k].priceCentavos }));
      stmts.push(db.prepare("INSERT INTO checkout_price_history (id, service_id, components_json, total_php_centavos, changed_by_staff_email, reason) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(newId(), svc.id, JSON.stringify(hist), Math.min(...hist.map((h) => h.amountPhpCentavos)), staffEmail, reason));
    } else {
      stmts.push(db.prepare("DELETE FROM checkout_price_components WHERE service_id = ?").bind(svc.id));
      svc.components.forEach((c, i) => stmts.push(db.prepare("INSERT INTO checkout_price_components (id, service_id, component_type, label, amount_php_centavos, display_order) VALUES (?, ?, ?, ?, ?, ?)").bind(newId(), svc.id, c.type, c.label, c.amountPhpCentavos, i)));
      if (svc.components.length) stmts.push(db.prepare("INSERT INTO checkout_price_history (id, service_id, components_json, total_php_centavos, changed_by_staff_email, reason) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(newId(), svc.id, JSON.stringify(svc.components), svc.components.reduce((s2, c) => s2 + c.amountPhpCentavos, 0), staffEmail, reason));
    }
    // content: owner-approved text in every supplied language (manual, never machine-regenerated)
    for (const lang of LANGS) {
      const c = svc.content[lang];
      if (!c) continue;
      // published (translation_status 'ready'); provenance and native-speaker
      // verification recorded separately -- never implied by publication
      stmts.push(db.prepare(`INSERT INTO checkout_service_i18n (service_id, lang, title, short_description, eligibility_text, notices_text, post_purchase_instructions, price_label, processing_note, express_note, regular_note, inclusions_text, exclusions_text,
            translation_source, linguistic_verification, linguistic_verified_by, linguistic_verified_at, auto_generated, translation_status, needs_review)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'native_speaker_verified' THEN datetime('now') END, 0, 'ready', 0)
          ON CONFLICT(service_id, lang) DO UPDATE SET title = excluded.title, short_description = excluded.short_description, eligibility_text = excluded.eligibility_text,
            notices_text = excluded.notices_text, post_purchase_instructions = excluded.post_purchase_instructions, price_label = excluded.price_label, processing_note = excluded.processing_note,
            express_note = excluded.express_note, regular_note = excluded.regular_note, inclusions_text = excluded.inclusions_text, exclusions_text = excluded.exclusions_text, translation_source = excluded.translation_source, linguistic_verification = excluded.linguistic_verification,
            linguistic_verified_by = excluded.linguistic_verified_by, linguistic_verified_at = excluded.linguistic_verified_at,
            auto_generated = 0, translation_status = 'ready', generated_at = NULL, needs_review = 0, review_changed_fields = NULL`)
        .bind(svc.id, lang, c.title, c.shortDescription, c.eligibilityText, c.noticesText, c.postPurchaseInstructions, c.priceLabel, c.processingNote, c.expressNote, c.regularNote, c.inclusionsText, c.exclusionsText,
          c.translationSource, c.linguisticVerification, c.linguisticVerifiedBy, c.linguisticVerification));
    }
    // supporting documents: earlier ones deactivated (kept for existing requests), the file's set added
    stmts.push(db.prepare("UPDATE checkout_service_requirements SET active = 0, updated_at = datetime('now') WHERE service_id = ? AND active = 1").bind(svc.id));
    svc.requirements.forEach((r, i) => stmts.push(db.prepare("INSERT INTO checkout_service_requirements (id, service_id, label_en, labels_json, display_order, created_by_staff_email, kind, photo_spec) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(`imp-${importId.slice(0, 8)}-${newId().slice(0, 12)}`, svc.id, r.labelEn, JSON.stringify(r.labels), (i + 1) * 10, staffEmail, r.kind, r.photoSpec)));
  }
  stmts.push(db.prepare("UPDATE catalogue_imports SET status = 'applied', snapshot_json = ?, applied_by_staff_email = ?, applied_at = datetime('now') WHERE id = ? AND status = 'previewed'").bind(JSON.stringify(snapshot), staffEmail, importId));
  await db.batch(stmts); // atomic: all or nothing
  return { created: snapshot.created.length, updated: snapshot.updated.length };
}

/** Restores the before-state of an applied import (live services are left alone and reported). */
export async function rollbackImport(db, importId, staffEmail) {
  const imp = await db.prepare("SELECT * FROM catalogue_imports WHERE id = ?").bind(importId).first();
  if (!imp) throw new HttpError(404, "Import not found");
  if (imp.status !== "applied") throw new HttpError(409, `Only an applied import can be rolled back (this one is ${imp.status}).`);
  // only the most recently applied import can be undone (ties within the
  // same second are ordered by insertion)
  const later = await db.prepare("SELECT id FROM catalogue_imports WHERE status = 'applied' AND id != ? AND (applied_at > ? OR (applied_at = ? AND rowid > (SELECT rowid FROM catalogue_imports WHERE id = ?))) LIMIT 1").bind(importId, imp.applied_at, imp.applied_at, importId).first();
  if (later) throw new HttpError(409, "A later import has been applied — roll that one back first.");
  const snap = JSON.parse(imp.snapshot_json || "{}");
  const stmts = [], report = { deleted: [], archived: [], restored: [], skippedLive: [] };
  const reason = `Rollback of catalogue import ${importId.slice(0, 8)}`;
  const deactivateImported = (id) => stmts.push(db.prepare("UPDATE checkout_service_requirements SET active = 0 WHERE service_id = ? AND id LIKE ?").bind(id, `imp-${importId.slice(0, 8)}-%`));
  for (const id of snap.created || []) {
    const s = await getServiceById(db, id);
    if (!s) continue;
    if (s.active) { report.skippedLive.push(id); continue; }
    const orders = (await db.prepare("SELECT COUNT(*) AS n FROM checkout_orders WHERE service_id = ?").bind(id).first()).n;
    if (orders) { // keep for the order records; never offered again
      stmts.push(db.prepare("UPDATE checkout_services SET offering_status = 'archived', active = 0, updated_at = datetime('now') WHERE id = ?").bind(id));
      deactivateImported(id);
      report.archived.push(id);
    } else {
      for (const t of ["checkout_service_requirements", "checkout_price_components", "checkout_price_history", "checkout_service_i18n"]) stmts.push(db.prepare(`DELETE FROM ${t} WHERE service_id = ?`).bind(id));
      stmts.push(db.prepare("DELETE FROM checkout_services WHERE id = ?").bind(id));
      report.deleted.push(id);
    }
  }
  for (const u of snap.updated || []) {
    const s = await getServiceById(db, u.id);
    if (!s) continue;
    if (s.active) { report.skippedLive.push(u.id); continue; }
    const o = u.service;
    const cols = Object.keys(o).filter((k) => !["id", "created_at"].includes(k));
    stmts.push(db.prepare(`UPDATE checkout_services SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...cols.map((k) => o[k]), u.id));
    stmts.push(db.prepare("DELETE FROM checkout_service_i18n WHERE service_id = ?").bind(u.id));
    for (const r of u.i18n) { const k = Object.keys(r); stmts.push(db.prepare(`INSERT INTO checkout_service_i18n (${k.join(", ")}) VALUES (${k.map(() => "?").join(", ")})`).bind(...k.map((x) => r[x]))); }
    stmts.push(db.prepare("DELETE FROM checkout_price_components WHERE service_id = ?").bind(u.id));
    for (const r of u.components) { const k = Object.keys(r); stmts.push(db.prepare(`INSERT INTO checkout_price_components (${k.join(", ")}) VALUES (${k.map(() => "?").join(", ")})`).bind(...k.map((x) => r[x]))); }
    deactivateImported(u.id);
    for (const r of u.requirements) stmts.push(db.prepare("UPDATE checkout_service_requirements SET active = ? WHERE id = ?").bind(r.active, r.id));
    // price history is append-only: the restored price is recorded as a new entry
    const tierPrices = ["express", "regular"].filter((t) => o[`${t}_enabled`] && o[`${t}_price_php_centavos`] !== null).map((t) => o[`${t}_price_php_centavos`]);
    const total = u.components.length ? u.components.reduce((t, c) => t + c.amount_php_centavos, 0) : tierPrices.length ? Math.min(...tierPrices) : 0;
    stmts.push(db.prepare("INSERT INTO checkout_price_history (id, service_id, components_json, total_php_centavos, changed_by_staff_email, reason) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(newId(), u.id, JSON.stringify(u.components.length ? u.components.map((c) => ({ type: c.component_type, label: c.label, amountPhpCentavos: c.amount_php_centavos })) : [{ type: "restored_processing_prices", label: "Express/Regular prices restored", amountPhpCentavos: total }]), total, staffEmail, reason));
    report.restored.push(u.id);
  }
  stmts.push(db.prepare("UPDATE catalogue_imports SET status = 'rolled_back', rolled_back_by_staff_email = ?, rolled_back_at = datetime('now'), rollback_report_json = ? WHERE id = ?").bind(staffEmail, JSON.stringify(report), importId));
  await db.batch(stmts);
  return report;
}

/** The current catalogue in import format (start from it, edit, re-import). */
export async function exportCatalogue(db) {
  const { results: services } = await db.prepare("SELECT * FROM checkout_services ORDER BY display_order, id").all();
  const out = [];
  for (const s of services || []) {
    const st = await currentState(db, s.id);
    const content = {};
    for (const r of st.i18n) content[r.lang] = { title: r.title, shortDescription: r.short_description, eligibilityText: r.eligibility_text, ...(r.notices_text ? { noticesText: r.notices_text } : {}), ...(r.post_purchase_instructions ? { postPurchaseInstructions: r.post_purchase_instructions } : {}),
      ...(r.price_label ? { priceLabel: r.price_label } : {}), ...(r.processing_note ? { processingNote: r.processing_note } : {}), ...(r.express_note ? { expressNote: r.express_note } : {}), ...(r.regular_note ? { regularNote: r.regular_note } : {}),
      ...(r.inclusions_text ? { inclusions: r.inclusions_text.split("\n") } : {}), ...(r.exclusions_text ? { exclusions: r.exclusions_text.split("\n") } : {}),
      ...(r.translation_source ? { translationSource: r.translation_source } : {}), linguisticVerification: r.linguistic_verification || "unverified", ...(r.linguistic_verified_by ? { linguisticVerifiedBy: r.linguistic_verified_by } : {}) };
    const tier = (t) => ({ enabled: !!s[`${t}_enabled`], price: s[`${t}_price_php_centavos`] === null ? null : (s[`${t}_price_php_centavos`] / 100).toFixed(2), minBusinessDays: s[`${t}_min_business_days`], maxBusinessDays: s[`${t}_max_business_days`] });
    out.push({
      id: s.id, serviceSlug: s.service_slug, offeringType: s.offering_type, ...(s.bi_form_id ? { biFormId: s.bi_form_id } : {}),
      ...(s.service_group ? { serviceGroup: s.service_group } : {}), ...(s.customer_price_label ? { customerPriceLabel: s.customer_price_label } : {}),
      supportsDelivery: !!s.supports_delivery, governmentCharges: s.government_charges || "included", ...(s.processing_basis ? { processingBasis: s.processing_basis } : {}), displayOrder: s.display_order,
      ...(usesProcessingTiers(s.offering_type) ? { processing: { express: tier("express"), regular: tier("regular") } } : s.offering_type === ENQUIRY_OFFERING_TYPE ? {} : { priceComponents: st.components.map((c) => ({ type: c.component_type, label: c.label, amount: (c.amount_php_centavos / 100).toFixed(2) })) }),
      content,
      requirements: st.requirements.filter((r) => r.active).map((r) => ({ kind: r.kind === "photo" ? "photo" : "document", ...(r.kind === "photo" ? { photoSpec: r.photo_spec || "2x2" } : {}), label: { en: r.label_en, ...JSON.parse(r.labels_json || "{}") } })),
      _status: { offeringStatus: s.offering_status, active: !!s.active, approvedAt: s.approved_at || null },
    });
  }
  return { formatVersion: IMPORT_FORMAT_VERSION, exportedAt: new Date().toISOString(), services: out };
}
