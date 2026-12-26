// Staff Portal: photo library and service-page builder (Dec 2026).
// Viewing is open to staff; uploading, editing, publishing and archiving
// are administrator actions. Publishing a page never changes the service's
// commercial terms, approval or availability (the catalogue page and the
// approval workflow do that).
import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError } from "../lib/storage.js";
import { logAudit } from "../lib/db.js";
import { getServiceById } from "../lib/checkout.js";
import { createMediaFromVariants, listMedia, updateMediaText, archiveMedia, mediaUsage, getMedia } from "../lib/marketingMedia.js";
import { defaultLayout, getPageRow, saveDraft, publishDraft, unpublish, revertDraft, listRevisions, createPreviewToken, untranslatedFields, LANGS } from "../lib/servicePages.js";
import { MEDIA_UPLOAD_JS, PAGE_BUILDER_JS } from "../lib/pageBuilderClient.js";

const jsonResponse = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
function adminOnly(staff) { if (staff.role !== "admin") throw new HttpError(403, "Only an administrator can change service pages or the photo library."); }
async function readJson(request, max = 20 * 1024 * 1024) {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > max) throw new HttpError(413, "Too large.");
  try { return await request.json(); } catch { throw new HttpError(400, "Invalid request."); }
}
async function requireService(env, id) {
  const s = await getServiceById(env.DB, id);
  if (!s) throw new HttpError(404, "Not found");
  return s;
}

// ---------------------------------------------------------------- photo library
export async function mediaLibraryPage(env, staff) {
  const media = await listMedia(env.DB);
  const admin = staff.role === "admin";
  const cards = media.map((m) => `<li class="ml-item" data-media="${m.id}">
      <img src="/api/media/${m.id}/${m.variants[0].w}.jpg" alt="${escapeHtml(m.alt.en || m.title || "")}" loading="lazy">
      <div><strong>${escapeHtml(m.title || "Untitled")}</strong><br><span class="muted small">${m.width} × ${m.height} px · ${m.variants.length} sizes${m.derivedFrom ? " · cropped copy" : ""}</span></div>
      ${admin ? `<details><summary>Alt text and captions</summary><form data-media-text="${m.id}">
        <label>Title <input type="text" name="title" value="${escapeHtml(m.title || "")}" maxlength="120"></label>
        ${LANGS.map((l) => `<label>Alt (${l}) <input type="text" name="alt_${l}" value="${escapeHtml(m.alt[l] || "")}" maxlength="300"></label><label>Caption (${l}) <input type="text" name="caption_${l}" value="${escapeHtml(m.caption[l] || "")}" maxlength="300"></label>`).join("")}
        <button type="submit">Save</button></form></details>
        <button type="button" class="secondary small" data-archive="${m.id}">Archive</button>` : ""}
    </li>`).join("");
  return staffPage("Photo library", `<h1>Photo library — public marketing photographs</h1>
    <div class="card"><p><strong>Public images only.</strong> Photographs here appear on the public website. Never upload passports, ID cards, application photographs or customer documents — those stay private in each customer's application.</p>
    <p class="muted">Each upload is resized in your browser to three sizes (never enlarged) and saved without location or camera details.</p></div>
    ${admin ? `<div class="ml-drop" data-ml-drop tabindex="0">Drop photographs here, or <button type="button" data-ml-pick>choose files</button> (several at once)<input type="file" accept="image/*" multiple hidden data-ml-files></div>` : ""}
    <p class="pb-msg" data-ml-msg aria-live="polite"></p>
    <ul class="ml-grid" data-ml-grid>${cards || '<li class="muted">No photographs yet.</li>'}</ul>
    <style>.ml-drop{border:2px dashed #c9c4b5;border-radius:8px;padding:1.5rem;text-align:center;background:#fff;margin-bottom:1rem}.ml-drop.pb-over{border-color:#0d3d25;background:#eef2ee}
      .ml-grid{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:.8rem}.ml-item{background:#fff;border:1px solid #e2e2dc;border-radius:8px;padding:.6rem}.ml-item img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:4px}
      .small{font-size:.75rem}button.small{padding:.15rem .5rem;font-size:.75rem}.pb-msg--bad{color:#9b1c1c}</style>
    <script>${MEDIA_UPLOAD_JS}
    (function(){
      var msg=document.querySelector("[data-ml-msg]"), drop=document.querySelector("[data-ml-drop]"), input=document.querySelector("[data-ml-files]");
      function upload(files){ files=Array.prototype.slice.call(files||[]); if(!files.length) return; msg.textContent="Uploading "+files.length+"…"; var errs=[], n=0, chain=Promise.resolve();
        files.forEach(function(f){ chain=chain.then(function(){ return FISMedia.uploadFile(f).then(function(){n++}).catch(function(e){errs.push(e.message)}); }); });
        chain.then(function(){ msg.textContent=n+" uploaded"+(errs.length?"; "+errs.join(" "):""); msg.className="pb-msg"+(errs.length?" pb-msg--bad":""); if(n) setTimeout(function(){location.reload()},600); }); }
      if(drop){ drop.addEventListener("dragover",function(e){e.preventDefault();drop.classList.add("pb-over")}); drop.addEventListener("dragleave",function(){drop.classList.remove("pb-over")});
        drop.addEventListener("drop",function(e){e.preventDefault();drop.classList.remove("pb-over");upload(e.dataTransfer.files)});
        document.querySelector("[data-ml-pick]").addEventListener("click",function(){input.click()}); input.addEventListener("change",function(){upload(input.files)}); }
      document.addEventListener("submit",function(e){ var f=e.target.closest("[data-media-text]"); if(!f) return; e.preventDefault(); var d=new FormData(f), alt={}, cap={};
        ${JSON.stringify(LANGS)}.forEach(function(l){alt[l]=d.get("alt_"+l)||"";cap[l]=d.get("caption_"+l)||""});
        FISMedia.post("/staff/media/"+f.getAttribute("data-media-text"),{title:d.get("title"),alt:alt,caption:cap}).then(function(){msg.textContent="Saved."}).catch(function(er){msg.textContent=er.message;msg.className="pb-msg pb-msg--bad"}); });
      document.addEventListener("click",function(e){ var b=e.target.closest("[data-archive]"); if(!b) return; if(!confirm("Archive this photograph? It disappears from the library (photographs in use cannot be archived).")) return;
        FISMedia.post("/staff/media/"+b.getAttribute("data-archive")+"/archive",{}).then(function(){location.reload()}).catch(function(er){msg.textContent=er.message;msg.className="pb-msg pb-msg--bad"}); });
    })();</script>`, staff.email);
}

