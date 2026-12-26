import { staffPage, escapeHtml } from "../lib/staffHtml.js";
import { HttpError } from "../lib/storage.js";
import { newId } from "../lib/crypto.js";
import { logAudit } from "../lib/db.js";
import {
  getFormConfig,
  KNOWN_BI_FORM_IDS,
  getDocumentBuilders,
  originalTemplateKey,
  backgroundTemplateKey,
  staffOwnedFields,
  getRequiredStaffFields,
} from "../lib/biFormEngine.js";
import { composeAndFinalizeCustomerPreview } from "../lib/biFormRaster.js";
import { isInteractiveEnabled, interactiveLayout, staffBackgroundKey } from "../lib/biFormInteractive.js";
import interactiveFormSource from "../../../src/assets/js/interactive-form.js";
import CharFit from "../../../bi-forms-library/engine/lib/char-fit.js";
import { applyConfirmedNotApplicable, notApplicableRule } from "../../../bi-forms-library/engine/lib/not-applicable.js";
import { approvalBlockers, hasBlockers, dropInapplicableAnswers, customerOwnedAnswers } from "../../../bi-forms-library/engine/lib/completeness.js";
import { parseCellPath } from "../../../bi-forms-library/engine/lib/questionnaire-answers.js";
import { listActiveSignatures, signaturesForDocument, answersHash, publicSignature } from "../lib/biFormSignatures.js";
import { computeReadiness, readinessHtml } from "../lib/biFormReadiness.js";
import { listRepresentatives, currentAssignment, assignRepresentative, businessNameFor, representativeFieldsOf, representativeName, currentAccreditation } from "../lib/fisRepresentatives.js";
import { createPetitionerLink, revokePetitionerLinks } from "../lib/biFormPetitioner.js";
import { logAudit as logAuditDb } from "../lib/db.js";
import {
  createSubmission,
  getSubmissionById,
  listSubmissionsForStaff,
  transitionStatus,
  updateStaffAnswers,
  updateCustomerAnswers,
  getHistory,
  getFriendlyFormInfo,
} from "../lib/biForms.js";

function notFound() {
  return new Response("Not found", { status: 404 });
}

// Directive section 9: "exception-based operations -- where all required
// info is present/verified, prepare the document automatically for
// review/approval; where missing, flag only the relevant exceptions."
// Computed with the SAME logic approveBiForm itself uses (requiredStaff
// Fields minus what staff already supplied, plus any customer-marked
// "I'm not sure" field) -- not a second, possibly-drifting notion of
// "exception". Returns null for a submission not yet under review (the
// concept doesn't apply until staff review has actually started), so the
// list can distinguish "not applicable yet" from "reviewed, zero
// exceptions, ready to finalize".
function exceptionCountFor(submission) {
  if (submission.status !== "under_review") return null;
  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);
  const customerAnswers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const staffAnswers = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
  const staffFields = staffOwnedFields(coordinateMap, questionnaire);
  const requiredStaffFields = getRequiredStaffFields(staffFields, questionnaire, customerAnswers);
  const missingStaffFields = requiredStaffFields.filter((f) => !staffAnswers[f.key] || String(staffAnswers[f.key]).trim() === "");
  return unsureFieldSet(customerAnswers).size + missingStaffFields.length;
}

function exceptionBadgeHtml(count) {
  if (count === null) return '<span class="muted">—</span>';
  if (count === 0) return '<span class="priority-badge priority-badge--standard">✓ Ready to finalize</span>';
  return `<span class="priority-badge priority-badge--urgent">⚠ ${count} exception${count === 1 ? "" : "s"}</span>`;
}

export async function listBiForms(env, staff, url) {
  const status = url.searchParams.get("status") || undefined;
  const onlyExceptions = url.searchParams.get("onlyExceptions") === "1";
  let submissions = await listSubmissionsForStaff(env.DB, { status });
  let decorated = submissions.map((s) => ({ s, exceptionCount: exceptionCountFor(s) }));
  if (onlyExceptions) decorated = decorated.filter((d) => d.exceptionCount !== null && d.exceptionCount > 0);

  // Directive section 3: the Staff Portal must show the friendly,
  // customer-facing service name prominently, with the official BI form
  // ID as a secondary reference -- not the raw ID alone, which is what
  // this list showed before. One lookup per row (this list is a solo
  // owner's own exception dashboard, never a high-volume table).
  const rows = (
    await Promise.all(
      decorated.map(async ({ s, exceptionCount }) => {
        const friendly = await getFriendlyFormInfo(env.DB, s.bi_form_id, s.id, "en");
        return `<tr>
        <td><a class="ref" href="/staff/bi-forms/${s.id}">${escapeHtml(friendly.title)}</a><br><span class="muted">${escapeHtml(s.bi_form_id)}</span></td>
        <td><span class="status">${escapeHtml(s.status)}</span></td>
        <td>${exceptionBadgeHtml(exceptionCount)}</td>
        <td class="muted">${escapeHtml(s.application_id || "(none)")}</td>
        <td class="muted">${escapeHtml(s.updated_at)}</td>
      </tr>`;
      })
    )
  ).join("");
  return staffPage(
    "BI Forms",
    `<h1>BI Forms</h1>
     <div class="filter-bar">
       <a href="/staff/bi-forms/">All</a> |
       ${["draft", "submitted", "under_review", "revision_requested", "approved", "published", "cancelled"]
         .map((s) => `<a href="/staff/bi-forms/?status=${s}"${status === s && !onlyExceptions ? ' class="filter-active"' : ""}>${s}</a>`)
         .join(" ")}
       | <a href="/staff/bi-forms/?status=under_review&onlyExceptions=1"${onlyExceptions ? ' class="filter-active"' : ""}>⚠ Needs attention</a>
     </div>
     <table>
       <tr><th>BI Form</th><th>Status</th><th>Exceptions</th><th>Application</th><th>Updated</th></tr>
       ${rows || '<tr><td colspan="5" class="muted">No BI-form submissions yet.</td></tr>'}
     </table>`,
    staff.email
  );
}

// Added to the existing application detail page (staff.js viewApplication)
// so assigning a form is reachable from the same place staff already
// manage everything else about an application -- not a separate,
// disconnected flow.
export async function renderBiFormsCard(env, applicationId) {
  const { results: submissions } = await env.DB.prepare(
    "SELECT * FROM bi_form_submissions WHERE application_id = ? ORDER BY created_at DESC"
  )
    .bind(applicationId)
    .all();
  const rows = (
    await Promise.all(
      submissions.map(async (s) => {
        const friendly = await getFriendlyFormInfo(env.DB, s.bi_form_id, s.id, "en");
        return `<tr><td><a class="ref" href="/staff/bi-forms/${s.id}">${escapeHtml(friendly.title)}</a><br><span class="muted">${escapeHtml(s.bi_form_id)}</span></td><td><span class="status">${escapeHtml(s.status)}</span></td></tr>`;
      })
    )
  ).join("");
  // "FIS -- Final Automation Integration" directive item 2: rather than
  // creating a second, CGAF-002-Rev3-specific offering, this EXISTING
  // per-submission assignment choice is the "internal, explicitly
  // selected form-version configuration" the directive asks about --
  // staff already picks exactly which registered form a submission
  // uses, per case, independent of which catalogue service sold it.
  // What was missing was making that an INFORMED choice: the dropdown
  // showed only raw form IDs, which tells a staff member nothing about
  // what they're choosing between. Each option now shows the form's own
  // title; the two forms covering the same work-visa subject matter
  // (BOC04.QF.002 and CGAF-002-Rev3 -- see
  // docs/BI_FORMS_LIBRARY_RECONCILIATION.md section D.1, which both
  // confirmed are genuinely still in independent use at different BI
  // counters and must never be substituted for one another) each carry
  // a short, source-cited disambiguating hint so staff can tell them
  // apart without having to go look up that document first.
  const FORM_OPTION_HINTS = {
    "BOC04.QF.002": " -- standard/more complete version (5 duration options, fuller certification section)",
    "CGAF-002-Rev3": " -- alternate version, independently filed at a different BI counter (NOT a duplicate of BOC04.QF.002 -- confirm which counter applies before assigning)",
  };
  const formOptions = KNOWN_BI_FORM_IDS.map((id) => {
    const title = getFormConfig(id).coordinateMap.formTitle || id;
    const hint = FORM_OPTION_HINTS[id] || "";
    return `<option value="${escapeHtml(id)}">${escapeHtml(title)} (${escapeHtml(id)})${escapeHtml(hint)}</option>`;
  }).join("");
  return `<div class="card">
    <h2>BI Forms</h2>
    <table>
      <tr><th>Form</th><th>Status</th></tr>
      ${rows || '<tr><td colspan="2" class="muted">No BI form assigned yet.</td></tr>'}
    </table>
    <form method="POST" action="/staff/applications/${applicationId}/bi-forms/assign">
      <label for="biFormId">Assign a BI form</label>
      <select name="biFormId" id="biFormId">${formOptions}</select>
      <button type="submit">Assign</button>
    </form>
  </div>`;
}

