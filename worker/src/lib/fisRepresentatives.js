// Accreditation and representative settings (Staff Portal) and their use on
// applications.
//
// - Accreditation settings are saved as a new row each time (history kept);
//   the latest row is current. Nothing is seeded: the owner enters and
//   verifies the real business name, BI accreditation number, validity,
//   office address and contact details.
// - Representatives are a roster staff maintain.
// - Assigning a representative to an application stores a SNAPSHOT of the
//   representative and the accreditation as they were at that moment, and
//   fills the form's representative fields from it. Later settings changes
//   never alter an application already assigned (historical integrity);
//   staff re-assign to pick up new details.
import { newId } from "./crypto.js";
import { logAudit } from "./db.js";
import { HttpError } from "./storage.js";

// The full accredited business name BI requires (owner decision C) --
// used when no setting has been saved yet; never abbreviated.
export const DEFAULT_BUSINESS_NAME = "FOREIGN IMMIGRATION SERVICES";

const ACCREDITATION_KEYS = ["businessName", "accreditationNumber", "validFrom", "validUntil", "officeAddress", "contactNumbers", "email", "notes"];
const REP_KEYS = ["lastName", "firstName", "middleName", "position", "biIdNumber", "contactNumber", "email", "officeAddress"];

// Staff-owned form fields filled from an assignment snapshot, by field key
// (the same keys are used on every form that prints them).
export const REPRESENTATIVE_FIELD_SOURCES = {
  biAccreditationNumber: "accreditationNumber",
  representativeAccreditationNo: "accreditationNumber",
  nameOfAuthorizedRep: "representativeName",
};
const METHOD_KEY = "methodOfApplication";

const clean = (v, max = 300) => String(v === undefined || v === null ? "" : v).trim().replace(/\s+/g, " ").slice(0, max);
const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");

export async function currentAccreditation(db) {
  const row = await db.prepare("SELECT * FROM fis_accreditation_settings ORDER BY created_at DESC, rowid DESC LIMIT 1").first();
  if (!row) return { settings: { businessName: DEFAULT_BUSINESS_NAME }, saved: false };
  return { settings: { businessName: DEFAULT_BUSINESS_NAME, ...JSON.parse(row.settings_json) }, saved: true, savedAt: row.created_at, savedBy: row.saved_by_staff_email, id: row.id };
}

export async function accreditationHistory(db, limit = 10) {
  const { results } = await db.prepare("SELECT * FROM fis_accreditation_settings ORDER BY created_at DESC, rowid DESC LIMIT ?").bind(limit).all();
  return (results || []).map((r) => ({ id: r.id, savedAt: r.created_at, savedBy: r.saved_by_staff_email, settings: JSON.parse(r.settings_json) }));
}

export async function saveAccreditation(db, staff, form) {
  const s = {};
  for (const k of ACCREDITATION_KEYS) s[k] = k === "validFrom" || k === "validUntil" ? isoDate(form.get(k)) : clean(form.get(k), k === "notes" || k === "officeAddress" ? 500 : 200);
  s.businessName = s.businessName.toUpperCase() || DEFAULT_BUSINESS_NAME;
  if (s.validFrom && s.validUntil && s.validUntil < s.validFrom) throw new HttpError(400, "“Valid until” must be on or after “Valid from”.");
  const id = newId();
  await db.prepare("INSERT INTO fis_accreditation_settings (id, settings_json, saved_by_staff_email) VALUES (?, ?, ?)").bind(id, JSON.stringify(s), staff.email).run();
  await logAudit(db, { actorType: "staff", actorIdOrEmail: staff.email, action: "saved_accreditation_settings", targetTable: "fis_accreditation_settings", targetId: id });
  return id;
}

function repFromRow(r) {
  return { id: r.id, lastName: r.last_name, firstName: r.first_name, middleName: r.middle_name || "", position: r.position || "", biIdNumber: r.bi_id_number || "", contactNumber: r.contact_number || "", email: r.email || "", officeAddress: r.office_address || "", active: !!r.active, updatedAt: r.updated_at };
}

export async function listRepresentatives(db, { activeOnly = false } = {}) {
  const { results } = await db.prepare(`SELECT * FROM fis_representatives ${activeOnly ? "WHERE active = 1" : ""} ORDER BY active DESC, last_name, first_name`).all();
  return (results || []).map(repFromRow);
}

export async function getRepresentative(db, id) {
  const r = await db.prepare("SELECT * FROM fis_representatives WHERE id = ?").bind(id).first();
  return r ? repFromRow(r) : null;
}