export async function mediaRoute(request, env, staff, mediaId, action, method) {
  if (!mediaId && method === "GET") return mediaLibraryPage(env, staff);
  if (mediaId === "list.json" && method === "GET") return jsonResponse({ media: await listMedia(env.DB) });
  if (!mediaId && method === "POST") {
    adminOnly(staff);
    const body = await readJson(request);
    const media = await createMediaFromVariants(env, body, staff.email);
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "uploaded_marketing_media", targetTable: "marketing_media", targetId: media.id, metadata: JSON.stringify({ derivedFrom: media.derivedFrom, sizes: media.variants.map((v) => v.w) }) });
    return jsonResponse({ media }, 201);
  }
  if (mediaId && !action && method === "POST") {
    adminOnly(staff);
    const body = await readJson(request, 200000);
    const media = await updateMediaText(env.DB, mediaId, body);
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "updated_marketing_media_text", targetTable: "marketing_media", targetId: mediaId });
    return jsonResponse({ media });
  }
  if (mediaId && action === "archive" && method === "POST") {
    adminOnly(staff);
    await archiveMedia(env.DB, mediaId);
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "archived_marketing_media", targetTable: "marketing_media", targetId: mediaId });
    return jsonResponse({ ok: true });
  }
  if (mediaId && action === "usage" && method === "GET") return jsonResponse({ usage: await mediaUsage(env.DB, mediaId) });
  return null;
}

