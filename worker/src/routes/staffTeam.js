// Staff accounts (Dec 2026): administrators add people, change roles and
// deactivate accounts without a developer. Signing in still requires the
// person's email to be allowed in the Cloudflare Access policy for /staff/.
// Safeguards: you cannot change or deactivate your own account, and the
// last active administrator cannot be removed or demoted.
import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { logAudit } from "../lib/db.js";
import { newId } from "../lib/crypto.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const redirect = (request, msg) => new Response(null, { status: 303, headers: { Location: new URL(`/staff/team${msg ? `?msg=${encodeURIComponent(msg)}` : ""}`, request.url).toString() } });

export async function teamPage(env, staff, url) {
  const { results } = await env.DB.prepare("SELECT * FROM staff ORDER BY active DESC, role, email").all();
  const admin = staff.role === "admin";
  const msg = url.searchParams.get("msg");
  const rows = (results || []).map((s) => `<tr data-staff-row="${escapeHtml(s.email)}"><td>${escapeHtml(s.full_name)}<br><span class="muted">${escapeHtml(s.email)}</span></td><td>${escapeHtml(s.role)}</td><td>${s.active ? "active" : '<span class="muted">deactivated</span>'}</td>
    <td>${admin && s.id !== staff.id ? `<form method="POST" action="/staff/team/${s.id}" style="display:inline"><select name="role" aria-label="Role">${["staff", "admin"].map((r) => `<option value="${r}"${r === s.role ? " selected" : ""}>${r}</option>`).join("")}</select>
      <select name="active" aria-label="Status"><option value="1"${s.active ? " selected" : ""}>active</option><option value="0"${s.active ? "" : " selected"}>deactivated</option></select> <button type="submit" class="secondary">Save</button></form>` : s.id === staff.id ? '<span class="muted">you</span>' : ""}</td></tr>`).join("");
  return staffPage("Team", `<h1>Team — staff accounts</h1>
    ${msg ? `<div class="card" data-team-msg><p>${escapeHtml(msg)}</p></div>` : ""}
    <div class="card"><p><strong>Administrators</strong> manage prices, approvals, the catalogue, service pages, payment verification and settings. <strong>Staff</strong> work on enquiries and applications. A new person must also be allowed in the Cloudflare Access policy for the Staff Portal before they can sign in.</p></div>
    <div class="table-scroll"><table><tr><th>Person</th><th>Role</th><th>Status</th><th></th></tr>${rows}</table></div>
    ${admin ? `<div class="card"><h2>Add a person</h2><form method="POST" action="/staff/team">
      <label>Full name <input type="text" name="fullName" required maxlength="120"></label>
      <label>Email (the one they sign in with) <input type="email" name="email" required maxlength="200"></label>
      <label>Role <select name="role"><option value="staff">staff</option><option value="admin">admin</option></select></label>
      <button type="submit">Add</button></form></div>` : ""}`, staff.email);
}

export async function teamPost(request, env, staff, staffId) {
  if (staff.role !== "admin") return new Response("Only an administrator can manage staff accounts.", { status: 403 });
  const form = await request.formData();
  const role = form.get("role") === "admin" ? "admin" : "staff";
  if (!staffId) {
    const email = String(form.get("email") || "").trim().toLowerCase();
    const fullName = String(form.get("fullName") || "").trim().slice(0, 120);
    if (!EMAIL.test(email) || !fullName) return redirect(request, "Enter a name and a valid email address.");
    const existing = await env.DB.prepare("SELECT id FROM staff WHERE email = ?").bind(email).first();
    if (existing) return redirect(request, `${email} already has an account — change it in the list.`);
    const id = newId();
    await env.DB.prepare("INSERT INTO staff (id, email, full_name, role, active) VALUES (?, ?, ?, ?, 1)").bind(id, email, fullName, role).run();
    await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "added_staff_account", targetTable: "staff", targetId: id, metadata: JSON.stringify({ email, role }) });
    return redirect(request, `Added ${email} as ${role}. Also allow this email in the Cloudflare Access policy.`);
  }
  if (staffId === staff.id) return redirect(request, "You cannot change your own account.");
  const target = await env.DB.prepare("SELECT * FROM staff WHERE id = ?").bind(staffId).first();
  if (!target) return redirect(request, "Account not found.");
  const active = form.get("active") === "0" ? 0 : 1;
  if (target.role === "admin" && target.active && (role !== "admin" || !active)) {
    const admins = (await env.DB.prepare("SELECT COUNT(*) AS n FROM staff WHERE role = 'admin' AND active = 1").first()).n;
    if (admins <= 1) return redirect(request, "The last active administrator cannot be removed or demoted.");
  }
  await env.DB.prepare("UPDATE staff SET role = ?, active = ? WHERE id = ?").bind(role, active, staffId).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "changed_staff_account", targetTable: "staff", targetId: staffId, metadata: JSON.stringify({ email: target.email, from: { role: target.role, active: target.active }, to: { role, active } }) });
  return redirect(request, `Saved ${target.email}: ${role}, ${active ? "active" : "deactivated"}.`);
}