export async function saveRepresentative(db, staff, form, id) {
  const v = {};
  for (const k of REP_KEYS) v[k] = clean(form.get(k), k === "officeAddress" ? 500 : 150);
  if (!v.lastName || !v.firstName) throw new HttpError(400, "Enter the representative's last name and first name.");
  const active = form.get("active") === "0" ? 0 : 1;
  if (id) {
    const existing = await getRepresentative(db, id);
    if (!existing) throw new HttpError(404, "Representative not found.");
    await db.prepare(
      `UPDATE fis_representatives SET last_name = ?, first_name = ?, middle_name = ?, position = ?, bi_id_number = ?, contact_number = ?, email = ?, office_address = ?, active = ?, updated_at = datetime('now'), updated_by_staff_email = ? WHERE id = ?`
    ).bind(v.lastName.toUpperCase(), v.firstName.toUpperCase(), v.middleName.toUpperCase() || null, v.position || null, v.biIdNumber || null, v.contactNumber || null, v.email || null, v.officeAddress || null, active, staff.email, id).run();
  } else {
    id = newId();
    await db.prepare(
      `INSERT INTO fis_representatives (id, last_name, first_name, middle_name, position, bi_id_number, contact_number, email, office_address, active, updated_by_staff_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, v.lastName.toUpperCase(), v.firstName.toUpperCase(), v.middleName.toUpperCase() || null, v.position || null, v.biIdNumber || null, v.contactNumber || null, v.email || null, v.officeAddress || null, active, staff.email).run();
  }
  await logAudit(db, { actorType: "staff", actorIdOrEmail: staff.email, action: "saved_representative", targetTable: "fis_representatives", targetId: id });
  return id;
}

// "LAST, FIRST MIDDLE" -- the order the BI forms print.
export function representativeName(rep) {
  return [rep.lastName, [rep.firstName, rep.middleName].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

export async function currentAssignment(db, submissionId) {
  const r = await db.prepare("SELECT * FROM bi_form_representative_assignments WHERE submission_id = ? AND superseded_at IS NULL ORDER BY assigned_at DESC, rowid DESC LIMIT 1").bind(submissionId).first();
  if (!r) return null;
  return { id: r.id, representativeId: r.representative_id, snapshot: JSON.parse(r.snapshot_json), assignedBy: r.assigned_by_staff_email, assignedAt: r.assigned_at };
}

// Which of this form's staff-owned fields the representative settings fill.
export function representativeFieldsOf(staffFields) {
  return staffFields.filter((f) => REPRESENTATIVE_FIELD_SOURCES[f.key] || (f.key === METHOD_KEY && f.coll === "checkboxGroup"));
}

export function valuesFromSnapshot(staffFields, snapshot) {
  const out = {};
  for (const f of representativeFieldsOf(staffFields)) {
    if (f.key === METHOD_KEY) {
      const opt = f.options.find((o) => /represent/i.test(o));
      if (opt) out[f.key] = opt;
      continue;
    }
    const src = REPRESENTATIVE_FIELD_SOURCES[f.key];
    const v = src === "accreditationNumber" ? snapshot.accreditation.accreditationNumber : representativeName(snapshot.representative);
    if (v) out[f.key] = String(v).toUpperCase();
  }
  return out;
}

/**
 * Assigns a representative to a submission: snapshot + fills the form's
 * representative fields in the staff answers (audited).
 */
export async function assignRepresentative(env, staff, submission, staffFields, representativeId) {
  const rep = await getRepresentative(env.DB, representativeId);
  if (!rep || !rep.active) throw new HttpError(400, "Choose an active representative.");
  const acc = await currentAccreditation(env.DB);
  const snapshot = { representative: rep, accreditation: acc.settings, accreditationSavedAt: acc.savedAt || null, takenAt: new Date().toISOString() };
  await env.DB.prepare("UPDATE bi_form_representative_assignments SET superseded_at = datetime('now') WHERE submission_id = ? AND superseded_at IS NULL").bind(submission.id).run();
  const id = newId();
  await env.DB.prepare("INSERT INTO bi_form_representative_assignments (id, submission_id, representative_id, snapshot_json, assigned_by_staff_email) VALUES (?, ?, ?, ?, ?)").bind(id, submission.id, rep.id, JSON.stringify(snapshot), staff.email).run();
  const values = valuesFromSnapshot(staffFields, snapshot);
  if (Object.keys(values).length) {
    const existing = submission.staff_answers_json ? JSON.parse(submission.staff_answers_json) : {};
    await env.DB.prepare("UPDATE bi_form_submissions SET staff_answers_json = ?, updated_at = datetime('now') WHERE id = ?").bind(JSON.stringify({ ...existing, ...values }), submission.id).run();
  }
  await logAudit(env.DB, { actorType: "staff", actorIdOrEmail: staff.email, action: "assigned_bi_form_representative", targetTable: "bi_form_submissions", targetId: submission.id, metadata: JSON.stringify({ representativeId: rep.id, assignmentId: id, fields: Object.keys(values) }) });
  return { id, snapshot, values };
}

// The business name printed on the agent/representative consent line: the
// assignment snapshot's, else the current setting, else the default.
export async function businessNameFor(db, submissionId) {
  const a = await currentAssignment(db, submissionId);
  if (a && a.snapshot.accreditation && a.snapshot.accreditation.businessName) return a.snapshot.accreditation.businessName;
  return (await currentAccreditation(db)).settings.businessName || DEFAULT_BUSINESS_NAME;
}

// Accreditation validity on a given date (YYYY-MM-DD): null when fine.
export function accreditationProblem(acc, today) {
  if (!acc || !acc.accreditationNumber) return "No BI accreditation number is configured (Staff Portal → Accreditation & Representatives).";
  if (acc.validUntil && acc.validUntil < today) return `The BI accreditation (valid until ${acc.validUntil}) has expired — update the settings and re-assign the representative.`;
  if (acc.validFrom && acc.validFrom > today) return `The BI accreditation is not valid until ${acc.validFrom}.`;
  return null;
}
