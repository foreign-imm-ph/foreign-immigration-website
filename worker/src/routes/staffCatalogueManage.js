// Catalogue management for the owner (Dec 2026): dashboard with search and
// filters, duplicate-as-template, display order, readable service IDs and
// the guided step view of the existing create/edit form. Everything here
// reuses the existing catalogue schema, validation and approval workflow
// (lib/checkout.js); nothing bypasses setOfferingStatus or the approval
// control on material terms.
import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError } from "../lib/storage.js";
import { logAudit } from "../lib/db.js";
import { newId } from "../lib/crypto.js";
import { listAllServicesForStaff, getServiceById, OFFERING_TYPES, usesProcessingTiers, OFFERING_STATUSES } from "../lib/checkout.js";
import { centavosToPhpString } from "../lib/money.js";
import { SERVICE_SLUGS } from "./enquiries.js";

const TYPE_SHORT = {
  document_automated: "Automated document",
  document_manual: "Staff-prepared document",
  fixed_price_service: "Fixed-price service",
  bookable_service: "Booking (Airport VIP)",
  enquiry_service: "Enquiry only",
};
export const SERVICE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;

const php = (c) => (c === null || c === undefined ? "—" : `₱${centavosToPhpString(c)}`);
function redirect(request, path) {
  return new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString() } });
}
function adminOnly(staff) {
  return staff.role === "admin" ? null : new Response("Only an administrator can change the catalogue.", { status: 403 });
}