export async function assignBiForm(request, env, staff, applicationId) {
  const application = await env.DB.prepare("SELECT * FROM applications WHERE id = ?").bind(applicationId).first();
  if (!application) return notFound();
  const form = await request.formData();
  const biFormId = String(form.get("biFormId") || "");
  if (!KNOWN_BI_FORM_IDS.includes(biFormId)) throw new HttpError(400, "Unknown BI form id");

  const submission = await createSubmission(env.DB, {
    applicationId,
    clientId: application.client_id,
    biFormId,
    assignedByStaffEmail: staff.email,
  });
  return Response.redirect(`${new URL(request.url).origin}/staff/bi-forms/${submission.id}`, 303);
}

async function requireSubmission(env, submissionId) {
  const submission = await getSubmissionById(env.DB, submissionId);
  if (!submission) throw new HttpError(404, "Not found");
  return submission;
}

// Directive section 7: a field the customer marked "I'm not sure -- let
// FIS help me" is recorded in the SAME customer_answers_json blob as a
// reserved top-level `__unsureFields` array of dataKeys -- no migration,
// no second answers table. Never treated as any substantive answer
// ("No"/"None"/etc.); it's simply absent from validation's required-field
// check (see relaxRequiredForUnsureFields in biFormsCustomer.js) until
// staff supplies it here.
function unsureFieldSet(answers) {
  return new Set(Array.isArray(answers.__unsureFields) ? answers.__unsureFields : []);
}

function renderAnswers(questionnaire, answersJson) {
  const answers = answersJson ? JSON.parse(answersJson) : {};
  const unsure = unsureFieldSet(answers);
  function renderQuestion(q) {
    if (q.type === "repeatable-group") {
      const items = Array.isArray(answers[q.groupDataKey]) ? answers[q.groupDataKey] : [];
      const flagged = unsure.has(q.groupDataKey) ? ' <span class="priority-badge priority-badge--priority">assistance requested</span>' : "";
      return `<p><strong>${escapeHtml(q.labels.en)}</strong>${flagged}</p>` + items.map((item, i) =>
        `<p class="muted">Entry ${i + 1}: ${(q.subQuestions || []).map((sub) => `${escapeHtml(sub.labels.en)}: ${escapeHtml(item[sub.dataKey] || "")}`).join(", ")}</p>`
      ).join("");
    }
    const v = answers[q.dataKey];
    const flagged = unsure.has(q.dataKey) ? ' <span class="priority-badge priority-badge--priority">assistance requested</span>' : "";
    return `<p><strong>${escapeHtml(q.labels.en)}:</strong> ${escapeHtml(typeof v === "boolean" ? (v ? "Yes" : "No") : v ?? "")}${flagged}</p>`;
  }
  return questionnaire.questions.map(renderQuestion).join("");
}

// The customer-field completion/correction form (directive section 9:
// "complete missing fields", "correct errors with an audit record").
// Scoped to text/date/select questions -- the vast majority of a typical
// BI form's customer fields, and every field CCS-A-CDR-2016 has today.
// A yes/no or repeatable-group field is shown read-only above (via
// renderAnswers) but is not yet editable through this form; see the
// final report's "Outstanding Dependencies" for why this is a deliberate
// scope boundary, not an oversight.
function customerScalarQuestions(questionnaire) {
  return (questionnaire.questions || []).filter((q) => q.type === "text" || q.type === "date" || q.type === "select");
}

function customerFieldsFormHtml(questionnaire, answers) {
  const unsure = unsureFieldSet(answers);
  return customerScalarQuestions(questionnaire)
    .map((q) => {
      const flagged = unsure.has(q.dataKey) ? ' <span class="priority-badge priority-badge--priority">assistance requested</span>' : "";
      const current = answers[q.dataKey] || "";
      if (q.type === "select") {
        const options = (q.options || [])
          .map((opt) => `<option value="${escapeHtml(opt)}" ${opt === current ? "selected" : ""}>${escapeHtml(opt)}</option>`)
          .join("");
        return `<label for="cf-${escapeHtml(q.dataKey)}">${escapeHtml(q.labels.en)}${flagged}</label><select name="${escapeHtml(q.dataKey)}" id="cf-${escapeHtml(q.dataKey)}"><option value="">(leave as not yet provided)</option>${options}</select>`;
      }
      return `<label for="cf-${escapeHtml(q.dataKey)}">${escapeHtml(q.labels.en)}${flagged}</label><input type="text" name="${escapeHtml(q.dataKey)}" id="cf-${escapeHtml(q.dataKey)}" value="${escapeHtml(current)}">`;
    })
    .join("");
}

