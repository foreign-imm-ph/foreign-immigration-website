-- Round 4 (Dec 2026): accreditation / representative settings, per-
-- application representative snapshots, filing-readiness tasks, secure
-- petitioner signing links, signature provenance.

-- Accreditation settings: every save is a new row (history kept); the
-- latest row is current. Nothing is seeded -- the owner enters and verifies
-- the real details in the Staff Portal.
CREATE TABLE fis_accreditation_settings (
  id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,       -- businessName, accreditationNumber, validFrom, validUntil, officeAddress, contactNumbers, email, notes
  saved_by_staff_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE fis_representatives (
  id TEXT PRIMARY KEY,
  last_name TEXT NOT NULL,
  first_name TEXT NOT NULL,
  middle_name TEXT NULL,
  position TEXT NULL,
  bi_id_number TEXT NULL,            -- an individual BI representative ID, where one exists
  contact_number TEXT NULL,
  email TEXT NULL,
  office_address TEXT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by_staff_email TEXT NULL
);

-- The representative (and accreditation) as they were when assigned to an
-- application: later settings changes never alter it.
CREATE TABLE bi_form_representative_assignments (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES bi_form_submissions(id),
  representative_id TEXT NOT NULL REFERENCES fis_representatives(id),
  snapshot_json TEXT NOT NULL,
  assigned_by_staff_email TEXT NOT NULL,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  superseded_at TEXT NULL
);
CREATE INDEX idx_bi_form_rep_assign_submission ON bi_form_representative_assignments(submission_id, assigned_at);

-- Work that must actually be DONE before an application is ready for BI
-- filing (approval only prepares documents): a signature obtained, a
-- formal execution completed, a supplementary form prepared...
CREATE TABLE bi_form_filing_tasks (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES bi_form_submissions(id),
  task_key TEXT NOT NULL,
  status TEXT NOT NULL,              -- 'done' | 'not_applicable'
  note TEXT NULL,
  completed_by_staff_email TEXT NOT NULL,
  completed_at TEXT NOT NULL DEFAULT (datetime('now')),
  withdrawn_at TEXT NULL
);
CREATE INDEX idx_bi_form_filing_tasks_submission ON bi_form_filing_tasks(submission_id, task_key);

-- Single-use, expiring links for a petitioner to sign in their own session.
CREATE TABLE bi_form_petitioner_links (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES bi_form_submissions(id),
  token_hash TEXT NOT NULL UNIQUE,
  created_by_staff_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  used_at TEXT NULL,
  revoked_at TEXT NULL,
  last_viewed_at TEXT NULL
);
CREATE INDEX idx_bi_form_petitioner_links_submission ON bi_form_petitioner_links(submission_id);

-- Signature provenance: exactly what was signed, and how.
ALTER TABLE bi_form_signatures ADD COLUMN signed_answers_json TEXT NULL;
ALTER TABLE bi_form_signatures ADD COLUMN signed_via TEXT NULL; -- 'customer_session' | 'petitioner_link'