/** A readable, unique service ID from a title ("svc-tourist-visa-extension"). */
export async function suggestServiceId(db, title) {
  const base = ("svc-" + String(title || "service").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")).slice(0, 48).replace(/-+$/, "") || "svc-service";
  let id = base.length >= 3 ? base : "svc-service";
  for (let n = 2; await db.prepare("SELECT 1 FROM checkout_services WHERE id = ?").bind(id).first(); n++) id = `${base}-${n}`;
  return id;
}

export async function validateNewServiceId(db, id) {
  if (!SERVICE_ID_PATTERN.test(id)) throw new HttpError(400, "Service ID: 3–64 lowercase letters, digits or hyphens, starting with a letter or digit.");
  if (await db.prepare("SELECT 1 FROM checkout_services WHERE id = ?").bind(id).first()) throw new HttpError(400, `Service ID "${id}" is already used.`);
}

export async function catalogueDashboard(env, staff, url) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const cat = url.searchParams.get("category") || "";
  const type = url.searchParams.get("type") || "";
  const status = url.searchParams.get("status") || "";
  const avail = url.searchParams.get("availability") || "";
  const services = await listAllServicesForStaff(env.DB);
  const titles = new Map(((await env.DB.prepare("SELECT service_id, title FROM checkout_service_i18n WHERE lang = 'en'").all()).results || []).map((r) => [r.service_id, r.title]));
  const pages = new Map(((await env.DB.prepare("SELECT service_id, published_at, draft_updated_at FROM service_pages").all()).results || []).map((r) => [r.service_id, r]));
  const comps = new Map();
  for (const r of ((await env.DB.prepare("SELECT service_id, SUM(amount_php_centavos) AS total FROM checkout_price_components GROUP BY service_id").all()).results || [])) comps.set(r.service_id, r.total);

  const counts = Object.fromEntries(OFFERING_STATUSES.map((s) => [s, services.filter((x) => x.offering_status === s).length]));
  const shown = services.filter((s) => {
    const title = (titles.get(s.id) || "").toLowerCase();
    if (q && !title.includes(q) && !s.id.includes(q)) return false;
    if (cat && s.service_slug !== cat) return false;
    if (type && s.offering_type !== type) return false;
    if (status && s.offering_status !== status) return false;
    if (avail === "on_sale" && !s.active) return false;
    if (avail === "not_on_sale" && s.active) return false;
    return true;
  });
  const admin = staff.role === "admin";
  const sel = (name, value, opts) => `<select name="${name}" aria-label="${name}"><option value="">${name === "type" ? "All types" : name === "category" ? "All categories" : name === "status" ? "All statuses" : "On sale or not"}</option>${opts.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === value ? " selected" : ""}>${escapeHtml(l)}</option>`).join("")}</select>`;
  const rows = shown.map((s) => {
    const tiered = usesProcessingTiers(s.offering_type);
    const express = tiered ? (s.express_enabled ? php(s.express_price_php_centavos) : '<span class="muted">off</span>') : "";
    const regular = tiered ? (s.regular_enabled ? php(s.regular_price_php_centavos) : '<span class="muted">off</span>') : s.offering_type === "enquiry_service" ? '<span class="muted">quoted</span>' : php(comps.get(s.id));
    const page = pages.get(s.id);
    return `<tr data-dashboard-service="${escapeHtml(s.id)}">
      <td class="nowrap">${admin ? `<form method="POST" action="/staff/instant-services/catalogue/${s.id}/move" class="inline"><input type="hidden" name="direction" value="up"><button class="secondary small" title="Move up" aria-label="Move ${escapeHtml(titles.get(s.id) || s.id)} up">↑</button></form><form method="POST" action="/staff/instant-services/catalogue/${s.id}/move" class="inline"><input type="hidden" name="direction" value="down"><button class="secondary small" title="Move down" aria-label="Move ${escapeHtml(titles.get(s.id) || s.id)} down">↓</button></form>` : ""} <span class="muted">${s.display_order}</span></td>
      <td><a class="ref" href="/staff/instant-services/catalogue/${s.id}">${escapeHtml(titles.get(s.id) || s.id)}</a><br><span class="muted small">${escapeHtml(s.id)}</span></td>
      <td class="muted">${escapeHtml(s.service_slug)}</td>
      <td>${escapeHtml(TYPE_SHORT[s.offering_type] || s.offering_type)}</td>
      <td>${express}</td><td>${regular}</td>
      <td><span class="status">${escapeHtml(s.offering_status)}</span>${s.active ? ' <span class="status">on sale</span>' : ""}<br><span class="muted small">${s.approved_at ? `approved ${escapeHtml(String(s.approved_at).slice(0, 10))}` : s.approval_invalidated_at ? "approval cleared" : "not approved"}</span></td>
      <td>${page && page.published_at ? `published ${escapeHtml(String(page.published_at).slice(0, 10))}` : page && page.draft_updated_at ? '<span class="muted">draft</span>' : '<span class="muted">standard</span>'}</td>
      <td class="nowrap"><a href="/staff/instant-services/catalogue/${s.id}">Edit</a> · <a href="/staff/instant-services/catalogue/${s.id}/page">Page</a>${admin ? ` · <form method="POST" action="/staff/instant-services/catalogue/${s.id}/duplicate" class="inline"><button class="linkish" type="submit" data-duplicate="${escapeHtml(s.id)}">Duplicate</button></form>` : ""}</td>
    </tr>`;
  }).join("");

  return staffPage("Instant Services Catalogue", `<h1>Services catalogue</h1>
    <p>${admin ? `<a class="btn-link" href="/staff/instant-services/catalogue/new" data-new-service>+ New service (guided)</a> · ` : ""}<a href="/staff/media">Photo library</a> · <a href="/staff/instant-services/catalogue/import" data-catalogue-import-link>Import the catalogue (bulk)</a> · <a href="/staff/instant-services/catalogue/export.json">Export (import format)</a></p>
    <p class="muted">${OFFERING_STATUSES.map((s) => `<a href="?status=${s}">${s} (${counts[s]})</a>`).join(" · ")} · <a href="?">all (${services.length})</a></p>
    <form method="GET" class="dashboard-filters" data-catalogue-filters>
      <input type="search" name="q" value="${escapeHtml(q)}" placeholder="Search name or ID" aria-label="Search">
      ${sel("category", cat, [...SERVICE_SLUGS].map((c) => [c, c]))}
      ${sel("type", type, OFFERING_TYPES.map((t) => [t, TYPE_SHORT[t] || t]))}
      ${sel("status", status, OFFERING_STATUSES.map((t) => [t, t]))}
      ${sel("availability", avail, [["on_sale", "On sale"], ["not_on_sale", "Not on sale"]])}
      <button type="submit">Filter</button> <a href="?">Clear</a>
    </form>
    <p class="muted" data-dashboard-count>${shown.length} of ${services.length} services. Prices are the stored selling prices; "on sale" means approved and active.</p>
    <div class="table-scroll"><table data-catalogue-dashboard>
      <tr><th>Order</th><th>Service</th><th>Category</th><th>Type</th><th>Express</th><th>Regular / price</th><th>Status</th><th>Page</th><th></th></tr>
      ${rows || '<tr><td colspan="9" class="muted">No services match.</td></tr>'}
    </table></div>
    <style>.dashboard-filters{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;margin-bottom:.6rem}.dashboard-filters input,.dashboard-filters select{width:auto;max-width:14rem;margin:0}
      .nowrap{white-space:nowrap}.small{font-size:.75rem}button.small{padding:.1rem .4rem;font-size:.75rem}button.linkish{background:none;border:0;color:#0d3d25;text-decoration:underline;padding:0;font-size:inherit;cursor:pointer}</style>`, staff.email);
}

