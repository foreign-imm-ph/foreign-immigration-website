// Public marketing photographs for service pages (Dec 2026).
//
// Isolation from private files: marketing images live only under the
// "marketing-media/" prefix of CLIENT_FILES and in the marketing_media
// table; the public route serves a variant by media id and width, never
// by key, and refuses any key outside that prefix. Customer documents,
// passports and application photographs (documents / photo_preparations)
// are never reachable from here.
//
// Upload: the Staff Portal browser re-encodes each image (canvas -> JPEG)
// into up to four widths, never larger than the original (no upscaling);
// the server checks every variant is a well-formed JPEG of the declared
// size and strips all metadata segments (EXIF/GPS, XMP, IPTC, comments)
// before storing. The original file is not kept.
import { HttpError } from "./storage.js";
import { newId } from "./crypto.js";

export const MEDIA_PREFIX = "marketing-media/";
const MAX_VARIANT_BYTES = 4 * 1024 * 1024;
const MAX_VARIANTS = 4;
const MIN_PX = 200, MAX_PX = 2400;
const LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];

/** Parses a JPEG; returns its size and a copy without APP1-APP15 and COM segments. */
export function inspectAndStripJpeg(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new HttpError(400, "Not a JPEG image.");
  const out = [bytes.subarray(0, 2)];
  let i = 2, width = 0, height = 0, sawSos = false;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new HttpError(400, "The image file is damaged.");
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(bytes.subarray(i, i + 2)); i += 2; continue; }
    if (marker === 0xd9) { out.push(bytes.subarray(i, i + 2)); i += 2; break; }
    if (i + 4 > bytes.length) throw new HttpError(400, "The image file is damaged.");
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2 || i + 2 + len > bytes.length) throw new HttpError(400, "The image file is damaged.");
    const seg = bytes.subarray(i, i + 2 + len);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      height = (bytes[i + 5] << 8) | bytes[i + 6];
      width = (bytes[i + 7] << 8) | bytes[i + 8];
    }
    const strip = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!strip) out.push(seg);
    i += 2 + len;
    if (marker === 0xda) {
      // entropy-coded data runs to the next marker that is not a stuffed 0xFF00 or a restart marker
      sawSos = true;
      let j = i;
      while (j < bytes.length - 1 && !(bytes[j] === 0xff && bytes[j + 1] !== 0x00 && !(bytes[j + 1] >= 0xd0 && bytes[j + 1] <= 0xd7))) j++;
      out.push(bytes.subarray(i, j));
      i = j;
    }
  }
  if (!sawSos || !width || !height) throw new HttpError(400, "The image could not be read.");
  const total = out.reduce((n, p) => n + p.length, 0);
  const clean = new Uint8Array(total);
  let o = 0;
  for (const p of out) { clean.set(p, o); o += p.length; }
  return { width, height, bytes: clean };
}

function decodeDataUrl(s) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ""));
  if (!m) throw new HttpError(400, "Each image must be sent as a JPEG.");
  const bin = atob(m[1]);
  const b = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) b[k] = bin.charCodeAt(k);
  return b;
}

function cleanTextMap(obj, max) {
  const out = {};
  for (const l of LANGS) if (obj && typeof obj[l] === "string" && obj[l].trim()) out[l] = obj[l].trim().slice(0, max);
  return out;
}

