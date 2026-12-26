-- Self-service catalogue management (Dec 2026). Additive only.

-- Service scope, per language: what is and is not included (one item per line).
ALTER TABLE checkout_service_i18n ADD COLUMN inclusions_text TEXT NULL;
ALTER TABLE checkout_service_i18n ADD COLUMN exclusions_text TEXT NULL;

-- Public marketing images (service-page photographs). Stored in the
-- CLIENT_FILES bucket under the marketing-media/ prefix only; served
-- publicly by media id, never by key. Customer documents, passports and
-- application photographs are never in this table.
CREATE TABLE marketing_media (
  id TEXT PRIMARY KEY,
  title TEXT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  variants_json TEXT NOT NULL,            -- [{"w":1600,"h":900,"key":"marketing-media/<id>/1600.jpg","bytes":123456}]
  alt_json TEXT NOT NULL DEFAULT '{}',    -- per language
  caption_json TEXT NOT NULL DEFAULT '{}',
  derived_from TEXT NULL,                 -- a crop of another media item
  uploaded_by_staff_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT NULL
);

-- Service-page layout: a draft (private) and the published version.
CREATE TABLE service_pages (
  service_id TEXT PRIMARY KEY REFERENCES checkout_services(id),
  draft_json TEXT NULL,
  draft_updated_by TEXT NULL,
  draft_updated_at TEXT NULL,
  published_json TEXT NULL,
  published_by TEXT NULL,
  published_at TEXT NULL
);

CREATE TABLE service_page_revisions (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES checkout_services(id),
  action TEXT NOT NULL,                   -- saved | published | unpublished | reverted
  layout_json TEXT NOT NULL,
  staff_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_service_page_revisions ON service_page_revisions(service_id, created_at);

-- Short-lived, read-only preview links for unpublished drafts.
CREATE TABLE service_page_previews (
  token_hash TEXT PRIMARY KEY,
  service_id TEXT NOT NULL,
  created_by_staff_email TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
