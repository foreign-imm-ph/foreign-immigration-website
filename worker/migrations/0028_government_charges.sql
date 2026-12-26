-- Per-service government-charge presentation (Dec 2026). 'included': the
-- price includes applicable government fees (all-inclusive pricing, the
-- default and the current wording). 'assessed_separately': government
-- fees vary and are assessed by the Bureau of Immigration; the customer is
-- told so before buying and pays them later through a separate, itemised
-- payment request that FIS sends (never charged without notice).
ALTER TABLE checkout_services ADD COLUMN government_charges TEXT NOT NULL DEFAULT 'included';
