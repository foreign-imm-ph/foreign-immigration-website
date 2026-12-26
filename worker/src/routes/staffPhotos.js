// Staff Portal: application photograph review and preparation (Dec 2026).
// The customer's original upload is never changed. Staff crop and resize
// to the prescribed size and may make conservative whole-image brightness /
// contrast / colour adjustments in the browser (no facial editing, no
// generative tools, no upscaling); the prepared JPEG is stored separately.
// Approval for printing needs the full print resolution and the
// form-specific suitability checklist.

import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError, streamObject } from "../lib/storage.js";
import { logAudit } from "../lib/db.js";
import { newId } from "../lib/crypto.js";
import { sendDocumentRequestNotification } from "../lib/email.js";
import { PHOTO_SPECS, PRINTABLE_SPECS, REPLACEMENT_REASONS, REPLACEMENT_REASON_KEYS, createPhotoRequest, currentPreparation, jpegSize, withJfifDpi, photoPrintPdf, photoRequirementForForm } from "../lib/photos.js";
import { CHECK_LABELS, ADJUSTMENT_LIMITS, DIGITAL_PREPARATION_CONFIRMATION } from "../../../bi-forms-library/engine/lib/photo-specs.js";

const back = (request, path) => Response.redirect(`${new URL(request.url).origin}${path}`, 303);

async function load(env, applicationId, requestId, url = null) {
  const dr = await env.DB.prepare("SELECT * FROM document_requests WHERE id = ? AND application_id = ? AND kind = 'photo'").bind(requestId, applicationId).first();
  if (!dr) throw new HttpError(404, "Photograph request not found");
  const app = await env.DB.prepare("SELECT a.*, c.full_name, c.email, c.preferred_communication_language AS lang FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?").bind(applicationId).first();
  const { results: originals } = await env.DB.prepare("SELECT * FROM documents WHERE document_request_id = ? AND uploaded_by = 'client' ORDER BY created_at DESC").bind(requestId).all();
  // the form's own requirement, where the application has an automated form
  const sub = await env.DB.prepare("SELECT bi_form_id FROM bi_form_submissions WHERE application_id = ? ORDER BY created_at DESC LIMIT 1").bind(applicationId).first();
  const formReq = sub ? photoRequirementForForm(sub.bi_form_id) : null;
  const checks = formReq ? formReq.checks : ["faceClear", "colour", "whiteBackground", "recent3Months", "notScanned"];
  // the size to prepare: the request's own size, or -- for "size confirmed by
  // FIS staff" -- the size staff chose (current preparation, else ?size=, else 2x2)
  const requestSpec = PHOTO_SPECS[dr.photo_spec || "2x2"] || PHOTO_SPECS["2x2"];
  let spec = requestSpec;
  if (requestSpec.confirm) {
    const prep = await currentPreparation(env.DB, dr.id);
    const wanted = new URL(url || "https://x/").searchParams.get("size");
    spec = PHOTO_SPECS[prep ? prep.spec : PRINTABLE_SPECS.includes(wanted) ? wanted : "2x2"];
  }
  return { dr, app, originals: originals || [], formReq, formId: sub && sub.bi_form_id, checks, spec, requestSpec };
}

export async function requestPhotoRoute(request, env, staff, applicationId) {
  const app = await env.DB.prepare("SELECT a.reference, c.email, c.preferred_communication_language AS lang FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?").bind(applicationId).first();
  if (!app) throw new HttpError(404, "Application not found");
  const id = await createPhotoRequest(env.DB, { applicationId, spec: "2x2", staffEmail: staff.email });
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "requested_application_photo", targetTable: "document_requests", targetId: id });
  try { await sendDocumentRequestNotification(env, { to: app.email, applicationReference: app.reference, lang: app.lang }); } catch { /* logged in email_log */ }
  return back(request, `/staff/applications/${applicationId}`);
}