export async function viewBiForm(env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);
  const friendly = await getFriendlyFormInfo(env.DB, submission.bi_form_id, submission.id, "en");
  const client = await env.DB.prepare("SELECT * FROM clients WHERE id = ?").bind(submission.client_id).first();
  const history = await getHistory(env.DB, submissionId);
  const { results: documents } = await env.DB.prepare(
    "SELECT * FROM documents WHERE bi_form_submission_id = ? ORDER BY created_at DESC"
  )
    .bind(submissionId)
    .all();

  const staffFields = staffOwnedFields(coordinateMap, questionnaire);
  const staffAnswers = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
  const staffFieldsFormHtml = staffFields
    .map((f) => f.coll === "checkboxGroup"
      ? `<label for="sf-${escapeHtml(f.key)}">${escapeHtml(f.label)}</label><select name="${escapeHtml(f.key)}" id="sf-${escapeHtml(f.key)}"><option value="">— choose —</option>${f.options.map((o) => `<option value="${escapeHtml(o)}"${staffAnswers[f.key] === o ? " selected" : ""}>${escapeHtml(o)}</option>`).join("")}</select>`
      : `<label for="sf-${escapeHtml(f.key)}">${escapeHtml(f.label)}</label><input type="text" name="${escapeHtml(f.key)}" id="sf-${escapeHtml(f.key)}" value="${escapeHtml(staffAnswers[f.key] || "")}">`)
    .join("");

  // Directive section 7/9: a submission with any field marked "I'm not
  // sure" is an assisted-completion request -- surfaced here as a clear,
  // impossible-to-miss badge, and completed through the SAME existing
  // staff workflow (the form below), never a second dashboard.
  const customerAnswers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const unsureCount = unsureFieldSet(customerAnswers).size;
  const assistanceBadge = unsureCount
    ? ` <span class="priority-badge priority-badge--urgent">Assistance Requested (${unsureCount} field${unsureCount > 1 ? "s" : ""})</span>`
    : "";
  const customerFieldsEditableNow = ["under_review", "revision_requested"].includes(submission.status);
  const customerFieldsFormHtmlStr = customerFieldsFormHtml(questionnaire, customerAnswers);

  const historyHtml = history
    .map((h) => `<p class="muted">${escapeHtml(h.changed_at)} — <span class="status">${escapeHtml(h.status)}</span>${h.note ? `: ${escapeHtml(h.note)}` : ""}</p>`)
    .join("");

  const documentsHtml = documents
    .map((d) => `<p><a href="/staff/bi-forms/${submissionId}/documents/${d.id}/download">${escapeHtml(d.kind)}</a> <span class="muted">(${escapeHtml(d.created_at)})</span></p>`)
    .join("") || '<p class="muted">No documents generated yet.</p>';

  const actions = [];
  if (submission.status === "submitted") {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/start-review"><button type="submit">Start review</button></form>`);
  }
  if (["under_review", "revision_requested"].includes(submission.status)) {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/staff-fields">${staffFieldsFormHtml}<button type="submit">Save staff fields</button></form>`);
  }
  if (customerFieldsEditableNow) {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/customer-fields">${customerFieldsFormHtmlStr}<label>Basis for these corrections (required when the applicant has signed): <select name="__correctionBasis" data-correction-basis><option value="">— choose —</option><option value="customer_correspondence">Customer correspondence (verified)</option><option value="document_verified">Document verified</option><option value="fis_record">FIS record</option></select></label><button type="submit">Save customer field completions/corrections</button></form>`);
  }
  if (["submitted", "under_review", "approved", "published"].includes(submission.status)) {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/request-revision"><label for="note">Note to client</label><textarea name="note" id="note" required></textarea><button class="secondary" type="submit">Request revision</button></form>`);
  }
  const readiness = await computeReadiness(env, submission, { coordinateMap, questionnaire });
  if (["under_review", "approved"].includes(submission.status)) {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/approve"><p class="muted" style="margin:0 0 .3rem">Approval prepares the documents. Filing requirements listed under Readiness stay outstanding until each is marked done.</p><button type="submit"${readiness.blocking.length ? ' disabled title="Resolve the items marked “Must resolve” under Readiness first."' : ""}>${submission.status === "approved" ? "Regenerate documents" : "Approve for preparation and generate documents"}</button></form>`);
  }
  if (submission.status === "approved") {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/publish"><button type="submit">Publish to client</button></form>`);
  }
  if (["draft", "submitted", "under_review", "revision_requested"].includes(submission.status)) {
    actions.push(`<form method="POST" action="/staff/bi-forms/${submissionId}/cancel"><button class="danger" type="submit">Cancel</button></form>`);
  }

  return staffPage(
    `${friendly.title} (${submission.bi_form_id})`,
    `<h1>${escapeHtml(friendly.title)}</h1>
     <p class="muted">Bureau of Immigration Form No. ${escapeHtml(submission.bi_form_id)}</p>
     <div class="card">
       <p><strong>${escapeHtml(client ? client.full_name : "")}</strong> &lt;${escapeHtml(client ? client.email : "")}&gt;</p>
       <p><strong>Status:</strong> <span class="status">${escapeHtml(submission.status)}</span>${assistanceBadge}</p>
     </div>
     ${readinessHtml(readiness, { base: `/staff/bi-forms/${submissionId}`, canAct: STAFF_ACT_STATUSES.includes(submission.status) })}
     ${await representativeCardHtml(env, submission, staffFields, "")}
     ${isInteractiveEnabled(submission.bi_form_id) ? `<div class="card"><p><a href="/staff/bi-forms/${submissionId}/interactive"><strong>Open the interactive official-form editor</strong></a> <span class="muted">(prototype — the same official form the customer filled in, with staff fields and protected sections; saves through the same audited actions below)</span></p></div>` : ""}
     <div class="card"><h2>Customer answers</h2>${renderAnswers(questionnaire, submission.customer_answers_json)}</div>
     <div class="card"><h2>Staff-controlled fields</h2>${staffFieldsFormHtml ? "" : '<p class="muted">This form has no staff-controlled fields.</p>'}</div>
     <div class="card"><h2>Actions</h2>${actions.join("") || '<p class="muted">No actions available in this status.</p>'}</div>
     <div class="card"><h2>Documents</h2>${documentsHtml}</div>
     <div class="card"><h2>History</h2>${historyHtml}</div>`,
    staff.email
  );
}

// ---------------------------------------------------------------------
// Interactive official-form editor, staff mode (prototype). The SAME
// renderer the customer used (src/assets/js/interactive-form.js), on the
// FULL official page, with staff fields, customer-field corrections and
// protected government/wet-ink areas. It saves only through the existing
// audited routes (customer-fields / staff-fields) and approves through the
// existing approveBiForm -- no new write path, no new answer shape.
// ---------------------------------------------------------------------
const STAFF_EDITABLE_STATUSES = ["under_review", "revision_requested", "approved"];
// statuses in which staff record filing work / assign representatives
const STAFF_ACT_STATUSES = ["submitted", "under_review", "approved", "published"];

