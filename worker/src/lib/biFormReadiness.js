// Staff readiness for one BI-form submission: the single place that says
// what is still outstanding, in plain categories, and whether the
// application may be approved (documents generated for filing).
//
// Three kinds of item:
//   blocking  -- must be fixed before approval (missing applicant answers,
//                open FIS-assistance requests, required staff fields,
//                missing passport, answers that cannot be printed legibly);
//   confirm   -- operational work outside the form that approval must not
//                silently pass over: a signature still to be given (in
//                person or again), the supplementary form for additional
//                children, additional trips for the travel-records request,
//                a printed name staff must check. Approval requires an
//                explicit tick for each, recorded in the history;
//   info      -- shown for completeness (government-only sections, which
//                FIS never fills).
//
// Used by both staff views (classic and interactive) and by approveBiForm,
// so what staff see is exactly what approval enforces.

import { approvalBlockers, dropInapplicableAnswers, customerOwnedAnswers } from "../../../bi-forms-library/engine/lib/completeness.js";
import { applyConfirmedNotApplicable } from "../../../bi-forms-library/engine/lib/not-applicable.js";
import { resolveFieldValues } from "../../../bi-forms-library/engine/lib/field-bindings.js";
import { fieldsForAudience } from "../../../bi-forms-library/engine/lib/field-permissions.js";
import { isContinuous, printedText, fitPolicyOf } from "../../../bi-forms-library/engine/lib/pdf-fields-meta.js";
import { signatureTextIssues } from "../../../bi-forms-library/engine/lib/signature-config.js";
import CharFit from "../../../bi-forms-library/engine/lib/char-fit.js";
import { staffOwnedFields, getRequiredStaffFields } from "./biFormEngine.js";
import { listActiveSignatures, answersHash } from "./biFormSignatures.js";

export const STAGE_LABEL = {
  awaiting_customer: "Awaiting the customer's submission",
  staff_review_required: "Customer submission accepted — staff review required",
  ready_for_final_approval: "Ready for final approval",
  ready_for_filing: "Approved — documents generated, ready for filing",
  closed: "Closed",
};

// The data the documents are generated from (approveBiForm uses the same).
export function documentData(questionnaire, customerAnswers, staffAnswers) {
  return applyConfirmedNotApplicable(questionnaire, dropInapplicableAnswers(questionnaire, { ...customerOwnedAnswers(questionnaire, customerAnswers), ...staffAnswers }));
}

function filledRows(answers, key) {
  return Array.isArray(answers[key]) ? answers[key].filter((r) => r && Object.values(r).some((v) => typeof v === "string" && v.trim())) : [];
}

// Character-box answers that cannot be printed legibly and complete
// (the same char-fit rules the PDF uses).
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

/**
 * @returns {Promise<{stage, stageLabel, sections: Array<{key,label,items:Array<{text,level,id?}>}>, blocking:string[], confirmations:Array<{id,text}>}>}
 */