export async function photoRoute(request, env, staff, applicationId, requestId, action, method) {
  const ctx = await load(env, applicationId, requestId, request.url);
  if (!action && method === "GET") return photoPage(env, staff, ctx);
  if (action.startsWith("original/") && method === "GET") {
    const doc = ctx.originals.find((d) => d.id === action.slice(9));
    if (!doc) throw new HttpError(404, "Photograph not found");
    return (await streamObject(env.CLIENT_FILES, doc.r2_key, doc.original_filename, doc.content_type)) || new Response("Not found", { status: 404 });
  }
  if (action === "prepare" && method === "POST") return savePreparation(request, env, staff, ctx);
  if (action === "approve" && method === "POST") return approve(request, env, staff, ctx);
  if (action === "replace" && method === "POST") return requestReplacement(request, env, staff, ctx);
  if ((action === "prepared.jpg" || action === "print.pdf") && method === "GET") {
    const prep = await currentPreparation(env.DB, requestId);
    if (!prep) throw new HttpError(404, "No prepared photograph yet");
    const obj = await env.CLIENT_FILES.get(prep.r2_key);
    if (!obj) throw new HttpError(404, "Prepared photograph missing");
    const bytes = new Uint8Array(await obj.arrayBuffer());
    if (action === "prepared.jpg") {
      return new Response(withJfifDpi(bytes, prep.effective_dpi), { headers: { "Content-Type": "image/jpeg", "Content-Disposition": `inline; filename="photo-${ctx.app.reference}-${prep.width_px}px-${prep.effective_dpi}dpi.jpg"`, "Cache-Control": "private, no-store" } });
    }
    // print sheet only once approved (a preview JPEG is always available)
    if (!prep.approved_at) throw new HttpError(409, "Approve the photograph for printing first.");
    const layout = new URL(request.url).searchParams.get("layout") === "single" ? "single" : "sheet";
    const pdf = await photoPrintPdf(bytes, prep.spec, { layout, label: `${ctx.app.reference} — approved ${prep.approved_at} by ${prep.approved_by_staff_email}` });
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "downloaded_photo_print", targetTable: "photo_preparations", targetId: prep.id, metadata: JSON.stringify({ layout }) });
    return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="photo-${ctx.app.reference}-${layout}.pdf"`, "Cache-Control": "private, no-store" } });
  }
  throw new HttpError(405, "Method not allowed");
}

function decodeJpegDataUrl(v) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ""));
  if (!m) throw new HttpError(400, "The prepared photograph must be a JPEG image.");
  const bin = atob(m[1]);
  if (bin.length > 5 * 1024 * 1024) throw new HttpError(413, "The prepared photograph is too large.");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function savePreparation(request, env, staff, ctx) {
  const body = await request.json().catch(() => ({}));
  const doc = ctx.originals.find((d) => d.id === body.sourceDocumentId);
  if (!doc) throw new HttpError(400, "Choose the customer's photograph to prepare.");
  if (ctx.requestSpec.confirm) {
    if (!PRINTABLE_SPECS.includes(body.spec)) throw new HttpError(400, `Choose the photograph size (${PRINTABLE_SPECS.join(", ")}).`);
    ctx.spec = PHOTO_SPECS[body.spec];
  }
  const bytes = decodeJpegDataUrl(body.imageJpeg);
  const size = jpegSize(bytes);
  if (!size) throw new HttpError(400, "The prepared photograph could not be read.");
  const ratio = ctx.spec.widthIn / ctx.spec.heightIn;
  if (Math.abs(size.width / size.height - ratio) > 0.01) throw new HttpError(400, `The prepared photograph must have the ${ctx.spec.label} proportions.`);
  if (size.width > ctx.spec.printPx) throw new HttpError(400, `The prepared photograph must not exceed ${ctx.spec.printPx} pixels wide.`);
  // never upscaled: the browser exports at most the source crop's own pixels
  const crop = body.crop || {};
  const cropW = Number(crop.w || crop.side);
  if (!(cropW > 0) || size.width > Math.floor(cropW) + 1) throw new HttpError(400, "The prepared photograph cannot be larger than the selected part of the original (no upscaling).");
  const adj = body.adjustments || {};
  for (const [k, [lo, hi]] of Object.entries(ADJUSTMENT_LIMITS)) {
    const v = Number(adj[k] ?? 100);
    if (!(v >= lo && v <= hi)) throw new HttpError(400, `Adjustment "${k}" must stay between ${lo}% and ${hi}%.`);
    adj[k] = v;
  }
  const checks = Array.isArray(body.checks) ? body.checks.filter((c) => ctx.checks.includes(c)) : [];
  const dpi = Math.round(size.width / ctx.spec.widthIn);
  const id = newId();
  const key = `clients/${ctx.app.client_id}/applications/${ctx.app.id}/photos/${ctx.dr.id}/${id}.jpg`;
  await env.CLIENT_FILES.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  await env.DB.prepare("UPDATE photo_preparations SET superseded_at = datetime('now') WHERE document_request_id = ? AND superseded_at IS NULL").bind(ctx.dr.id).run();
  await env.DB.prepare(
    `INSERT INTO photo_preparations (id, document_request_id, source_document_id, spec, r2_key, width_px, height_px, effective_dpi, meets_print_resolution, crop_json, adjustments_json, checks_json, prepared_by_staff_email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, ctx.dr.id, doc.id, ctx.spec.key, key, size.width, size.height, dpi, dpi >= ctx.spec.printDpi ? 1 : 0, JSON.stringify({ x: Math.round(crop.x || 0), y: Math.round(crop.y || 0), w: Math.round(cropW), h: Math.round(Number(crop.h || crop.side || cropW)) }), JSON.stringify(adj), JSON.stringify(checks), staff.email).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "prepared_application_photo", targetTable: "photo_preparations", targetId: id, metadata: JSON.stringify({ widthPx: size.width, dpi, adjustments: adj }) });
  return new Response(JSON.stringify({ id, widthPx: size.width, effectiveDpi: dpi, meetsPrintResolution: dpi >= ctx.spec.printDpi }), { status: 201, headers: { "Content-Type": "application/json" } });
}