function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export async function viewInteractiveBiForm(env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!isInteractiveEnabled(submission.bi_form_id)) return notFound();
  const friendly = await getFriendlyFormInfo(env.DB, submission.bi_form_id, submission.id, "en");
  const client = await env.DB.prepare("SELECT full_name, email FROM clients WHERE id = ?").bind(submission.client_id).first();
  const backgroundAvailable = !!(await env.BI_FORMS_LIBRARY.head(staffBackgroundKey(submission.bi_form_id)));
  const back = `<p><a href="/staff/bi-forms/${submissionId}">← Back to the standard staff view</a></p>`;
  const header = `<h1>${escapeHtml(friendly.title)} — interactive editor</h1>
     <p class="muted">Bureau of Immigration Form No. ${escapeHtml(submission.bi_form_id)} · ${escapeHtml(client ? client.full_name : "")} · Status: <span class="status">${escapeHtml(submission.status)}</span></p>`;
  if (!backgroundAvailable) {
    return staffPage(
      `${friendly.title} (interactive)`,
      `${back}${header}<div class="card"><p>The full-page staff background for this form is not installed (expected at <code>${escapeHtml(staffBackgroundKey(submission.bi_form_id))}</code> in the forms library bucket). Generate it with <code>generate-blank-backgrounds.js --staff-full-page</code>. Until then, use the standard staff view.</p></div>`,
      staff.email
    );
  }
  const canEdit = STAFF_EDITABLE_STATUSES.includes(submission.status);
  // Per-field history from the existing audit rows (keys only): earlier
  // assistance requests staff resolved, corrections, N/A confirmations --
  // so a resolved customer request stays visible in the editor.
  const auditRows = await env.DB.prepare(
    "SELECT actor_id_or_email, created_at, metadata FROM audit_log WHERE target_table = 'bi_form_submissions' AND target_id = ? AND action = 'completed_or_corrected_bi_form_customer_answers' ORDER BY created_at"
  ).bind(submissionId).all();
  const history = {};
  const note = (key, entry) => { (history[key] = history[key] || []).push(entry); };
  for (const row of auditRows.results || []) {
    let meta = {};
    try { meta = JSON.parse(row.metadata || "{}") || {}; } catch { meta = {}; }
    const base = { by: row.actor_id_or_email, at: row.created_at };
    for (const k of meta.resolvedAssistanceRequests || []) note(k, { ...base, kind: "assistanceResolved" });
    for (const k of meta.fields || []) note(k, { ...base, kind: "corrected" });
    for (const k of (meta.notApplicable && meta.notApplicable.confirmed) || []) note(k, { ...base, kind: "naConfirmed" });
    for (const k of (meta.notApplicable && meta.notApplicable.withdrawn) || []) note(k, { ...base, kind: "naWithdrawn" });
  }
  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);
  const customerAnswersNow = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const currentHash = await answersHash(questionnaire, customerAnswersNow);
  const sigRows = await listActiveSignatures(env.DB, submissionId);
  const signatures = sigRows.map((r) => ({ ...publicSignature(r, { includeImage: true }), current: r.answers_sha256 === currentHash, declaration: r.declaration }));
  const passportDocs = (await env.DB.prepare("SELECT id, original_filename, created_at FROM documents WHERE bi_form_submission_id = ? AND kind = 'client_upload' AND document_type = 'passport_bio' ORDER BY created_at DESC").bind(submissionId).all()).results || [];
  const readiness = await computeReadiness(env, submission, { coordinateMap, questionnaire });
  const data = {
    readiness: { stage: readiness.stage, blocking: readiness.blocking.length, filingOutstanding: readiness.filingOutstanding.length },
    layout: interactiveLayout(submission.bi_form_id, "staff"),
    signatures,
    signatureRoles: (coordinateMap.signatureBlock && coordinateMap.signatureBlock.electronic && coordinateMap.signatureBlock.electronic.allowed) ? coordinateMap.signatureBlock.electronic.signatories.map((x) => ({ role: x.role, optional: !!x.optional })) : [],
    passport: passportDocs.map((d) => ({ id: d.id, filename: d.original_filename, uploadedAt: d.created_at, href: `/staff/bi-forms/${submissionId}/documents/${d.id}/download` })),
    tasks: staffTasksFor(questionnaire, customerAnswersNow, signatures, coordinateMap),
    customerAnswers: customerAnswersNow,
    staffAnswers: submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {},
    canEdit,
    history,
    status: submission.status,
    title: friendly.title,
    base: `/staff/bi-forms/${submissionId}`,
  };
  return staffPage(
    `${friendly.title} (interactive)`,
    `${back}${header}
     ${readinessHtml(readiness, { base: `/staff/bi-forms/${submissionId}`, ret: "interactive", canAct: STAFF_ACT_STATUSES.includes(submission.status) })}
     ${await representativeCardHtml(env, submission, staffOwnedFields(coordinateMap, questionnaire), "interactive")}
     <div id="fif-root"></div>
     <script type="application/json" id="fif-data">${jsonForScript(data)}</script>
     <script src="/staff/assets/char-fit.js"></script>
     <script src="/staff/assets/interactive-form.js"></script>
     <script>
     (function () {
       var d = JSON.parse(document.getElementById("fif-data").textContent);
       function post(url, values) {
         var keys = Object.keys(values);
         if (!keys.length) return Promise.resolve();
         var body = new URLSearchParams();
         keys.forEach(function (k) { body.append(k, values[k] == null ? "" : String(values[k])); });
         return fetch(url, { method: "POST", body: body, credentials: "same-origin", redirect: "manual" }).then(function (r) {
           if (r.type === "opaqueredirect" || r.ok || r.status === 303) return;
           return r.text().then(function (t) { throw new Error((t || "").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim().slice(0, 300) || ("HTTP " + r.status)); });
         });
       }
       function actions(unsaved, attention) {
         var wrap = document.createElement("div");
         wrap.style.display = "flex"; wrap.style.gap = "10px"; wrap.style.alignItems = "center"; wrap.style.flexWrap = "wrap";
         if (["under_review", "approved"].indexOf(d.status) !== -1) {
           var f = document.createElement("form");
           f.method = "POST"; f.action = d.base + "/approve";
           var b = document.createElement("button");
           b.type = "submit"; b.className = "fif-btn"; b.setAttribute("data-fif-approve", "");
           b.textContent = d.status === "approved" ? "Regenerate documents" : "Approve for preparation";
           var why = unsaved ? "Save your changes first." : attention ? "Resolve the items under “Needs attention” first." : d.readiness.blocking ? "Resolve the items marked “Must resolve” under Readiness first." : "";
           if (why) { b.disabled = true; b.title = why; }
           f.appendChild(b); wrap.appendChild(f);
           // approval prepares documents; filing requirements stay open
           if (!why && d.readiness.filingOutstanding) { var fo = document.createElement("span"); fo.className = "fif-msg"; fo.setAttribute("data-fif-filing-outstanding", String(d.readiness.filingOutstanding)); fo.textContent = d.readiness.filingOutstanding + " filing requirement(s) stay outstanding after approval (see Readiness)."; wrap.appendChild(fo); }
           if (why) { var w = document.createElement("span"); w.className = "fif-msg"; w.setAttribute("data-fif-approve-why", ""); w.textContent = why; wrap.appendChild(w); }
         }
         return wrap;
       }
       var inst = null;
       // the Readiness card and the approve form follow every save
       function refreshReadiness() {
         return fetch(d.base + "/readiness", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (r) {
           if (!r) return;
           d.readiness = r.readiness;
           var card = document.querySelector(".readiness");
           if (card) card.outerHTML = r.html;
           if (inst) inst.refresh();
         }, function () { /* the page still shows the last known state */ });
       }
       inst = FisInteractiveForm.mount(document.getElementById("fif-root"), {
         mode: "staff",
         layout: d.layout,
         backgroundUrl: d.base + "/interactive-background",
         answers: d.customerAnswers,
         staffAnswers: d.staffAnswers,
         canEditCustomer: d.canEdit,
         canEditStaff: d.canEdit,
         title: d.title,
         hideTitle: true,
         history: d.history,
         signatures: d.signatures,
         signatureRoles: d.signatureRoles,
         passport: d.passport,
         tasks: d.tasks,
         onStaffSave: function (changes) {
           var customer = Object.assign({}, changes.customer);
           if (changes.resolveAssistance && changes.resolveAssistance.length) customer.__resolveAssistance = changes.resolveAssistance.join(",");
           if (changes.notApplicable) customer.__notApplicableFields = changes.notApplicable.join(",");
           return post(d.base + "/customer-fields", customer).then(function () { return post(d.base + "/staff-fields", changes.staff); }).then(refreshReadiness);
         },
         staffActionsEl: actions
       });
     })();
     </script>`,
    staff.email
  );
}

// Clearly identified follow-up work for staff that is not a field on the
// form (never blocks approval by itself).
function staffTasksFor(questionnaire, answers, signatures, coordinateMap) {
  const tasks = [];
  const rows = (key) => (Array.isArray(answers[key]) ? answers[key].filter((r) => r && Object.values(r).some((v) => typeof v === "string" && v.trim())) : []);
  const kids = answers.moreThanTwoChildren === true ? rows("additionalChildren") : [];
  if (kids.length) tasks.push({ kind: "supplementaryForm", text: `Prepare the official supplementary form for ${kids.length} additional child${kids.length === 1 ? "" : "ren"} (the form has room for two; details are under “Answers not printed on the form”).` });
  const trips = rows("additionalTrips");
  if (trips.length) tasks.push({ kind: "additionalTrips", text: `${trips.length} additional trip${trips.length === 1 ? "" : "s"} beyond the form's three rows — include them in the travel-records request (listed under “Answers not printed on the form”).` });
  const el = coordinateMap.signatureBlock && coordinateMap.signatureBlock.electronic;
  if (el && el.allowed) {
    for (const s of el.signatories) {
      const sig = signatures.find((x) => x.role === s.role);
      const who = s.role === "petitioner" ? "Petitioner" : "Applicant";
      if (!sig) tasks.push({ kind: "signature", text: `${who} signature not given yet${s.optional ? " — send the petitioner a secure signing link from Readiness, or obtain it in person" : ""}.` });
      else if (sig.method === "in_person") tasks.push({ kind: "signature", text: `${who} chose to sign the printed form in person at FIS.` });
      else if (!sig.current) tasks.push({ kind: "signature", text: `${who} signed before FIS amended the answers — record under Readiness whether the signature stands or was re-executed offline (the customer is not asked to sign again).` });
    }
  }
  return tasks;
}

