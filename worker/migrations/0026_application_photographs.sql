-- Application photographs (Dec 2026): a photograph is a kind of document
-- request (same upload, review and Client Portal workflow), plus the
-- staff-prepared print version kept separately from the customer's
-- original. Additive only.

ALTER TABLE document_requests ADD COLUMN kind TEXT NULL;               -- 'photo' | NULL (ordinary document)
ALTER TABLE document_requests ADD COLUMN photo_spec TEXT NULL;         -- e.g. '2x2' (engine/lib/photo-specs.js)
ALTER TABLE document_requests ADD COLUMN customer_choice TEXT NULL;    -- 'later' when the customer chose to provide it later
ALTER TABLE document_requests ADD COLUMN replacement_reason TEXT NULL; -- fixed reason code shown to the customer in their language

ALTER TABLE checkout_service_requirements ADD COLUMN kind TEXT NULL;   -- 'photo' | NULL
ALTER TABLE checkout_service_requirements ADD COLUMN photo_spec TEXT NULL;

-- A prepared (cropped / resized / conservatively adjusted) version of one
-- uploaded original. The original documents row and R2 object are never
-- modified. A newer preparation supersedes the previous one.
CREATE TABLE photo_preparations (
  id TEXT PRIMARY KEY,
  document_request_id TEXT NOT NULL REFERENCES document_requests(id),
  source_document_id TEXT NOT NULL REFERENCES documents(id),
  spec TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  width_px INTEGER NOT NULL,
  height_px INTEGER NOT NULL,
  effective_dpi INTEGER NOT NULL,          -- width_px / print width in inches
  meets_print_resolution INTEGER NOT NULL, -- 1 only at >= the spec's print DPI; never upscaled
  crop_json TEXT NOT NULL,                 -- source-pixel crop rectangle
  adjustments_json TEXT NOT NULL,          -- {brightness, contrast, saturate} percent
  checks_json TEXT NULL,                   -- suitability checklist confirmed by staff
  prepared_by_staff_email TEXT NOT NULL,
  prepared_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_by_staff_email TEXT NULL,
  approved_at TEXT NULL,
  superseded_at TEXT NULL
);
CREATE INDEX idx_photo_preparations_request ON photo_preparations(document_request_id, prepared_at);
