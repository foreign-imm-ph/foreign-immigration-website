-- Dec 2026 owner acceptance corrections.
--
-- 1. Mandatory passport upload: a supporting document can now be marked as
--    the applicant's passport biographical page. Only an upload made through
--    the dedicated passport control is marked; a generic supporting-document
--    upload never satisfies the requirement. NULL = any other supporting
--    document (every existing row).
ALTER TABLE documents ADD COLUMN document_type TEXT NULL; -- 'passport_bio' | NULL

-- 2. Certification, consent and electronic signatures. One row per
--    signing act; a superseded or withdrawn signature is kept (revoked_at
--    set) as the audit trail, never deleted. `answers_sha256` binds the
--    signature to the exact customer answers it was given against (a later
--    customer edit withdraws it and asks for a new one). The drawn signature
--    is a small PNG kept with the record (private; staff-only outside the
--    signer's own session). ip_sha256 / user_agent: audit context without
--    storing the raw IP address.
CREATE TABLE bi_form_signatures (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES bi_form_submissions(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  role TEXT NOT NULL,                 -- 'applicant' | 'petitioner'
  method TEXT NOT NULL,               -- 'electronic' | 'in_person'
  signer_name TEXT NOT NULL,          -- printed name confirmed by the signer
  image_png_base64 TEXT NULL,         -- drawn signature (electronic only)
  consent_given INTEGER NOT NULL DEFAULT 0,
  consent_version TEXT NOT NULL,
  declaration TEXT NULL,              -- e.g. the petitioner's own identity declaration
  answers_sha256 TEXT NOT NULL,
  ip_sha256 TEXT NULL,
  user_agent TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT NULL,
  revoked_reason TEXT NULL
);

CREATE INDEX idx_bi_form_signatures_submission ON bi_form_signatures(submission_id);
