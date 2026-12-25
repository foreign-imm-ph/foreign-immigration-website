// Secure petitioner signing (round 4, owner decision G).
//
// Only for forms whose official document has a separate petitioner
// signature (signatureBlock.electronic.signatories includes "petitioner").
// FIS staff create a link for one application; it is:
//   - random (256-bit), stored only as a SHA-256 hash;
//   - single-use (consumed when the petitioner signs);
//   - expiring (7 days) and revocable (a new link cancels the old one);
//   - audited (created, opened, signed, cancelled).
// The page shows the petitioner the application it concerns and the
// declarations, then the same certification component the applicant uses:
// consent, the petitioner's own identity declaration, their printed name
// and their own drawn signature. An outstanding petitioner signature never
// stops the applicant submitting or paying.
import { newToken, sha256Hex, newId } from "./crypto.js";
import { logAudit } from "./db.js";
import { HttpError } from "./storage.js";
import { signatureConfig } from "../../../bi-forms-library/engine/lib/signature-config.js";

export const PETITIONER_LINK_DAYS = 7;
const OPEN_STATUSES = ["submitted", "under_review", "approved", "revision_requested"];

export function formHasPetitioner(coordinateMap) {
  const el = signatureConfig(coordinateMap);
  return !!(el && el.signatories.some((s) => s.role === "petitioner"));
}

function sqlNow(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString().replace("T", " ").slice(0, 19);
}

export async function revokePetitionerLinks(env, staff, submissionId) {
  const r = await env.DB.prepare("UPDATE bi_form_petitioner_links SET revoked_at = datetime('now') WHERE submission_id = ? AND revoked_at IS NULL AND used_at IS NULL").bind(submissionId).run();
  if (staff) await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "revoked_petitioner_signing_link", targetTable: "bi_form_submissions", targetId: submissionId });
  return r;
}

export async function createPetitionerLink(env, staff, submission, coordinateMap, origin) {
  if (!formHasPetitioner(coordinateMap)) throw new HttpError(400, "This form has no separate petitioner signature.");
  if (!OPEN_STATUSES.includes(submission.status)) throw new HttpError(409, `A petitioner link cannot be created in status "${submission.status}".`);
  await revokePetitionerLinks(env, null, submission.id);
  const token = newToken();
  const id = newId();
  const expiresAt = sqlNow(PETITIONER_LINK_DAYS);
  await env.DB.prepare("INSERT INTO bi_form_petitioner_links (id, submission_id, token_hash, created_by_staff_email, expires_at) VALUES (?, ?, ?, ?, ?)").bind(id, submission.id, await sha256Hex(token), staff.email, expiresAt).run();
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "created_petitioner_signing_link", targetTable: "bi_form_submissions", targetId: submission.id, metadata: JSON.stringify({ linkId: id, expiresAt }) });
  return { url: `${origin}/sign/petitioner/${token}`, expiresAt, id };
}

// The link a token names, if it may still be used: { link, submission }.
export async function resolvePetitionerToken(env, token) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(String(token || ""))) return null;
  const link = await env.DB.prepare("SELECT * FROM bi_form_petitioner_links WHERE token_hash = ?").bind(await sha256Hex(token)).first();
  if (!link || link.revoked_at || link.used_at || link.expires_at <= sqlNow()) return null;
  const submission = await env.DB.prepare("SELECT * FROM bi_form_submissions WHERE id = ?").bind(link.submission_id).first();
  if (!submission || !OPEN_STATUSES.includes(submission.status)) return null;
  return { link, submission };
}

export async function markViewed(env, link) {
  await env.DB.prepare("UPDATE bi_form_petitioner_links SET last_viewed_at = datetime('now') WHERE id = ?").bind(link.id).run();
  await logAudit(env.DB, { actorType: "petitioner_link", actorIdOrEmail: link.id, action: "opened_petitioner_signing_link", targetTable: "bi_form_submissions", targetId: link.submission_id });
}

export async function consumeLink(env, link, signatureId) {
  await env.DB.prepare("UPDATE bi_form_petitioner_links SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL").bind(link.id).run();
  await logAudit(env.DB, { actorType: "petitioner_link", actorIdOrEmail: link.id, action: "petitioner_signed_via_link", targetTable: "bi_form_submissions", targetId: link.submission_id, metadata: JSON.stringify({ signatureId }) });
}