async function approve(request, env, staff, ctx) {
  const form = await request.formData();
  const prep = await currentPreparation(env.DB, ctx.dr.id);
  if (!prep) throw new HttpError(409, "Prepare the photograph first.");
  const pspec = PHOTO_SPECS[prep.spec] || ctx.spec;
  if (!prep.meets_print_resolution) throw new HttpError(409, `This photograph is ${prep.width_px} px wide (${prep.effective_dpi} DPI at ${pspec.label}); printing needs ${pspec.printPx} px (${pspec.printDpi} DPI). It is not upscaled — request a replacement photograph instead.`);
  const confirmed = form.getAll("check").map(String);
  const missing = ctx.checks.filter((c) => !confirmed.includes(c));
  if (missing.length) throw new HttpError(400, `Confirm every suitability check before approving: ${missing.map((c) => CHECK_LABELS[c]).join("; ")}.`);
  await env.DB.prepare("UPDATE photo_preparations SET approved_at = datetime('now'), approved_by_staff_email = ?, checks_json = ? WHERE id = ?").bind(staff.email, JSON.stringify(confirmed), prep.id).run();
  await env.DB.prepare("UPDATE document_requests SET status = 'received', updated_at = datetime('now') WHERE id = ?").bind(ctx.dr.id).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "approved_application_photo", targetTable: "photo_preparations", targetId: prep.id });
  return back(request, `/staff/applications/${ctx.app.id}/photos/${ctx.dr.id}`);
}

async function requestReplacement(request, env, staff, ctx) {
  const form = await request.formData();
  const reason = String(form.get("reason") || "");
  if (!REPLACEMENT_REASON_KEYS.includes(reason)) throw new HttpError(400, "Choose the reason the customer will see.");
  await env.DB.prepare("UPDATE document_requests SET status = 'requested', replacement_reason = ?, customer_choice = NULL, updated_at = datetime('now') WHERE id = ?").bind(reason, ctx.dr.id).run();
  await env.DB.prepare("UPDATE photo_preparations SET superseded_at = datetime('now') WHERE document_request_id = ? AND superseded_at IS NULL").bind(ctx.dr.id).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "requested_photo_replacement", targetTable: "document_requests", targetId: ctx.dr.id, metadata: JSON.stringify({ reason }) });
  try { await sendDocumentRequestNotification(env, { to: ctx.app.email, applicationReference: ctx.app.reference, lang: ctx.app.lang }); } catch { /* logged in email_log */ }
  return back(request, `/staff/applications/${ctx.app.id}/photos/${ctx.dr.id}`);
}

