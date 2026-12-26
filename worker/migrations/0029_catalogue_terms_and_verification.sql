-- Catalogue terms, translation provenance and approval control (Dec 2026).
-- Additive only.

-- Per language: how the text was produced and whether a native speaker has
-- verified it. Publication (translation_status = 'ready') and linguistic
-- verification are separate facts: owner-approved AI translations are
-- published but stay 'unverified' until a native speaker checks them.
ALTER TABLE checkout_service_i18n ADD COLUMN translation_source TEXT NULL;            -- 'original' | 'owner_approved_ai' | 'professional' | 'machine_unreviewed'
ALTER TABLE checkout_service_i18n ADD COLUMN linguistic_verification TEXT NOT NULL DEFAULT 'unverified'; -- 'unverified' | 'native_speaker_verified'
ALTER TABLE checkout_service_i18n ADD COLUMN linguistic_verified_by TEXT NULL;
ALTER TABLE checkout_service_i18n ADD COLUMN linguistic_verified_at TEXT NULL;
-- Customer-facing price label and processing-time wording, per language.
ALTER TABLE checkout_service_i18n ADD COLUMN price_label TEXT NULL;
ALTER TABLE checkout_service_i18n ADD COLUMN processing_note TEXT NULL;               -- what the business-day range covers for this service
ALTER TABLE checkout_service_i18n ADD COLUMN express_note TEXT NULL;                  -- what Express actually accelerates
ALTER TABLE checkout_service_i18n ADD COLUMN regular_note TEXT NULL;

-- What the processing commitment measures (standard phrase shown to customers):
-- 'fis_preparation' | 'fis_preparation_and_filing' | 'appointment_arrangement'
-- | 'complete_fulfilment' | 'government_dependent'
ALTER TABLE checkout_services ADD COLUMN processing_basis TEXT NULL;

-- A direct change to an approved offering's commercial terms clears the
-- approval (sale stops until an administrator re-approves). The record of
-- what changed is kept here and in the audit log.
ALTER TABLE checkout_services ADD COLUMN approval_invalidated_at TEXT NULL;
ALTER TABLE checkout_services ADD COLUMN approval_invalidated_by TEXT NULL;
ALTER TABLE checkout_services ADD COLUMN approval_invalidated_reason TEXT NULL;