// ---------------------------------------------------------------- page builder
export async function servicePageRoute(request, env, staff, serviceId, action, extra, method, url) {
  const service = await requireService(env, serviceId);
  if (!action && method === "GET") return builderPage(env, staff, service);
  if (action === "page.json" && method === "GET") {
    const row = await getPageRow(env.DB, serviceId);
    return jsonResponse({ draft: row && row.draft_json ? JSON.parse(row.draft_json) : null, published: row && row.published_json ? JSON.parse(row.published_json) : null,
      draftUpdatedAt: row ? row.draft_updated_at : null, draftUpdatedBy: row ? row.draft_updated_by : null, publishedAt: row ? row.published_at : null, publishedBy: row ? row.published_by : null,
      defaultLayout: defaultLayout(), media: await listMedia(env.DB), revisions: await listRevisions(env.DB, serviceId) });
  }
  if (method !== "POST") return null;
  if (action === "preview-token") { // viewing a draft is allowed to all staff
    const token = await createPreviewToken(env.DB, serviceId, staff.email);
    return jsonResponse({ token });
  }
  adminOnly(staff);
  if (action === "draft") {
    const body = await readJson(request, 2 * 1024 * 1024);
    const revision = url.searchParams.get("revision") === "1";
    const layout = await saveDraft(env.DB, serviceId, body.layout, staff.email, { revision });
    if (revision) await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "saved_service_page_draft", targetTable: "service_pages", targetId: serviceId });
    return jsonResponse({ layout });
  }
  if (action === "publish") {
    await publishDraft(env.DB, serviceId, staff.email);
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "published_service_page", targetTable: "service_pages", targetId: serviceId });
    return jsonResponse({ ok: true });
  }
  if (action === "unpublish") {
    await unpublish(env.DB, serviceId, staff.email);
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "unpublished_service_page", targetTable: "service_pages", targetId: serviceId });
    return jsonResponse({ ok: true });
  }
  if (action === "revert" && extra) {
    await revertDraft(env.DB, serviceId, extra, staff.email);
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "restored_service_page_revision", targetTable: "service_pages", targetId: serviceId, metadata: JSON.stringify({ revision: extra }) });
    return jsonResponse({ ok: true });
  }
  if (action === "translate") {
    const row = await getPageRow(env.DB, serviceId);
    const layout = row && row.draft_json ? JSON.parse(row.draft_json) : null;
    if (!layout) throw new HttpError(409, "Save a draft first.");
    const { translateFromEnglish } = await import("../lib/translation.js");
    let translated = 0, failed = 0;
    for (const lang of LANGS.filter((l) => l !== "en")) {
      const jobs = untranslatedFields(layout, lang).slice(0, 150);
      let any = false;
      for (const j of jobs) {
        try { const out = await translateFromEnglish(env, j.text, lang); if (out && typeof out === "string") { j.set(out.slice(0, 6000)); translated++; any = true; } else failed++; } catch { failed++; }
      }
      if (any) { layout.languages = layout.languages || {}; layout.languages[lang] = { source: "machine", verification: "unverified" }; }
    }
    const clean = await saveDraft(env.DB, serviceId, layout, staff.email, { revision: translated > 0 });
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "machine_translated_service_page", targetTable: "service_pages", targetId: serviceId, metadata: JSON.stringify({ translated, failed }) });
    return jsonResponse({ layout: clean, translated, failed });
  }
  return null;
}