async function photoPage(env, staff, ctx) {
  const { dr, app, originals, formReq, formId, checks, spec } = ctx;
  const prep = await currentPreparation(env.DB, dr.id);
  const base = `/staff/applications/${app.id}/photos/${dr.id}`;
  const prepChecks = prep && prep.checks_json ? JSON.parse(prep.checks_json) : [];
  const reqBox = formReq
    ? `<div class="card" data-photo-form-requirement><h2>${escapeHtml(formId)} — the form's own photograph requirement</h2><blockquote>${escapeHtml(formReq.official)}</blockquote>
        <p><strong>Attachment:</strong> printed photograph glued into the form's photograph box (not embedded in the PDF).</p>
        ${formReq.digitalPreparation === "owner_confirmed" ? `<p data-photo-confirmed><strong>Confirmed:</strong> ${escapeHtml(DIGITAL_PREPARATION_CONFIRMATION.text)} The form's own conditions above still apply (recent, colour, white background, unaltered).</p>` : ""}
        ${formReq.digitalPreparation === "unverified" ? `<p class="readiness-tag--filing" data-photo-unverified><strong>Not verified:</strong> BI's acceptance of a digitally prepared, printed photograph has not been confirmed for this form. If there is any doubt (e.g. the form refuses scanned or computer-generated pictures), request a conventional studio photograph below.</p>` : ""}</div>`
    : `<div class="card"><p>Service photograph: ${escapeHtml(spec.label)}, colour, plain white background, recent.</p></div>`;
  const reasons = REPLACEMENT_REASON_KEYS.map((k) => `<option value="${k}">${escapeHtml(REPLACEMENT_REASONS[k].en)}</option>`).join("");
  const state = dr.status === "requested" ? (dr.replacement_reason ? `Replacement requested: ${REPLACEMENT_REASONS[dr.replacement_reason].en}` : dr.customer_choice === "later" ? "The customer will provide the photograph later." : "Waiting for the customer's photograph.") : dr.status === "received" ? "Approved for printing." : "Uploaded — review and prepare.";
  const origList = originals.map((d, i) => `<label><input type="radio" style="width:auto;margin-right:.4rem" name="src" value="${d.id}"${i === 0 ? " checked" : ""} data-src-url="${base}/original/${d.id}"> ${escapeHtml(d.original_filename)} <span class="muted">(${escapeHtml(d.created_at)})</span></label>`).join("<br>");
  const lim = ADJUSTMENT_LIMITS;
  const editor = originals.length ? `
    <div class="card" data-photo-editor>
      <h2>Original and preparation</h2>
      <p class="muted">The original is kept unchanged. Crop and resize to ${escapeHtml(spec.label)}; only small, whole-image brightness, contrast and colour corrections are possible — no retouching, no facial changes, no AI, no upscaling.</p>
      <div>${origList}</div>
      <div class="photo-grid">
        <div><h3>Original</h3><img id="ph-orig" alt="Customer's original photograph" style="max-width:100%;max-height:420px;border:1px solid #ccc"><p class="muted" id="ph-orig-size"></p></div>
        <div><h3>Prepared preview (${escapeHtml(spec.label)})</h3><canvas id="ph-prev" width="300" height="300" style="width:300px;height:300px;border:1px solid #333;background:#fff"></canvas>
          <p id="ph-res" data-photo-resolution></p></div>
      </div>
      <fieldset><legend>Crop</legend>
        <label>Size <input type="range" id="ph-zoom" min="20" max="100" value="80"></label>
        <label>Horizontal <input type="range" id="ph-x" min="0" max="100" value="50"></label>
        <label>Vertical <input type="range" id="ph-y" min="0" max="100" value="45"></label></fieldset>
      <fieldset><legend>Conservative adjustments (whole image)</legend>
        <label>Brightness <input type="range" id="ph-b" min="${lim.brightness[0]}" max="${lim.brightness[1]}" value="100"></label>
        <label>Contrast <input type="range" id="ph-c" min="${lim.contrast[0]}" max="${lim.contrast[1]}" value="100"></label>
        <label>Colour <input type="range" id="ph-s" min="${lim.saturate[0]}" max="${lim.saturate[1]}" value="100"></label>
        <button type="button" id="ph-reset" class="secondary">Reset</button></fieldset>
      <button type="button" id="ph-save" data-photo-save>Save prepared photograph</button> <span id="ph-msg" role="status"></span>
    </div>` : '<div class="card"><p class="muted">No photograph uploaded yet.</p></div>';
  const prepBox = prep ? `<div class="card" data-photo-prepared data-photo-approved="${prep.approved_at ? "true" : "false"}">
      <h2>Prepared photograph</h2>
      <img src="${base}/prepared.jpg?v=${prep.id}" alt="Prepared photograph" style="width:192px;height:192px;border:1px solid #333">
      <p>${prep.width_px} × ${prep.height_px} px — <strong>${prep.effective_dpi} DPI</strong> at ${escapeHtml(spec.label)}. ${prep.meets_print_resolution ? "Meets the print resolution." : `<span class="readiness-tag--blocking">Below the ${spec.printDpi} DPI print resolution — not upscaled; request a replacement.</span>`}</p>
      <p class="muted">Prepared by ${escapeHtml(prep.prepared_by_staff_email)} ${escapeHtml(prep.prepared_at)}; adjustments ${escapeHtml(prep.adjustments_json)}.</p>
      ${prep.approved_at
        ? `<p><strong>Approved for printing</strong> by ${escapeHtml(prep.approved_by_staff_email)} ${escapeHtml(prep.approved_at)}.</p>
           <p><a href="${base}/print.pdf?layout=sheet" data-photo-print-sheet>Print sheet — 4 × 6 in (PDF, print at 100%)</a> · <a href="${base}/print.pdf?layout=single">Single photo ${escapeHtml(spec.label)} (PDF)</a> · <a href="${base}/prepared.jpg" download>JPEG ${prep.effective_dpi} DPI</a></p>`
        : `<form method="POST" action="${base}/approve" data-photo-approve><p><strong>Suitability checklist</strong> (all required):</p>${checks.map((c) => `<label><input type="checkbox" name="check" value="${c}"${prepChecks.includes(c) ? " checked" : ""}> ${escapeHtml(CHECK_LABELS[c])}</label><br>`).join("")}
           <button type="submit"${prep.meets_print_resolution ? "" : " disabled"}>Approve for printing</button></form>`}
    </div>` : "";
  const sizeChooser = ctx.requestSpec.confirm
    ? `<div class="card" data-photo-size-choice><p><strong>Photograph size to be confirmed by FIS.</strong> Confirm the size this application needs: ${PRINTABLE_SPECS.map((k) => k === spec.key ? `<strong>${escapeHtml(PHOTO_SPECS[k].label)}</strong>` : `<a href="${base}?size=${k}">${escapeHtml(PHOTO_SPECS[k].label)}</a>`).join(" · ")}</p></div>`
    : "";
  const body = `<p><a href="/staff/applications/${app.id}">← Application ${escapeHtml(app.reference)}</a></p>
    <h1>Application photograph — ${escapeHtml(app.full_name || "")}</h1>
    <p data-photo-state>${escapeHtml(state)}</p>
    ${reqBox}${sizeChooser}${editor}${prepBox}
    <div class="card"><h2>Ask the customer for a new photograph</h2>
      <form method="POST" action="${base}/replace" data-photo-replace><label>Reason shown to the customer (in their language) <select name="reason" required><option value="">— choose —</option>${reasons}</select></label>
      <button type="submit" class="secondary">Request replacement through the Client Portal</button></form>
      <p class="muted">"Studio photograph" asks for a conventional printed photograph instead (use it where digital preparation may not be accepted).</p></div>
    <style>.photo-grid{display:grid;grid-template-columns:1fr 320px;gap:1rem;align-items:start}fieldset{margin:.5rem 0}fieldset label{margin-right:1rem}blockquote{margin:.5rem 0;padding:.5rem .75rem;border-left:3px solid #C3963B;background:#faf6ee}</style>
    <script>
    (function(){
      var orig=document.getElementById("ph-orig"); if(!orig) return;
      var prev=document.getElementById("ph-prev"), pctx=prev.getContext("2d");
      var PX=${spec.printPx}, IN=${spec.widthIn}, R=${spec.widthIn / spec.heightIn}, DPI=${spec.printDpi}, SPEC=${JSON.stringify(spec.key)};
      var PW=300, PH=Math.round(300/R); prev.width=PW; prev.height=PH; prev.style.height=PH+"px";
      var el=function(id){return document.getElementById(id)};
      var filterOk = "filter" in pctx;
      function srcId(){var r=document.querySelector('input[name="src"]:checked');return r&&r.value}
      function load(){var r=document.querySelector('input[name="src"]:checked'); if(r){orig.src=r.getAttribute("data-src-url");}}
      document.querySelectorAll('input[name="src"]').forEach(function(r){r.addEventListener("change",load)});
      function crop(){var W=orig.naturalWidth,H=orig.naturalHeight,maxW=Math.min(W,Math.floor(H*R)),w=Math.floor(maxW*el("ph-zoom").value/100),h=Math.round(w/R);
        var x=Math.round((W-w)*el("ph-x").value/100),y=Math.round((H-h)*el("ph-y").value/100);return {x:x,y:y,w:w,h:h};}
      function filt(){return "brightness("+el("ph-b").value+"%) contrast("+el("ph-c").value+"%) saturate("+el("ph-s").value+"%)";}
      function draw(){ if(!orig.naturalWidth) return; var c=crop(); pctx.clearRect(0,0,PW,PH); if(filterOk) pctx.filter=filt(); pctx.drawImage(orig,c.x,c.y,c.w,c.h,0,0,PW,PH); if(filterOk) pctx.filter="none";
        pctx.strokeStyle="rgba(195,150,59,.8)"; pctx.setLineDash([4,4]); pctx.beginPath(); pctx.moveTo(PW/2,0); pctx.lineTo(PW/2,PH); pctx.stroke(); pctx.beginPath(); pctx.ellipse(PW/2,PH*0.47,PW*0.21,PH*0.28,0,0,Math.PI*2); pctx.stroke(); pctx.setLineDash([]);
        var out=Math.min(PX,c.w), outH=Math.round(out/R), dpi=Math.round(out/IN);
        el("ph-res").textContent="Crop "+c.w+" × "+c.h+" px of the original → output "+out+" × "+outH+" px = "+dpi+" DPI at "+(Math.round(IN*100)/100)+" in wide"+(dpi>=DPI?" (meets print resolution)":" — BELOW "+DPI+" DPI: will not be upscaled; request a better photograph")+(filterOk?"":" · adjustments unavailable in this browser");
        el("ph-res").setAttribute("data-dpi", dpi);}
      orig.addEventListener("load",function(){el("ph-orig-size").textContent=orig.naturalWidth+" × "+orig.naturalHeight+" px";draw();});
      ["ph-zoom","ph-x","ph-y","ph-b","ph-c","ph-s"].forEach(function(id){el(id).addEventListener("input",draw)});
      el("ph-reset").addEventListener("click",function(){el("ph-b").value=el("ph-c").value=el("ph-s").value=100;draw();});
      el("ph-save").addEventListener("click",function(){ var c=crop(), out=Math.min(PX,c.w), outH=Math.round(out/R); var cv=document.createElement("canvas"); cv.width=out; cv.height=outH; var x=cv.getContext("2d");
        x.fillStyle="#fff"; x.fillRect(0,0,out,outH); if(filterOk) x.filter=filt(); x.imageSmoothingQuality="high"; x.drawImage(orig,c.x,c.y,c.w,c.h,0,0,out,outH);
        var checks=[].map.call(document.querySelectorAll('form[data-photo-approve] input[name="check"]:checked'),function(i){return i.value});
        el("ph-msg").textContent="Saving…";
        fetch("${base}/prepare",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({spec:SPEC,sourceDocumentId:srcId(),imageJpeg:cv.toDataURL("image/jpeg",0.95),crop:c,adjustments:{brightness:+el("ph-b").value,contrast:+el("ph-c").value,saturate:+el("ph-s").value},checks:checks})})
          .then(function(r){return r.json().then(function(j){if(!r.ok) throw new Error(j.error||("HTTP "+r.status)); location.reload();});}).catch(function(e){el("ph-msg").textContent="Not saved: "+e.message;});
      });
      load();
    })();
    </script>`;
  return staffPage("Application photograph", body, staff.email);
}
