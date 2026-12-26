// Staff Portal: catalogue bulk import (Dec 2026) -- upload, preview,
// apply, roll back, and export of the current catalogue in import format.
// Administrators only for every step that changes or stages the catalogue.

import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError } from "../lib/storage.js";
import { logAudit } from "../lib/db.js";
import { createImportPreview, applyImport, rollbackImport, exportCatalogue } from "../lib/catalogueImport.js";

const BASE = "/staff/instant-services/catalogue/import";
function requireAdmin(staff) {
  if (staff.role !== "admin") throw new HttpError(403, "Catalogue imports require administrator authorization.");
}
const back = (request, path) => Response.redirect(`${new URL(request.url).origin}${path}`, 303);

export async function importHome(env, staff) {
  const { results } = await env.DB.prepare("SELECT id, filename, status, uploaded_by_staff_email, created_at, applied_at, applied_by_staff_email, rolled_back_at, summary_json FROM catalogue_imports ORDER BY created_at DESC LIMIT 30").all();
  const rows = (results || []).map((r) => {
    const c = (JSON.parse(r.summary_json || "{}").counts) || {};
    return `<tr data-import-row="${r.id}" data-import-status="${r.status}"><td><a href="${BASE}/${r.id}">${escapeHtml(r.filename)}</a></td><td><span class="status">${escapeHtml(r.status)}</span></td>
      <td>${c.create || 0} new · ${c.update || 0} updated · ${c.unchanged || 0} unchanged${c.errors ? ` · <strong>${c.errors} with errors</strong>` : ""}</td>
      <td>${escapeHtml(r.created_at)} ${escapeHtml(r.uploaded_by_staff_email)}${r.applied_at ? `<br>applied ${escapeHtml(r.applied_at)} ${escapeHtml(r.applied_by_staff_email || "")}` : ""}${r.rolled_back_at ? `<br>rolled back ${escapeHtml(r.rolled_back_at)}` : ""}</td></tr>`;
  }).join("");
  const body = `<p><a href="/staff/instant-services/catalogue/">← Catalogue</a></p>
    <h1>Catalogue import</h1>
    <div class="card">
      <p>Load the owner-approved catalogue in one step. Format: <code>docs/FIS_CATALOGUE_IMPORT_FORMAT.md</code> (JSON). Start from the current catalogue: <a href="/staff/instant-services/catalogue/export.json" data-catalogue-export>download it in import format</a>.</p>
      <ul class="muted"><li>Upload shows a preview first — nothing changes until you apply it.</li>
        <li>Imported services are inactive drafts. Each one is approved and activated on its own catalogue page.</li>
        <li>Prices are recorded in price history. An applied import can be rolled back.</li></ul>
      <form method="POST" action="${BASE}" enctype="multipart/form-data" data-import-upload>
        <label>Catalogue file (.json) <input type="file" name="file" accept=".json,application/json" required></label>
        <button type="submit">Upload and preview</button>
      </form>
    </div>
    <table><thead><tr><th>File</th><th>Status</th><th>Summary</th><th>When</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="muted">No imports yet.</td></tr>'}</tbody></table>`;
  return staffPage("Catalogue import", body, staff.email);
}

export async function uploadImport(request, env, staff) {
  const form = await request.formData();
  requireAdmin(staff);
  const file = form.get("file");
  if (!file || typeof file === "string") throw new HttpError(400, "Choose the catalogue file.");
  const text = await file.text();
  const r = await createImportPreview(env.DB, { filename: file.name, text, staffEmail: staff.email });
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "previewed_catalogue_import", targetTable: "catalogue_imports", targetId: r.id, metadata: JSON.stringify(r.counts || {}) });
  return back(request, `${BASE}/${r.id}`);
}