/** Copies a service as an inactive, unapproved draft (prices, content, requirements, page draft). */
export async function duplicateServiceHandler(request, env, staff, serviceId) {
  const denied = adminOnly(staff);
  if (denied) return denied;
  const src = await getServiceById(env.DB, serviceId);
  if (!src) throw new HttpError(404, "Not found");
  const en = await env.DB.prepare("SELECT title FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en'").bind(serviceId).first();
  const id = await suggestServiceId(env.DB, `${en ? en.title : serviceId} copy`);
  const cols = Object.keys(src).filter((c) => !["id", "active", "offering_status", "approved_at", "approved_by_staff_email", "approval_invalidated_at", "approval_invalidated_by", "approval_invalidated_reason", "created_at", "updated_at"].includes(c));
  const stmts = [
    env.DB.prepare(`INSERT INTO checkout_services (id, ${cols.join(", ")}, active, offering_status) VALUES (?, ${cols.map(() => "?").join(", ")}, 0, 'draft')`).bind(id, ...cols.map((c) => src[c])),
  ];
  const i18n = (await env.DB.prepare("SELECT * FROM checkout_service_i18n WHERE service_id = ?").bind(serviceId).all()).results || [];
  for (const r of i18n) {
    const row = { ...r, service_id: id, title: r.lang === "en" ? `${r.title} (copy)` : r.title, linguistic_verification: r.linguistic_verification, needs_review: r.needs_review };
    const k = Object.keys(row);
    stmts.push(env.DB.prepare(`INSERT INTO checkout_service_i18n (${k.join(", ")}) VALUES (${k.map(() => "?").join(", ")})`).bind(...k.map((x) => row[x])));
  }
  for (const c of (await env.DB.prepare("SELECT * FROM checkout_price_components WHERE service_id = ?").bind(serviceId).all()).results || []) {
    stmts.push(env.DB.prepare("INSERT INTO checkout_price_components (id, service_id, component_type, label, amount_php_centavos, display_order) VALUES (?, ?, ?, ?, ?, ?)").bind(newId(), id, c.component_type, c.label, c.amount_php_centavos, c.display_order || 0));
  }
  for (const r of (await env.DB.prepare("SELECT * FROM checkout_service_requirements WHERE service_id = ? AND active = 1").bind(serviceId).all()).results || []) {
    stmts.push(env.DB.prepare("INSERT INTO checkout_service_requirements (id, service_id, label_en, labels_json, display_order, created_by_staff_email, kind, photo_spec) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(newId(), id, r.label_en, r.labels_json, r.display_order, staff.email, r.kind, r.photo_spec));
  }
  const page = await env.DB.prepare("SELECT draft_json, published_json FROM service_pages WHERE service_id = ?").bind(serviceId).first();
  const layout = page ? page.draft_json || page.published_json : null;
  if (layout) stmts.push(env.DB.prepare("INSERT INTO service_pages (service_id, draft_json, draft_updated_by, draft_updated_at) VALUES (?, ?, ?, datetime('now'))").bind(id, layout, staff.email));
  stmts.push(env.DB.prepare("INSERT INTO audit_log (id, actor_type, actor_id_or_email, action, target_table, target_id, metadata) VALUES (?, 'staff', ?, 'duplicated_catalogue_entry', 'checkout_services', ?, ?)").bind(newId(), staff.email, id, JSON.stringify({ from: serviceId })));
  await env.DB.batch(stmts);
  return redirect(request, `/staff/instant-services/catalogue/${id}`);
}

/** Moves a service one place up or down in the display order (renumbers in steps of 10). */
export async function moveServiceHandler(request, env, staff, serviceId) {
  const denied = adminOnly(staff);
  if (denied) return denied;
  const form = await request.formData();
  const dir = form.get("direction") === "up" ? -1 : 1;
  const list = await listAllServicesForStaff(env.DB);
  const i = list.findIndex((s) => s.id === serviceId);
  if (i < 0) throw new HttpError(404, "Not found");
  const j = i + dir;
  if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
  await env.DB.batch(list.map((s, n) => env.DB.prepare("UPDATE checkout_services SET display_order = ? WHERE id = ?").bind((n + 1) * 10, s.id)));
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "moved_catalogue_entry", targetTable: "checkout_services", targetId: serviceId, metadata: JSON.stringify({ direction: dir < 0 ? "up" : "down" }) });
  return redirect(request, "/staff/instant-services/catalogue/");
}