/** Stores a new marketing image from browser-made JPEG variants. */
export async function createMediaFromVariants(env, { variants, title, alt, caption, derivedFrom = null }, staffEmail) {
  if (!Array.isArray(variants) || !variants.length || variants.length > MAX_VARIANTS) throw new HttpError(400, `Send between 1 and ${MAX_VARIANTS} sizes of the image.`);
  const parsed = variants.map((v) => {
    const raw = decodeDataUrl(v && v.dataUrl);
    if (raw.length > MAX_VARIANT_BYTES) throw new HttpError(413, "Each image size must be under 4 MB.");
    return inspectAndStripJpeg(raw);
  }).sort((a, b) => b.width - a.width);
  const big = parsed[0];
  if (big.width < MIN_PX || big.height < MIN_PX) throw new HttpError(400, `The photograph is too small (at least ${MIN_PX} × ${MIN_PX} pixels).`);
  if (big.width > MAX_PX || big.height > MAX_PX) throw new HttpError(400, `The largest size must be at most ${MAX_PX} pixels wide and high.`);
  if (big.width / big.height > 4 || big.height / big.width > 4) throw new HttpError(400, "The photograph is too narrow or too tall.");
  const ratio = big.width / big.height;
  const widths = new Set();
  for (const p of parsed) {
    if (widths.has(p.width)) throw new HttpError(400, "Each size must have a different width.");
    widths.add(p.width);
    if (Math.abs(p.width / p.height - ratio) > 0.02) throw new HttpError(400, "All sizes must have the same proportions.");
  }
  if (derivedFrom && !(await env.DB.prepare("SELECT 1 FROM marketing_media WHERE id = ?").bind(derivedFrom).first())) derivedFrom = null;
  const id = newId();
  const stored = [];
  for (const p of parsed) {
    const key = `${MEDIA_PREFIX}${id}/${p.width}.jpg`;
    await env.CLIENT_FILES.put(key, p.bytes, { httpMetadata: { contentType: "image/jpeg" } });
    stored.push({ w: p.width, h: p.height, key, bytes: p.bytes.length });
  }
  await env.DB.prepare("INSERT INTO marketing_media (id, title, width, height, variants_json, alt_json, caption_json, derived_from, uploaded_by_staff_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, title ? String(title).slice(0, 120) : null, big.width, big.height, JSON.stringify(stored), JSON.stringify(cleanTextMap(alt, 300)), JSON.stringify(cleanTextMap(caption, 300)), derivedFrom, staffEmail).run();
  return getMedia(env.DB, id);
}

export async function getMedia(db, id) {
  const r = await db.prepare("SELECT * FROM marketing_media WHERE id = ?").bind(id).first();
  return r ? shapeMedia(r) : null;
}
export function shapeMedia(r) {
  const variants = JSON.parse(r.variants_json || "[]").sort((a, b) => a.w - b.w);
  return { id: r.id, title: r.title, width: r.width, height: r.height, variants: variants.map((v) => ({ w: v.w, h: v.h, bytes: v.bytes })), alt: JSON.parse(r.alt_json || "{}"), caption: JSON.parse(r.caption_json || "{}"), derivedFrom: r.derived_from, uploadedBy: r.uploaded_by_staff_email, createdAt: r.created_at, archived: !!r.archived_at };
}
export async function listMedia(db, { includeArchived = false } = {}) {
  const { results } = await db.prepare(`SELECT * FROM marketing_media ${includeArchived ? "" : "WHERE archived_at IS NULL"} ORDER BY created_at DESC LIMIT 500`).all();
  return (results || []).map(shapeMedia);
}
export async function updateMediaText(db, id, { title, alt, caption }) {
  const r = await db.prepare("SELECT * FROM marketing_media WHERE id = ?").bind(id).first();
  if (!r) throw new HttpError(404, "Not found");
  await db.prepare("UPDATE marketing_media SET title = ?, alt_json = ?, caption_json = ? WHERE id = ?")
    .bind(title !== undefined ? (title ? String(title).slice(0, 120) : null) : r.title, alt !== undefined ? JSON.stringify(cleanTextMap(alt, 300)) : r.alt_json, caption !== undefined ? JSON.stringify(cleanTextMap(caption, 300)) : r.caption_json, id).run();
  return getMedia(db, id);
}

/** Services whose draft or published page uses this image. */
export async function mediaUsage(db, id) {
  const like = `%"${id}"%`;
  const { results } = await db.prepare("SELECT service_id, (published_json LIKE ?) AS published, (draft_json LIKE ?) AS draft FROM service_pages WHERE published_json LIKE ? OR draft_json LIKE ?").bind(like, like, like, like).all();
  return results || [];
}
export async function archiveMedia(db, id) {
  const used = await mediaUsage(db, id);
  if (used.length) throw new HttpError(409, `This photograph is used on: ${used.map((u) => `${u.service_id} (${u.published ? "published page" : "draft"})`).join(", ")}. Remove it from those pages first.`);
  await db.prepare("UPDATE marketing_media SET archived_at = datetime('now') WHERE id = ? AND archived_at IS NULL").bind(id).run();
}

/** Public image response: by media id and width only. */
export async function servePublicMedia(env, id, width) {
  const r = await env.DB.prepare("SELECT variants_json, archived_at FROM marketing_media WHERE id = ?").bind(id).first();
  if (!r || r.archived_at) return new Response("Not found", { status: 404 });
  const v = JSON.parse(r.variants_json || "[]").find((x) => x.w === width);
  if (!v || typeof v.key !== "string" || !v.key.startsWith(`${MEDIA_PREFIX}${id}/`)) return new Response("Not found", { status: 404 });
  const obj = await env.CLIENT_FILES.get(v.key);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" } });
}

/** URL pieces for customer pages. */
export function mediaUrls(apiBase, media) {
  const vs = media.variants;
  const src = `${apiBase}/api/media/${media.id}/${(vs.find((v) => v.w >= 960) || vs[vs.length - 1]).w}.jpg`;
  return { src, srcset: vs.map((v) => `${apiBase}/api/media/${media.id}/${v.w}.jpg ${v.w}w`).join(", "), width: media.width, height: media.height };
}
