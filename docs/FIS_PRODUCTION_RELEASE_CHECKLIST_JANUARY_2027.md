# FIS — production release checklist (target 1 January 2027)

Status: **prepared, not executed.** Every step that touches production
requires the owner's explicit authorisation (merge to `main`, production
migrations, R2 uploads, Worker deploy, offering activation). Read-only
checks below were run on 26 Dec 2026. **The full sequence, including every
rollback, was rehearsed end to end on isolated rehearsal infrastructure on
26 Dec 2026 — see H.**

## A. Verified production baseline (read-only, 26 Dec 2026)

| Item | Production now |
|---|---|
| D1 `fis-backend` migrations | `d1_migrations` records **0001–0022**; schema check confirms it: production lacks exactly the columns that 0023–0030 add, nothing extra |
| Data | 4 clients, 7 enquiries, 3 orders, 3 payment requests, 3 BI-form submissions, 1 staff account |
| Catalogue | 20 services, **none active**; `svc-bi-clearance` and `svc-travel-records` paused with owner-set prices; 18 drafts without prices |
| QR Ph payment settings | **never configured** (no settings history) |
| Worker `fis-backend` | last deployed 2026-10-19, version `dbe186df-7ed4-46b9-a42b-93692d844397` (the fifth release) |
| Secrets | `RESEND_API_KEY` present |
| R2 `fis-bi-forms-library` | 21 originals; the 14 automated forms' originals are **byte-identical** to the verified copies; **no `backgrounds/` or `staff-backgrounds/`** (28 objects to upload) |
| Site | GitHub Pages from `main` (`deploy.yml`, `npm run build`, API `https://api.foreignimmigration.ph`); `main` = `8050afd`, fast-forwardable to the release commit |