// Guided view of the existing create/edit form: one step at a time, and only
// the pricing section that applies to the chosen purchase mechanism. The
// form, its fields and its server-side validation are unchanged -- without
// JavaScript every section stays visible.
export const GUIDED_FORM_SCRIPT = `<div class="guided-steps" data-guided-steps hidden>
  <ol>
    <li><button type="button" data-step="0">1. Service identity</button></li>
    <li><button type="button" data-step="1">2. Purchase mechanism</button></li>
    <li><button type="button" data-step="2">3. Prices and processing</button></li>
    <li><button type="button" data-step="3">4. Languages</button></li>
    <li><button type="button" data-step="4">5. Review and save</button></li>
    <li><button type="button" class="secondary" data-guided-all>Show the whole form</button></li>
  </ol>
</div>
<style>.guided-steps ol{display:flex;flex-wrap:wrap;gap:.3rem;list-style:none;padding:0;margin:0 0 1rem}.guided-steps button{background:#fff;color:#0d3d25;border:1px solid #c9c4b5}.guided-steps button[aria-current="step"]{background:#0d3d25;color:#fff}
.guided-nav{display:flex;gap:.5rem;margin:1rem 0}.guided-hidden{display:none!important}</style>
<script>
document.addEventListener("DOMContentLoaded", function(){
  var box=document.querySelector("[data-guided-steps]"); if(!box) return;
  var form=box.parentNode.querySelector("form"); if(!form) return;
  var sec=function(id){return document.getElementById("section-"+id)};
  var steps=[["content-en"],["config"],["tiers","components"],["translations"],[]];
  var typeSel=form.querySelector('[name="offeringType"]');
  var cur=0; box.hidden=false;
  var nav=document.createElement("div"); nav.className="guided-nav";
  nav.innerHTML='<button type="button" class="secondary" data-guided-back>Back</button><button type="button" data-guided-next>Next</button>';
  var submit=form.querySelector('button[type="submit"]'); form.insertBefore(nav, submit);
  // the purchase mechanism comes first in the config step
  var cfg=sec("config"); if(cfg) cfg.querySelector(".staff-collapsible__body").insertAdjacentHTML("afterbegin",'<p class="muted" data-guided-type-help>Choose how customers buy this service. Only the settings for that choice are shown in the next step.</p>');
  function relevant(id){
    var t=typeSel?typeSel.value:"document_automated";
    var tiered=t==="document_automated"||t==="document_manual";
    if(id==="tiers") return tiered;
    if(id==="components") return t==="fixed_price_service"||t==="bookable_service";
    return true;
  }
  function show(n){
    cur=Math.max(0,Math.min(steps.length-1,n));
    ["content-en","config","tiers","components","translations"].forEach(function(id){var el=sec(id); if(!el) return;
      var on=cur===4?relevant(id):steps[cur].indexOf(id)>=0&&relevant(id);
      el.classList.toggle("guided-hidden",!on); if(on) el.open=true;});
    if(cur===2&&!relevant("tiers")&&!relevant("components")){ var p=document.querySelector("[data-guided-enquiry-note]"); if(!p){ form.insertAdjacentHTML("afterbegin",'<p class="card" data-guided-enquiry-note>Enquiry-only services have no online price: customers send an enquiry and FIS quotes individually.</p>'); } }
    var note=document.querySelector("[data-guided-enquiry-note]"); if(note) note.classList.toggle("guided-hidden", cur!==2);
    box.querySelectorAll("[data-step]").forEach(function(b){ if(+b.getAttribute("data-step")===cur) b.setAttribute("aria-current","step"); else b.removeAttribute("aria-current"); });
    nav.querySelector("[data-guided-back]").disabled=cur===0;
    nav.querySelector("[data-guided-next]").classList.toggle("guided-hidden",cur===steps.length-1);
    submit.classList.toggle("guided-hidden",cur!==steps.length-1);
    window.scrollTo(0,0);
  }
  var all=false;
  function showAll(){ all=true; ["content-en","config","tiers","components","translations"].forEach(function(id){var el=sec(id); if(el){el.classList.remove("guided-hidden"); el.open=true;}});
    nav.classList.add("guided-hidden"); submit.classList.remove("guided-hidden"); box.querySelectorAll("[data-step]").forEach(function(b){b.removeAttribute("aria-current")}); }
  box.addEventListener("click",function(e){ if(e.target.closest("[data-guided-all]")){ showAll(); return; } var b=e.target.closest("[data-step]"); if(b){ all=false; nav.classList.remove("guided-hidden"); show(+b.getAttribute("data-step")); } });
  nav.querySelector("[data-guided-back]").addEventListener("click",function(){show(cur-1)});
  nav.querySelector("[data-guided-next]").addEventListener("click",function(){show(cur+1)});
  if(typeSel) typeSel.addEventListener("change",function(){ if(!all) show(cur); });
  // suggest a readable service ID from the English title
  var t=form.querySelector('[name="title_en"]'), idf=form.querySelector('[name="serviceId"]');
  if(t&&idf){ t.addEventListener("input",function(){ if(idf.dataset.touched) return; idf.value=("svc-"+t.value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")).slice(0,48).replace(/-+$/,""); });
    idf.addEventListener("input",function(){idf.dataset.touched="1"; var h=form.querySelector('[name="serviceIdTyped"]'); if(h) h.value="1";}); }
  // an error re-render opens the failing section: start on its step
  show(0);
});
</script>`;