export async function viewImport(env, staff, id) {
  const imp = await env.DB.prepare("SELECT * FROM catalogue_imports WHERE id = ?").bind(id).first();
  if (!imp) throw new HttpError(404, "Import not found");
  const s = JSON.parse(imp.summary_json || "{}");
  const c = s.counts || {};
  const rows = (s.rows || []).map((r) => `<tr data-import-service="${escapeHtml(r.id || "")}" data-import-action="${r.action}"${r.errors.length ? ' data-import-error="true"' : ""}>
      <td>${escapeHtml(r.id || `#${r.index}`)}<br><span class="muted">${escapeHtml(r.title || "")}</span></td>
      <td><span class="status">${escapeHtml(r.action)}</span></td>
      <td>${r.changes.map((x) => escapeHtml(x)).join("<br>")}</td>
      <td>${r.errors.map((e) => `<div class="readiness-tag--blocking">${escapeHtml(e)}</div>`).join("")}${r.warnings.map((w) => `<div class="muted">⚠ ${escapeHtml(w)}</div>`).join("")}</td></tr>`).join("");
  const report = imp.rollback_report_json ? JSON.parse(imp.rollback_report_json) : null;
  const body = `<p><a href="${BASE}">← Catalogue import</a></p>
    <h1>Import: ${escapeHtml(imp.filename)}</h1>
    <p>Status <span class="status" data-import-status>${escapeHtml(imp.status)}</span> · uploaded ${escapeHtml(imp.created_at)} by ${escapeHtml(imp.uploaded_by_staff_email)} · SHA-256 <code>${escapeHtml(imp.sha256.slice(0, 16))}…</code></p>
    ${(s.fileErrors || []).map((e) => `<p class="readiness-tag--blocking">${escapeHtml(e)}</p>`).join("")}
    <p data-import-counts>${c.create || 0} new · ${c.update || 0} updated · ${c.unchanged || 0} unchanged · ${c.blocked || 0} blocked · ${c.errors || 0} with errors · ${c.warnings || 0} warnings</p>
    ${imp.status === "previewed" ? (s.ok
      ? `<form method="POST" action="${BASE}/${id}/apply" data-import-apply><p>Applying creates/updates the services above as <strong>inactive drafts</strong> (an updated service's earlier approval is cleared). Approve and activate each one on its catalogue page afterwards.</p><button type="submit">Apply import</button></form>`
      : '<p class="readiness-tag--blocking">Fix the errors and upload the corrected file. Nothing has been changed.</p>') : ""}
    ${imp.status === "applied" ? `<form method="POST" action="${BASE}/${id}/rollback" data-import-rollback><button type="submit" class="secondary">Roll back this import</button> <span class="muted">Restores the services as they were before (services already activated are left unchanged and listed).</span></form>` : ""}
    ${report ? `<div class="card" data-import-rollback-report><p>Rolled back ${escapeHtml(imp.rolled_back_at)} by ${escapeHtml(imp.rolled_back_by_staff_email)}: ${report.deleted.length} new services removed, ${report.archived.length} archived (they have orders), ${report.restored.length} restored${report.skippedLive.length ? `; <strong>left unchanged because active: ${escapeHtml(report.skippedLive.join(", "))}</strong>` : ""}.</p></div>` : ""}
    <table><thead><tr><th>Service</th><th>Action</th><th>Changes</th><th>Errors / warnings</th></tr></thead><tbody>${rows}</tbody></table>`;
  return staffPage("Catalogue import preview", body, staff.email);
}

export async function applyImportRoute(request, env, staff, id) {
  requireAdmin(staff);
  const r = await applyImport(env.DB, id, staff.email);
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "applied_catalogue_import", targetTable: "catalogue_imports", targetId: id, metadata: JSON.stringify(r) });
  return back(request, `${BASE}/${id}`);
}

export async function rollbackImportRoute(request, env, staff, id) {
  requireAdmin(staff);
  const r = await rollbackImport(env.DB, id, staff.email);
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "rolled_back_catalogue_import", targetTable: "catalogue_imports", targetId: id, metadata: JSON.stringify(r) });
  return back(request, `${BASE}/${id}`);
}

export async function exportCatalogueRoute(env, staff) {
  const data = await exportCatalogue(env.DB);
  return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="fis-catalogue-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" } });
}
