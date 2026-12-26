// Public service pages and marketing photographs (Dec 2026).
// A service page shows only active services, unless a valid staff preview
// link is presented (then the private draft, even for an inactive service).
import { json } from "../lib/http.js";
import { HttpError } from "../lib/storage.js";
import { getServiceById, shapeServiceForCustomer } from "../lib/checkout.js";
import { defaultLayout, getPageRow, previewTokenValid, resolveLayout } from "../lib/servicePages.js";
import { servePublicMedia, getMedia, mediaUrls } from "../lib/marketingMedia.js";
import { withFormPreviewFlag } from "./checkoutPublic.js";

const LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];

export async function handleServicePage(request, env, url, serviceId) {
  const lang = LANGS.includes(url.searchParams.get("lang")) ? url.searchParams.get("lang") : "en";
  const service = await getServiceById(env.DB, serviceId);
  const preview = service ? await previewTokenValid(env.DB, serviceId, url.searchParams.get("preview")) : false;
  if (!service || (!service.active && !preview)) throw new HttpError(404, "Not found");
  const row = await getPageRow(env.DB, serviceId);
  const stored = preview ? (row && (row.draft_json || row.published_json)) : row && row.published_json;
  const layout = stored ? JSON.parse(stored) : defaultLayout();
  const apiBase = new URL(request.url).origin;
  const shaped = withFormPreviewFlag(await shapeServiceForCustomer(env.DB, service, lang));
  return json({ service: shaped, page: await resolveLayout(env.DB, layout, lang, apiBase), preview, customPage: !!stored, available: !!service.active }, { headers: { "Cache-Control": preview ? "no-store" : "public, max-age=60" } });
}

export async function handlePublicMedia(env, mediaId, width) {
  return servePublicMedia(env, mediaId, width);
}

/** Cover photographs of published pages, for catalogue cards. */
export async function publishedCovers(env, apiBase) {
  const { results } = await env.DB.prepare("SELECT service_id, published_json FROM service_pages WHERE published_json IS NOT NULL").all();
  const out = new Map();
  for (const r of results || []) {
    let cover = null;
    try { cover = JSON.parse(r.published_json).cover; } catch { /* ignore */ }
    const m = cover && cover.mediaId ? await getMedia(env.DB, cover.mediaId) : null;
    out.set(r.service_id, { cover: m && !m.archived ? { ...mediaUrls(apiBase, m), alt: (cover.text && cover.text.en && cover.text.en.alt) || m.alt.en || "", altByLang: Object.fromEntries(LANGS.map((l) => [l, (cover.text && cover.text[l] && cover.text[l].alt) || m.alt[l] || ""])) } : null });
  }
  return out;
}
