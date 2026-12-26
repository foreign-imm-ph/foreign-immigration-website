// Staff readiness for one BI-form submission -- the single place that says
// where an application stands and what is still to do, used by both staff
// views, by approval and by document generation.
//
// Separate operational stages (round 4, owner principle 1):
//   awaiting_customer        the customer has not submitted yet;
//   staff_review_required    submitted -- items FIS must resolve before the
//                            documents can be prepared (missing answers,
//                            FIS-assistance requests, staff-owned fields,
//                            the passport, answers that cannot be printed);
//   ready_for_final_approval nothing blocks document preparation;
//   approved_for_preparation documents generated, but execution / filing
//                            work is still outstanding (a signature to be
//                            OBTAINED, an oath to be executed, a
//                            supplementary form to be prepared...);
//   ready_for_filing         approved and every filing task marked done.
//
// Item levels:
//   blocking -- stops approval (document preparation);
//   filing   -- does not stop approval, but must be marked done (by whom,
//               when, with an optional note) before "ready for filing".
//               Acknowledging is not completing;
//   info     -- context (signature provenance, government-only sections).
//
// None of this is customer-facing: FIS-assistance requests, petitioner
// signatures and formal execution never stop the customer submitting or
// paying (owner decisions A, F, G).

import { approvalBlockers, dropInapplicableAnswers, customerOwnedAnswers, labelOf } from "../../../bi-forms-library/engine/lib/completeness.js";
import { applyConfirmedNotApplicable } from "../../../bi-forms-library/engine/lib/not-applicable.js";
import { resolveFieldValues } from "../../../bi-forms-library/engine/lib/field-bindings.js";
import { fieldsForAudience } from "../../../bi-forms-library/engine/lib/field-permissions.js";
import { isContinuous, printedText, fitPolicyOf } from "../../../bi-forms-library/engine/lib/pdf-fields-meta.js";
import { signatureTextIssues, signatureConfig } from "../../../bi-forms-library/engine/lib/signature-config.js";
import { photoRequirementForForm, photoState, PHOTO_STATE_LABEL } from "./photos.js";
import { DIGITAL_PREPARATION_CONFIRMATION } from "../../../bi-forms-library/engine/lib/photo-specs.js";
import CharFit from "../../../bi-forms-library/engine/lib/char-fit.js";
import { staffOwnedFields, getRequiredStaffFields } from "./biFormEngine.js";
import { listActiveSignatures, answersHash } from "./biFormSignatures.js";
import { currentAssignment, representativeFieldsOf, accreditationProblem, businessNameFor, representativeName } from "./fisRepresentatives.js";

export const STAGE_LABEL = {
  awaiting_customer: "Awaiting the customer's submission",
  staff_review_required: "Customer submission accepted — staff review required",
  ready_for_final_approval: "Ready for final approval (document preparation)",
  approved_for_preparation: "Approved for preparation — filing requirements outstanding",
  ready_for_filing: "Ready for BI filing",
  closed: "Closed",
};

// The data the documents are generated from (approveBiForm uses the same).
export function documentData(questionnaire, customerAnswers, staffAnswers) {
  return applyConfirmedNotApplicable(questionnaire, dropInapplicableAnswers(questionnaire, { ...customerOwnedAnswers(questionnaire, customerAnswers), ...staffAnswers }));
}

function filledRows(answers, key) {
  return Array.isArray(answers[key]) ? answers[key].filter((r) => r && Object.values(r).some((v) => typeof v === "string" && v.trim())) : [];
}

function renderingIssues(coordinateMap, questionnaire, data) {
  const out = [];
  const resolved = resolveFieldValues(questionnaire.fieldBindings || {}, data);
  const fields = fieldsForAudience(coordinateMap, "staff").charBoxFields;
  for (const key of Object.keys(fields)) {
    const raw = resolved.values[key];
    if (raw === undefined || raw === null || String(raw) === "") continue;
    const f = coordinateMap.charBoxFields[key];
    const v = printedText(key, f, String(raw));
    const fit = isContinuous(f)
      ? CharFit.fitLine(v, f.colsPt[f.colsPt.length - 1] - f.colsPt[0], f.yTopPt - f.yBottomPt)
      : CharFit.fitGrid(v, f.colsPt, f.yTopPt - f.yBottomPt, fitPolicyOf(key, f));
    if (!fit.fits) out.push(`${f.label}: “${raw}” does not fit legibly on the form — shorten or correct it`);
  }
  return out;
}