export async function interactiveStaffBackground(env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!isInteractiveEnabled(submission.bi_form_id)) return notFound();
  const object = await env.BI_FORMS_LIBRARY.get(staffBackgroundKey(submission.bi_form_id));
  if (!object) return notFound();
  return new Response(object.body, { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } });
}

// The Readiness card as JSON + HTML, refreshed by the interactive editor
// after each save (same computation approval enforces).
export async function biFormReadiness(env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  const readiness = await computeReadiness(env, submission, getFormConfig(submission.bi_form_id));
  return new Response(JSON.stringify({
    readiness: { stage: readiness.stage, blocking: readiness.blocking.length, filingOutstanding: readiness.filingOutstanding.length },
    html: readinessHtml(readiness, { base: `/staff/bi-forms/${submissionId}`, ret: "interactive", canAct: STAFF_ACT_STATUSES.includes(submission.status) }),
  }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

export function charFitScript() {
  // The bundler may rewrite function source to call its __name helper
  // (keepNames); define a no-op so the served factory runs unchanged.
  const source = `(function (root) { var __name = function (target) { return target; }; root.FisCharFit = (${CharFit.factorySource})(); })(self);\n`;
  return new Response(source, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}

export function interactiveFormScript() {
  return new Response(interactiveFormSource, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}

function redirectToSubmission(request, submissionId) {
  return Response.redirect(`${new URL(request.url).origin}/staff/bi-forms/${submissionId}`, 303);
}

export async function startReview(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  await transitionStatus(env.DB, submission, "under_review", { staffEmail: staff.email });
  return redirectToSubmission(request, submissionId);
}

export async function saveStaffFields(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!["under_review", "revision_requested", "approved"].includes(submission.status)) {
    throw new HttpError(409, `Staff fields cannot be edited in status "${submission.status}".`);
  }
  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);
  const staffFields = staffOwnedFields(coordinateMap, questionnaire);
  const form = await request.formData();
  const existing = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
  for (const f of staffFields) {
    if (!form.has(f.key)) continue;
    const value = String(form.get(f.key) || "");
    // a staff-owned choice (e.g. Method of Application) takes one of its
    // printed options, or blank to clear it
    if (f.coll === "checkboxGroup" && value && !f.options.includes(value)) throw new HttpError(400, `${f.label}: choose one of ${f.options.join(", ")}`);
    existing[f.key] = value;
  }
  await updateStaffAnswers(env.DB, submissionId, JSON.stringify(existing));
  return redirectToSubmission(request, submissionId);
}

// Directive section 9: staff completing a field the customer marked "I'm
// not sure" on, or correcting an error in one they did answer -- distinct
// from saveStaffFields above, which only ever touches STAFF-exclusive
// fields (suppliedBy: "staff"). This writes into customer_answers_json
// itself (never staff_answers_json), so field-bindings.js's existing
// {...customerAnswers, ...staffAnswers} merge at generation time needs no
// change at all to pick up a staff correction. Every change is written to
// the audit log by field name -- "do not silently change customer
// declarations" means never doing this invisibly, not never doing it.
// What staff relied on for a correction -- enumerated (audit metadata
// stays free of personal data): the customer's own correspondence, a
// verified document, or FIS's own record. Lets staff resolve a form from
// verified correspondence without sending it back to the customer.
const CORRECTION_BASES = ["customer_correspondence", "document_verified", "fis_record"];

export async function saveCustomerFields(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!["under_review", "revision_requested", "approved"].includes(submission.status)) {
    throw new HttpError(409, `Customer answers cannot be completed or corrected in status "${submission.status}".`);
  }
  const { questionnaire } = getFormConfig(submission.bi_form_id);
  const allowedKeys = new Set(customerScalarQuestions(questionnaire).map((q) => q.dataKey));
  const form = await request.formData();
  const existing = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  // The customer's own submission is kept, once, before the first staff
  // change (same JSON column, never printed: reserved "__" key).
  if (!existing.__originalSubmission) {
    const snapshot = {};
    for (const [k, v] of Object.entries(existing)) if (!k.startsWith("__") || k === "__unsureFields" || k === "__notApplicableFields") snapshot[k] = v;
    existing.__originalSubmission = snapshot;
  }
  const unsure = unsureFieldSet(existing);
  const originallyUnsure = new Set(unsure);
  const changed = [];
  // Yes/no answers (e.g. the supplementary "does this apply?" questions
  // that govern conditional fields).
  for (const q of (questionnaire.questions || []).filter((x) => x.type === "yesno")) {
    if (!form.has(q.dataKey)) continue;
    const raw = String(form.get(q.dataKey) || "");
    if (raw !== "true" && raw !== "false") continue; // blank = unchanged
    const value = raw === "true";
    if (existing[q.dataKey] !== value) changed.push(q.dataKey);
    existing[q.dataKey] = value;
    unsure.delete(q.dataKey);
  }
  // Repeatable groups (e.g. travel-record rows): the whole group, as JSON,
  // validated against the group's own sub-questions and maximum size.
  for (const q of (questionnaire.questions || []).filter((x) => x.type === "repeatable-group")) {
    const field = `__group.${q.groupDataKey}`;
    if (!form.has(field)) continue;
    let items;
    try { items = JSON.parse(String(form.get(field) || "[]")); } catch { throw new HttpError(400, `${q.labels.en}: rows must be valid JSON`); }
    const subKeys = new Set((q.subQuestions || []).map((x) => x.dataKey));
    const flagKeys = new Set((q.rowNotApplicable || []).map((x) => x.key));
    if (!Array.isArray(items) || items.length > (q.maxCount || 0)) throw new HttpError(400, `${q.labels.en}: at most ${q.maxCount} rows`);
    const clean = items.map((it) => {
      if (!it || typeof it !== "object" || Array.isArray(it)) throw new HttpError(400, `${q.labels.en}: each row must be an object`);
      const row = {};
      for (const [k, v] of Object.entries(it)) {
        if (flagKeys.has(k)) { if (typeof v !== "boolean") throw new HttpError(400, `${q.labels.en}: "${k}" must be true or false`); if (v) row[k] = true; continue; }
        if (!subKeys.has(k)) throw new HttpError(400, `${q.labels.en}: unknown column "${k}"`);
        if (v !== null && typeof v !== "string") throw new HttpError(400, `${q.labels.en}: values must be text`);
        if (v && v.length > 200) throw new HttpError(400, `${q.labels.en}: value too long`);
        row[k] = v || "";
      }
      return row;
    });
    while (clean.length && Object.values(clean[clean.length - 1]).every((v) => !v)) clean.pop();
    if (JSON.stringify(existing[q.groupDataKey] || []) !== JSON.stringify(clean)) changed.push(q.groupDataKey);
    existing[q.groupDataKey] = clean;
    if (clean.length) unsure.delete(q.groupDataKey);
    // a help request on one cell closes when staff fill that cell
    for (const key of [...unsure]) {
      const cell = parseCellPath(key);
      if (cell && cell.groupDataKey === q.groupDataKey && clean[cell.index] && String(clean[cell.index][cell.subKey] || "").trim()) unsure.delete(key);
    }
  }
  for (const key of allowedKeys) {
    if (!form.has(key)) continue;
    const value = String(form.get(key) || "");
    if (!value) continue; // blank means "staff hasn't supplied this yet either" -- never overwrite a real answer with blank
    if (existing[key] !== value) changed.push(key);
    existing[key] = value;
    unsure.delete(key); // now supplied -- no longer outstanding
  }
  // Staff resolving an assistance request without changing the value
  // (e.g. the answer was right after all, or it is confirmed N/A below).
  if (form.has("__resolveAssistance")) {
    for (const key of String(form.get("__resolveAssistance") || "").split(",").map((k) => k.trim()).filter(Boolean)) if (unsure.has(key)) unsure.delete(key);
  }
  // Confirmed-not-applicable list (lib/not-applicable.js), limited to the
  // form's own officialNotApplicable keys; absent = unchanged.
  const naRule = notApplicableRule(questionnaire);
  let notApplicable = null;
  if (naRule && form.has("__notApplicableFields")) {
    const before = new Set(Array.isArray(existing.__notApplicableFields) ? existing.__notApplicableFields : []);
    const requested = new Set(String(form.get("__notApplicableFields") || "").split(",").map((k) => k.trim()).filter((k) => naRule.dataKeys.includes(k)));
    const after = new Set([...before].filter((k) => !naRule.dataKeys.includes(k)));
    for (const k of requested) {
      if (!existing[k] || String(existing[k]).trim() === "") after.add(k); // a real answer always wins over N/A
    }
    const added = [...after].filter((k) => !before.has(k));
    const removed = [...before].filter((k) => !after.has(k));
    for (const k of added) unsure.delete(k);
    existing.__notApplicableFields = [...after];
    if (added.length || removed.length) notApplicable = { confirmed: added, withdrawn: removed };
  }
  existing.__unsureFields = Array.from(unsure);
  const resolvedAssistanceRequests = [...originallyUnsure].filter((k) => !unsure.has(k));
  // Amending what the applicant signed needs a recorded basis (the authority
  // for the change). Completing a field the applicant asked FIS to complete
  // is covered by that request; any other change to signed information is
  // a substantive amendment.
  const basis = String(form.get("__correctionBasis") || "");
  const substantive = changed.filter((k) => !originallyUnsure.has(k) && ![...originallyUnsure].some((u) => u.startsWith(`${k}[`)));
  if (substantive.length && !CORRECTION_BASES.includes(basis) && (await listActiveSignatures(env.DB, submissionId)).length) {
    throw new HttpError(400, `The applicant signed these answers. Choose the basis for this correction (customer correspondence, verified document or FIS record) before saving: ${substantive.join(", ")}.`);
  }
  await updateCustomerAnswers(env.DB, submissionId, JSON.stringify(existing));
  if (changed.length || resolvedAssistanceRequests.length || notApplicable) {
    // Field keys only (audit_log.metadata is non-PII by design, migration
    // 0003): which answers staff changed, which of the customer's
    // assistance requests this resolved, and N/A confirmations.
    const metadata = { fields: changed };
    if (CORRECTION_BASES.includes(basis)) metadata.basis = basis;
    if (substantive.length) metadata.substantive = substantive;
    if (resolvedAssistanceRequests.length) metadata.resolvedAssistanceRequests = resolvedAssistanceRequests;
    if (notApplicable) metadata.notApplicable = notApplicable;
    await logAudit(env.DB, {
      actorType: "staff",
      actorIdOrEmail: staff.email,
      action: "completed_or_corrected_bi_form_customer_answers",
      targetTable: "bi_form_submissions",
      targetId: submissionId,
      metadata: JSON.stringify(metadata),
    });
  }
  return redirectToSubmission(request, submissionId);
}

export async function requestRevision(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  const form = await request.formData();
  const note = String(form.get("note") || "").trim();
  if (!note) throw new HttpError(400, "A note is required when requesting a revision");
  await transitionStatus(env.DB, submission, "revision_requested", { staffEmail: staff.email, note });
  return redirectToSubmission(request, submissionId);
}

export async function cancelBiForm(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  await transitionStatus(env.DB, submission, "cancelled", { staffEmail: staff.email });
  return redirectToSubmission(request, submissionId);
}

export async function approveBiForm(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!["under_review", "approved"].includes(submission.status)) {
    throw new HttpError(409, `Cannot approve/regenerate from status "${submission.status}".`);
  }

  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);

  // Checked before validating staff-field completeness: there is no point
  // asking staff to finish filling in a form generation cannot proceed
  // with anyway. Reads the EXISTING private fis-bi-forms-library bucket
  // (binding BI_FORMS_LIBRARY, see wrangler.toml) at its already-approved
  // object key -- see bi-forms-library/inventory/
  // forms-library-inventory.json, which documents "originals/<formId>.pdf"
  // for every one of the 20 inventoried forms, these three included.
  // Nothing is re-created or re-uploaded here; this only reads what
  // already exists out of band.
  const originalKey = originalTemplateKey(submission.bi_form_id);
  const originalObject = await env.BI_FORMS_LIBRARY.get(originalKey);
  if (!originalObject) {
    throw new HttpError(501, `Original BI template for "${submission.bi_form_id}" was not found at ${originalKey} in the fis-bi-forms-library bucket (BI_FORMS_LIBRARY binding). Confirm the binding is configured and the object exists at the approved key.`);
  }
  // Approval also composes the customer preview from the pre-rendered
  // background, AFTER the staff PDF has been written. Checking it here,
  // before anything is generated or stored, keeps a missing background
  // from leaving an orphan staff PDF and documents row on every retry
  // while the submission never reaches "approved".
  const backgroundKey = backgroundTemplateKey(submission.bi_form_id);
  if (!(await env.BI_FORMS_LIBRARY.head(backgroundKey))) {
    throw new HttpError(501, `The customer preview background for "${submission.bi_form_id}" is missing (expected at ${backgroundKey} in the fis-bi-forms-library bucket), so this document cannot be approved yet. Nothing was generated or saved. Upload the form's background (see bi-forms-library/engine/scripts/generate-blank-backgrounds.js), then approve again.`);
  }

  const staffFields = staffOwnedFields(coordinateMap, questionnaire);
  const staffAnswers = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
  const customerAnswers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  // Same rules for every approval path (classic staff view and interactive
  // editor both post here): mandatory applicant answers present, no open
  // assistance request, and -- where the form instructs "write N/A" --
  // every listed field answered or explicitly confirmed not applicable.
  // checked on the same merged data the documents are generated from (some
  // answers, e.g. 2014-13-006 court details, may be completed by staff)
  const blockers = approvalBlockers(questionnaire, { ...customerAnswers, ...staffAnswers, __unsureFields: customerAnswers.__unsureFields, __notApplicableFields: customerAnswers.__notApplicableFields });
  if (hasBlockers(blockers)) {
    const parts = [];
    if (blockers.missing.length) parts.push(`missing applicant answer(s): ${blockers.missing.join(", ")}`);
    if (blockers.openAssistance.length) parts.push(`open assistance request(s) to resolve: ${blockers.openAssistance.join(", ")}`);
    if (blockers.notApplicablePending.length) parts.push(`the form says "write N/A if not applicable" -- enter a value or confirm N/A for: ${blockers.notApplicablePending.join(", ")}`);
    throw new HttpError(422, `This form cannot be approved yet -- ${parts.join("; ")}. Nothing was generated.`);
  }
  // Only fields the form's own rules currently require are checked -- a
  // field marked `required: false`, or one gated by `requiredIf` on a
  // customer answer that doesn't currently apply (e.g. court/legal fields
  // when the customer said this isn't for a court purpose), does not
  // block approval. See questionnaire.json's staffFieldRequirements and
  // engine/lib/questionnaire-answers.js getRequiredStaffFields().
  const requiredStaffFields = getRequiredStaffFields(staffFields, questionnaire, customerAnswers);
  const missing = requiredStaffFields.filter((f) => !staffAnswers[f.key] || String(staffAnswers[f.key]).trim() === "");
  if (missing.length > 0) {
    throw new HttpError(422, `Missing required staff field(s): ${missing.map((f) => f.label).join(", ")}`);
  }
  // Everything else the Readiness card lists that blocks document
  // preparation (e.g. the passport, an answer that cannot be printed
  // legibly). Filing requirements (a signature to be obtained, a formal
  // execution, a supplementary form) do NOT stop preparation: they stay
  // outstanding until staff mark them done, and the application is not
  // "ready for BI filing" before that.
  const readiness = await computeReadiness(env, submission, { coordinateMap, questionnaire });
  if (readiness.blocking.length) {
    throw new HttpError(422, `This form cannot be approved yet -- ${readiness.blocking.join("; ")}. Nothing was generated.`);
  }
  const confirmationNote = readiness.filingOutstanding.length
    ? `Approved for preparation. Outstanding before BI filing: ${readiness.filingOutstanding.map((c) => c.text).join("; ")}`
    : "Approved -- no filing requirements outstanding.";
  const originalBytes = new Uint8Array(await originalObject.arrayBuffer());

  // Form-specific "Write N/A if not applicable" (questionnaire.json
  // officialNotApplicable): only fields that are blank AND explicitly
  // confirmed not applicable (__notApplicableFields, reviewable in the
  // staff editor) print the value; unanswered fields stay blank.
  // Answers to questions whose controlling yes/no no longer applies are
  // left out (stored answers are kept for history, never printed).
  // Ownership: only the customer's own answer keys come from the customer
  // record (a forged staff-owned key in old data can never print); staff
  // values come only from staff_answers_json.
  const data = applyConfirmedNotApplicable(questionnaire, dropInapplicableAnswers(questionnaire, { ...customerOwnedAnswers(questionnaire, customerAnswers), ...staffAnswers }));
  const bindings = questionnaire.fieldBindings || {};
  // Signatures are drawn only from server records given against these
  // exact customer answers (a stale one never prints).
  const currentHash = await answersHash(questionnaire, customerAnswers);
  // what may be printed: an electronic signature only over the answers it
  // covered (or where staff recorded it stands for FIS's later
  // amendments); never on a sworn form (readiness.printableSignatures)
  void currentHash;
  const signatures = readiness.printable;
  const businessName = await businessNameFor(env.DB, submissionId);

  const { buildStaffDocument } = await getDocumentBuilders();
  const staffDoc = await buildStaffDocument(originalBytes, coordinateMap, bindings, data, { signatures, businessName });

  // "FIS Smart Application System" directive, non-negotiable requirement:
  // "Never silently truncate... customer information. If a field cannot
  // accommodate valid input, provide a clear, recoverable exception for
  // staff resolution rather than generating an apparently complete but
  // inaccurate document." The shared engine (pdf-fields.js's
  // populateCharField) already detects and reports every character-box
  // overflow via staffDoc.overflowReport -- it was simply never checked
  // here, so a too-long value was silently truncated on the real,
  // released document with no signal to staff. fieldsForAudience(...,
  // "staff") (used by buildStaffDocument) returns every drawable field on
  // the form regardless of audience, so this one check covers the
  // customer preview's identical char-box geometry too -- nothing is
  // written to R2/D1, and no customer preview is composed, until every
  // overflow is resolved. Recoverable: staff shortens/corrects the
  // offending answer via the existing "customer field completions/
  // corrections" form below and retries Approve.
  if (staffDoc.overflowReport.length > 0) {
    throw new HttpError(
      422,
      `The following field(s) are too long to fit on the official form and must be corrected before this document can be generated: ${staffDoc.overflowReport
        .map((o) => `"${o.field}" (${o.issue})`)
        .join("; ")}`
    );
  }

  const staffKey = `clients/${submission.client_id}/bi-forms/${submissionId}/${newId()}-staff.pdf`;
  await env.CLIENT_FILES.put(staffKey, staffDoc.bytes, { httpMetadata: { contentType: "application/pdf" } });
  await env.DB.prepare(
    `INSERT INTO documents (id, application_id, client_id, bi_form_submission_id, r2_key, original_filename, content_type, size_bytes, uploaded_by, kind)
     VALUES (?, ?, ?, ?, ?, ?, 'application/pdf', ?, 'staff', 'staff_pdf')`
  )
    .bind(newId(), submission.application_id, submission.client_id, submissionId, staffKey, `${submission.bi_form_id}-staff.pdf`, staffDoc.bytes.byteLength)
    .run();

  // Customer preview: Stage 5.3's resvg-wasm compositor draws the
  // customer's resolved field values directly onto the form's
  // pre-rendered blank-region background (read from R2 inside
  // composeAndFinalizeCustomerPreview) -- it does not need originalBytes
  // or a pdf-lib-populated intermediate document at all, unlike the staff
  // PDF above.
  // the customer copy: printed names in the signature areas, no images
  const previewBytes = await composeAndFinalizeCustomerPreview(env, submission.bi_form_id, coordinateMap, questionnaire, data, { signatures: signatures.map((x) => ({ role: x.role, signerName: x.signerName })), businessName });

  const previewKey = `clients/${submission.client_id}/bi-forms/${submissionId}/${newId()}-customer-preview.pdf`;
  await env.CLIENT_FILES.put(previewKey, previewBytes, { httpMetadata: { contentType: "application/pdf" } });
  await env.DB.prepare(
    `INSERT INTO documents (id, application_id, client_id, bi_form_submission_id, r2_key, original_filename, content_type, size_bytes, uploaded_by, kind)
     VALUES (?, ?, ?, ?, ?, ?, 'application/pdf', ?, 'staff', 'customer_preview')`
  )
    .bind(newId(), submission.application_id, submission.client_id, submissionId, previewKey, `${submission.bi_form_id}-customer-preview.pdf`, previewBytes.byteLength)
    .run();

  if (submission.status === "under_review") {
    await transitionStatus(env.DB, submission, "approved", { staffEmail: staff.email, note: confirmationNote });
  } else {
    const { recordHistory } = await import("../lib/biForms.js");
    await recordHistory(env.DB, { submissionId, status: "approved", note: confirmationNote ? `Documents regenerated. ${confirmationNote}` : "Documents regenerated", changedByStaffEmail: staff.email });
  }
  return redirectToSubmission(request, submissionId);
}

