// Staff operations (Dec 2026 launch): the work dashboard (Staff Portal
// home), the transactional email log (failures visible, resend, provider
// test) and QR Ph payment reconciliation. Reads the existing tables; the
// only new state is migration 0025's email_log and payment receipt fields.

import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError } from "../lib/storage.js";
import { logAudit } from "../lib/db.js";
import { resendLoggedEmail, sendTestEmail, CREDENTIAL_TEMPLATES } from "../lib/email.js";

function requireAdmin(staff) {
  if (staff.role !== "admin") throw new HttpError(403, "Reconciling payments against the statement requires administrator authorization.");
}

const rows = async (db, sql, ...binds) => ((await db.prepare(sql).bind(...binds).all()).results || []);
const ago = (ts) => {
  if (!ts) return "";
  const ms = Date.now() - Date.parse(String(ts).replace(" ", "T") + (String(ts).endsWith("Z") ? "" : "Z"));
  const h = Math.floor(ms / 3600000);
  return h < 1 ? "under 1 h" : h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`;
};

function section(key, title, items, { empty = "Nothing waiting.", more = null } = {}) {
  return `<div class="card dash-section" data-dash="${key}">
    <h2>${escapeHtml(title)} <span class="status" data-dash-count>${items.length}</span></h2>
    ${items.length ? `<ul>${items.slice(0, 15).map((i) => `<li><a href="${escapeHtml(i.href)}">${escapeHtml(i.label)}</a>${i.meta ? ` <span class="muted">— ${escapeHtml(i.meta)}</span>` : ""}</li>`).join("")}</ul>${items.length > 15 ? `<p class="muted">+${items.length - 15} more</p>` : ""}` : `<p class="muted">${escapeHtml(empty)}</p>`}
    ${more ? `<p><a href="${more}">Open the full list →</a></p>` : ""}
  </div>`;
}

// What needs a person now, most urgent first: money to verify, customers
// waiting on FIS, documents to prepare and file, deliveries, then
// monitoring (failed emails).
export async function dashboard(env, staff) {
  const db = env.DB;
  const payments = await rows(db, `SELECT p.id, p.amount_php, p.submitted_at, p.checkout_order_id, p.application_id, a.reference
      FROM payment_requests p LEFT JOIN applications a ON a.id = p.application_id
      WHERE p.status = 'submitted' ORDER BY p.submitted_at ASC LIMIT 50`);
  const enquiries = await rows(db, "SELECT id, reference, full_name, service_slug, priority, created_at FROM enquiries WHERE status = 'new' AND archived_at IS NULL ORDER BY CASE priority WHEN 'urgent' THEN 0 ELSE 1 END, created_at ASC LIMIT 50");
  // same rule as the "Needs your attention" tile: the latest non-system
  // message in the application's conversation is the customer's
  const clientMessages = await rows(db, `SELECT a.id, a.reference, c.last_message_at AS last_client FROM conversations c JOIN applications a ON a.id = c.application_id
      WHERE (SELECT m.sender_type FROM communication_messages m WHERE m.conversation_id = c.id AND m.sender_type != 'system' ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1) = 'client'
      ORDER BY c.last_message_at ASC LIMIT 50`);
  const docsReceived = await rows(db, `SELECT dr.id, dr.label, dr.updated_at, a.id AS application_id, a.reference FROM document_requests dr JOIN applications a ON a.id = dr.application_id
      WHERE dr.status = 'submitted' ORDER BY dr.updated_at ASC LIMIT 50`);
  const paidToStart = await rows(db, `SELECT o.id, o.application_id, a.reference, i.title, o.updated_at, s.offering_type FROM checkout_orders o
      JOIN checkout_services s ON s.id = o.service_id LEFT JOIN applications a ON a.id = o.application_id
      LEFT JOIN checkout_service_i18n i ON i.service_id = s.id AND i.lang = 'en'
      WHERE o.status = 'paid' AND s.offering_type IN ('document_manual', 'fixed_price_service') AND (a.status IS NULL OR a.status IN ('enquiry_received', 'under_review'))
      ORDER BY o.updated_at ASC LIMIT 50`);
  const biReview = await rows(db, `SELECT b.id, b.bi_form_id, b.status, b.updated_at, a.reference FROM bi_form_submissions b LEFT JOIN applications a ON a.id = b.application_id
      WHERE b.status IN ('submitted', 'under_review') ORDER BY b.updated_at ASC LIMIT 50`);
  const biFiling = await rows(db, `SELECT b.id, b.bi_form_id, b.updated_at, a.reference, a.status AS app_status FROM bi_form_submissions b LEFT JOIN applications a ON a.id = b.application_id
      WHERE b.status IN ('approved', 'published') AND (a.status IS NULL OR a.status NOT IN ('submitted', 'awaiting_authority_action', 'completed')) ORDER BY b.updated_at ASC LIMIT 50`);
  const docsRequested = await rows(db, `SELECT a.id, a.reference, COUNT(*) AS n, MIN(dr.created_at) AS since FROM document_requests dr JOIN applications a ON a.id = dr.application_id
      WHERE dr.status = 'requested' AND dr.client_visible = 1 AND a.status != 'completed' GROUP BY a.id ORDER BY since ASC LIMIT 50`);
  const vip = await rows(db, `SELECT id, status, scheduled_local_date, scheduled_local_time, flight_number FROM airport_vip_bookings
      WHERE status IN ('payment_verified', 'availability_under_review', 'reschedule_requested', 'refund_pending') ORDER BY scheduled_departure_utc ASC LIMIT 50`);
  const deliveries = await rows(db, `SELECT h.order_id, h.status, h.changed_at FROM checkout_delivery_status_history h
      WHERE h.id = (SELECT h2.id FROM checkout_delivery_status_history h2 WHERE h2.order_id = h.order_id ORDER BY h2.changed_at DESC, h2.id DESC LIMIT 1)
        AND h.status IN ('ready_for_dispatch', 'ready_for_shipment', 'delivery_payment_verification', 'delivery_exception') ORDER BY h.changed_at ASC LIMIT 50`);
  const emailFailures = await rows(db, "SELECT id, template, to_email, status, created_at FROM email_log WHERE status != 'sent' AND created_at > datetime('now', '-7 days') AND id NOT IN (SELECT retry_of FROM email_log WHERE retry_of IS NOT NULL AND status = 'sent') ORDER BY created_at DESC LIMIT 50");

  const { attentionSummaryHtml } = await import("./staff.js");
  const body = `<h1>Today</h1>
    ${await attentionSummaryHtml(env)}
    <p class="muted">Work waiting for FIS, oldest first. Customers can buy and submit with items outstanding; these are the follow-ups.</p>
    <div class="dash-grid">
    ${section("payments", "Payments to verify (QR Ph)", payments.map((p) => ({ href: p.checkout_order_id ? `/staff/instant-services/orders/${p.checkout_order_id}` : `/staff/applications/${p.application_id}`, label: `${p.reference || p.checkout_order_id || p.id.slice(0, 8)} — ₱${Number(p.amount_php).toFixed(2)}`, meta: `proof uploaded ${ago(p.submitted_at)} ago` })), { more: "/staff/operations/payments" })}
    ${section("messages", "Customer messages awaiting a reply", clientMessages.map((m) => ({ href: `/staff/applications/${m.id}`, label: m.reference, meta: `waiting ${ago(m.last_client)}` })))}
    ${section("documents-received", "Documents received to review", docsReceived.map((d) => ({ href: `/staff/applications/${d.application_id}`, label: `${d.reference}: ${d.label}`, meta: `${ago(d.updated_at)} ago` })))}
    ${section("start-work", "Paid orders to start (staff-fulfilled services)", paidToStart.map((o) => ({ href: `/staff/instant-services/orders/${o.id}`, label: `${o.reference || o.id.slice(0, 8)} — ${o.title || ""}`, meta: `paid ${ago(o.updated_at)} ago` })))}
    ${section("bi-review", "Application forms in staff review", biReview.map((b) => ({ href: `/staff/bi-forms/${b.id}`, label: `${b.reference || b.id.slice(0, 8)} — ${b.bi_form_id}`, meta: `${b.status.replace("_", " ")} ${ago(b.updated_at)}` })), { more: "/staff/bi-forms/" })}
    ${section("bi-filing", "Approved forms — filing requirements / filing", biFiling.map((b) => ({ href: `/staff/bi-forms/${b.id}`, label: `${b.reference || b.id.slice(0, 8)} — ${b.bi_form_id}`, meta: `approved ${ago(b.updated_at)} ago; application: ${b.app_status || "—"}` })))}
    ${section("enquiries", "New enquiries", enquiries.map((e) => ({ href: `/staff/enquiries/${e.id}`, label: `${e.reference} — ${e.full_name}${e.priority === "urgent" ? " (urgent)" : ""}`, meta: `${e.service_slug}, ${ago(e.created_at)} ago` })), { more: "/staff/enquiries/" })}
    ${section("vip", "Airport VIP bookings needing action", vip.map((b) => ({ href: `/staff/airport-vip/bookings/${b.id}`, label: `${b.flight_number} ${b.scheduled_local_date} ${b.scheduled_local_time}`, meta: b.status.replace(/_/g, " ") })), { more: "/staff/airport-vip/bookings/" })}
    ${section("deliveries", "Deliveries to act on", deliveries.map((d) => ({ href: `/staff/instant-services/orders/${d.order_id}`, label: d.order_id.slice(0, 8), meta: `${d.status.replace(/_/g, " ")} ${ago(d.changed_at)}` })))}
    ${section("awaiting-customer", "Waiting on customers (documents requested)", docsRequested.map((a) => ({ href: `/staff/applications/${a.id}`, label: a.reference, meta: `${a.n} document(s), requested ${ago(a.since)} ago` })), { empty: "No outstanding customer documents." })}
    ${section("emails", "Emails not delivered (7 days)", emailFailures.map((e) => ({ href: "/staff/operations/emails", label: `${e.template} → ${e.to_email}`, meta: `${e.status.replace("_", " ")}, ${ago(e.created_at)} ago` })), { empty: "All emails delivered.", more: "/staff/operations/emails" })}
    </div>
    <style>.dash-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(22rem,1fr));gap:1rem}.dash-section h2{font-size:1.05rem;margin:0 0 .5rem}.dash-section ul{margin:0;padding-left:1.1rem}.dash-section li{margin:.2rem 0}.dash-section[data-dash] .status{margin-left:.35rem}</style>`;
  return staffPage("Today", body, staff.email);
}

// ---------------------------------------------------------------- emails
export async function emailLog(env, staff, url) {
  await env.DB.prepare("UPDATE email_log SET payload_json = NULL WHERE payload_json IS NOT NULL AND purge_after < datetime('now')").run();
  const status = url.searchParams.get("status") || "problems";
  const where = status === "all" ? "" : "WHERE status != 'sent'";
  const list = await rows(env.DB, `SELECT l.*, (SELECT r.status FROM email_log r WHERE r.retry_of = l.id ORDER BY r.created_at DESC LIMIT 1) AS retry_status FROM email_log l ${where} ORDER BY created_at DESC LIMIT 200`);
  const configured = !!env.RESEND_API_KEY;
  const tr = list.map((e) => `<tr data-email-log="${e.id}" data-email-status="${e.status}">
      <td>${escapeHtml(e.created_at)}</td><td>${escapeHtml(e.template)}</td><td>${escapeHtml(e.to_email)}</td><td>${escapeHtml(e.subject)}</td>
      <td><span class="status">${escapeHtml(e.status.replace("_", " "))}</span>${e.error ? `<div class="muted">${escapeHtml(e.error)}</div>` : ""}${e.retry_status ? `<div class="muted">resent: ${escapeHtml(e.retry_status)}</div>` : ""}</td>
      <td>${e.status !== "sent" && e.payload_json ? `<form method="POST" action="/staff/operations/emails/${e.id}/resend"><button type="submit">Resend</button></form>` : e.status !== "sent" && CREDENTIAL_TEMPLATES.includes(e.template) ? '<span class="muted">Sign-in link: the customer requests a new one</span>' : ""}</td></tr>`).join("");
  const body = `<h1>Transactional email</h1>
    <div class="card" data-email-provider="${configured ? "configured" : "missing"}">
      <p>Provider: ${configured ? "Resend key configured for this environment." : "<strong>No email provider key is configured for this environment — no email can be delivered.</strong> Add the RESEND_API_KEY secret to this Worker (owner / Cloudflare dashboard)."}</p>
      <form method="POST" action="/staff/operations/emails/test"><label>Send a test message to <input type="email" name="to" required value="${escapeHtml(staff.email)}"></label><button type="submit">Send test email</button></form>
    </div>
    <p><a href="?status=problems">Not delivered</a> · <a href="?status=all">All (latest 200)</a></p>
    <table><thead><tr><th>When (UTC)</th><th>Template</th><th>To</th><th>Subject</th><th>Status</th><th></th></tr></thead><tbody>${tr || '<tr><td colspan="6" class="muted">No messages.</td></tr>'}</tbody></table>`;
  return staffPage("Transactional email", body, staff.email);
}

export async function resendEmail(request, env, staff, logId) {
  try {
    await resendLoggedEmail(env, logId);
  } catch (err) {
    if (err.message === "not_retryable") throw new HttpError(400, "This message cannot be resent from the log.");
    // the new attempt is logged as failed; the page shows it
  }
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "resent_email", targetTable: "email_log", targetId: logId });
  return Response.redirect(`${new URL(request.url).origin}/staff/operations/emails`, 303);
}

export async function testEmail(request, env, staff) {
  const form = await request.formData();
  const to = String(form.get("to") || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new HttpError(400, "Enter a valid email address.");
  try { await sendTestEmail(env, { to, staffEmail: staff.email }); } catch { /* logged */ }
  return Response.redirect(`${new URL(request.url).origin}/staff/operations/emails?status=all`, 303);
}

// ---------------------------------------------------------------- payments
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };

async function verifiedPayments(db, from, to) {
  return rows(db, `SELECT p.*, a.reference AS app_reference, o.id AS order_id FROM payment_requests p
      LEFT JOIN applications a ON a.id = p.application_id LEFT JOIN checkout_orders o ON o.id = p.checkout_order_id
      WHERE p.status = 'paid' AND COALESCE(p.received_on, substr(p.paid_at, 1, 10)) BETWEEN ? AND ?
      ORDER BY COALESCE(p.received_on, substr(p.paid_at, 1, 10)), p.paid_at`, from, to);
}

function range(url) {
  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("from") || "") ? url.searchParams.get("from") : today.slice(0, 8) + "01";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("to") || "") ? url.searchParams.get("to") : today;
  return { from, to };
}

export async function paymentsReconciliation(env, staff, url) {
  const { from, to } = range(url);
  const list = await verifiedPayments(env.DB, from, to);
  const awaiting = await rows(env.DB, "SELECT p.id, p.amount_php, p.submitted_at, p.checkout_order_id, p.application_id, a.reference FROM payment_requests p LEFT JOIN applications a ON a.id = p.application_id WHERE p.status = 'submitted' ORDER BY p.submitted_at ASC");
  const total = list.reduce((t, p) => t + Number(p.received_amount_php ?? p.amount_php), 0);
  const unreconciled = list.filter((p) => !p.reconciled_at);
  const link = (p) => p.order_id ? `/staff/instant-services/orders/${p.order_id}` : `/staff/applications/${p.application_id}`;
  const tr = list.map((p) => `<tr data-recon-payment="${p.id}"${p.reconciled_at ? ' data-reconciled="true"' : ""}>
      <td>${p.reconciled_at ? "" : `<input type="checkbox" name="payment" value="${p.id}" form="recon-form">`}</td>
      <td>${escapeHtml(p.received_on || (p.paid_at || "").slice(0, 10))}</td>
      <td>${escapeHtml(p.payment_reference || "— not recorded —")}</td>
      <td>₱${Number(p.received_amount_php ?? p.amount_php).toFixed(2)}${p.received_amount_php != null && Math.abs(p.received_amount_php - p.amount_php) >= 0.005 ? ` <span class="muted">(due ₱${Number(p.amount_php).toFixed(2)})</span>` : ""}</td>
      <td>${escapeHtml(p.received_via || "")}</td>
      <td><a href="${link(p)}">${escapeHtml(p.app_reference || p.order_id || p.id.slice(0, 8))}</a></td>
      <td>${escapeHtml(p.verified_by_staff_email || "")}</td>
      <td>${p.reconciled_at ? `${escapeHtml(p.reconciled_at)} · ${escapeHtml(p.reconciled_by_staff_email || "")}` : '<span class="muted">not yet</span>'}</td></tr>`).join("");
  const body = `<h1>QR Ph payments — verification and reconciliation</h1>
    <div class="card"><h2>Awaiting verification <span class="status">${awaiting.length}</span></h2>
      ${awaiting.length ? `<ul>${awaiting.map((p) => `<li><a href="${p.checkout_order_id ? `/staff/instant-services/orders/${p.checkout_order_id}` : `/staff/applications/${p.application_id}`}">${escapeHtml(p.reference || p.id.slice(0, 8))}</a> — ₱${Number(p.amount_php).toFixed(2)} <span class="muted">proof ${ago(p.submitted_at)} ago</span></li>`).join("")}</ul>` : '<p class="muted">None.</p>'}</div>
    <form method="GET" class="card"><label>From <input type="date" name="from" value="${from}"></label> <label>To <input type="date" name="to" value="${to}"></label> <button type="submit">Show</button>
      <a href="/staff/operations/payments.csv?from=${from}&amp;to=${to}" data-recon-csv>Download CSV</a></form>
    <p data-recon-summary>${list.length} verified payment(s), ₱${total.toFixed(2)} received; ${unreconciled.length} not yet reconciled against the statement.</p>
    <form method="POST" action="/staff/operations/payments/reconcile" id="recon-form"><input type="hidden" name="from" value="${from}"><input type="hidden" name="to" value="${to}">
      <button type="submit">Mark selected as reconciled (matched on the statement)</button></form>
    <table><thead><tr><th></th><th>Received</th><th>Reference</th><th>Amount</th><th>Via</th><th>Application / order</th><th>Verified by</th><th>Reconciled</th></tr></thead><tbody>${tr || '<tr><td colspan="8" class="muted">No verified payments in this period.</td></tr>'}</tbody></table>`;
  return staffPage("QR Ph reconciliation", body, staff.email);
}

export async function paymentsCsv(env, staff, url) {
  const { from, to } = range(url);
  const list = await verifiedPayments(env.DB, from, to);
  const head = ["received_on", "payment_reference", "amount_received_php", "amount_due_php", "received_via", "application_reference", "order_id", "payment_id", "verified_by", "verified_at_utc", "reconciled_at_utc", "reconciled_by", "note"];
  const lines = list.map((p) => [p.received_on || (p.paid_at || "").slice(0, 10), p.payment_reference, Number(p.received_amount_php ?? p.amount_php).toFixed(2), Number(p.amount_php).toFixed(2), p.received_via, p.app_reference, p.order_id, p.id, p.verified_by_staff_email, p.paid_at, p.reconciled_at, p.reconciled_by_staff_email, p.verification_note].map(csvCell).join(","));
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "exported_payment_reconciliation", metadata: JSON.stringify({ from, to, rows: list.length }) });
  return new Response([head.join(","), ...lines].join("\r\n") + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="fis-qrph-payments-${from}-to-${to}.csv"`, "Cache-Control": "no-store" } });
}

export async function reconcilePayments(request, env, staff) {
  const form = await request.formData();
  requireAdmin(staff);
  const ids = form.getAll("payment").map(String).filter(Boolean).slice(0, 500);
  for (const id of ids) {
    const r = await env.DB.prepare("UPDATE payment_requests SET reconciled_at = datetime('now'), reconciled_by_staff_email = ? WHERE id = ? AND status = 'paid' AND reconciled_at IS NULL").bind(staff.email, id).run();
    if (r.meta.changes) await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "reconciled_payment", targetTable: "payment_requests", targetId: id });
  }
  const q = `from=${encodeURIComponent(String(form.get("from") || ""))}&to=${encodeURIComponent(String(form.get("to") || ""))}`;
  return Response.redirect(`${new URL(request.url).origin}/staff/operations/payments?${q}`, 303);
}
