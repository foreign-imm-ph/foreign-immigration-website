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
import { PHOTO_SPECS } from "../../../bi-forms-library/engine/lib/photo-specs.js";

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
function checkService(raw, idx) {
  const errors = [], warnings = [];
  const where = `services[${idx}]${raw && raw.id ? ` (${raw.id})` : ""}`;
  if (!raw || typeof raw !== "object") return { svc: null, errors: [`${where}: not an object`], warnings };
  const svc = { id: raw.id, serviceSlug: raw.serviceSlug, offeringType: raw.offeringType, biFormId: raw.biFormId || "", serviceGroup: raw.serviceGroup || null, customerPriceLabel: raw.customerPriceLabel || null, supportsDelivery: !!raw.supportsDelivery, governmentCharges: raw.governmentCharges || "included", displayOrder: Number.isInteger(raw.displayOrder) ? raw.displayOrder : 0, tiers: null, components: null, content: {}, requirements: [] };
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(String(raw.id || ""))) errors.push("id: 3–64 lowercase letters, digits or hyphens (stable service ID)");
  if (!SERVICE_SLUGS.has(raw.serviceSlug)) errors.push(`serviceSlug: "${raw.serviceSlug}" is not a website service category (${[...SERVICE_SLUGS].join(", ")})`);
  if (!OFFERING_TYPES.includes(raw.offeringType)) errors.push(`offeringType: one of ${OFFERING_TYPES.join(", ")}`);
  if (raw.offeringType === "document_automated" && !KNOWN_BI_FORM_IDS.includes(svc.biFormId)) errors.push(`biFormId: "${svc.biFormId}" is not an automated form (${KNOWN_BI_FORM_IDS.join(", ")})`);
  if (raw.offeringType !== "document_automated" && svc.biFormId) warnings.push("biFormId is ignored for offerings that are not automated documents");
  if (raw.offeringType !== "document_automated") svc.biFormId = "";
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
  for (const lang of LANGS) {
    const c = content[lang];
    if (!c) { if (lang === "en") errors.push("content.en is required"); else warnings.push(`content.${lang} missing — that language will show no translated listing until it is added`); continue; }
    for (const f of ["title", "shortDescription", "eligibilityText"]) if (!isStr(c[f], f === "title" ? 200 : 2000)) errors.push(`content.${lang}.${f} is required`);
    if (c.noticesText !== undefined && c.noticesText !== null && !isStr(c.noticesText, 2000)) errors.push(`content.${lang}.noticesText must be text`);
    if (c.postPurchaseInstructions !== undefined && c.postPurchaseInstructions !== null && !isStr(c.postPurchaseInstructions, 2000)) errors.push(`content.${lang}.postPurchaseInstructions must be text`);
    svc.content[lang] = { title: (c.title || "").trim(), shortDescription: (c.shortDescription || "").trim(), eligibilityText: (c.eligibilityText || "").trim(), noticesText: c.noticesText ? c.noticesText.trim() : null, postPurchaseInstructions: c.postPurchaseInstructions ? c.postPurchaseInstructions.trim() : null };
  }
  if (content.en && !content.en.postPurchaseInstructions && raw.offeringType !== ENQUIRY_OFFERING_TYPE) warnings.push("content.en.postPurchaseInstructions missing — customers get no 'what happens next' text");

  // supporting documents
  (Array.isArray(raw.requirements) ? raw.requirements : []).forEach((r, i) => {
    const kind = (r && r.kind) || "document";
    if (!["document", "photo"].includes(kind)) errors.push(`requirements[${i}].kind: document or photo`);
    if (kind === "photo" && !PHOTO_SPECS[(r && r.photoSpec) || "2x2"]) errors.push(`requirements[${i}].photoSpec: ${Object.keys(PHOTO_SPECS).join(", ")}`);
    const label = (r && r.label) || {};
    if (!isStr(label.en, 200)) errors.push(`requirements[${i}].label.en is required`);
    for (const l of Object.keys(label)) if (!LANGS.includes(l)) errors.push(`requirements[${i}].label.${l}: unsupported language`);
    svc.requirements.push({ kind: kind === "photo" ? "photo" : null, photoSpec: kind === "photo" ? (r.photoSpec || "2x2") : null, labelEn: (label.en || "").trim(), labels: Object.fromEntries(Object.entries(label).filter(([l, v]) => l !== "en" && isStr(v, 200)).map(([l, v]) => [l, v.trim()])) });
  });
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
  const langs = LANGS.filter((l) => l !== "en" && svc.content[l] && JSON.stringify(cur.i18n.find((r) => r.lang === l)?.title) !== JSON.stringify(svc.content[l].title));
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
  for (let i = 0; i < list.length && i < MAX_SERVICES; i++) {
    const { svc, errors, warnings } = checkService(list[i], i);
    const row = { index: i, id: svc && svc.id, title: svc && svc.content.en ? svc.content.en.title : null, errors, warnings, action: "create", changes: [] };
    if (svc && svc.id) {
      if (seenId.has(svc.id)) errors.push(`duplicate id — also services[${seenId.get(svc.id)}]`); else seenId.set(svc.id, i);
      const t = row.title && row.title.toLowerCase();
      if (t) {
        if (seenTitle.has(t)) errors.push(`duplicate English title — also services[${seenTitle.get(t)}]`); else seenTitle.set(t, i);
        const other = existingTitles.get(t);
        if (other && other !== svc.id) warnings.push(`an existing service (${other}) already has this English title — possible duplicate`);
      }
      if (svc.offeringType === "document_automated" && svc.biFormId) {
        if (seenForm.has(svc.biFormId)) warnings.push(`form ${svc.biFormId} is also used by services[${seenForm.get(svc.biFormId)}]`); else seenForm.set(svc.biFormId, i);
        const other = existingForms.find((f) => f.bi_form_id === svc.biFormId && f.id !== svc.id);
        if (other) warnings.push(`existing service ${other.id} already uses form ${svc.biFormId}`);
      }
      const cur = await currentState(db, svc.id);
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
    const { svc } = checkService(raw, 0);
    const cur = await currentState(db, svc.id);
    const row = v.rows.find((r) => r.id === svc.id);
    if (row.action === "unchanged") continue;
    if (cur) {
      snapshot.updated.push({ id: svc.id, service: cur.service, i18n: cur.i18n, components: cur.components, requirements: cur.requirements.map((r) => ({ id: r.id, active: r.active })) });
      // inactive draft; an earlier approval no longer covers the imported details
      stmts.push(db.prepare(`UPDATE checkout_services SET service_slug = ?, bi_form_id = ?, offering_type = ?, service_group = ?, customer_price_label = ?, supports_delivery = ?, display_order = ?, government_charges = ?,
          offering_status = 'draft', active = 0, approved_at = NULL, approved_by_staff_email = NULL, updated_at = datetime('now') WHERE id = ?`)
        .bind(svc.serviceSlug, svc.biFormId, svc.offeringType, svc.serviceGroup, svc.customerPriceLabel, svc.supportsDelivery ? 1 : 0, svc.displayOrder, svc.governmentCharges, svc.id));
    } else {
      snapshot.created.push(svc.id);
      stmts.push(db.prepare(`INSERT INTO checkout_services (id, service_slug, bi_form_id, offering_type, service_group, customer_price_label, supports_delivery, display_order, government_charges, active, offering_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'draft')`)
        .bind(svc.id, svc.serviceSlug, svc.biFormId, svc.offeringType, svc.serviceGroup, svc.customerPriceLabel, svc.supportsDelivery ? 1 : 0, svc.displayOrder, svc.governmentCharges));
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
      stmts.push(db.prepare(`INSERT INTO checkout_service_i18n (service_id, lang, title, short_description, eligibility_text, notices_text, post_purchase_instructions, auto_generated, translation_status, needs_review)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ready', 0)
          ON CONFLICT(service_id, lang) DO UPDATE SET title = excluded.title, short_description = excluded.short_description, eligibility_text = excluded.eligibility_text,
            notices_text = excluded.notices_text, post_purchase_instructions = excluded.post_purchase_instructions, auto_generated = 0, translation_status = 'ready', generated_at = NULL, needs_review = 0, review_changed_fields = NULL`)
        .bind(svc.id, lang, c.title, c.shortDescription, c.eligibilityText, c.noticesText, c.postPurchaseInstructions));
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
    for (const r of st.i18n) content[r.lang] = { title: r.title, shortDescription: r.short_description, eligibilityText: r.eligibility_text, ...(r.notices_text ? { noticesText: r.notices_text } : {}), ...(r.post_purchase_instructions ? { postPurchaseInstructions: r.post_purchase_instructions } : {}) };
    const tier = (t) => ({ enabled: !!s[`${t}_enabled`], price: s[`${t}_price_php_centavos`] === null ? null : (s[`${t}_price_php_centavos`] / 100).toFixed(2), minBusinessDays: s[`${t}_min_business_days`], maxBusinessDays: s[`${t}_max_business_days`] });
    out.push({
      id: s.id, serviceSlug: s.service_slug, offeringType: s.offering_type, ...(s.bi_form_id ? { biFormId: s.bi_form_id } : {}),
      ...(s.service_group ? { serviceGroup: s.service_group } : {}), ...(s.customer_price_label ? { customerPriceLabel: s.customer_price_label } : {}),
      supportsDelivery: !!s.supports_delivery, governmentCharges: s.government_charges || "included", displayOrder: s.display_order,
      ...(usesProcessingTiers(s.offering_type) ? { processing: { express: tier("express"), regular: tier("regular") } } : s.offering_type === ENQUIRY_OFFERING_TYPE ? {} : { priceComponents: st.components.map((c) => ({ type: c.component_type, label: c.label, amount: (c.amount_php_centavos / 100).toFixed(2) })) }),
      content,
      requirements: st.requirements.filter((r) => r.active).map((r) => ({ kind: r.kind === "photo" ? "photo" : "document", ...(r.kind === "photo" ? { photoSpec: r.photo_spec || "2x2" } : {}), label: { en: r.label_en, ...JSON.parse(r.labels_json || "{}") } })),
      _status: { offeringStatus: s.offering_status, active: !!s.active, approvedAt: s.approved_at || null },
    });
  }
  return { formatVersion: IMPORT_FORMAT_VERSION, exportedAt: new Date().toISOString(), services: out };
}