Staging (for comparison): schema = 0001–0030 exactly (applied directly;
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
| 0028 | per-service government-charge presentation (default "included") |
| 0029 | catalogue terms: processing basis, per-language price label and Express/Regular notes, translation provenance and native-speaker verification, approval-invalidation record |
| 0030 | service scope (included / not included), public photo library, service-page drafts, publications, revisions and preview links |

Command (production records its migrations, so this applies 0023→0030 in
order): `npx wrangler d1 migrations apply fis-backend --remote` (from
`worker/`), after the backup in C.

## C. Release sequence

1. **Freeze**: no staff changes in production during the window.
2. **Backup** D1: `npx wrangler d1 time-travel info fis-backend` (record the
   bookmark) and `npx wrangler d1 export fis-backend --remote --output <private path>`
   — keep the export outside the repository (contains customer data).
3. **Migrations**: list pending (`npx wrangler d1 migrations list fis-backend --remote`
   → expect 0023–0030), apply, then re-run the schema comparison (expect zero
   missing columns). Rehearsed: 3 s, data preserved.
4. **Private R2 assets**: upload the 14 `backgrounds/<form>.png` and 14
   `staff-backgrounds/<form>.png` to `fis-bi-forms-library` from the private
   manifest (`interactive-r2-manifest.json`, kept outside the repo) with
   `node scripts/upload-bi-assets.mjs <manifest> fis-bi-forms-library` (from
   `worker/`): it uploads and reads each object back, verifying SHA-256
   (rehearsed: 28/28 in about 2 minutes). Never commit or expose these files.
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
   - Optional at launch: Photo library → upload marketing photographs; build
     and publish service pages (every active service already has a standard
     page and card without this).
   - Before the window: dry-run the final catalogue file
     (`node scripts/catalogue-dry-run.mjs <file> --baseline <read-only snapshot>`,
     see I) — zero errors required.
   - Catalogue → Import the owner-approved catalogue → preview → apply →
     approve and activate the launch services one by one (rehearsed at 48
     services: preview 6 s, atomic apply 11 s on real D1). For each service
     with separately assessed government fees, check *Government charges* on
     its catalogue page (or `governmentCharges` in the file).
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
| Worker | `npx wrangler rollback dbe186df-7ed4-46b9-a42b-93692d844397` (previous version). The added columns/tables are unused by it — no schema rollback needed (rehearsed: the old code served correctly on the new schema; allow ~10 s to take effect). **Before rolling the Worker back, pause enquiry-only offerings** — the old code does not know that type and would let a direct link start an order. |
| Site | revert `main` to `8050afd` (or redeploy that commit). |
| Catalogue | Staff Portal → Catalogue import → *Roll back this import* (rehearsed at 48 services: 3.5 s; live services are left untouched and listed — pause them first if they must revert too); or pause individual services. |
| D1 (last resort, data written after the bookmark is lost) | roll the Worker back first, then `npx wrangler d1 time-travel restore fis-backend --bookmark <bookmark from C.2>` (asks for confirmation; rehearsed: exact pre-release state restored in ~3 s, the old Worker kept serving). |
| R2 assets | additive (new keys only); delete the uploaded keys if needed. |
| Service pages and photos | unpublish a page in the builder (the standard page returns at once). After a Worker rollback the old code ignores the new tables: published pages and the photo library are simply unavailable until the Worker is rolled forward; catalogue cards keep working. Marketing photos live under `marketing-media/` in `fis-client-files` and are never needed for orders. |

## F. Go / no-go

Go only when: catalogue imported and the launch services approved and
active; QR Ph settings present; test email delivered; accreditation entered;
post-deployment verification passed. A missing photo, assistance request or
petitioner signature never blocks customers (by design).

## G. Owner inputs still required (one list)

1. **Catalogue file** (Claude Duet, owner-approved) in the import format
   (`FIS_CATALOGUE_IMPORT_FORMAT.md`), starting from the production baseline
   export (20 existing service IDs): purchase mechanism, exact Express/Regular
   prices and business-day ranges (or fixed prices), supporting documents,
   post-purchase instructions and six-language content per service. Any
   Express tier that is not offered must be `"enabled": false`. New fields
   (I): `processingBasis` per document service, `expressNote` where Express
   speeds up only part of the work, `translationSource` per language (and
   `linguisticVerifiedBy` only where a native speaker actually checked the
   text), per-language `priceLabel` where the standard label does not fit,
   `photoSpec` sizes other than 2 × 2 where a service needs them. The file must
   pass the dry run with zero errors.
2. **Existing production entries**: keep, re-price or archive the two paused
   services with your earlier prices (`svc-bi-clearance`, `svc-travel-records`)
   and the three unconfirmed candidates (`svc-status-review`,
   `svc-lost-passport-record-update`, `svc-property-transfer-doc-review`).
3. **QR Ph**: the QR image, account name and customer payment instructions.
4. **Email**: confirm the sending domain for `portal@foreignimmigration.ph` is
   verified in Resend (production key exists). Optional: a staging key to test
   delivery before release.
5. **Accreditation & representatives**: business name, BI accreditation
   number and validity, office details, representatives.
6. **Staff accounts and roles**: who needs `admin` (imports, reconciliation,
   settings) — production has one staff account today.
7. **Release authorisation and window**: merge to `main`, migrations
   0023–0030, upload of the 28 private backgrounds, Worker deploy; who runs
   the live QR Ph test purchase and how it is refunded.
8. **After release**: rotate the Cloudflare API tokens shared during
   development.
9. Before or soon after launch (recommended, not blocking): native-speaker
   review of the new six-language strings; a real iPhone/Safari pass; paper
   legibility of the condensed IRD04 consent line.
10. **Catalogue policy points** found in the rehearsal (decide per service in
   the catalogue file):
   - *Bookings*: the online booking flow is the Airport VIP flight booking
     (flight, passengers, terminal). Any other "booking" (e.g. a consultation
     appointment) should be a fixed-price service scheduled by staff after
     purchase, or enquiry-only.
   - *Government fees*: `governmentCharges: "included"` (all-inclusive, the
     default) or `"assessed_separately"` — the customer is told before buying
     and FIS later sends an itemised payment request; never charged without
     notice.
   - *Repricing an approved service*: the import (returns it to draft) or a
     direct edit on its catalogue page — both now clear the approval and stop
     sale until an administrator re-approves (I). Existing orders keep their
     price.
   - *Scope edits count*: changing the English title, description or
     eligibility of an approved service also clears its approval (service
     scope is a commercial term). Since J/K the same applies to English
     notices, included / not-included items, processing-time wording
     (processing, Express or Regular notes), the price label and English
     post-purchase instructions. Typo fixes therefore need a quick
     re-approval; translations into the other five languages, supporting-
     document requirements, photographs and the page layout do not.
     Re-saving a page without changing anything keeps the approval (line
     breaks are normalised — fixed 26 Dec 2026, see L).

## H. Release rehearsal (26 Dec 2026, isolated, fictional data)

Rehearsal resources (created for the rehearsal and removed afterwards): D1
`fis-rehearsal`, R2 `fis-bi-forms-library-rehearsal` / `fis-client-files-rehearsal`,
Worker `fis-backend-rehearsal` (workers.dev only, staff routes closed). Staff
screens were driven by the same code running locally against the rehearsal
database (local-only staff bypass; never deployed).

| Step | Result |
|---|---|
| Baseline | migrations 0001–0022 applied with the production command; schema identical to production (352 columns); fictional data incl. two paused, approved services with fictional prices; the 14 originals in R2 |
| "Before" Worker | production code (`main` 8050afd) deployed; catalogue served; staff routes closed |
| Backup | time-travel bookmark recorded; `d1 export` 3 s |
| Migrations | `migrations list` showed exactly 0023–0027; applied in 3 s; schema identical to a fresh apply (478 columns); data intact; the old Worker kept serving. 0028 applied later the same way (incremental release) |
| Private assets | `upload-bi-assets.mjs`: 28/28 uploaded and verified by SHA-256 |
| New Worker | dry run checked (no `RATE_LIMIT_SCALE`), deployed |
| Catalogue import, 48 services | 19 automated / 11 manual / 8 fixed-price / 5 bookings / 5 enquiry-only; 5 official forms shared by two services; 7 with Express disabled; 20 existing production IDs updated incl. the two paused ones. Preview 6 s, apply 11 s (one atomic batch). Result: 48 inactive drafts, none approved, 288 language rows (none machine-made), 258 post-purchase instructions, 33 supporting documents (3 photos), 43 price-history entries; the paused services returned to draft with approval cleared and the new price |
| Approval and activation | 14 services approved and activated through the staff forms, approver recorded |
| Customer journeys (deployed Worker) | 34/34: six-language catalogue; Express-disabled service shows and accepts only Regular; imported prices and business days; enquiry-only unpriced and not purchasable; shared forms — each service its own order, title, questionnaire (the form's own) and requirements; Korean/Japanese requirement and instruction text; complimentary domestic delivery; an overseas address never shown as free; payment request for exactly the imported price; proof upload; confirmation email logged; bookings create no form |
| Staff journeys | 6/6: Today lists the payment; verification with statement reference → reconciliation; repriced service shows import history and the new approver; separately assessed government fee flagged and collected through an itemised payment request visible to the customer |
| Rollbacks | catalogue import (48): 3.5 s, 20 new removed, 14 restored, 14 live untouched; Worker rollback to the production version and forward again; D1 time-travel restore to the pre-release bookmark: exact baseline in ~3 s |

Defects found and fixed in the rehearsal: one-service-per-category display
(cards, service pages, Airport VIP slot), the universal "prices include
government fees" notice, free-delivery flag trusting the checkbox, bookings
creating an empty form record.

Tests after the fixes: Worker 411 passed / 0 failed; browser journeys 01–08,
11, 12, 14, 23, 25, 26 — 29 / 29. Staging updated: migration 0028 applied,
Worker `1e15db90-5475-4a1e-9167-2310571cde16`, Pages `ab07e81d`; smoke
29 / 29, photo checks 7 / 7. Rehearsal resources deleted after the run
(Worker, D1, both R2 buckets).

## I. Catalogue compatibility (26 Dec 2026, before the commercial catalogue)

Reconciled against the importer findings raised while preparing the
commercial catalogue. All on staging; fictional data only.

| Requirement | Result |
|---|---|
| 1. Offering-type change vs official form | Import: omitting `biFormId` keeps the association (also across automated → manual → enquiry); only `""` removes it, with a warning; bookings never store one. Staff Portal: the field is pre-filled and kept on save. Tested both ways. |
| 2. Publication vs linguistic verification | Per language: `translation_source` (original / owner-approved AI / professional / automatic / staff-edited) and `linguistic_verification` (unverified / native-speaker verified, with name and date) stored separately from publication. Unreviewed machine text cannot be imported; verification needs a named verifier; any later text change withdraws it. Staff page shows both and records verification. |
| 3. Six-language price labels | Standard labels in all six languages (document / service / quoted on enquiry); per-language override `content.<lang>.priceLabel`; "from" qualifier when Express and Regular differ (word order per language); separate government fees noted on the card. Non-English pages never fall back to an English label. |
| 4. Processing-time meaning | `processingBasis` (five standard meanings, six languages) shown at tier choice, review and receipt; service-specific `processingNote`, `expressNote`, `regularNote` per language. |
| 5. Government charges | Kept as built: disclosed before purchase (card, review, receipt), itemised later through a staff payment request, which is recorded, verified and reconciled like any payment. Included quantities / scope: expressible today as scope text (now approval-protected) and as separate services per quantity (shared categories and forms are supported); a per-unit price calculator would be new architecture — not needed for launch. |
| 6. Photograph sizes | 2 × 2, 1 × 1, 35 × 45 mm, and "size confirmed by FIS staff" (staff choose the size on the photo page). Crop, resolution check (no upscaling) and print sheet follow the chosen size's exact proportions. Conditional rules, complimentary preparation and post-purchase requests unchanged. |
| 7. Duplicate photograph requests | The form's own requirement governs: a service-level photo of the same size on NTSP/CGAF-003 is not stored (warning), a different size is an error; staff cannot add one on the page either. One photograph request per application (a "staff confirms" request and a sized request never coexist). |
| 8. Enquiry-only guidance | Requirements on an enquiry-only service appear on the catalogue as "Documents you will need" (six languages); nothing is requested or uploaded to enquire; enquiry services still cannot be ordered. |
| 9. Existing protections | Migration, atomic apply, rollback and shared-form checks unchanged; services omitted from a file are byte-for-byte unchanged (tested on a live service). |
| Financial control | A direct Staff Portal change to an approved offering's material terms (prices, tiers, days, processing basis, offering type, form, government charges, delivery, English scope text) clears the approval, sets it inactive / *ready_for_review*, records who/what/when on the service and in the audit log, and shows a banner. Re-approval by an administrator restores sale. Existing orders keep their snapshot; a draft order cannot reach payment while the service is off sale (confirm-and-pay requires an active service and takes the price at that moment). |

**Dry run** (no writes, no network): `worker/scripts/catalogue-dry-run.mjs`
validates a file with the Worker's own importer against an in-memory copy
of the schema (all migrations), optionally loaded with a read-only snapshot
of the current catalogue. Run on the 48-service fictional catalogue
against a read-only snapshot of production's catalogue (26 Dec): 0 errors;
28 create / 20 update; both paused services flagged "approval cleared";
warnings for the new recommended fields.

Tests: Worker 424 passed / 0 failed (12 new compatibility tests, a new
photo-size test); engine photo print 3 / 3; browser journeys 01, 02, 03,
06, 07, 12, 23, 24, 25, 26 — 18 / 18. Staging: migration 0029 applied,
Worker `d3fc0c0b-112f-48c6-b152-11c5d35975e6`, Pages `55a29591`; smoke
29 / 29; the Korean catalogue serves Korean price labels and "from" prices.

## J. Self-service catalogue management and service pages (26 Dec 2026)

Built on the existing catalogue (same tables, validation, approval workflow
and importer); staging only, fictional data.

| Capability | State |
|---|---|
| Catalogue dashboard: search; filters by category, type, status, on sale; Express and Regular prices; approval and page status; display order ↑ ↓ | implemented, tested |
| New service — guided steps (identity → purchase mechanism → prices and processing → languages → review), only the relevant pricing shown, readable service ID suggested and validated | implemented, tested |
| Duplicate a service as an unapproved, inactive draft (prices, six-language content, requirements, page draft) | implemented, tested |
| Included / not included lists (six languages, approval-protected; import `inclusions` / `exclusions`) | implemented, tested |
| Public photo library: multi-file and drag-and-drop upload from computer or phone, resized in the browser to three sizes (never enlarged), metadata stripped on the server, alt text and captions per language, archive (refused while in use) | implemented, tested |
| Isolation: marketing photos only under `marketing-media/`, served by media id (never by key); customer files unreachable; tampered rows refused | implemented, tested |
| Service-page builder: 14 block types (heading, rich text, photograph, gallery, photograph-with-text, cards, FAQ, notice, divider, spacing, and four catalogue-data blocks); add, remove, duplicate, reorder by drag or ↑ ↓; full / half width; alignment, size, shape; cover photograph separate from page photos; crop to a saved copy; replace, remove; drag photos between blocks and galleries; per-language text, alt text and optional per-language photo | implemented, tested |
| Mandatory order panel (approved price, Express first then Regular with nothing preselected, processing basis and notes, government charges, delivery, notices, order or enquiry button): movable, never removable or editable in the builder; the server refuses a layout without it | implemented, tested |
| Drafts (autosave), saved versions, publish, unpublish, restore an earlier version into the draft; who and when recorded; audit log | implemented, tested |
| Private preview of the real customer page (desktop, tablet, mobile, catalogue card; any language) through a 60-minute preview link; drafts of inactive services visible only that way | implemented, tested |
| Languages: provenance per language (written by FIS, automatic — needs review, AI approved by the owner, professional), native-speaker verification recorded with a name, automatic translation of missing text through the existing Workers AI translation | implemented; automatic translation not exercisable in tests (no AI binding locally) |
| Public service page `/instant-services/service/?id=…` and catalogue-card cover photo / Details link for published pages | implemented, tested |
| Permissions: staff can view and preview; only administrators save, publish, upload, duplicate, reorder | implemented, tested |

**Visual vs commercial changes.** The builder never changes prices,
processing commitments, offering type, form, government-charge treatment,
delivery, scope or approval: the order panel and the catalogue-data blocks
render the approved catalogue fields, which are edited only on the
catalogue page (where changes to approved terms clear the approval).
Editorial blocks are published without commercial re-approval but only by
an administrator, with revision history and audit. Residual risk (owner
policy): free text in an editorial block could still describe the service
differently from its approved terms; the order panel on the same page is
authoritative and the order snapshot records the approved terms.

**Defects found and fixed this round:** saving a catalogue page erased the
notices text in every language; enquiry-only services could not be created
in the Staff Portal (a fee was demanded); the processing basis chosen when
creating a service was not saved; the checkout and catalogue pages said
delivery is "quoted separately" next to "free delivery within the
Philippines" (six languages); an autosave could undo an edit made while it
was in flight (builder).

**Post-launch (not started):** inline editing directly on the page
preview; image focal points; per-unit / quantity pricing; staged commercial
changes (a proposed price that goes live only on re-approval); a second
approver (four-eyes) option; reusable section templates across services.

Tests (26 Dec 2026): Worker 438 passed / 0 failed (14 new in
`servicePages.test.js`); engine 119 passed; browser journeys 01–08, 11, 12,
14, 23–27 — 31 / 31 (journey 27 drives the builder end to end: guided
creation, upload of three photographs, drag-and-drop and button reordering,
gallery, cover, draft reopened, Korean and Vietnamese text, desktop / mobile
/ card previews with no horizontal overflow, publication, public page and
catalogue card). Staging: migration 0030 applied; Worker
`4e962811-43e0-465e-a143-cf1e9d48621a`; Pages `dcebd85f`; smoke 29 / 29.

Two existing journeys were adjusted for intended behaviour changes: the
new-service form opens as guided steps (journeys 01–07 click *Show the
whole form*), and journey 23 now confirms that editing the English
after-purchase instructions of a live service clears its approval, then
re-approves it.

## K. Owner decisions and platform protections (26 Dec 2026)

- **IMP-04: stated quantities.** All-inclusive pricing is kept; variable
  government fees are handled by defining the covered scope (`inclusions` /
  `exclusions`, six languages). The scope is now shown at the checkout
  review and on the receipt and frozen into each order's price snapshot
  (no migration; existing orders unaffected). Extras, extensions beyond the
  scope and case-specific fines go through the existing itemised payment
  request after disclosure. Services with unconfirmed government fees
  (`svc-cpa-request`, `svc-acr-icard-cert`, `svc-swp` in the proposed file)
  stay inactive for owner review.
- **Platform first.** An import can no longer change an existing service's
  offering type or official form (errors); category changes and new form
  links on existing services are flagged for owner approval. The five
  offering-type changes in Duet's proposed file (`svc-status-review`,
  `svc-ext-reconsideration`, `svc-cgaf-work-visa`,
  `svc-lost-passport-record-update`, `svc-property-transfer-doc-review`) are
  refused.
- **Owner-directed prices** are checked to the centavo by the dry run
  (`--expected-prices`, file kept outside the repository).
- **Final validation** of Duet's revised file: dry run with `--baseline`
  (read-only production snapshot) and `--expected-prices`; 0 errors, all
  owner prices matching, every listed deviation approved by the owner;
  then a short launch-readiness assessment naming the services to activate
  and those to keep inactive.

Tests after these changes: Worker 439 passed / 0 failed; browser journeys
31 / 31 (journey 02 now checks the scope at review and on the receipt).
Staging after section K: Worker `b81ca150-5328-4c7f-8fd5-54f5de0de7ff`,
Pages `9831d6f9`, schema unchanged (0001–0030), smoke 29 / 29.

## L. Owner confirmation, recorded demonstration and readiness audit (26 Dec 2026)

- **Immigration Document Verification = `svc-status-review`** (ID kept).
  Regular 3,185.75 / Express 4,185.75 are in the owner price reference with
  the title. Smallest change for Regular/Express: change its offering type
  to *staff-prepared document* (`document_manual`) on its catalogue page
  before the import (the import refuses type changes). No code or migration
  is needed: `document_manual` already has Express/Regular and the same
  no-questionnaire checkout. The customer-facing scope must say the FIS
  report is not official government authentication.
- **Defect found while recording and fixed** (no migration): re-saving a
  service's catalogue page without changing anything cleared its approval
  and took it off sale when its multi-line text (notices, included / not
  included, instructions) had come from an import. Cause: browsers submit
  line breaks as CRLF, imports store LF. Line breaks are now normalised
  before comparison and storage; regression test added.
- **Five demonstration videos** recorded on the isolated test environment
  with the release-candidate code (fictional data, simulated payments). The
  Staff Portal on staging is behind Cloudflare Access and was not used for
  recording.
- **Gap analysis, functionality matrix and roadmap** delivered separately
  (outside the repository). No P0 software defect is open; the launch
  blockers are configuration, catalogue data and release authorisation (G).
