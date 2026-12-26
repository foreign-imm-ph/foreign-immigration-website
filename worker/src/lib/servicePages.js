// Service-page layouts (Dec 2026): a block list per service with a private
// draft and a published version, revisions, and short-lived preview links.
//
// Editorial blocks (headings, text, photographs, galleries, cards, FAQs,
// notices, dividers, spacing) carry their own per-language text. Data
// blocks (order panel, eligibility, included / not included, documents)
// show the service's own catalogue fields, so their wording can only be
// changed on the catalogue page, where changes to approved terms clear the
// approval. The order panel -- price, processing time and what it covers,
// government charges, delivery, notices and the order or enquiry action --
// is mandatory: it can be moved but not removed, and the server refuses a
// layout without exactly one.
import { HttpError } from "./storage.js";
import { newId, newToken, sha256Hex } from "./crypto.js";

export const LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
const EDITORIAL = ["heading", "text", "image", "gallery", "image_text", "cards", "faq", "notice", "divider", "spacer"];
const DATA = ["order", "eligibility", "scope", "requirements"];
export const BLOCK_TYPES = [...EDITORIAL, ...DATA];
export const LOCKED_TYPES = ["order"];
const MAX_BLOCKS = 60;
const ENUMS = {
  width: ["full", "half"], align: ["left", "center", "right"], size: ["small", "medium", "large", "full"],
  aspect: ["original", "16:9", "4:3", "1:1", "3:4"], tone: ["info", "warning"], space: ["s", "m", "l"],
  columns: [2, 3, 4], imageSide: ["left", "right"], level: [2, 3],
};
// per-language text fields per block type, with limits
const TEXT_FIELDS = {
  heading: { text: 200 }, text: { body: 6000 }, image: { alt: 300, caption: 300 }, image_text: { heading: 200, body: 4000, alt: 300, caption: 300 },
  notice: { title: 200, body: 2000 }, gallery: {}, cards: {}, faq: {}, divider: {}, spacer: {},
  order: {}, eligibility: { heading: 200 }, scope: { heading: 200 }, requirements: { heading: 200 },
};
const ITEM_FIELDS = { gallery: { alt: 300, caption: 300 }, cards: { title: 200, body: 1500 }, faq: { q: 300, a: 3000 } };
const ITEM_MAX = { gallery: 24, cards: 12, faq: 30 };
const PROVENANCE = ["staff", "machine", "owner_approved_ai", "professional"];

export function defaultLayout() {
  return { version: 1, cover: null, blocks: [
    { id: "b-order", type: "order" }, { id: "b-eligibility", type: "eligibility" }, { id: "b-scope", type: "scope" }, { id: "b-requirements", type: "requirements" },
  ], languages: {} };
}

function cleanText(obj, fields, where, problems) {
  const out = {};
  if (obj === undefined || obj === null) return out;
  if (typeof obj !== "object") { problems.push(`${where}: text must be per language`); return out; }
  for (const [lang, vals] of Object.entries(obj)) {
    if (!LANGS.includes(lang)) { problems.push(`${where}: unsupported language ${lang}`); continue; }
    if (!vals || typeof vals !== "object") continue;
    const o = {};
    for (const [f, max] of Object.entries(fields)) {
      const v = vals[f];
      if (v === undefined || v === null || v === "") continue;
      if (typeof v !== "string") { problems.push(`${where}.${lang}.${f} must be text`); continue; }
      if (v.length > max) problems.push(`${where}.${lang}.${f} is longer than ${max} characters`);
      o[f] = v.slice(0, max);
    }
    if (Object.keys(o).length) out[lang] = o;
  }
  return out;
}
// links in rich text: https, http, mailto, tel, or a site-relative path only
export function unsafeLinks(text) {
  return [...String(text || "").matchAll(/\[([^\]]*)\]\(([^)\s]*)\)/g)].map((m) => m[2]).filter((u) => !/^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d\s-]+|\/[^\s/][^\s]*|\/)$/i.test(u));
}

