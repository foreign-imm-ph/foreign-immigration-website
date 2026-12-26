-- Catalogue bulk import (Dec 2026): one row per uploaded catalogue file.
-- The validated file is kept for the preview -> apply step; snapshot_json
-- holds the state of every service the import changed, so the import can
-- be rolled back. Additive only.
CREATE TABLE catalogue_imports (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  payload_json TEXT NOT NULL,              -- the uploaded catalogue (validated)
  summary_json TEXT NULL,                  -- per-service actions, errors, warnings
  status TEXT NOT NULL DEFAULT 'previewed', -- previewed | applied | rolled_back | discarded
  snapshot_json TEXT NULL,                 -- before-state of changed services (set at apply)
  uploaded_by_staff_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  applied_by_staff_email TEXT NULL,
  applied_at TEXT NULL,
  rolled_back_by_staff_email TEXT NULL,
  rolled_back_at TEXT NULL,
  rollback_report_json TEXT NULL
);
CREATE INDEX idx_catalogue_imports_created ON catalogue_imports(created_at);
