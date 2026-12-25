// Staff Portal: Accreditation & Representatives settings (round 4, owner
// decision E). Admins edit; other staff see the current values read-only.
import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError } from "../lib/storage.js";
import { currentAccreditation, accreditationHistory, saveAccreditation, listRepresentatives, saveRepresentative, representativeName } from "../lib/fisRepresentatives.js";

const BASE = "/staff/settings/accreditation";

function field(name, label, value, { type = "text", disabled, hint } = {}) {
  return `<label for="s-${name}">${escapeHtml(label)}</label>${hint ? `<p class="muted" style="margin:0 0 .25rem">${escapeHtml(hint)}</p>` : ""}<input type="${type}" id="s-${name}" name="${name}" value="${escapeHtml(value || "")}"${disabled ? " disabled" : ""}>`;
}

function repForm(rep, admin) {
  const r = rep || {};
  const action = rep ? `${BASE}/representatives/${encodeURIComponent(rep.id)}` : `${BASE}/representatives`;
  return `<form method="POST" action="${action}" data-rep-form="${rep ? escapeHtml(rep.id) : "new"}">
    ${field("lastName", "Last name", r.lastName, { disabled: !admin })}
    ${field("firstName", "First / given name", r.firstName, { disabled: !admin })}
    ${field("middleName", "Middle name", r.middleName, { disabled: !admin })}
    ${field("position", "Position", r.position, { disabled: !admin })}
    ${field("biIdNumber", "Individual BI representative ID (if any)", r.biIdNumber, { disabled: !admin })}
    ${field("contactNumber", "Contact number", r.contactNumber, { disabled: !admin })}
    ${field("email", "E-mail", r.email, { type: "email", disabled: !admin })}
    ${field("officeAddress", "Office address (if different from the agency's)", r.officeAddress, { disabled: !admin })}
    <label for="s-active-${rep ? escapeHtml(rep.id) : "new"}">Status</label>
    <select name="active" id="s-active-${rep ? escapeHtml(rep.id) : "new"}"${admin ? "" : " disabled"}><option value="1"${r.active !== false ? " selected" : ""}>Active (can be assigned)</option><option value="0"${r.active === false ? " selected" : ""}>Inactive</option></select>
    ${admin ? `<button type="submit">${rep ? "Save representative" : "Add representative"}</button>` : ""}
  </form>`;
}

export async function viewAccreditationSettings(env, staff) {
  const admin = staff.role === "admin";
  const acc = await currentAccreditation(env.DB);
  const s = acc.settings;
  const reps = await listRepresentatives(env.DB);
  const history = await accreditationHistory(env.DB, 8);
  const today = new Date().toISOString().slice(0, 10);
  const validity = !s.accreditationNumber ? '<span class="priority-badge priority-badge--urgent">Not configured</span>'
    : s.validUntil && s.validUntil < today ? '<span class="priority-badge priority-badge--urgent">Expired</span>'
    : '<span class="status">Configured</span>';
  return staffPage(
    "Accreditation & Representatives",
    `<h1>Accreditation &amp; Representatives</h1>
     <p class="muted">Used on every BI form that prints FIS's accredited business name, accreditation number or an authorized representative. Assigning a representative to an application stores a snapshot of these details; later changes here do not alter applications already assigned (re-assign to update them). Enter only verified details.${admin ? "" : " Only administrators can change these settings."}</p>
     <div class="card" data-settings-accreditation>
       <h2>Accreditation ${validity}</h2>
       <form method="POST" action="${BASE}">
         ${field("businessName", "Full accredited business name (printed in full, never abbreviated)", s.businessName, { disabled: !admin })}
         ${field("accreditationNumber", "BI accreditation number", s.accreditationNumber, { disabled: !admin })}
         ${field("validFrom", "Valid from", s.validFrom, { type: "date", disabled: !admin })}
         ${field("validUntil", "Valid until", s.validUntil, { type: "date", disabled: !admin })}
         ${field("officeAddress", "Office address", s.officeAddress, { disabled: !admin })}
         ${field("contactNumbers", "Office contact number(s)", s.contactNumbers, { disabled: !admin })}
         ${field("email", "Office e-mail", s.email, { type: "email", disabled: !admin })}
         ${field("notes", "Notes (internal)", s.notes, { disabled: !admin })}
         ${admin ? '<button type="submit">Save accreditation settings</button>' : ""}
       </form>
       ${acc.saved ? `<p class="muted">Last saved ${escapeHtml(acc.savedAt)} by ${escapeHtml(acc.savedBy)}.</p>` : '<p class="muted">Not saved yet — the business name defaults to FOREIGN IMMIGRATION SERVICES; the accreditation number must be entered before representative fields can be filled.</p>'}
       ${history.length > 1 ? `<details><summary>Earlier versions (${history.length - 1})</summary>${history.slice(1).map((h) => `<p class="muted">${escapeHtml(h.savedAt)} — ${escapeHtml(h.savedBy)}: ${escapeHtml(h.settings.businessName || "")} · ${escapeHtml(h.settings.accreditationNumber || "—")} · valid ${escapeHtml(h.settings.validFrom || "?")} to ${escapeHtml(h.settings.validUntil || "?")}</p>`).join("")}</details>` : ""}
     </div>
     <div class="card" data-settings-representatives>
       <h2>Accredited representatives</h2>
       ${reps.length ? reps.map((r) => `<details data-rep="${escapeHtml(r.id)}"><summary><strong>${escapeHtml(representativeName(r))}</strong>${r.position ? ` — ${escapeHtml(r.position)}` : ""}${r.active ? "" : ' <span class="muted">(inactive)</span>'}</summary>${repForm(r, admin)}</details>`).join("") : '<p class="muted">No representatives yet.</p>'}
       ${admin ? `<h3>Add a representative</h3>${repForm(null, true)}` : ""}
     </div>`,
    staff.email
  );
}

function requireAdmin(staff) {
  if (staff.role !== "admin") throw new HttpError(403, "Changing accreditation and representative settings requires administrator authorization.");
}

export async function postAccreditationSettings(request, env, staff) {
  const form = await request.formData();
  requireAdmin(staff);
  await saveAccreditation(env.DB, staff, form);
  return Response.redirect(`${new URL(request.url).origin}${BASE}`, 303);
}

export async function postRepresentative(request, env, staff, id) {
  const form = await request.formData();
  requireAdmin(staff);
  await saveRepresentative(env.DB, staff, form, id || null);
  return Response.redirect(`${new URL(request.url).origin}${BASE}`, 303);
}