async function builderPage(env, staff, service) {
  const en = await env.DB.prepare("SELECT title FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en'").bind(service.id).first();
  const row = await getPageRow(env.DB, service.id);
  const admin = staff.role === "admin";
  return staffPage(`Page: ${en ? en.title : service.id}`, `
  <p><a href="/staff/instant-services/catalogue/">← Catalogue</a> · <a href="/staff/instant-services/catalogue/${service.id}">Prices and terms</a> · <a href="/staff/media">Photo library</a></p>
  <h1>Service page — ${escapeHtml(en ? en.title : service.id)}</h1>
  <div class="pb" data-page-builder data-service="${escapeHtml(service.id)}" data-site="${escapeHtml(env.PUBLIC_SITE_URL)}" data-admin="${admin ? "1" : "0"}">
    <div class="pb-bar card">
      <div><span data-pb-status>${row && row.draft_updated_at ? `Draft saved ${escapeHtml(row.draft_updated_at)} by ${escapeHtml(row.draft_updated_by || "")}` : "No draft yet — the standard page is shown until you publish."}</span><br>
        <span class="muted small" data-pb-published>${row && row.published_at ? `Published ${escapeHtml(row.published_at)} by ${escapeHtml(row.published_by || "")}` : "Not published (standard page)"}</span> ·
        <span class="muted small">Service: ${escapeHtml(service.offering_status)}${service.active ? ", on sale" : ", not on sale"}</span></div>
      ${admin ? `<div class="pb-bar-actions"><button type="button" data-pb-save>Save draft</button><button type="button" data-pb-publish>Publish page</button><button type="button" class="secondary" data-pb-unpublish>Unpublish</button><button type="button" class="secondary" data-pb-translate>Translate missing languages (AI)</button></div>` : '<p class="muted">View only — an administrator edits and publishes pages.</p>'}
    </div>
    <p class="pb-msg" data-pb-msg aria-live="polite"></p>
    <div class="pb-main">
      <section class="pb-edit" aria-label="Page editor">
        <div class="pb-langs" data-pb-langs role="group" aria-label="Language being edited"></div>
        <div class="card pb-cover" data-pb-cover></div>
        <h3>Page blocks</h3>
        <p class="muted small">Drag ⠿ or use ↑ ↓ to reorder. Drag photographs from the library onto a block, between blocks, or between galleries. Half-width blocks sit side by side on large screens and stack on phones.</p>
        <ol class="pb-blocks" data-pb-blocks></ol>
        <div class="pb-add" data-pb-add></div>
        <div class="card pb-media" data-pb-dropzone>
          <h3>Photo library</h3>
          <p class="muted small">Public marketing photographs only — never passports or customer documents. ${admin ? '<button type="button" class="secondary small" data-pb-upload>Upload photographs</button><input type="file" accept="image/*" multiple hidden data-pb-files>' : ""} Drop files here or onto any photo area.</p>
          <div class="pb-library" data-pb-library></div>
        </div>
        <details class="card"><summary><strong>Languages: provenance and verification</strong></summary>
          <p class="muted small">Text in a language falls back to English where it is empty. Automatic translations are marked “needs review”; record a native speaker's check only when one has actually been done.</p>
          <table><tbody data-pb-language-status></tbody></table></details>
        <details class="card"><summary><strong>History</strong> (saved drafts, publications, restores)</summary><ul data-pb-revisions></ul></details>
      </section>
      <section class="pb-preview" aria-label="Preview">
        <div class="pb-preview-bar">
          <span role="group" aria-label="Device"><button type="button" data-device="desktop" aria-pressed="true">Desktop</button><button type="button" data-device="tablet">Tablet</button><button type="button" data-device="mobile">Mobile</button><button type="button" data-device="card">Catalogue card</button></span>
          <label>Preview language <select data-pb-preview-lang>${LANGS.map((l) => `<option value="${l}">${l}</option>`).join("")}</select></label>
        </div>
        <div class="pb-frame-wrap" data-pb-frame-wrap data-device="desktop"><iframe data-pb-frame title="Customer preview of this page (private until published)"></iframe></div>
        <p class="muted small">This is the real customer page with your unsaved-to-public draft. It stays private until you publish.</p>
      </section>
    </div>
    <div class="pb-crop" data-pb-crop hidden role="dialog" aria-label="Crop photograph"><div class="card">
      <h3>Crop photograph</h3><canvas data-crop-canvas></canvas><p class="muted small" data-crop-info></p>
      <label>Shape <select data-crop-aspect><option value="original">Original</option><option value="16:9">16:9</option><option value="4:3">4:3</option><option value="1:1">Square</option><option value="3:4">Portrait 3:4</option></select></label>
      <label>Zoom <input type="range" min="30" max="100" value="100" data-crop-zoom></label>
      <label>Left ↔ right <input type="range" min="0" max="100" value="50" data-crop-x></label>
      <label>Up ↕ down <input type="range" min="0" max="100" value="50" data-crop-y></label>
      <p><button type="button" data-crop-apply>Save cropped copy</button> <button type="button" class="secondary" data-crop-cancel>Cancel</button></p>
    </div></div>
  </div>
  <style>
    .wrap{max-width:96rem}.small{font-size:.75rem}button.small{padding:.15rem .5rem;font-size:.75rem;margin:0 .1rem}
    .pb-bar{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.6rem;align-items:center}.pb-bar-actions{display:flex;flex-wrap:wrap;gap:.35rem}
    .pb-msg{min-height:1.2rem}.pb-msg--bad{color:#9b1c1c;font-weight:600}
    .pb-main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:1rem;align-items:start}
    @media (max-width:1000px){.pb-main{grid-template-columns:minmax(0,1fr)}.pb-preview{position:static}}
    .pb-main>section{min-width:0}.pb-frame-wrap{max-width:100%}
    .pb-langs{display:flex;flex-wrap:wrap;gap:.25rem;margin-bottom:.6rem}.pb-langs button,.pb-preview-bar button{background:#fff;color:#0d3d25;border:1px solid #c9c4b5;padding:.25rem .6rem}
    .pb-langs button[aria-pressed=true],.pb-preview-bar button[aria-pressed=true]{background:#0d3d25;color:#fff}
    .pb-blocks{list-style:none;padding:0;margin:0}.pb-block{background:#fff;border:1px solid #e2e2dc;border-radius:8px;margin-bottom:.4rem}
    .pb-block-head{display:flex;align-items:center;gap:.4rem;padding:.4rem .5rem}.pb-handle{cursor:grab;font-size:1.1rem;color:#888;padding:0 .2rem;user-select:none}
    .pb-toggle{flex:1;text-align:left;background:none;border:0;color:#1c2620;padding:.2rem;font-size:.9rem;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .pb-block-actions{white-space:nowrap}.pb-block-body{padding:.2rem .8rem .8rem;border-top:1px solid #f0ede5}
    .pb-block[data-type=order]{border-color:#c3963b}.pb-lock{padding:0 .3rem}
    .pb-opts{display:flex;flex-wrap:wrap;gap:.5rem}.pb-opt{font-size:.78rem;max-width:100%}.pb-opt select{width:auto;max-width:100%;margin:0}.pb select,.pb input{max-width:100%}
    .pb-field{display:block;font-size:.8rem;margin-top:.4rem}.pb-field input,.pb-field textarea{margin-top:.15rem}
    .pb-slot{border:2px dashed #c9c4b5;border-radius:6px;padding:.4rem;margin:.4rem 0;display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;min-height:3.2rem;background:#fcfbf8}
    .pb-slot img{height:4.5rem;width:auto;max-width:9rem;object-fit:cover;border-radius:4px;cursor:grab}.pb-over{border-color:#0d3d25!important;background:#eef2ee!important}
    .pb-items{list-style:none;padding:0;display:grid;gap:.4rem}.pb-item{border:1px solid #ece9e1;border-radius:6px;padding:.4rem}
    .pb-library{display:flex;flex-wrap:wrap;gap:.35rem}.pb-thumb{padding:0;border:2px solid transparent;background:none;cursor:grab}.pb-thumb img{height:4.2rem;width:5.6rem;object-fit:cover;border-radius:4px;display:block}
    .pb-picking .pb-thumb{border-color:#c3963b;cursor:pointer}.pb-flag{background:#fff3cd;color:#7a5b00;padding:0 .3rem;border-radius:3px;font-size:.72rem}
    .pb-preview{position:sticky;top:.5rem}.pb-preview-bar{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:space-between;align-items:center;margin-bottom:.4rem}.pb-preview-bar select{width:auto;margin:0}
    .pb-frame-wrap{background:#ddd;border-radius:8px;padding:.5rem;overflow:auto;height:78vh}.pb-frame-wrap iframe{display:block;margin:0 auto;border:0;background:#fff;height:100%;width:100%}
    .pb-frame-wrap[data-device=tablet] iframe{width:820px;max-width:none}.pb-frame-wrap[data-device=mobile] iframe{width:390px}.pb-frame-wrap[data-device=card] iframe{width:400px;height:640px}
    .pb-crop{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:50}.pb-crop[hidden]{display:none}.pb-crop .card{max-width:34rem;width:95%}.pb-crop canvas{max-width:100%;display:block;margin:.4rem 0}
  </style>
  <script>${MEDIA_UPLOAD_JS}${PAGE_BUILDER_JS}</script>`, staff.email);
}