export async function publishBiForm(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  await transitionStatus(env.DB, submission, "published", { staffEmail: staff.email });
  return redirectToSubmission(request, submissionId);
}

export async function downloadBiFormDocument(env, staff, submissionId, documentId) {
  const submission = await requireSubmission(env, submissionId);
  const doc = await env.DB.prepare("SELECT * FROM documents WHERE id = ? AND bi_form_submission_id = ?").bind(documentId, submissionId).first();
  if (!doc) return notFound();
  const { streamObject } = await import("../lib/storage.js");
  const response = await streamObject(env.CLIENT_FILES, doc.r2_key, doc.original_filename, doc.content_type);
  if (!response) return notFound();
  return response;
}


// ---------------------------------------------------------------------
// Round 4: accredited representative, filing tasks, petitioner links
// ---------------------------------------------------------------------
function backTo(request, submissionId, ret) {
  return Response.redirect(`${new URL(request.url).origin}/staff/bi-forms/${submissionId}${ret === "interactive" ? "/interactive" : ""}`, 303);
}

async function representativeCardHtml(env, submission, staffFields, ret) {
  const repFields = representativeFieldsOf(staffFields);
  if (!repFields.length) return "";
  const [reps, assignment, acc] = await Promise.all([listRepresentatives(env.DB, { activeOnly: true }), currentAssignment(env.DB, submission.id), currentAccreditation(env.DB)]);
  const canAct = STAFF_ACT_STATUSES.concat(["revision_requested"]).includes(submission.status);
  const snap = assignment && assignment.snapshot;
  const current = snap
    ? `<p data-rep-assigned="${escapeHtml(assignment.representativeId)}"><strong>${escapeHtml(representativeName(snap.representative))}</strong>${snap.representative.position ? ` — ${escapeHtml(snap.representative.position)}` : ""}<br><span class="muted">${escapeHtml(snap.accreditation.businessName || "")} · BI accreditation no. ${escapeHtml(snap.accreditation.accreditationNumber || "—")}${snap.accreditation.validUntil ? ` (valid until ${escapeHtml(snap.accreditation.validUntil)})` : ""} · snapshot taken ${escapeHtml(assignment.assignedAt)} by ${escapeHtml(assignment.assignedBy)}</span></p>`
    : '<p class="muted" data-rep-assigned="">No representative assigned to this application yet.</p>';
  const form = canAct && reps.length
    ? `<form method="POST" action="/staff/bi-forms/${submission.id}/representative"><input type="hidden" name="return" value="${escapeHtml(ret)}"><label for="rep-select">${snap ? "Re-assign (takes a new snapshot of the current settings)" : "Assign"}</label><select name="representativeId" id="rep-select">${reps.map((r) => `<option value="${escapeHtml(r.id)}"${assignment && assignment.representativeId === r.id ? " selected" : ""}>${escapeHtml(representativeName(r))}${r.position ? ` — ${escapeHtml(r.position)}` : ""}</option>`).join("")}</select><button type="submit" data-rep-assign>Assign and fill the representative fields</button></form>`
    : reps.length ? "" : '<p class="muted">No active representatives — add them under <a href="/staff/settings/accreditation">Accreditation &amp; Representatives</a>.</p>';
  const accWarn = !acc.settings.accreditationNumber ? '<p class="muted">The BI accreditation number is not configured yet (<a href="/staff/settings/accreditation">settings</a>).</p>' : "";
  return `<div class="card" data-representative-card><h2>Authorized representative</h2><p class="muted">Fills: ${repFields.map((f) => escapeHtml(f.label)).join(", ")}. Later changes to the settings do not alter this application unless it is re-assigned.</p>${current}${accWarn}${form}</div>`;
}