export async function computeReadiness(env, submission, { coordinateMap, questionnaire }) {
  const customerAnswers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const staffAnswers = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
  const sections = [];
  const add = (key, label, items) => sections.push({ key, label, items });

  // 1. outstanding customer information / FIS assistance
  const b = approvalBlockers(questionnaire, { ...customerAnswers, ...staffAnswers, __unsureFields: customerAnswers.__unsureFields, __notApplicableFields: customerAnswers.__notApplicableFields });
  add("customer", "Outstanding customer information", [
    ...b.missing.map((t) => ({ level: "blocking", text: `${t} — not answered` })),
    ...b.notApplicablePending.map((t) => ({ level: "blocking", text: `${t} — the form says “write N/A if not applicable”: enter a value or confirm N/A` })),
  ]);
  add("assistance", "FIS assistance requests", b.openAssistance.map((t) => ({ level: "blocking", text: `${t} — the customer asked FIS to complete this` })));

  // 2. staff-owned information
  const staffFields = staffOwnedFields(coordinateMap, questionnaire);
  const missingStaff = getRequiredStaffFields(staffFields, questionnaire, customerAnswers).filter((f) => !staffAnswers[f.key] || String(staffAnswers[f.key]).trim() === "");
  add("staff", "Staff-owned information", missingStaff.map((f) => ({ level: "blocking", text: `${f.label} — to be completed by FIS staff` })));

  // 3. signatures
  const sigItems = [];
  const el = coordinateMap.signatureBlock && coordinateMap.signatureBlock.electronic;
  let signatures = [];
  if (el && el.allowed) {
    const rows = await listActiveSignatures(env.DB, submission.id);
    const hash = await answersHash(questionnaire, customerAnswers);
    signatures = rows.map((r) => ({ role: r.role, method: r.method, signerName: r.signer_name, current: r.answers_sha256 === hash }));
    for (const s of el.signatories) {
      const sig = signatures.find((x) => x.role === s.role);
      const who = s.role === "petitioner" ? "Petitioner" : "Applicant";
      if (sig && sig.method === "electronic" && sig.current) continue;
      if (sig && sig.method === "in_person") {
        sigItems.push({ level: "confirm", id: `signature.${s.role}`, text: `${who} chose to sign the printed form in person — confirm the wet-ink signing is arranged before filing` });
      } else if (sig) {
        sigItems.push({ level: "confirm", id: `signature.${s.role}`, text: `${who}'s electronic signature was given on earlier answers and will not print — confirm a new signature (or in-person signing) is arranged before filing` });
      } else if (s.role === "petitioner") {
        const named = (s.printedNameFrom || []).some((k) => String(customerAnswers[k] || "").trim() && !/^n\/?a$/i.test(String(customerAnswers[k]).trim()));
        sigItems.push({ level: "confirm", id: "signature.petitioner", text: named ? "Petitioner signature not given — confirm the petitioner's own signature is arranged (in person, or in their own session)" : "Petitioner signature not given — confirm it is arranged, or that this application has no petitioner" });
      } else {
        sigItems.push({ level: "confirm", id: "signature.applicant", text: "Applicant signature not given — confirm the applicant will sign the printed form before filing" });
      }
    }
  }
  add("signatures", "Required signatures", sigItems);

  // 4. supplementary documents FIS prepares
  const supp = [];
  const kids = customerAnswers.moreThanTwoChildren === true ? filledRows(customerAnswers, "additionalChildren") : [];
  if (kids.length) supp.push({ level: "confirm", id: "supplementary.children", text: `Prepare the official supplementary form for ${kids.length} additional child${kids.length === 1 ? "" : "ren"} (the form has room for two) — confirm it is prepared` });
  const trips = filledRows(customerAnswers, "additionalTrips");
  if (trips.length) supp.push({ level: "confirm", id: "supplementary.trips", text: `${trips.length} additional trip${trips.length === 1 ? "" : "s"} beyond the form's three rows — confirm they are included in the travel-records request` });
  add("supplementary", "Supplementary documents to prepare", supp);

  // 5. supporting documents
  const passport = await env.DB.prepare("SELECT id FROM documents WHERE bi_form_submission_id = ? AND kind = 'client_upload' AND document_type = 'passport_bio' LIMIT 1").bind(submission.id).first();
  add("documents", "Supporting documents", passport ? [] : [{ level: "blocking", text: "Passport information page — not uploaded" }]);

  // 6. rendering
  const data = documentData(questionnaire, customerAnswers, staffAnswers);
  const render = renderingIssues(coordinateMap, questionnaire, data).map((t) => ({ level: "blocking", text: t }));
  for (const issue of signatureTextIssues(coordinateMap, signatures)) {
    render.push({ level: "confirm", id: `printedName.${issue.id}`, text: `${issue.label} “${issue.text}” cannot be printed complete at a legible size in its space — confirm it has been reviewed (it is printed in full at the minimum size)` });
  }
  add("rendering", "Rendering and overflow", render);

  // 7. government-reserved (never filled by FIS)
  add("government", "Government-reserved sections (left untouched)", (coordinateMap.biOnlySections || []).map((s) => ({ level: "info", text: s.label })));

  const blocking = sections.flatMap((s) => s.items.filter((i) => i.level === "blocking").map((i) => `${s.label}: ${i.text}`));
  const confirmations = sections.flatMap((s) => s.items.filter((i) => i.level === "confirm").map((i) => ({ id: i.id, text: i.text })));
  let stage;
  if (["draft", "revision_requested"].includes(submission.status)) stage = "awaiting_customer";
  else if (["approved", "published"].includes(submission.status)) stage = "ready_for_filing";
  else if (submission.status === "cancelled") stage = "closed";
  else stage = blocking.length ? "staff_review_required" : "ready_for_final_approval";
  return { stage, stageLabel: STAGE_LABEL[stage], sections, blocking, confirmations };
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// The readiness card (both staff views).
export function readinessHtml(r) {
  const counts = { blocking: r.blocking.length, confirm: r.confirmations.length };
  const summary = counts.blocking
    ? `${counts.blocking} item${counts.blocking === 1 ? "" : "s"} must be resolved before approval${counts.confirm ? `; ${counts.confirm} to confirm at approval` : ""}.`
    : counts.confirm
      ? `No blocking items. ${counts.confirm} item${counts.confirm === 1 ? "" : "s"} to confirm at approval.`
      : "No blocking items and nothing to confirm.";
  const sec = r.sections
    .filter((s) => s.items.length)
    .map((s) => `<div class="readiness-section" data-readiness-section="${esc(s.key)}"><h3>${esc(s.label)}</h3><ul>${s.items
      .map((i) => `<li data-readiness-level="${i.level}"${i.id ? ` data-readiness-id="${esc(i.id)}"` : ""}><span class="readiness-tag readiness-tag--${i.level}">${i.level === "blocking" ? "Must resolve" : i.level === "confirm" ? "Confirm at approval" : "Info"}</span> ${esc(i.text)}</li>`)
      .join("")}</ul></div>`)
    .join("");
  return `<div class="card readiness" data-readiness-stage="${r.stage}">
    <h2>Readiness: <span class="status" data-readiness-label>${esc(r.stageLabel)}</span></h2>
    <p data-readiness-summary>${esc(summary)}</p>${sec}
    <style>.readiness ul{margin:.25rem 0 .75rem;padding-left:1.1rem}.readiness h3{font-size:1rem;margin:.75rem 0 .25rem}.readiness-tag{display:inline-block;font-size:.75rem;font-weight:700;border-radius:4px;padding:0 .35rem;margin-right:.25rem}.readiness-tag--blocking{background:#fde7e4;color:#8a1c12}.readiness-tag--confirm{background:#fff3d6;color:#6b4a00}.readiness-tag--info{background:#e8eef5;color:#1f3f60}</style>
  </div>`;
}

// The approval form's confirmation ticks (both staff views).
export function confirmationInputsHtml(r) {
  if (!r.confirmations.length) return "";
  return `<fieldset class="readiness-confirm" data-readiness-confirm><legend>Confirm before approval</legend>${r.confirmations
    .map((c) => `<label style="display:block;margin:.25rem 0"><input type="checkbox" name="confirm" value="${esc(c.id)}" required data-readiness-ack="${esc(c.id)}"> ${esc(c.text)}</label>`)
    .join("")}</fieldset>`;
}
