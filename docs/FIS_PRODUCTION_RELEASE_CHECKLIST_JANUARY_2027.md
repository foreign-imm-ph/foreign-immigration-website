# FIS — production release checklist (target 1 January 2027)

Status: **prepared, not executed.** Every step that touches production
requires the owner's explicit authorisation (merge to `main`, production
migrations, R2 uploads, Worker deploy, offering activation). Read-only
checks below were run on 26 Dec 2026.

## A. Verified production baseline (read-only, 26 Dec 2026)

| Item | Production now |
|---|---|
| D1 `fis-backend` migrations | `d1_migrations` records **0001–0022**; schema check confirms it: production lacks exactly the 112 columns that 0023–0027 add, nothing extra |
| Data | 4 clients, 7 enquiries, 3 orders, 3 payment requests, 3 BI-form submissions, 1 staff account |
| Catalogue | 20 services, **none active**; `svc-bi-clearance` and `svc-travel-records` paused with owner-set prices; 18 drafts without prices |
| QR Ph payment settings | **never configured** (no settings history) |
| Worker `fis-backend` | last deployed 2026-10-19, version `dbe186df-7ed4-46b9-a42b-93692d844397` (the fifth release) |
| Secrets | `RESEND_API_KEY` present |
| R2 `fis-bi-forms-library` | 21 originals; the 14 automated forms' originals are **byte-identical** to the verified copies; **no `backgrounds/` or `staff-backgrounds/`** (28 objects to upload) |
| Site | GitHub Pages from `main` (`deploy.yml`, `npm run build`, API `https://api.foreignimmigration.ph`); `main` = `8050afd`, fast-forwardable to the release commit |

Staging (for comparison): schema = 0001–0027 exactly (applied directly;
staging's `d1_migrations` is empty by design), Worker and Pages current,
42 private assets verified by SHA-256.

## B. Migrations to apply (all additive — no DROP/rename/data rewrite)

| # | Adds |
|---|---|
| 0023 | passport upload type, electronic signatures |
| 0024 | accreditation & representatives, filing tasks, petitioner links, signature provenance |
| 0025 | QR Ph reconciliation fields, email log, service requirements, post-purchase instructions |
| 0026 | application photographs |
| 0027 | catalogue imports |

Command (production records its migrations, so this applies 0023→0027 in
order): `npx wrangler d1 migrations apply fis-backend --remote` (from
`worker/`), after the backup in C.

## C. Release sequence

1. **Freeze**: no staff changes in production during the window.
2. **Backup** D1: `npx wrangler d1 time-travel info fis-backend` (record the
   bookmark) and `npx wrangler d1 export fis-backend --remote --output <private path>`
   — keep the export outside the repository (contains customer data).
3. **Migrations**: list pending (`npx wrangler d1 migrations list fis-backend --remote`
   → expect 0023–0027), apply, then re-run the schema comparison (expect zero
   missing columns).
4. **Private R2 assets**: upload the 14 `backgrounds/<form>.png` and 14
   `staff-backgrounds/<form>.png` to `fis-bi-forms-library` from the private
   manifest (`interactive-r2-manifest.json`, kept outside the repo); verify
   each object by SHA-256 against the manifest (procedure used for staging).
   Never commit or expose these files.
5. **Worker**: `npx wrangler deploy --dry-run` (check bindings `DB=fis-backend`,
   `CLIENT_FILES=fis-client-files`, `BI_FORMS_LIBRARY=fis-bi-forms-library`;
   `RATE_LIMIT_SCALE` must **not** appear), then `npx wrangler deploy`; record
   the new version ID.
6. **Site**: fast-forward `main` to the release commit (triggers the Pages
   build); confirm the deploy workflow succeeded.
7. **Configuration in the Staff Portal** (owner/admin):
   - Payment Settings: QR Ph image, account name, customer instructions;
   - Accreditation & Representatives: business name, accreditation number and
     validity, office details, representatives;
   - Email Log → *Send test email* (confirms Resend delivery from
     `portal@foreignimmigration.ph`);
   - Catalogue → Import the owner-approved catalogue → preview → apply →
     approve and activate the launch services one by one.
8. **Post-deployment verification** (below), then announce.

## D. Post-deployment verification

- `/staff/` (via Cloudflare Access) shows **Today**; the admin account has role `admin`.
- Email Log: test email **sent**; a magic-link sign-in to the Client Portal works.
- Live purchase: with an internal test account, buy one activated launch
  service through the real QR Ph code (the owner decides the test amount and
  how it is refunded), upload the proof, verify it with the statement
  reference, and find it on QR Ph Reconciliation and the Today dashboard.
- An automated form: customer preview renders (background present), staff
  approval generates the PDF (original present).
- An NTSP/CGAF-003 order shows the photograph request in the portal.
- Rate limits: normal customers unaffected (limits are per email with a high
  per-address ceiling).

## E. Rollback

| Layer | Action |
|---|---|
| Worker | `npx wrangler rollback dbe186df-7ed4-46b9-a42b-93692d844397` (previous version). The added columns/tables are unused by it — no schema rollback needed. |
| Site | revert `main` to `8050afd` (or redeploy that commit). |
| Catalogue | Staff Portal → Catalogue import → *Roll back this import*; or pause individual services. |
| D1 (last resort, data written after the bookmark is lost) | `npx wrangler d1 time-travel restore fis-backend --bookmark <bookmark from C.2>` |
| R2 assets | additive (new keys only); delete the uploaded keys if needed. |

## F. Go / no-go

Go only when: catalogue imported and the launch services approved and
active; QR Ph settings present; test email delivered; accreditation entered;
post-deployment verification passed. A missing photo, assistance request or
petitioner signature never blocks customers (by design).