export async function assignBiFormRepresentative(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!STAFF_ACT_STATUSES.concat(["revision_requested"]).includes(submission.status)) throw new HttpError(409, `A representative cannot be assigned in status "${submission.status}".`);
  const { coordinateMap, questionnaire } = getFormConfig(submission.bi_form_id);
  const form = await request.formData();
  await assignRepresentative(env, staff, submission, staffOwnedFields(coordinateMap, questionnaire), String(form.get("representativeId") || ""));
  return backTo(request, submissionId, String(form.get("return") || ""));
}

const FILING_ACTIONS = ["done", "not_applicable", "applicant_confirmed", "fis_determination", "reexecuted_offline", "photo_request", "conventional_photo"];
// decisions that must say how / why (an internal decision is never
// recorded as the applicant's confirmation)
const NOTE_REQUIRED = { applicant_confirmed: "Record how the applicant confirmed the amended answers (e.g. e-mail, portal message, call, in person) and a reference.", fis_determination: "Record the reason the signature stands without the applicant's confirmation (e.g. clerical correction, completion of the applicant's own assistance request)." };

// Marks a filing requirement done (who, when, optional note) or withdraws
// that record. Only requirements the Readiness card currently lists can be
// completed, with an action it offers for them.
export async function updateFilingTask(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!STAFF_ACT_STATUSES.includes(submission.status)) throw new HttpError(409, `Filing requirements cannot be updated in status "${submission.status}".`);
  const form = await request.formData();
  const key = String(form.get("task") || "");
  const action = String(form.get("action") || "");
  const note = String(form.get("note") || "").trim().slice(0, 300) || null;
  const ret = String(form.get("return") || "");
  if (action === "withdraw") {
    await env.DB.prepare("UPDATE bi_form_filing_tasks SET withdrawn_at = datetime('now') WHERE submission_id = ? AND task_key = ? AND withdrawn_at IS NULL").bind(submissionId, key).run();
    await logAuditDb(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "withdrew_bi_form_filing_task", targetTable: "bi_form_submissions", targetId: submissionId, metadata: JSON.stringify({ task: key }) });
    return backTo(request, submissionId, ret);
  }
  if (!FILING_ACTIONS.includes(action)) throw new HttpError(400, "Unknown action.");
  if (NOTE_REQUIRED[action] && !note) throw new HttpError(400, NOTE_REQUIRED[action]);
  const readiness = await computeReadiness(env, submission, getFormConfig(submission.bi_form_id));
  const item = readiness.filing.find((i) => i.key === key);
  if (!item || !item.actions.includes(action)) throw new HttpError(400, "This requirement is not open for that action.");
  if (action === "photo_request") {
    // the photograph request reaches the customer's Client Portal
    const { createPhotoRequest } = await import("../lib/photos.js");
    await createPhotoRequest(env.DB, { applicationId: submission.application_id, spec: "2x2", staffEmail: staff.email });
    const app = await env.DB.prepare("SELECT a.reference, c.email, c.preferred_communication_language AS lang FROM applications a JOIN clients c ON c.id = a.client_id WHERE a.id = ?").bind(submission.application_id).first();
    if (app) { try { const { sendDocumentRequestNotification } = await import("../lib/email.js"); await sendDocumentRequestNotification(env, { to: app.email, applicationReference: app.reference, lang: app.lang }); } catch { /* logged */ } }
  }
  await env.DB.prepare("UPDATE bi_form_filing_tasks SET withdrawn_at = datetime('now') WHERE submission_id = ? AND task_key = ? AND withdrawn_at IS NULL").bind(submissionId, key).run();
  await env.DB.prepare("INSERT INTO bi_form_filing_tasks (id, submission_id, task_key, status, note, completed_by_staff_email) VALUES (?, ?, ?, ?, ?, ?)").bind(newId(), submissionId, key, action, note, staff.email).run();
  await logAuditDb(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "completed_bi_form_filing_task", targetTable: "bi_form_submissions", targetId: submissionId, metadata: JSON.stringify({ task: key, status: action }) });
  return backTo(request, submissionId, ret);
}