// Which signed answers FIS changed afterwards (labels only).
function amendedSince(questionnaire, signedJson, currentAnswers) {
  if (!signedJson) return null;
  let signed;
  try { signed = JSON.parse(signedJson); } catch { return null; }
  const now = customerOwnedAnswers(questionnaire, currentAnswers || {});
  delete now.__originalSubmission;
  const keys = new Set([...Object.keys(signed), ...Object.keys(now)].filter((k) => !k.startsWith("__")));
  const out = [];
  for (const k of keys) if (JSON.stringify(signed[k] === undefined ? null : signed[k]) !== JSON.stringify(now[k] === undefined ? null : now[k])) out.push(labelOf(questionnaire, k));
  return out;
}

const BASIS_LABEL = { customer_correspondence: "customer correspondence (verified)", document_verified: "document verified", fis_record: "FIS record" };
// The basis staff recorded for each correction since the signature (audit
// metadata of the customer-answer saves).
async function amendmentBases(db, submissionId, since) {
  const { results } = await db.prepare("SELECT actor_id_or_email, metadata, created_at FROM audit_log WHERE target_id = ? AND action = 'completed_or_corrected_bi_form_customer_answers' AND created_at >= ? ORDER BY created_at").bind(submissionId, since).all();
  const out = [];
  for (const r of results || []) {
    let m = {};
    try { m = JSON.parse(r.metadata || "{}"); } catch { /* ignore */ }
    if (!m.fields || !m.fields.length) continue;
    out.push(`${m.basis ? BASIS_LABEL[m.basis] || m.basis : "completion of the applicant's assistance request"} (${r.actor_id_or_email}, ${r.created_at})`);
  }
  return out;
}

async function filingTaskRows(db, submissionId) {
  const { results } = await db.prepare("SELECT * FROM bi_form_filing_tasks WHERE submission_id = ? AND withdrawn_at IS NULL ORDER BY completed_at DESC").bind(submissionId).all();
  const map = new Map();
  for (const r of results || []) if (!map.has(r.task_key)) map.set(r.task_key, r);
  return map;
}

async function petitionerLinkState(db, submissionId) {
  return db.prepare("SELECT id, created_at, expires_at, used_at, revoked_at, last_viewed_at, created_by_staff_email FROM bi_form_petitioner_links WHERE submission_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").bind(submissionId).first();
}

/**
 * Signatures as the documents may print them:
 *  - electronic over the current answers -> image + name;
 *  - electronic, answers amended by FIS since -> image only once staff
 *    recorded that the signature stands for those amendments, else name
 *    only (never silently presented as signing the amended version);
 *  - in person -> name only (signed on paper);
 *  - sworn forms -> name only: an electronic signature is not an oath.
 */
const STANDS = ["applicant_confirmed", "fis_determination", "signature_stands"];
export function printableSignatures(rows, { currentHash, tasks, sworn }) {
  return rows.map((r) => {
    const current = r.answers_sha256 === currentHash;
    const decision = tasks.get(`signature.${r.role}.amended:${currentHash.slice(0, 12)}`);
    // the image stands over amended answers only on a recorded decision:
    // the applicant's confirmation, or an FIS determination (labelled as
    // such -- never as the applicant's); "signature_stands" = before the
    // basis was recorded (Dec 2026 staging data)
    const stands = current || (decision && STANDS.includes(decision.status));
    const image = r.method === "electronic" && stands && !sworn ? r.image_png_base64 : null;
    return { role: r.role, method: image ? "electronic" : "in_person", signerName: r.signer_name, imagePngBase64: image, createdAt: r.created_at };
  });
}

/**
 * @returns {Promise<{stage, stageLabel, sections, blocking: string[], filing: Array<{key,text,actions}>, filingOutstanding: Array<{key,text}>, printable: object[]}>}
 */
