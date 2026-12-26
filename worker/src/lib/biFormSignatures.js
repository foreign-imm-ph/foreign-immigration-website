// Certification, consent and electronic signatures for BI-form submissions
// (see bi-forms-library/engine/lib/signatures.js for the form configuration
// and drawing). Server-side rules:
//   - only roles the form declares (applicant / petitioner where printed);
//   - affirmative consent is required for every signing act;
//   - a petitioner signs only with their own identity declaration (one
//     signatory may never sign as another);
//   - each signature is bound to a hash (and a copy) of the customer's
//     answers at the moment of signing. A change the CUSTOMER makes before
//     submitting withdraws it (they sign again in the same session). A
//     change FIS staff make afterwards never asks the customer to sign
//     again: the signature and what it covered are kept, the amendment is
//     shown to staff, and staff decide whether formal re-execution is
//     needed (round 4, owner decision B);
//   - superseded / withdrawn signatures are kept (revoked) as the audit
//     trail; nothing is deleted.
import { sha256Hex, newId } from "./crypto.js";
import { HttpError } from "./storage.js";
import { customerOwnedAnswers } from "../../../bi-forms-library/engine/lib/completeness.js";
import { signatureConfig, printedNameFor, CONSENT_VERSION } from "../../../bi-forms-library/engine/lib/signature-config.js";

const MAX_SIGNATURE_PNG_BYTES = 120 * 1024;

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value === undefined ? null : value);
}

// What a signature attests to: the customer's own answers (ownership-
// filtered), excluding server-managed history.
export async function answersHash(questionnaire, answers) {
  const owned = customerOwnedAnswers(questionnaire, answers || {});
  delete owned.__originalSubmission;
  return sha256Hex(canonical(owned));
}

export async function listActiveSignatures(db, submissionId) {
  const { results } = await db
    .prepare("SELECT * FROM bi_form_signatures WHERE submission_id = ? AND revoked_at IS NULL ORDER BY created_at ASC")
    .bind(submissionId)
    .all();
  return results || [];
}

export function publicSignature(row, { includeImage }) {
  return {
    role: row.role,
    method: row.method,
    signerName: row.signer_name,
    consentGiven: !!row.consent_given,
    consentVersion: row.consent_version,
    signedAt: row.created_at,
    imagePngBase64: includeImage ? row.image_png_base64 : undefined,
  };
}

// For document generation: { role, method, signerName, imagePngBase64, createdAt }
export function signaturesForDocument(rows) {
  return rows.map((r) => ({ role: r.role, method: r.method, signerName: r.signer_name, imagePngBase64: r.image_png_base64, createdAt: r.created_at }));
}

export async function revokeSignatures(db, submissionId, reason, role) {
  const sql = role
    ? "UPDATE bi_form_signatures SET revoked_at = datetime('now'), revoked_reason = ? WHERE submission_id = ? AND role = ? AND revoked_at IS NULL"
    : "UPDATE bi_form_signatures SET revoked_at = datetime('now'), revoked_reason = ? WHERE submission_id = ? AND revoked_at IS NULL";
  const stmt = role ? db.prepare(sql).bind(reason, submissionId, role) : db.prepare(sql).bind(reason, submissionId);
  await stmt.run();
}

// Called after every customer answer save: a signature given against
// different answers no longer applies.
export async function revokeIfAnswersChanged(db, questionnaire, submissionId, answers) {
  const active = await listActiveSignatures(db, submissionId);
  if (!active.length) return 0;
  const hash = await answersHash(questionnaire, answers);
  let n = 0;
  for (const row of active) {
    if (row.answers_sha256 !== hash) {
      await db.prepare("UPDATE bi_form_signatures SET revoked_at = datetime('now'), revoked_reason = 'answers_changed' WHERE id = ?").bind(row.id).run();
      n++;
    }
  }
  return n;
}