// The post-signature amendment decision is a filing task like the others.
export const recordSignatureDecision = updateFilingTask;

export async function createPetitionerLinkRoute(request, env, staff, submissionId) {
  const submission = await requireSubmission(env, submissionId);
  if (!STAFF_ACT_STATUSES.includes(submission.status)) throw new HttpError(409, `A petitioner link cannot be created in status "${submission.status}".`);
  const { coordinateMap } = getFormConfig(submission.bi_form_id);
  const form = await request.formData();
  const ret = String(form.get("return") || "");
  const { url, expiresAt } = await createPetitionerLink(env, staff, submission, coordinateMap, new URL(request.url).origin);
  // shown once: only its hash is stored
  return staffPage(
    "Petitioner signing link",
    `<h1>Petitioner signing link</h1>
     <div class="card" data-petitioner-link-created>
       <p>Send this link to the petitioner <strong>personally</strong> (it works once, for this application only, and expires ${escapeHtml(expiresAt)} UTC). It is shown only now — FIS keeps only a fingerprint of it.</p>
       <p><input type="text" readonly value="${escapeHtml(url)}" style="width:100%" data-petitioner-link-url onclick="this.select()"></p>
       <p class="muted">The petitioner reviews the declarations and signs with their own name and signature. Creating a new link cancels any earlier one.</p>
       <form method="POST" action="/staff/bi-forms/${submissionId}/petitioner-link/revoke"><input type="hidden" name="return" value="${escapeHtml(ret)}"><button type="submit" class="secondary">Cancel this link</button></form>
       <p><a href="/staff/bi-forms/${submissionId}${ret === "interactive" ? "/interactive" : ""}">← Back to the application</a></p>
     </div>`,
    staff.email
  );
}

export async function revokePetitionerLinkRoute(request, env, staff, submissionId) {
  await requireSubmission(env, submissionId);
  const form = await request.formData();
  await revokePetitionerLinks(env, staff, submissionId);
  return backTo(request, submissionId, String(form.get("return") || ""));
}