export async function computeReadiness(env, submission, { coordinateMap, questionnaire }) {
  const customerAnswers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const staffAnswers = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
  const sections = [];
  const add = (key, label, items) => sections.push({ key, label, items });
  const tasks = await filingTaskRows(env.DB, submission.id);
  const filingItem = (key, text, actions, extra = {}) => {
    const done = tasks.get(key);
    return { level: "filing", key, text, actions, done: done ? { status: done.status, by: done.completed_by_staff_email, at: done.completed_at, note: done.note } : null, ...extra };
  };

  // 1. customer information / FIS assistance (resolved by staff, never by
  //    sending the application back)
  const b = approvalBlockers(questionnaire, { ...customerAnswers, ...staffAnswers, __unsureFields: customerAnswers.__unsureFields, __notApplicableFields: customerAnswers.__notApplicableFields });
  add("customer", "Outstanding customer information", [
    ...b.missing.map((t) => ({ level: "blocking", text: `${t} — not answered` })),
    ...b.notApplicablePending.map((t) => ({ level: "blocking", text: `${t} — the form says “write N/A if not applicable”: enter a value or confirm N/A` })),
  ]);
  add("assistance", "FIS assistance requests", b.openAssistance.map((t) => ({ level: "blocking", text: `${t} — the customer asked FIS to complete this` })));

  // 2. staff-owned information and the accredited representative
  const staffFields = staffOwnedFields(coordinateMap, questionnaire);
  const missingStaff = getRequiredStaffFields(staffFields, questionnaire, customerAnswers).filter((f) => !staffAnswers[f.key] || String(staffAnswers[f.key]).trim() === "");
  add("staff", "Staff-owned information", missingStaff.map((f) => ({ level: "blocking", text: `${f.label} — to be completed by FIS staff` })));
  const repFields = representativeFieldsOf(staffFields);
  const repItems = [];
  const assignment = repFields.length ? await currentAssignment(env.DB, submission.id) : null;
  if (repFields.length) {
    if (assignment) {
      repItems.push({ level: "info", text: `Assigned: ${representativeName(assignment.snapshot.representative)} · accreditation ${assignment.snapshot.accreditation.accreditationNumber || "—"} (snapshot taken ${assignment.assignedAt} by ${assignment.assignedBy})` });
      const problem = accreditationProblem(assignment.snapshot.accreditation, new Date().toISOString().slice(0, 10));
      if (problem && String(staffAnswers.methodOfApplication || "").match(/represent/i)) repItems.push({ level: "blocking", text: problem });
    } else {
      repItems.push({ level: "info", text: "No representative assigned yet — assign one below to fill the accreditation number and representative name from the settings." });
    }
  }
  add("representative", "Accredited representative", repItems);

  // 3. supporting documents
  const passport = await env.DB.prepare("SELECT id FROM documents WHERE bi_form_submission_id = ? AND kind = 'client_upload' AND document_type = 'passport_bio' LIMIT 1").bind(submission.id).first();
  add("documents", "Supporting documents", passport ? [] : [{ level: "blocking", text: "Passport information page — not uploaded" }]);

  // 4. rendering
  const data = documentData(questionnaire, customerAnswers, staffAnswers);
  const render = renderingIssues(coordinateMap, questionnaire, data).map((t) => ({ level: "blocking", text: t }));

  // 5. signatures, formal execution, supplementary documents (filing)
  const el = signatureConfig(coordinateMap);
  const sigItems = [];
  const execItems = [];
  let printable = [];
  const currentHash = await answersHash(questionnaire, customerAnswers);
  if (el) {
    const rows = await listActiveSignatures(env.DB, submission.id);
    printable = printableSignatures(rows, { currentHash, tasks, sworn: !!el.sworn });
    const link = el.signatories.some((s) => s.role === "petitioner") ? await petitionerLinkState(env.DB, submission.id) : null;
    for (const s of el.signatories) {
      const who = s.role === "petitioner" ? "Petitioner" : "Applicant";
      const row = rows.find((r) => r.role === s.role);
      if (row && row.method === "electronic") {
        const via = row.signed_via === "petitioner_link" ? " through a secure petitioner link" : "";
        if (row.answers_sha256 === currentHash) {
          sigItems.push({ level: "info", text: `${who} signed electronically${via} on ${row.created_at} (${row.signer_name}); the answers are unchanged since.` });
        } else {
          const changed = amendedSince(questionnaire, row.signed_answers_json, customerAnswers);
          const list = changed && changed.length ? `: ${changed.slice(0, 8).join("; ")}${changed.length > 8 ? ` (+${changed.length - 8} more)` : ""}` : "";
          const bases = await amendmentBases(env.DB, submission.id, row.created_at);
          sigItems.push({ level: "info", text: `${who} signed electronically${via} on ${row.created_at} (${row.signer_name}). FIS amended the answers afterwards${list}. ${bases.length ? `Recorded basis: ${bases.join("; ")}. ` : ""}The original signed answers and the amendments are kept in the record.` });
          sigItems.push(filingItem(`signature.${s.role}.amended:${currentHash.slice(0, 12)}`, `${who}'s signature was given before FIS's amendments. Before filing, record one: the applicant confirmed the amended answers (how and reference), an FIS determination that the signature stands (reason — recorded as FIS's decision, not as the applicant's confirmation), or re-execution obtained offline (wet ink). Without one the signature image is not printed. The customer is never asked to sign again automatically, and payment is not affected.`, ["applicant_confirmed", "fis_determination", "reexecuted_offline"]));
        }
      } else if (row && row.method === "in_person") {
        sigItems.push(filingItem(`signature.${s.role}.wet_ink`, `${who} chose to sign the printed form in person — mark done once the wet-ink signature is obtained.`, ["done"]));
      } else if (s.role === "petitioner") {
        const named = (s.printedNameFrom || []).some((k) => String(customerAnswers[k] || "").trim() && !/^n\/?a$/i.test(String(customerAnswers[k]).trim()));
        let linkText = "";
        if (link && !link.revoked_at && !link.used_at && link.expires_at > new Date().toISOString().replace("T", " ").slice(0, 19)) linkText = ` A secure signing link is active (created ${link.created_at} by ${link.created_by_staff_email}, expires ${link.expires_at}${link.last_viewed_at ? `, last opened ${link.last_viewed_at}` : ", not opened yet"}).`;
        sigItems.push(filingItem("signature.petitioner", `Petitioner signature not given${named ? "" : " (or this application has no petitioner)"}. Send the petitioner a secure signing link, or mark it obtained offline / not applicable.${linkText}`, ["petitioner_link", "done", "not_applicable"]));
      } else {
        sigItems.push(filingItem("signature.applicant", "Applicant signature not given — mark done once obtained.", ["done"]));
      }
    }
    if (el.sworn) execItems.push(filingItem("execution.sworn", "Sworn application: the applicant's oath or affirmation must be formally executed as BI requires (e.g. personal appearance before an administering officer) before filing. An electronic signature does not satisfy it, so none is printed on this form.", ["done"]));
  }
  for (const issue of signatureTextIssues(coordinateMap, printable, { businessName: await businessNameFor(env.DB, submission.id), answers: data })) {
    render.push(filingItem(`printedName.${issue.id}`, `${issue.label} “${issue.text}” cannot be printed legibly in its space, so it is left blank on the document — hand-print it on the printed form before filing.`, ["done"]));
  }
  add("signatures", "Signatures", sigItems);
  add("execution", "Formal execution", execItems);
  const supp = [];
  const kids = customerAnswers.moreThanTwoChildren === true ? filledRows(customerAnswers, "additionalChildren") : [];
  if (kids.length) supp.push(filingItem("supplementary.children", `Prepare the official supplementary form for ${kids.length} additional child${kids.length === 1 ? "" : "ren"} (the form has room for two).`, ["done"]));
  const trips = filledRows(customerAnswers, "additionalTrips");
  if (trips.length) supp.push(filingItem("supplementary.trips", `${trips.length} additional trip${trips.length === 1 ? "" : "s"} beyond the form's three rows — include them in the travel-records request.`, ["done"]));
  add("supplementary", "Supplementary documents to prepare", supp);

  // 6. application photograph (form-specific; engine/lib/photo-specs.js)
  const photoReq = photoRequirementForForm(submission.bi_form_id);
  const photoItems = [];
  if (photoReq && submission.application_id) {
    const states = await photoState(env.DB, submission.application_id);
    const page = states[0] ? `/staff/applications/${submission.application_id}/photos/${states[0].request.id}` : null;
    if (!states.length && photoReq.when === "staff_determines") {
      photoItems.push(filingItem("photo.determine", `This form needs a ${photoReq.specDetail.label} photograph only if ${photoReq.condition}. Decide from the case: request the photograph from the customer (Client Portal; FIS prepares and prints it), or mark not applicable.`, ["photo_request", "not_applicable"]));
    } else if (!states.length) {
      photoItems.push(filingItem("photo.determine", `This form requires a ${photoReq.specDetail.label} photograph. Request it from the customer (Client Portal; FIS prepares and prints it).`, ["photo_request"]));
    }
    for (const st of states) photoItems.push({ level: "info", text: `Photograph: ${PHOTO_STATE_LABEL[st.state]}${st.preparation ? ` (${st.preparation.width_px} px, ${st.preparation.effective_dpi} DPI)` : ""}${page ? ` — ${page}` : ""}` });
    if (states.length || tasks.get("photo.determine")?.status === "photo_request") {
      photoItems.push(filingItem("photo.attach", `Glue the printed, approved photograph into the form's photograph box before filing (it is not embedded in the PDF). ${photoReq.digitalPreparation === "owner_confirmed" ? `${DIGITAL_PREPARATION_CONFIRMATION.text} The photograph must still be the approved print, recent and unaltered; a conventional photograph can be recorded instead.` : photoReq.digitalPreparation === "unverified" ? `BI's acceptance of a digitally prepared photograph is not verified for this form — it states: “${photoReq.official.match(/[^.]*(scanned|Computer generated)[^.]*\./i)?.[0]?.trim() || photoReq.official}” If in doubt, obtain a conventional studio photograph.` : ""}`, ["done", "conventional_photo"]));
    }
  }
  add("photograph", "Application photograph", photoItems);
  add("rendering", "Rendering and overflow", render);
  add("government", "Government-reserved sections (left untouched)", (coordinateMap.biOnlySections || []).map((s) => ({ level: "info", text: s.label })));

  const blocking = sections.flatMap((s) => s.items.filter((i) => i.level === "blocking").map((i) => `${s.label}: ${i.text}`));
  const filing = sections.flatMap((s) => s.items.filter((i) => i.level === "filing"));
  const filingOutstanding = filing.filter((i) => !i.done).map((i) => ({ key: i.key, text: i.text }));
  let stage;
  if (["draft", "revision_requested"].includes(submission.status)) stage = "awaiting_customer";
  else if (submission.status === "cancelled") stage = "closed";
  else if (["approved", "published"].includes(submission.status)) stage = filingOutstanding.length ? "approved_for_preparation" : "ready_for_filing";
  else stage = blocking.length ? "staff_review_required" : "ready_for_final_approval";
  return { stage, stageLabel: STAGE_LABEL[stage], sections, blocking, filing, filingOutstanding, printable, assignment };
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const ACTION_LABEL = {
  done: "Mark done",
  not_applicable: "Not applicable",
  applicant_confirmed: "Applicant confirmed the amendments",
  fis_determination: "FIS determination: signature stands (not applicant confirmation)",
  reexecuted_offline: "Re-executed offline (wet ink)",
  petitioner_link: "Create a secure petitioner signing link",
  photo_request: "Request the photograph from the customer",
  conventional_photo: "Conventional photograph obtained instead",
};
const STATUS_LABEL = { done: "Done", not_applicable: "Not applicable", applicant_confirmed: "Applicant confirmed (recorded by FIS)", fis_determination: "FIS determination — not applicant confirmation", signature_stands: "Signature stands (basis not recorded)", reexecuted_offline: "Re-executed offline", photo_request: "Photograph requested from the customer", conventional_photo: "Conventional photograph obtained" };
const NOTE_PROMPT = { applicant_confirmed: "How confirmed + reference (required)", fis_determination: "Reason (required)" };

// The readiness card (both staff views). `base` is the submission's staff
// URL; `ret` where forms return ("interactive" or "").
export function readinessHtml(r, { base, ret = "", canAct = true } = {}) {
  const nb = r.blocking.length, nf = r.filingOutstanding.length;
  const summary = [
    nb ? `${nb} item${nb === 1 ? "" : "s"} must be resolved before the documents can be prepared.` : "Nothing blocks document preparation.",
    nf ? `${nf} filing requirement${nf === 1 ? "" : "s"} must be completed before the application is ready for BI filing (approval does not complete them).` : "No filing requirements outstanding.",
  ].join(" ");
  const tag = (i) => i.level === "blocking" ? '<span class="readiness-tag readiness-tag--blocking">Must resolve</span>'
    : i.level === "filing" ? (i.done ? `<span class="readiness-tag readiness-tag--done">${esc(STATUS_LABEL[i.done.status] || "Done")}</span>` : '<span class="readiness-tag readiness-tag--filing">Before filing</span>')
    : '<span class="readiness-tag readiness-tag--info">Info</span>';
  const actionForms = (i) => {
    if (!base || !canAct || i.level !== "filing") return "";
    if (i.done) {
      return `<div class="readiness-done" data-readiness-done="${esc(i.key)}">${esc(i.done.by)} · ${esc(i.done.at)}${i.done.note ? ` — ${esc(i.done.note)}` : ""}
        <form method="POST" action="${base}/filing-tasks" class="readiness-inline"><input type="hidden" name="task" value="${esc(i.key)}"><input type="hidden" name="action" value="withdraw"><input type="hidden" name="return" value="${esc(ret)}"><button type="submit" class="secondary">Undo</button></form></div>`;
    }
    return `<div class="readiness-actions">${i.actions.map((a) => a === "petitioner_link"
      ? `<form method="POST" action="${base}/petitioner-link" class="readiness-inline"><input type="hidden" name="return" value="${esc(ret)}"><button type="submit" data-readiness-petitioner-link>${ACTION_LABEL[a]}</button></form>`
      : `<form method="POST" action="${base}/filing-tasks" class="readiness-inline"><input type="hidden" name="task" value="${esc(i.key)}"><input type="hidden" name="action" value="${a}"><input type="hidden" name="return" value="${esc(ret)}"><input type="text" name="note" placeholder="${NOTE_PROMPT[a] || "Note (optional)"}" maxlength="300"${NOTE_PROMPT[a] ? " required" : ""}><button type="submit" data-readiness-action="${a}" data-readiness-task="${esc(i.key)}">${ACTION_LABEL[a]}</button></form>`).join("")}</div>`;
  };
  const sec = r.sections
    .filter((s) => s.items.length)
    .map((s) => `<div class="readiness-section" data-readiness-section="${esc(s.key)}"><h3>${esc(s.label)}</h3><ul>${s.items
      .map((i) => `<li data-readiness-level="${i.level}"${i.key ? ` data-readiness-id="${esc(i.key)}"` : ""}${i.done ? ' data-readiness-complete="true"' : ""}>${tag(i)} ${esc(i.text)}${actionForms(i)}</li>`)
      .join("")}</ul></div>`)
    .join("");
  return `<div class="card readiness" data-readiness-stage="${r.stage}">
    <h2>Readiness: <span class="status" data-readiness-label>${esc(r.stageLabel)}</span></h2>
    <ol class="readiness-stages">${["staff_review_required", "ready_for_final_approval", "approved_for_preparation", "ready_for_filing"].map((k) => `<li${k === r.stage ? ' class="is-current"' : ""}>${esc(STAGE_LABEL[k])}</li>`).join("")}</ol>
    <p data-readiness-summary>${esc(summary)}</p>${sec}
    <style>.readiness ul{margin:.25rem 0 .75rem;padding-left:1.1rem}.readiness li{margin:.25rem 0}.readiness h3{font-size:1rem;margin:.75rem 0 .25rem}.readiness-tag{display:inline-block;font-size:.75rem;font-weight:700;border-radius:4px;padding:0 .35rem;margin-right:.25rem}.readiness-tag--blocking{background:#fde7e4;color:#8a1c12}.readiness-tag--filing{background:#fff3d6;color:#6b4a00}.readiness-tag--done{background:#e3f3e8;color:#0d3d25}.readiness-tag--info{background:#e8eef5;color:#1f3f60}.readiness-actions,.readiness-done{display:flex;flex-wrap:wrap;gap:.35rem;margin:.3rem 0 .2rem;font-size:.85rem}.readiness-inline{display:inline-flex;gap:.3rem;align-items:center;margin:0}.readiness-inline input[type=text]{width:12rem;padding:.2rem .35rem;margin:0}.readiness-inline button{margin:0;padding:.25rem .55rem;font-size:.8rem}.readiness-stages{display:flex;flex-wrap:wrap;gap:.25rem .9rem;padding:0;margin:.25rem 0 .5rem;list-style:none;font-size:.8rem;color:#666}.readiness-stages li.is-current{color:#0d3d25;font-weight:700}.readiness-stages li::before{content:"○ "}.readiness-stages li.is-current::before{content:"● "}</style>
  </div>`;
}