/** Validates and normalises a layout; throws a 400 listing every problem. */
export async function validateLayout(db, layout) {
  const problems = [];
  if (!layout || typeof layout !== "object" || !Array.isArray(layout.blocks)) throw new HttpError(400, "The page layout is not valid.");
  if (layout.blocks.length > MAX_BLOCKS) problems.push(`at most ${MAX_BLOCKS} blocks`);
  const mediaIds = new Set();
  const ids = new Set();
  const out = { version: 1, cover: null, blocks: [], languages: {} };
  if (layout.cover && layout.cover.mediaId) { out.cover = { mediaId: String(layout.cover.mediaId), text: cleanText(layout.cover.text, { alt: 300 }, "cover", problems) }; mediaIds.add(out.cover.mediaId); }
  layout.blocks.slice(0, MAX_BLOCKS).forEach((b, i) => {
    const where = `block ${i + 1}${b && b.type ? ` (${b.type})` : ""}`;
    if (!b || !BLOCK_TYPES.includes(b.type)) { problems.push(`${where}: unknown block type`); return; }
    let id = typeof b.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.id) ? b.id : `b-${newId().slice(0, 8)}`;
    if (ids.has(id)) id = `b-${newId().slice(0, 8)}`;
    ids.add(id);
    const nb = { id, type: b.type };
    for (const [k, allowed] of Object.entries(ENUMS)) {
      if (b[k] === undefined) continue;
      if (!allowed.includes(b[k])) problems.push(`${where}: ${k} must be one of ${allowed.join(", ")}`); else nb[k] = b[k];
    }
    nb.text = cleanText(b.text, TEXT_FIELDS[b.type], where, problems);
    if (b.type === "text" || b.type === "image_text" || b.type === "notice") for (const [lang, t] of Object.entries(nb.text)) { const bad = unsafeLinks(t.body); if (bad.length) problems.push(`${where}.${lang}: links must start with https://, mailto:, tel: or / (${bad.join(", ")})`); }
    if (["image", "image_text"].includes(b.type)) {
      if (b.mediaId) { nb.mediaId = String(b.mediaId); mediaIds.add(nb.mediaId); }
      if (b.localeMedia && typeof b.localeMedia === "object") {
        nb.localeMedia = {};
        for (const [lang, mid] of Object.entries(b.localeMedia)) if (LANGS.includes(lang) && mid) { nb.localeMedia[lang] = String(mid); mediaIds.add(String(mid)); }
      }
    }
    if (ITEM_FIELDS[b.type]) {
      const items = Array.isArray(b.items) ? b.items : [];
      if (items.length > ITEM_MAX[b.type]) problems.push(`${where}: at most ${ITEM_MAX[b.type]} items`);
      nb.items = items.slice(0, ITEM_MAX[b.type]).map((it, k) => {
        const ni = { text: cleanText(it && it.text, ITEM_FIELDS[b.type], `${where} item ${k + 1}`, problems) };
        if (b.type === "gallery") { if (!it || !it.mediaId) problems.push(`${where} item ${k + 1}: choose a photograph`); else { ni.mediaId = String(it.mediaId); mediaIds.add(ni.mediaId); } }
        if (b.type === "faq") for (const [lang, t] of Object.entries(ni.text)) { const bad = unsafeLinks(t.a); if (bad.length) problems.push(`${where} item ${k + 1}.${lang}: unsafe link`); }
        return ni;
      });
    }
    out.blocks.push(nb);
  });
  const orders = out.blocks.filter((b) => b.type === "order").length;
  if (orders !== 1) problems.push(orders ? "the page can have only one order panel" : "the order panel (price, processing time, government charges, delivery, notices and the order button) cannot be removed");
  if (layout.languages && typeof layout.languages === "object") {
    for (const [lang, p] of Object.entries(layout.languages)) {
      if (!LANGS.includes(lang) || !p || typeof p !== "object") continue;
      const source = PROVENANCE.includes(p.source) ? p.source : "staff";
      const verified = p.verification === "native_speaker_verified" && typeof p.verifiedBy === "string" && p.verifiedBy.trim();
      out.languages[lang] = { source, verification: verified ? "native_speaker_verified" : "unverified", ...(verified ? { verifiedBy: p.verifiedBy.trim().slice(0, 120), verifiedAt: String(p.verifiedAt || "").slice(0, 30) || null } : {}) };
    }
  }
  if (mediaIds.size) {
    const list = [...mediaIds];
    const found = new Set(((await db.prepare(`SELECT id FROM marketing_media WHERE archived_at IS NULL AND id IN (${list.map(() => "?").join(",")})`).bind(...list).all()).results || []).map((r) => r.id));
    for (const m of list) if (!found.has(m)) problems.push(`photograph ${m} is not in the photo library (or was archived)`);
  }
  if (problems.length) throw new HttpError(400, `The page cannot be saved: ${problems.slice(0, 12).join("; ")}${problems.length > 12 ? ` (and ${problems.length - 12} more)` : ""}.`);
  return out;
}

export async function getPageRow(db, serviceId) {
  return db.prepare("SELECT * FROM service_pages WHERE service_id = ?").bind(serviceId).first();
}

