-- Launch operations (Dec 2026): QR Ph reconciliation, transactional email
-- log, service-specific supporting-document requirements and post-purchase
-- instructions. Additive only (no DROP, no rename, no data rewrite).

-- 1. QR Ph manual verification records what was actually received, so
--    staff can reconcile verified payments against the bank / e-wallet
--    statement. Filled at verification; reconciliation is a separate,
--    later staff confirmation.
ALTER TABLE payment_requests ADD COLUMN received_amount_php REAL NULL;
ALTER TABLE payment_requests ADD COLUMN payment_reference TEXT NULL;      -- QR Ph / InstaPay / bank transaction reference as shown on the statement
ALTER TABLE payment_requests ADD COLUMN received_on TEXT NULL;            -- YYYY-MM-DD, date on the statement
ALTER TABLE payment_requests ADD COLUMN received_via TEXT NULL;           -- e.g. bank / e-wallet name (free text)
ALTER TABLE payment_requests ADD COLUMN verification_note TEXT NULL;      -- required when the amount received differs
ALTER TABLE payment_requests ADD COLUMN reconciled_at TEXT NULL;
ALTER TABLE payment_requests ADD COLUMN reconciled_by_staff_email TEXT NULL;
CREATE INDEX idx_payment_requests_reference ON payment_requests(payment_reference);
CREATE INDEX idx_payment_requests_paid_at ON payment_requests(paid_at);

-- 2. Every transactional email attempt, so a failure is visible to staff
--    (and retryable) instead of only appearing in the Worker log. The
--    rendered message is kept so a retry sends exactly what failed;
--    purge_after bounds how long it is kept.
CREATE TABLE email_log (
  id TEXT PRIMARY KEY,
  template TEXT NOT NULL,                 -- e.g. 'magic_link', 'payment_confirmation'
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,                   -- 'sent' | 'failed' | 'not_configured'
  error TEXT NULL,                        -- provider status code / short reason, never the body
  provider_message_id TEXT NULL,
  payload_json TEXT NULL,                 -- {subject,text,html} for a retry; cleared on purge
  retry_of TEXT NULL REFERENCES email_log(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  purge_after TEXT NOT NULL DEFAULT (datetime('now', '+30 days'))
);
CREATE INDEX idx_email_log_status ON email_log(status, created_at);
CREATE INDEX idx_email_log_created ON email_log(created_at);

-- 3. Supporting documents a service needs (owner-approved catalogue
--    content, per language). When an order's application is created they
--    become document requests the customer sees in the Client Portal --
--    outstanding requirements never block purchase or payment.
CREATE TABLE checkout_service_requirements (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES checkout_services(id),
  label_en TEXT NOT NULL,
  labels_json TEXT NOT NULL DEFAULT '{}', -- { "zh-CN": "...", "ko": "...", ... } (approved translations)
  display_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_by_staff_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_checkout_service_requirements_service ON checkout_service_requirements(service_id, display_order);
ALTER TABLE document_requests ADD COLUMN service_requirement_id TEXT NULL REFERENCES checkout_service_requirements(id);

-- What happens next, shown after purchase (confirmation page, receipt and
-- the confirmation email), per language like the rest of the listing.
ALTER TABLE checkout_service_i18n ADD COLUMN post_purchase_instructions TEXT NULL;