function decodePngDataUrl(value) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ""));
  if (!m) throw new HttpError(400, "The signature must be a drawn PNG image.");
  const b64 = m[1];
  const bin = atob(b64);
  if (bin.length > MAX_SIGNATURE_PNG_BYTES) throw new HttpError(413, "The signature image is too large.");
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) if (bin.charCodeAt(i) !== sig[i]) throw new HttpError(400, "The signature must be a PNG image.");
  if (bin.length < 200) throw new HttpError(400, "The signature is empty -- please draw your signature.");
  return b64;
}

const normName = (v) => String(v || "").normalize("NFC").replace(/\s+/g, " ").trim().toUpperCase();

export async function createSignature(env, request, { submission, client, coordinateMap, questionnaire, body, via = "customer_session" }) {
  const el = signatureConfig(coordinateMap);
  if (!el) throw new HttpError(404, "This form does not take electronic signatures.");
  const role = String(body.role || "");
  const signatory = el.signatories.find((s) => s.role === role);
  if (!signatory) throw new HttpError(400, "Unknown signatory for this form.");
  if (body.consent !== true) throw new HttpError(400, "Please confirm the certification and consent before signing.");
  const method = body.method === "in_person" ? "in_person" : "electronic";
  const signerName = String(body.signerName || "").trim().replace(/\s+/g, " ");
  if (!signerName || signerName.length > 120) throw new HttpError(400, "Please enter the signer's full name (up to 120 characters).");
  // identity binding: where the form itself names this signatory, the
  // signature is given in that name (the documents print the name from the
  // answers); a different name is a different person
  const answersForName = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const formName = printedNameFor(coordinateMap, role, answersForName);
  if (formName && normName(signerName) !== normName(formName)) {
    throw new HttpError(400, `The name must match the ${role === "petitioner" ? "petitioner's" : "applicant's"} name on the form (${formName}). If that name is wrong, correct it on the form first${role === "petitioner" ? " or contact FIS" : ""}.`);
  }
  let declaration = null;
  if (role === "petitioner") {
    // the petitioner declares their own identity; never signed "for" them
    if (body.declaration !== true) throw new HttpError(400, "The petitioner must confirm they are signing personally, for themselves.");
    declaration = `I am ${signerName}, the petitioner, and I am signing personally.`;
  }
  const image = method === "electronic" ? decodePngDataUrl(body.imagePng) : null;
  const answers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const hash = await answersHash(questionnaire, answers);
  // provenance: exactly what was signed (later FIS amendments are compared
  // against this, never silently presented as signed)
  const signed = customerOwnedAnswers(questionnaire, answers);
  delete signed.__originalSubmission;
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = (request.headers.get("User-Agent") || "").slice(0, 300);
  await revokeSignatures(env.DB, submission.id, "superseded", role);
  const id = newId();
  await env.DB.prepare(
    `INSERT INTO bi_form_signatures (id, submission_id, client_id, role, method, signer_name, image_png_base64, consent_given, consent_version, declaration, answers_sha256, ip_sha256, user_agent, signed_answers_json, signed_via)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, submission.id, client ? client.id : submission.client_id, role, method, signerName, image, CONSENT_VERSION, declaration, hash, ip ? await sha256Hex(ip) : null, ua || null, JSON.stringify(signed), via)
    .run();
  return id;
}

// Submission rule: affirmative consent and the applicant's signing choice
// (an electronic signature over these exact answers, or "I will sign in
// person at FIS") are required; a petitioner signature is optional here
// and becomes a staff task when absent.
export async function signatureSubmissionErrors(db, coordinateMap, questionnaire, submission) {
  const el = signatureConfig(coordinateMap);
  if (!el) return [];
  const active = await listActiveSignatures(db, submission.id);
  const answers = submission.customer_answers_json ? JSON.parse(submission.customer_answers_json) : {};
  const hash = await answersHash(questionnaire, answers);
  const applicant = active.find((r) => r.role === "applicant" && r.answers_sha256 === hash && r.consent_given);
  return applicant ? [] : ["certification: the applicant's consent and signature (or choice to sign in person) are required"];
}