export async function saveDraft(db, serviceId, layout, staffEmail, { revision = false } = {}) {
  const clean = await validateLayout(db, layout);
  const json = JSON.stringify(clean);
  await db.prepare(`INSERT INTO service_pages (service_id, draft_json, draft_updated_by, draft_updated_at) VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(service_id) DO UPDATE SET draft_json = excluded.draft_json, draft_updated_by = excluded.draft_updated_by, draft_updated_at = excluded.draft_updated_at`).bind(serviceId, json, staffEmail).run();
  if (revision) await addRevision(db, serviceId, "saved", json, staffEmail);
  return clean;
}
async function addRevision(db, serviceId, action, json, staffEmail) {
  await db.prepare("INSERT INTO service_page_revisions (id, service_id, action, layout_json, staff_email) VALUES (?, ?, ?, ?, ?)").bind(newId(), serviceId, action, json, staffEmail).run();
}
export async function publishDraft(db, serviceId, staffEmail) {
  const row = await getPageRow(db, serviceId);
  if (!row || !row.draft_json) throw new HttpError(409, "Save a draft before publishing.");
  const clean = await validateLayout(db, JSON.parse(row.draft_json)); // media may have been archived since
  const json = JSON.stringify(clean);
  await db.prepare("UPDATE service_pages SET published_json = ?, published_by = ?, published_at = datetime('now') WHERE service_id = ?").bind(json, staffEmail, serviceId).run();
  await addRevision(db, serviceId, "published", json, staffEmail);
}
export async function unpublish(db, serviceId, staffEmail) {
  const row = await getPageRow(db, serviceId);
  if (!row || !row.published_json) return;
  await db.prepare("UPDATE service_pages SET published_json = NULL, published_by = ?, published_at = NULL WHERE service_id = ?").bind(staffEmail, serviceId).run();
  await addRevision(db, serviceId, "unpublished", row.published_json, staffEmail);
}
export async function revertDraft(db, serviceId, revisionId, staffEmail) {
  const rev = await db.prepare("SELECT * FROM service_page_revisions WHERE id = ? AND service_id = ?").bind(revisionId, serviceId).first();
  if (!rev) throw new HttpError(404, "Revision not found");
  await saveDraft(db, serviceId, JSON.parse(rev.layout_json), staffEmail);
  await addRevision(db, serviceId, "reverted", rev.layout_json, staffEmail);
}
export async function listRevisions(db, serviceId) {
  const { results } = await db.prepare("SELECT id, action, staff_email, created_at FROM service_page_revisions WHERE service_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50").bind(serviceId).all();
  return results || [];
}

const PREVIEW_MINUTES = 60;
export async function createPreviewToken(db, serviceId, staffEmail) {
  const token = newToken();
  await db.prepare("DELETE FROM service_page_previews WHERE expires_at < datetime('now')").run();
  await db.prepare(`INSERT INTO service_page_previews (token_hash, service_id, created_by_staff_email, expires_at) VALUES (?, ?, ?, datetime('now', '+${PREVIEW_MINUTES} minutes'))`).bind(await sha256Hex(token), serviceId, staffEmail).run();
  return token;
}
export async function previewTokenValid(db, serviceId, token) {
  if (!token || token.length < 20) return false;
  const r = await db.prepare("SELECT 1 FROM service_page_previews WHERE token_hash = ? AND service_id = ? AND expires_at > datetime('now')").bind(await sha256Hex(token), serviceId).first();
  return !!r;
}

/** Customer view of a layout in one language: text resolved with English fallback, photographs as URLs. */
export async function resolveLayout(db, layout, lang, apiBase) {
  const { getMedia, mediaUrls } = await import("./marketingMedia.js");
  const cache = new Map();
  const media = async (id, alt) => {
    if (!id) return null;
    if (!cache.has(id)) cache.set(id, await getMedia(db, id));
    const m = cache.get(id);
    if (!m || m.archived) return null;
    return { id, ...mediaUrls(apiBase, m), alt: alt || m.alt[lang] || m.alt.en || "", caption: m.caption[lang] || m.caption.en || "" };
  };
  const t = (text, f) => (text && text[lang] && text[lang][f]) || (text && text.en && text.en[f]) || "";
  const textOf = (text, fields) => Object.fromEntries(Object.keys(fields).map((f) => [f, t(text, f)]));
  const blocks = [];
  for (const b of layout.blocks) {
    const nb = { ...b, text: textOf(b.text, TEXT_FIELDS[b.type]) };
    if (["image", "image_text"].includes(b.type)) {
      const mid = (b.localeMedia && b.localeMedia[lang]) || b.mediaId;
      nb.image = await media(mid, nb.text.alt);
      if (nb.image && nb.text.caption) nb.image.caption = nb.text.caption;
      delete nb.mediaId; delete nb.localeMedia;
    }
    if (b.items) nb.items = await Promise.all(b.items.map(async (it) => {
      const ni = { text: textOf(it.text, ITEM_FIELDS[b.type]) };
      if (b.type === "gallery") { ni.image = await media(it.mediaId, ni.text.alt); if (ni.image && ni.text.caption) ni.image.caption = ni.text.caption; }
      return ni;
    }));
    blocks.push(nb);
  }
  return { cover: layout.cover ? await media(layout.cover.mediaId, t(layout.cover.text, "alt")) : null, blocks, language: layout.languages && layout.languages[lang] ? layout.languages[lang] : null };
}

// English text of every editorial field, for machine translation of missing languages
export function untranslatedFields(layout, lang) {
  const jobs = [];
  const visit = (text, fields, set) => {
    if (!text || !text.en) return;
    for (const f of Object.keys(fields)) if (text.en[f] && !(text[lang] && text[lang][f])) jobs.push({ text: text.en[f], set: (v) => { text[lang] = text[lang] || {}; text[lang][f] = v; } });
  };
  if (layout.cover) visit(layout.cover.text, { alt: 1 });
  for (const b of layout.blocks) {
    if (EDITORIAL.includes(b.type) || ["eligibility", "scope", "requirements"].includes(b.type)) visit(b.text, TEXT_FIELDS[b.type]);
    for (const it of b.items || []) visit(it.text, ITEM_FIELDS[b.type] || {});
  }
  return jobs;
}
