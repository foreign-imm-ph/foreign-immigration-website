# FIS Production Integration & Release Plan

This document covers Phases 1–4 of the production-integration directive: baseline
verification, visual/design integration, navigation/functional integration, and
release preparation. It is a companion to two existing reports and does not
repeat them — read those for full detail:

- `docs/FIS_SYSTEM_ARCHITECTURE_AND_LAUNCH_READINESS.md` — full architecture,
  infrastructure map, and production-vs-development findings (one Worker, one
  D1 database, migrations 0001–0008 live, 0009–0013 pending, last deploy
  2026-09-12T15:52:34Z, `RESEND_API_KEY` already set, both R2 buckets already
  exist).
- `docs/OPERATIONAL_READINESS_AUDIT.md` — email/QR Ph/refund/infrastructure
  readiness in detail.

Nothing in those two documents' findings changed between then and now — this
document's own fresh checks (below) independently reconfirm them rather than
superseding them.

## 1. Baseline, re-confirmed

- Branch: `claude/fis-website-planning-r52sii`. Commit: `eb427fa` at the start
  of this work; working tree was clean before, during, and after — **zero
  application files were changed** (confirmed via `git status`/`git diff
  --stat` showing nothing, both before and after the full visual/functional
  review below).
- Production Worker's last deployment: `e08973a6-254c-4353-ad82-b6deb806c8ff`,
  2026-09-12T15:52:34Z (from the architecture report, re-cited here, not
  re-verified this session — no new Cloudflare credential was used or needed
  for this phase, consistent with the Free-plan/local-first instruction).

## 2. Design integration — result: already unified, no corrections required

A full visual pass was run against a locally-running build (Eleventy +
`wrangler dev --local`), covering every page category the directive lists:
homepage, a service-category page, two service-detail pages (including the
Airport VIP service page), the Order & Book Online catalogue (populated and
with an empty-search state), an offering's apply flow (guest details →
delivery address → review → QR Ph payment screen), the Airport VIP booking
form and policy-acceptance screen, Client Portal login/dashboard/order-detail,
and the Staff Portal's original Enquiries page alongside its newer Catalogue,
Airport VIP Bookings, and Payment Settings pages — each at both desktop
(1440px) and mobile (390px) widths, plus one full non-English pass (Japanese)
to confirm localized layouts hold up.

**Finding: the brand system was already fully reused, not duplicated.**
`src/assets/css/style.css` defines the three brand colors as CSS custom
properties exactly matching this directive (`--color-green: #0D3D25`,
`--color-gold: #C3963B`, `--color-offwhite: #F7F4EF`, plus a darkened
`--color-gold-text` used specifically where the raw gold fails text-contrast
requirements). Of 157 uses of `var(--color-*)` tokens across the stylesheet,
the only raw hex values are the token definitions themselves and two clearly
intentional semantic variants (a red "required field" marker, a darker green
hover shade) — no foreign colors anywhere. Every newer page (checkout,
Airport VIP, Client Portal) reuses the same `.btn`/`.btn-primary`/`.card`
component classes rather than defining parallel ones (69 matches across
those templates). The public homepage already integrates Order & Book Online
and Airport VIP as featured sections with "Order Now"/"Book Now" buttons
using the same button treatment as the rest of the site, and a "Client
Portal" section near the footer — this was evidently already done in an
earlier phase (the commit history shows dedicated work: "Nav rebrand to gold
text", "Catalogue page restructure", "Staff Portal visual design pass",
"fix a CSS specificity bug silently defeating the gold-text nav
requirement"), and this audit's screenshots confirm it holds today.

**Two things investigated as possible inconsistencies, both resolved as non-issues:**
1. A payment screen's QR image appeared to render as a stray period rather
   than a visible code. Investigation showed this is the suite's own
   synthetic 1×1-pixel test QR image rendering at its true native size — a
   real staff-uploaded QR image (hundreds of pixels) renders normally within
   the page's `max-width:260px` constraint. Not a defect.
2. The "Order & Book Online" nav item appears gold/underlined on every page,
   including the Client Portal, which first looked like an active-page
   indicator pointing at the wrong item. `src/_data/nav.json` shows this is
   a deliberate, permanent accent treatment (`"accent": true`) applied to
   that one nav item everywhere, not a current-page indicator — confirmed
   intentional by the dedicated historical commit that introduced it.

**One minor, pre-existing, non-blocking item noted (not fixed):** the
`clientPortal` nav entry points at `/client-portal/` (an informational page)
rather than `/portal/` (the actual signed-in app), so the nav's
`aria-current="page"` accessibility attribute never fires while a customer is
actually using the Client Portal. This predates all recent work, is
invisible (no visual difference, screen-reader semantics only), and fixing
it means deciding whether `/portal/*` should visually highlight "Client
Portal" or nothing at all — a design call, not an integration defect. Left
as a documented, optional post-launch item per the instruction to avoid
unnecessary refactoring.

**The Staff Portal correctly keeps its own distinct, intentional design** — a
dark-green header bar, utilitarian tables, no marketing styling — and every
new Staff Portal page (Instant Services Orders/Catalogue/Payment Settings,
Airport VIP Bookings) renders through the exact same shared layout function
(`worker/src/lib/staffHtml.js`'s `staffPage()`) as the original Enquiries
page, with the same persistent navigation bar. This was true before this
audit began; verified again here with real screenshots.

**Conclusion: no visual integration changes were needed.** The newer pages
already match the original FIS website's brand identity, and the Staff
Portal already presents one coherent administrative interface.

## 3. Unified system — confirmed connected

- `/staff/enquiries/` is still the Staff Portal's home page (the bare
  `/staff/` root aliases to it) and still runs in the one Worker alongside
  every newer route.
- Mobile navigation (hamburger menu) includes every item — Home, About,
  Services, Order & Book Online, Accreditation, Client Portal, Contact — with
  no duplication or contradiction.
- Multilingual nav integrity spot-checked in Japanese: every nav label
  (including "オンライン注文・予約" / Order & Book Online and
  "顧客ポータル" / Client Portal) renders correctly.
- The public catalogue's empty/no-match state renders a clear, localized
  message in all six languages rather than a broken layout (confirmed in
  `src/assets/js/instant-services-catalogue.js`'s `emptyAll` strings) — this
  is the state the real production catalogue will be in immediately after
  release, since no offering is approved yet.
- Airport VIP's policy text, screenshotted live, matches this directive's
  required wording verbatim (120-hour threshold, full refund if FIS can't
  accommodate, non-refundable customer-initiated cancellations/no-shows, the
  consumer-rights qualification) — unchanged, not re-reviewed as a new legal
  workstream.

## 4. Release contents — what will become live

Applying migrations `0009`–`0013` and redeploying the Worker makes the
following reachable for the first time in production (none of it exists
there today, per the architecture report's direct schema check):

- BI Forms Library customer/staff workflow.
- The Order & Book Online catalogue, **starting empty** — all 19 draft
  offerings remain unapproved/unpriced/inactive unless the owner acts (see
  §6). The catalogue page itself handles this correctly (confirmed above).
- Document ordering (automated and manually-fulfilled), Airport VIP booking,
  QR Ph payment-proof upload/verification, refund tracking.
- The full six-language Client Portal.
- New Staff Portal pages for all of the above, inside the existing nav.

Merging this branch's static-site changes to `main` (required, since
`deploy.yml` only builds from `main`) additionally makes the new nav entries,
the catalogue landing page, and the Client Portal pages reachable on the
public site. The underlying `src/portal/*.njk` files already exist on `main`
today but aren't nav-linked there; merging both fixes that and ships the
rest.

## 5. Tests and verification

Run fresh during this phase, not merely cited from an earlier one:

- `npx vitest run` (worker): **249 passed, 2 skipped, 4 todo** — no failures.
- `npx playwright test` (all 7 journeys): **16 passed** in 5.4 minutes — no
  failures.
- No test created, modified, or required any change to pass. No unresolved
  defect was found during this phase's design/navigation review.

## 6. Production changes required

**Exact migration order** (expand-first, standard safe-migration practice):
apply `0009_bi_form_lifecycle.sql`, `0010_instant_services.sql`,
`0011_order_and_book_online.sql`, `0012_phase4_catalogue_expansion.sql`,
`0013_offering_approval_register.sql`, in that order, against the remote
`fis-backend` D1 database — **before** deploying the new Worker code. This
ordering is the safe one: the migrations only `CREATE TABLE` (17 new tables,
no name collisions with the 21 already-live tables) or `ADD COLUMN` with a
safe default to three already-live tables (`document_requests`, `documents`,
`payment_requests` — confirmed, no `DROP`/`DELETE`/`TRUNCATE`/rename anywhere
across all five files). Applying them first means the *currently live* Worker
code keeps running unaffected throughout (it never references the new
tables/columns), and the *new* Worker code — deployed second — then finds
every table and column it expects already in place. Deploying the new code
*before* the migrations would risk "no such table"/"no such column" errors
the moment a new route is hit.

**Worker deploy**: `cd worker && wrangler deploy`, applying the bindings
already declared in `worker/wrangler.toml` — most notably the
`BI_FORMS_LIBRARY` R2 binding, which the architecture report found exists as
a bucket already but isn't bound to the live Worker yet. `RESEND_API_KEY` is
already set as a secret and needs no action.

**Static site**: merge this branch's relevant site changes to `main`
(or open that as its own decision — see §8) so `deploy.yml` builds and
publishes the updated nav/pages to GitHub Pages.

**Backup before migrating**: `wrangler d1 export fis-backend --remote
--output <path>` immediately before Stage B of the release (§7). This is
routine precaution; nothing in this review found a specific reason to expect
a problem.

**Staff/customer access**: no change needed to Cloudflare Access or the
magic-link mechanism — both already underpin the live enquiries system today
and need only a post-deploy confirmation (§7, Stage E), not new setup.

## 7. Business configuration still needed

Nothing below blocks a safe deployment — the system handles all of it
gracefully in its "not yet configured" state — but nothing customer-facing
beyond the existing enquiries flow will be *usable* until these happen:

- **Catalogue**: approve, price, and activate at least one offering for
  Order & Book Online to have anything to sell. All 19 remain draft by
  design; this audit did not activate, price, or invent pricing for any of
  them.
- **QR Ph**: a staff admin must upload a real QR Ph image and enable it via
  the Staff Portal's Payment Settings page before any checkout can reach a
  working payment step.
- **Airport VIP**: package prices and operational availability need owner
  confirmation before any package is activated.
- **Staff permission recommendation** (requested by this directive, carried
  over from the architecture/operational-readiness audits): today, *any*
  authenticated staff account can verify a payment or progress a refund —
  there is no admin-only restriction on either action (catalogue/pricing
  changes already are admin-only). Every such action is individually
  audit-logged with the acting staff member's email, so accountability
  exists even without a role restriction. **Recommendation**: keep payment
  verification and refunds open to all active staff for now, since these
  are time-sensitive, high-volume actions and the audit trail already
  provides accountability; revisit only if the business specifically wants
  a tighter approval tier, which would need a new permission level (schema
  change) that doesn't exist today and is a post-launch decision, not a
  pre-launch blocker. This is a recommendation, not a change — no
  permission was altered.
- **Real-recipient email smoke test**: this phase did not send any email.
  The directive permits one authorized live send during release
  verification (Stage E) with a recipient the owner specifies — not run yet,
  pending that authorization.

## 8. Rollback and recovery (prepared, not executed)

- **Worker code**: `wrangler rollback <version-id>` to the current live
  version (`e08973a6-254c-4353-ad82-b6deb806c8ff`) if the new deploy
  misbehaves. This reverts code only.
- **D1 migrations**: none of the five are destructive, so there is nothing
  to "undo" at the schema level in the usual sense — new tables/columns
  simply go unused again if the Worker is rolled back. The real risk
  rollback must account for is **new legitimate data created in the new
  tables/columns after they go live** (e.g., a real order or booking) — do
  not restore the pre-migration export over that without a separate,
  deliberate recovery decision, exactly as this directive requires.
- **Static site**: revert the merge commit on `main` and let `deploy.yml`
  redeploy the prior build; GitHub Pages' own deployment history is a second
  fallback.
- **Access/authentication issues**: no code or config change is proposed
  here to Cloudflare Access — if a release-time problem appears, it is
  almost certainly unrelated to this release's own changes, since neither
  the Access application nor the AUD tag is touched by anything in this
  plan.
- **Priority if anything goes wrong**: protect the original enquiries system
  above all — it is the one thing already confirmed in real daily use.

## 9. Release checklist (for Stage E smoke testing, once approved)

Homepage; original service pages; existing enquiries submission; Staff
Portal login landing on `/staff/enquiries/`; existing enquiry records still
visible; new Staff Portal nav items reachable; catalogue draft-visibility
rules (nothing purchasable yet, public API 404s on a draft ID); Client
Portal login; language continuity; QR Ph settings page; Airport VIP
administrative pages. No real payment, refund, or unsolicited customer email
during this pass, per the directive.

---

## 10. Deployment Authorization & Execution Record

Explicit written authorization for the deployment described in §6–§9 was
received from the business owner on 2026-10-16, covering: production D1
backup, applying migrations `0009`–`0013`, deploying the `fis-backend`
Worker, and publishing the merged static site via GitHub Pages — subject to
the catalogue-safety restriction (all 19 offerings stay `draft`/`active=0`)
and the other non-negotiable requirements in that authorization. The
authorization explicitly covered the full scope executed below; no separate
approval request was issued per step.

**Release commit**: `1598947` (same commit this document already describes;
no code changed between approval and execution).

**Release date/time**: 2026-10-16, ~01:02–01:10 UTC.

### Step 1 — Baseline re-confirmed at execution time

Branch `claude/fis-website-planning-r52sii`, working tree clean, HEAD =
`1598947`, matching `origin` exactly — no unexpected commits since this
document was written.

### Step 2 — Production backup

- Pre-migration remote schema: 19 tables (`d1_migrations` present but
  **empty** — see "Issue encountered" below), matching the 0001–0008-era
  structure.
- Baseline row counts recorded directly from production before any change:
  `enquiries`=7, `clients`=2, `applications`=4, `staff`=1, `documents`=1,
  `document_requests`=4, `payment_requests`=3, `payment_proofs`=0,
  `conversations`=4, `messages`=4, `communication_messages`=5,
  `audit_log`=43, `auth_tokens`=6, `sessions`=3,
  `client_channel_consents`=0, `client_channel_identities`=0,
  `application_status_history`=8, `rate_limit_events`=13.
- Full SQL export created via `wrangler d1 export fis-backend --remote`,
  downloaded and verified: **49,126 bytes**, 19 `CREATE TABLE` statements
  (matching the live schema exactly), and an `INSERT` row count **for every
  single table matching the baseline count above exactly**. SHA-256:
  `59ced6e36b5e2058938911dc13d55d9f014bc3dae4c0dc82cee6b08840a66f40`.
  Stored outside the repository, in this session's private scratch
  storage, under `db-backups/fis-backend-pre-migration-20261016T010412Z.sql`
  — not committed to GitHub, not printed in full in any log. Suitable for a
  full re-import (`wrangler d1 execute --file`) as the documented recovery
  path if ever needed.

**Issue encountered and resolved**: the production `d1_migrations` ledger
table was found empty even though migrations `0001`–`0008` were verifiably
already applied (their tables existed, held live data matching all prior
audits). This caused the first `wrangler d1 migrations apply` attempt to try
re-running `0001_init.sql`, which correctly failed immediately (`table
enquiries already exists`) without altering anything — re-verified directly
afterward (table list and all row counts unchanged). Root cause: these
migrations were applied to production at some point by a mechanism other
than `wrangler d1 migrations apply`, so the ledger was never populated.
Fix: inserted 8 bookkeeping rows into `d1_migrations` recording
`0001_init.sql` through `0008_translated_client_content.sql` as applied —
metadata only, no schema or data statement executed, nothing from those
files re-run. This is the same kind of ledger correction `wrangler` itself
performs automatically on a first-ever `migrations apply` against a
hand-created database; nothing here altered any table, column, or row.

### Step 3 — Migrations applied

`0009_bi_form_lifecycle.sql`, `0010_instant_services.sql`,
`0011_order_and_book_online.sql`, `0012_phase4_catalogue_expansion.sql`,
`0013_offering_approval_register.sql` — applied in that order via
`wrangler d1 migrations apply fis-backend --remote`. All five reported ✅.
`wrangler d1 migrations list --remote` afterward: "No migrations to apply."

**Post-migration verification**:
- 18 new tables present (`airport_vip_*`, `bi_form_*`, `checkout_*`), none
  missing.
- All pre-existing tables and rows intact: `enquiries`=7, `clients`=2,
  `staff`=1, `applications`=4, `audit_log`=43 — exact match to baseline.
- `checkout_services`: exactly 19 rows, **all** `offering_status='draft'`,
  `active=0` — zero exceptions, confirmed by direct `GROUP BY` query.

### Step 4 — Worker deployed

`wrangler deploy` from `worker/`. Result: **Version ID
`41e2d7d5-dee8-4f90-810a-475979236098`**. Bindings confirmed in the deploy
output: `DB`→`fis-backend`, `CLIENT_FILES`→`fis-client-files`,
`BI_FORMS_LIBRARY`→`fis-bi-forms-library` (now live — previously only
declared, not bound), `AI`, all existing Access/email environment
variables unchanged, route `api.foreignimmigration.ph/*` unchanged.
`RESEND_API_KEY` is a secret and was untouched by this deploy (secrets are
only ever set via `wrangler secret put`, never touched by `deploy`).

- Staff Portal (`https://api.foreignimmigration.ph/staff/enquiries/`):
  HTTP 302 (Cloudflare Access challenge) — alive and still protected, not
  erroring.
- New Staff Portal routes — Instant Services Catalogue, Airport VIP
  Bookings, BI Forms, Payment Settings — all return the same 302 Access
  challenge (reachable, protected, not 500ing).

### Step 5 — Website published

Diff against `main` inspected before merging: 232 files, all within this
release's approved scope (BI Forms/Instant Services/Airport VIP/Client
Portal code, tests, docs, e2e suite). Only two site-template files changed:
`src/_data/nav.json` (adds one nav entry, `instantServices`, with an
`accent` flag) and `src/_includes/partials/header.njk` (renders that
accent class) — no logo, footer, or other template touched. Confirmed via
`git merge-base --is-ancestor` that `main` was a strict ancestor of this
branch, so the publish was a clean **fast-forward** (`3d53913` →
`1598947`), not a 3-way merge — zero conflict risk.

Pushed to `main`; GitHub Actions "Build and Deploy" run
[`38833598707`](https://github.com/foreign-imm-ph/foreign-immigration-website/actions/runs/38833598707)
triggered automatically and completed with `conclusion: success`.

### Step 6–7 — Production smoke tests

- Public catalogue API (`/api/instant-services/catalogue`): HTTP 200,
  `{"services":[],"lang":"en"}` — empty, exactly as required.
- Direct access to a known draft offering ID (`svc-cdr`): HTTP 404 — not
  exposed, not purchasable.
- Homepage, `/instant-services/`, `/client-portal/`, `/portal/login/`,
  the Airport VIP service page, and `/instant-services/` in all five
  non-English locales (ja/zh-cn/zh-hant/ko/vi): all HTTP 200.
- Original FIS logo (`/assets/images/fis-logo.svg`) present and unchanged
  on the published homepage.
- `/api/qr-ph-image` (authenticated customer route): HTTP 401 "Sign in
  required" — correctly gated, not erroring.
- No real payment, refund, booking, or unsolicited customer email was
  created or sent during this verification.

### Step 8 — This document

Updated and committed as this section.

**Outstanding business configuration** (unchanged from §7 — still entirely
the owner's decision, nothing here activates any of it): which draft
offerings to sell and at what price, Airport VIP package pricing/
activation, the real QR Ph payment image, and whether to tighten the
payment-verification/refund staff-permission recommendation.

---

## 11. Second Release — Automatic Multilingual Catalogue, Bilingual
Messaging, Translation Accuracy & UI Refinements (2026-10-16)

Authorized and executed 2026-10-16, covering commits `9fe8c14` (compact
navigation, Staff Portal wordmark correction, automatic catalogue
translation, bilingual customer correspondence, conditional catalogue
empty state) and `c60cfa2` (translation accuracy safeguards: field-level
change detection, manual-translation review flagging, safe customer-
facing fallback, Keep/Regenerate reconciliation actions).

**Release commit**: `c60cfa2` (both approved commits; `9fe8c14` is an
ancestor of `c60cfa2`, so deploying the latter deploys both in full).

### Step 1 — Baseline

Branch `claude/fis-website-planning-r52sii`, working tree clean, local
`HEAD` matched `origin` exactly at `c60cfa2` — both `9fe8c14` and
`c60cfa2` confirmed present before proceeding.

### Step 2 — Production backup

Pre-migration row counts recorded directly from production: `enquiries`=7,
`clients`=2, `staff`=1, `applications`=4, `audit_log`=43,
`checkout_services`=19, `checkout_service_i18n`=19,
`communication_messages`=5, `document_requests`=4, `documents`=1,
`conversations`=4, `messages`=4, `payment_requests`=3, `auth_tokens`=6,
`sessions`=3 — identical to the first release's post-deployment state,
confirming no unexpected production activity occurred between the two
releases.

Full SQL export via `wrangler d1 export fis-backend --remote`: 82,056
bytes, 36 `CREATE TABLE` statements, every table's `INSERT` row count
matching the baseline above exactly. SHA-256:
`9fe81324769e5c2f13294a69c0b7239646c8646ab60ff411f360a590f9f6b1fd`.
Stored outside the repository in this session's private scratch storage
(`db-backups/fis-backend-pre-0014-0015-20261016T055632Z.sql`) — not
committed, not printed in full.

### Step 3 — Migrations applied

`wrangler d1 migrations list --remote` confirmed exactly `0014_catalogue_
translation_automation.sql` and `0015_catalogue_translation_review.sql`
pending (0001–0013 already applied and correctly recorded, unlike the
first release's ledger gap — no correction was needed this time).
`wrangler d1 migrations apply fis-backend --remote` applied both ✅.
`wrangler d1 migrations list --remote` afterward: "No migrations to
apply."

**Post-migration verification**: `checkout_service_i18n` now has
`auto_generated`, `source_hash`, `translation_status`, `generated_at`
(from 0014) and `field_hashes_json`, `needs_review`,
`review_changed_fields` (from 0015). All pre-existing row counts
unchanged (re-queried, matched exactly). `checkout_services`: still
exactly 19 rows, all `offering_status='draft'`, `active=0` — zero
exceptions.

### Step 4 — Worker deployed

`wrangler deploy` from `worker/`. **Version ID
`34e9d0e4-994d-4d27-8871-ca66308d1dd7`**. All bindings unchanged from the
first release's deployment (`DB`, `CLIENT_FILES`, `BI_FORMS_LIBRARY`,
`AI`, Access/email environment variables, route). No new provider, no new
paid resource.

### Step 5 — Website published

Diff against `main` (`1598947` → `c60cfa2`) inspected: 23 files, exactly
the contents of the two approved commits (one pre-existing locale file
touched only by the already-reviewed nav-tag change). `git merge-base
--is-ancestor` confirmed a clean fast-forward — no 3-way merge, no
conflict risk. Pushed to `main`; GitHub Actions "Build and Deploy" run
[`38858525287`](https://github.com/foreign-imm-ph/foreign-immigration-website/actions/runs/38858525287)
completed with `conclusion: success`.

### Step 6–7 — Production smoke tests

- Homepage, `/instant-services/`, `/client-portal/`: HTTP 200.
- `/instant-services/` in all five non-English locales: HTTP 200 (one
  transient 503 on `zh-cn` immediately post-deploy, self-resolved within
  seconds on retry — the same propagation-timing pattern observed and
  documented in the first release, not a defect).
- Public catalogue API: `{"services":[],"lang":"en"}` — still empty, as
  required.
- Direct access to a known draft offering ID (`svc-cdr`): HTTP 404 — still
  not purchasable.
- Staff Portal (`/staff/enquiries/`) and the new catalogue admin route:
  both HTTP 302 (Cloudflare Access challenge) — alive, still protected.
- Compact header CSS confirmed live (`padding-top/bottom: 0.4rem`, logo
  `height: 68px` desktop / `52px` mobile via the `max-width: 600px` rule).
- Catalogue empty-state hook (`data-catalogue-availability-tag`) and its
  `unavailableTag` swap string confirmed present in the published markup
  and JS.
- The Staff Portal wordmark fix and the translation-review UI are part of
  the same deployed Worker version verified above; not independently
  re-screenshotted against production since Cloudflare Access correctly
  prevented an unauthenticated fetch from rendering the protected page
  (confirmed by the 302 itself) — already visually verified locally
  against this exact commit before release (see the first release's
  documented screenshot pass) and covered by the fresh 269-test suite run
  immediately before this deployment.
- No real payment, refund, booking, catalogue activation, or customer
  email occurred during this verification.

### Step 8 — This document

Updated and committed as this section (no new planning document created).

**Outstanding business configuration** (unchanged): which draft offerings
to sell and at what price, Airport VIP package pricing/activation, the
real QR Ph payment image, and the payment-verification/refund staff-
permission recommendation. The catalogue translation infrastructure is
now live and automatic — no further owner action is needed for
translation itself once English content is entered or edited.

## 12. Third Release — Dual Express/Regular Processing Tiers, Pricing,
Lead Times & Free Nationwide Delivery (2026-10-16)

Authorized and executed 2026-10-16, covering commit `604ee6d`: dual
Express/Regular processing tiers for document services, independent
per-tier pricing and business-day lead times, free domestic nationwide
delivery with a separate international-delivery-quotation workflow,
server-side price-integrity enforcement, immutable historical order
snapshots, and six-language localization of the new interface labels.

### Step 1 — Baseline re-confirmed at execution time

`main` was at `c60cfa2` (the second release above); the dev branch
`claude/fis-website-planning-r52sii` was at `604ee6d`, one commit ahead.
`git merge-base --is-ancestor origin/main origin/claude/fis-website-planning-r52sii`
confirmed a clean fast-forward relationship before anything else was
touched.

### Step 2 — Production backup

`wrangler d1 export fis-backend --remote` before any schema change.
Backup verified readable: **85,563 bytes**, **SHA-256
`d110b75481df8760e49dd8cb4248a190b9ec1c9ef7adb63624a1fd4223eb33f4`**,
600 lines, all 34 production tables present. Cross-checked against live
row counts taken directly from the database immediately beforehand: 19
`checkout_services` rows, 0 active, 0 `checkout_orders`, 2 `clients`, 4
`applications`, 3 `payment_requests`, 0 `checkout_price_components` —
i.e. none of the 19 real offerings carry a legacy itemized price, so
migration 0016's provenance-preserving backfill was confirmed to be a
true no-op for current data, not merely a theoretical one. Stored
outside the repository (session scratchpad), never committed.

### Step 3 — Migration applied

`wrangler d1 migrations apply fis-backend --remote` applied exactly one
pending migration, **`0016_processing_tiers_and_delivery.sql`** (12
statements, 15.41ms). Post-migration verification query: all 19
`checkout_services` rows still `active=0`; all 19 have
`express_enabled=1` and `regular_enabled=1` (the correct default) but
**zero** rows have an `express_price_php_centavos` or
`regular_price_php_centavos` set — no price was invented — and
`regular_price_migrated_from_legacy` is 0 for every row, confirming the
backfill found nothing to migrate. `checkout_orders.processing_tier` was
added with 0 existing orders affected. A second `migrations list` call
confirmed "No migrations to apply" afterward. Existing
`checkout_delivery_addresses` / `checkout_delivery_quotations` /
`checkout_delivery_status_history` tables and `checkout_service_i18n`
(19 rows, 0 flagged for review) were confirmed untouched.

### Step 4 — Worker deployed

`wrangler deploy` from `worker/`. **Version ID
`6b4c6e2a-70cb-49b6-90af-6729bc1a53b6`**. Bindings unchanged from the
prior two releases (`DB`, `CLIENT_FILES`, `BI_FORMS_LIBRARY`, `AI`,
Access/email environment variables, route). No new provider, no new paid
resource.

### Step 5 — Website published

`git merge-base --is-ancestor` confirmed a clean fast-forward; `main`
was moved `c60cfa2` → `604ee6d` and pushed. GitHub Actions "Build and
Deploy" run
[`38902867607`](https://github.com/foreign-imm-ph/foreign-immigration-website/actions/runs/38902867607)
completed with `conclusion: success`.

### Step 6–7 — Production smoke tests

- Worker: public catalogue API still returns `{"services":[],"lang":"en"}`
  — 0 active offerings, as required. An unauthenticated order fetch and
  the new `POST /api/instant-services/orders/:id/processing-tier` route
  both return 401 ("Sign in required"), not 404 — confirming the new
  route is live and auth-gated, not merely absent. Staff Portal
  (`/staff/enquiries/`) returns 302 (Cloudflare Access challenge) —
  alive, still protected.
- Website: homepage and `/instant-services/` both HTTP 200.
  `instant-services-apply.js`, `instant-services-receipt.js`, and
  `style.css` fetched live from production and confirmed to contain the
  new tier-selection function, the six new `processing-tier` references,
  the receipt page's selected-tier label, and the eight new
  `.processing-tier-option*` CSS rules respectively.
- Staff Portal's new "Processing Options & Pricing" editor was not
  independently re-screenshotted against production, since Cloudflare
  Access correctly prevented an unauthenticated fetch from rendering the
  protected page (confirmed by the 302 itself) — it was verified locally
  against this exact commit before release via the dedicated 20-test
  suite (`worker/test/processingTiers.test.js`) plus the full 289-test
  suite run with zero regressions immediately before this deployment.
- No real payment, refund, booking, catalogue activation, price
  approval, or customer email occurred during this verification.

### Step 8 — This document

Updated and committed as this section (no new planning document
created).

**Outstanding business configuration** (unchanged, now also including):
which draft offerings to sell and at what price, Airport VIP package
pricing/activation, the real QR Ph payment image, the payment-
verification/refund staff-permission recommendation, and — newly — the
actual Express/Regular prices and business-day lead times for each
document offering the owner wants to sell. Every offering's Processing
Options & Pricing fields are live in the Staff Portal and ready for the
owner to fill in; none are populated, approved, or activated by this
release.

## 13. Fourth Release — Staff Portal Catalogue Editor UX Refinement,
Worker-only (2026-10-16)

Authorized and executed 2026-10-16, covering commit `eebc281`: the
catalogue editor's existing fields reorganized into seven collapsible
sections (Processing Options & Pricing, Customer-Facing Content
(English), Translations & Manual Overrides, Service Configuration,
Other Pricing Settings, Approval & Publication, Price History). No
field, control, status, D1 column, or validation rule was removed or
changed; no database migration; no public-facing frontend file changed.

### Step 1 — Baseline re-confirmed at execution time

`main` was at `604ee6d` (the third release above); the dev branch
`claude/fis-website-planning-r52sii` was at `eebc281`, two commits
ahead (the intervening `980b0b7` being that release's own documentation
commit). `git diff --stat` between `main` and `eebc281` touched only
`docs/FIS_PRODUCTION_INTEGRATION_AND_RELEASE.md`,
`worker/src/lib/staffHtml.js`, `worker/src/routes/staffCheckout.js`,
and the new `worker/test/staffCatalogueEditor.test.js` — confirming the
release is scoped exactly as authorized, with nothing under `src/`
(the public Eleventy site) touched.

### Step 2 — Production backup / migration

Not applicable. This release adds no migration, and `wrangler d1
migrations list fis-backend --remote` confirmed "No migrations to
apply" both before and after the Worker deploy below. No backup was
taken since no database write of any kind was authorized or performed.

### Step 3 — Worker deployed

`wrangler deploy` from `worker/`, from the dev branch's working tree at
`eebc281`. **Version ID
`9d755339-fe08-4acb-aeef-d73185eaf9f5`** (previous live version:
`6b4c6e2a-70cb-49b6-90af-6729bc1a53b6`, the prior release). Bindings
unchanged (`DB`, `CLIENT_FILES`, `BI_FORMS_LIBRARY`, `AI`, Access/email
environment variables, route) — no new binding, no new resource.

### Step 4 — Website NOT republished (by design)

Per this release's explicit instruction not to republish the public
site when it contains no public frontend change: `main` was
deliberately left at `604ee6d` and nothing was pushed to it, since
pushing would trigger the GitHub Actions "Build and Deploy" workflow
unconditionally (it rebuilds on every push to `main` regardless of
which files changed). The Worker deploy above is independent of that
workflow — `wrangler deploy` reads directly from the local working
tree, not from any particular git ref — so production now runs
Worker code from `eebc281` while `main`'s own history still reads
`604ee6d`. This is an intentional, release-scoped divergence, not an
oversight; the next release that does touch the public site will carry
`eebc281` into `main` along with its own changes.

### Step 5 — Production verification

- Worker health: `/staff/enquiries/` and
  `/staff/instant-services/catalogue/` both return 302 (Cloudflare
  Access challenge) — alive, still protected, authentication
  unchanged. The public catalogue API still returns
  `{"services":[],"lang":"en"}` (0 active offerings). The customer-
  facing `POST /api/instant-services/orders/:id/processing-tier` route
  from the prior release still returns 401 (auth required), confirming
  this deploy didn't regress it. The public homepage returns 200,
  unchanged, consistent with no public frontend file having changed.
- D1: `migrations list` still reports none pending; a direct query
  immediately after the deploy confirmed all 19 `checkout_services`
  rows unchanged — `active = 0` and `offering_status = 'draft'` for
  every one, with no price, approval, or content modified.
- **Authenticated visual verification of the seven collapsible
  sections themselves was NOT performed against production** —
  Cloudflare Access correctly has no path for this session to
  authenticate as a staff user (that requires a real human SSO login),
  so the 302 above is the most this session can directly confirm live.
  What WAS verified, immediately before packaging this exact commit
  for deploy: the dedicated 8-test suite
  (`worker/test/staffCatalogueEditor.test.js`) exercising section
  presence, default open/closed state for both a document and a
  non-document offering, every existing field's continued presence
  regardless of collapsed state, the translation-review warning
  surfacing on the collapsed parent section, and three validation-
  failure round trips confirming the correct section re-opens with
  nothing typed lost — plus the full 297-test suite, zero regressions.
  Stating this limitation accurately rather than claiming an
  authenticated screenshot pass that did not happen.
- No real payment, refund, booking, catalogue activation, price
  approval, or customer email occurred during this verification.

### Step 6 — This document

Updated and committed as this section (no new planning document
created).

**Outstanding business configuration**: unchanged from the third
release above — this was a UI-organization-only release and added no
new business decision to make.

## 14. Fifth Release — BI Forms Library, Multilingual Emails, Message Attachments & Staging Additions (2026-10-19)

Authorized and executed 2026-10-19 per the owner's explicit "controlled
production release" directive: publish the latest verified work from
`claude/fis-website-planning-r52sii` without enabling real checkout,
payment collection, or any priced/active offering.

### Scope of this release

Relative to what is actually live today (Worker at commit `eebc281`,
`main`/published site at `604ee6d` — one release behind the live Worker,
by the fourth release's own deliberate, documented choice not to publish
a Worker-only change to the public site): the real new content is BI
Forms Library's full integration (3 additional form-engine mappings —
`BOC04.QF.001`, `CGAF-003-Rev 2`, `BOC04.QF.002` — plus 7 already-linked
forms promoted from staff-manual to customer self-service
`document_automated`), multilingual transactional emails (6 languages),
secure message attachments, an official-blank-form preview link on
catalogue cards, and the private staging environment (additive-only,
inert for production — see below). It also carries forward the guest-
checkout email fix from the immediately preceding task: `handleBeginCheckout`
previously reported "Check your email" success unconditionally, regardless
of whether the email actually sent; a new staff-only "Resend verification
email" action (already committed, `810a80b`) now falls back to displaying
a fresh link when a real send genuinely fails, instead of silently losing
the token — a correctness fix, not staging-specific, since the same
masking defect would have hidden a real production Resend outage too.

### Release-critical blocker checks

1. **Guest-confirmation-email failure: staging-specific or also
   production-affecting?** Root cause (`RESEND_API_KEY` absent) is
   staging-only — production already has this secret set (confirmed in
   the first release's own execution record, §10, and unchanged since).
   The masking defect in the success response was NOT staging-specific
   and is now fixed (above), independent of which environment's
   `RESEND_API_KEY` state triggers it.
2. **Production secrets / email configuration present?** Yes — no new
   secret or binding is required by anything in this diff.
   `worker/src/lib/email.js`'s new functions reference only
   `EMAIL_FROM`/`EMAIL_REPLY_TO`/`STAFF_NOTIFICATION_EMAIL`/
   `RESEND_API_KEY`, all already live in production's default
   environment. `wrangler.toml`'s diff against the currently-deployed
   commit (`eebc281`) is a pure append of a new `[env.staging]` block —
   confirmed via direct diff, zero bytes changed above the append point,
   so nothing in the production environment's own config is touched.
3. **Can the deployed Worker generate the final official PDF without
   exceeding CPU limits?** Directly tested, not assumed: Journey 12 (new
   this release, exercises the representative newly-automated form,
   `CCS-A-NTSP-2016`, end to end through guest checkout → questionnaire →
   payment → staff review → Approve → final PDF) initially failed —
   investigated and found to be a test-fixture data bug (the test's own
   generic field-filler supplied a 9-character placeholder into 2/3/4-
   character date-of-birth boxes, correctly tripping the existing
   overflow guard — the application behaved correctly). Fixed the test
   fixture only (no application code changed) and reran: **Approve now
   completes successfully in a real local Workers runtime, full journey
   in 42s**, with no CPU-time error. This directly supersedes the
   staging plan's earlier, inconclusive "hit a `wrangler dev`-local CPU
   constraint" note for this same step. Residual, bounded risk: the 3
   newly-mapped multi-page forms (`BOC04.QF.001`, `CGAF-003-Rev 2`,
   `BOC04.QF.002`) have not themselves had a real Approve click timed —
   but since catalogue stays fully inactive in this release (below), no
   customer order can reach Approve for any service, so this has zero
   production exposure until a specific service is later activated.
   **Recommendation, not a blocker**: before activating any of those 3
   specific offerings, click Approve once on a real test submission
   (staging already provides a real, non-local Cloudflare Worker for
   this) to confirm.
4. **Customer data / payment evidence / official BI documents still
   protected?** Spot-checked (not re-audited from scratch) the new
   routes: `messages.js`'s attachment upload/download and
   `biFormsCustomer.js`'s submission/document routes all still enforce
   the existing `requireAuth`-then-ownership pattern (401 unauthenticated,
   403/404 on cross-client access, staff-only `staff_pdf` kind never
   customer-downloadable) — consistent with, not a departure from, the
   existing, previously-audited security model.

### Other findings

- All 6 new migrations (`0017`–`0022`) are purely additive — verified by
  direct read of every file: no `DROP`/`DELETE`/`TRUNCATE`/rename, and
  every row they touch or insert stays `active = 0` /
  `offering_status = 'draft'`. `lib/checkout.js`'s `setOfferingStatus()`
  still structurally refuses activation without an approved, non-zero
  price — catalogue safety is enforced in code, not merely by omission.
- The new "Preview Official BI Form" catalogue-card button
  (`checkoutPublic.js`'s `hasOfficialFormPreview`) is gated entirely on
  the live, currently-empty active-catalogue API response — with 0
  active offerings, it is not rendered anywhere a real visitor can reach
  it in this release, confirmed by tracing every place it's referenced
  (only inside the dynamically-populated catalogue-card loop; no static
  per-service page renders it unconditionally).
- Known, pre-existing, gracefully-degrading gap (unchanged by this
  release, carried forward from `docs/FIS_SMART_FORMS_HANDOVER.md`):
  production's R2 `fis-bi-forms-library` bucket still lacks
  `backgrounds/<formId>.png` for all 14 forms. The customer-facing live
  preview feature returns a clear HTTP 501 (not 500, not a crash) when
  this happens, and the final staff-generated PDF does not depend on
  this object at all (confirmed by direct code read) — so this is an
  operational task for later (upload the 14 PNGs before relying on the
  live-preview feature), not a release blocker.
- `functions/_middleware.js` (new) only ever executes on the Cloudflare
  Pages staging project; GitHub Pages (production's actual host) has no
  `functions/` concept and `deploy.yml` never uploads that directory —
  confirmed by direct read of both files.
- `scripts/set-staging-api-base.js` is invoked only by the new
  `build:staging` npm script; the production `deploy.yml` workflow runs
  the original `npm run build`, unchanged — confirmed by direct read.

### Tests run

- `npx vitest run` (worker, full suite): **342 passed, 2 skipped, 4 todo**
  — 0 failures. (An initial run showed 118 false failures, traced to a
  stray local `worker/.dev.vars` file left over from the prior task's own
  testing, overriding `PUBLIC_SITE_URL`; removed, and confirmed not a
  tracked/committed file.)
- `npx playwright test` (all e2e journeys, including two new ones added
  this release — Journey 12 automation-first, Journey 13 overflow guard
  + `CGAF-003-Rev 2` real-PDF regression): full suite passed after the
  Journey 12 test-fixture fix above; the other transient failure (Journey
  6) was confirmed to be load-related flakiness, not a regression — it
  passes cleanly every time run in isolation.

### Release plan (as executed)

1. **Backup production D1** (`wrangler d1 export fis-backend --remote`),
   same routine precaution as every prior release.
2. **Apply migrations** `0017` → `0022`, in that exact order, against
   the remote `fis-backend` D1 database, before touching the Worker —
   same expand-first safe-migration practice as every prior release.
3. **Deploy the Worker** (`cd worker && wrangler deploy`, bare, no
   `--env`) from the dev branch's working tree at the commit approved
   for release. No new binding or secret is required.
4. **Fast-forward `main`** to the same commit and push, so `deploy.yml`
   rebuilds and republishes the static site via GitHub Pages — a clean
   fast-forward is possible exactly as in releases 1–3 (not release 4,
   which deliberately skipped this step); confirm with
   `git merge-base --is-ancestor origin/main <release-commit>` immediately
   before pushing.
5. **Smoke test**, mirroring every prior release's own pattern: public
   catalogue API returns exactly the set of services already active
   before this release (by the time of execution, that was 1 —
   `svc-travel-records`, activated by the owner between the fourth and
   fifth releases, see the Execution Record below); a known draft/new
   offering ID still 404s directly; Staff Portal and its new routes
   still return the Cloudflare Access challenge (302), not a 500;
   homepage and `/instant-services/` 200 in all 6 locales; no real
   payment, refund, booking, catalogue activation, or customer email
   during this pass.

### Rollback procedure

- **Worker code**: `wrangler rollback <version-id>` to the last known
  live version (`9d755339-fe08-4acb-aeef-d73185eaf9f5`, from the fourth
  release — reconfirm the actual current version via
  `wrangler deployments list` immediately before deploying, in case
  anything changed since this document was written).
- **D1 migrations**: none of the six are destructive — rolling back the
  Worker simply leaves the new tables/columns unused again. As with
  every prior release, the real rollback risk is new legitimate data
  created in the new tables/columns after go-live (a real order against
  a newly-automated form, a real message attachment) — never restore
  the pre-migration export over that without a separate, deliberate
  recovery decision.
- **Static site**: revert the fast-forward on `main` (or push the prior
  commit) and let `deploy.yml` redeploy; GitHub Pages' own deployment
  history is a second fallback.
- **Priority if anything goes wrong**: protect the original enquiries
  system above all, exactly as every prior release's rollback plan has
  stated — it is the one thing already confirmed in continuous real use.

### Outstanding business configuration (unchanged, plus one addition)

Which draft offerings to sell and at what price, Airport VIP package
pricing/activation, the real QR Ph payment image, the payment-
verification/refund staff-permission recommendation, and the actual
Express/Regular prices and lead times per document offering — all
unchanged from prior releases, none populated or activated by this one
either. **New**: before activating any of the 3 newly-mapped multi-page
offerings specifically, upload the 14 missing `backgrounds/<formId>.png`
objects to the production `fis-bi-forms-library` R2 bucket (restores the
live-preview feature; not required for the final document itself) and
perform one real Approve click against a test submission for that
specific form.

### Execution Record

Explicit written authorization for the deployment described above was
received from the owner on 2026-10-19, covering steps 1–6 of this
section in full, subject to the same non-negotiable restrictions
already enforced in code (draft/inactive catalogue, no real payment
collection) plus an explicit instruction to stop and report rather than
improvise if anything unexpected was found.

**Release commit**: `98609c5` (same commit this document already
describes; no code changed between approval and execution).

#### Step 1 — Baseline re-confirmed at execution time, one finding

`main` unchanged at `604ee6d`; dev branch at `98609c5`; clean
fast-forward reconfirmed. Live Worker version reconfirmed as
`9d755339-fe08-4acb-aeef-d73185eaf9f5` (matching the fourth release
exactly — no unexpected deploy). D1 `migrations list` showed exactly
the 6 expected pending migrations, nothing more.

**Unexpected finding, investigated before proceeding**: production row
counts had grown since the fourth release's own baseline —
`checkout_services` active count was **1** (not 0) and
`checkout_orders` was **2** (not 0), with `clients`/`applications`/
`audit_log` grown correspondingly. Investigated directly (not assumed):
the active row was `svc-travel-records`, priced ₱3,880 regular /
₱7,880 express, `updated_at = 2026-10-16 13:27:30` — six minutes after
the fourth release's own deployment timestamp — with 2 `draft`-status
orders created 39 seconds apart shortly after, both never paid. This is
the owner's own real activation/testing of the live catalogue between
releases, not an application defect, and not touched by this release's
migrations (which don't reference `svc-travel-records` at all). Per the
owner's explicit instruction after this was reported: left completely
untouched for the remainder of execution.

#### Step 2 — Production backup

`wrangler d1 export fis-backend --remote`: **107,910 bytes**, 36
`CREATE TABLE` statements, SHA-256
`29545d75ade71d84e0062129ec7a9ee5a1b522da27cca4d20687caf393c98eb8`.
Every table's row count cross-checked against a direct live query taken
immediately beforehand and matched exactly, including the unexpected
`svc-travel-records`/2-orders state above (`enquiries`=7, `clients`=3,
`staff`=1, `applications`=6, `audit_log`=50, `checkout_services`=19,
`checkout_orders`=2). Stored outside the repository (session
scratchpad), never committed.

#### Step 3 — Migrations applied

`wrangler d1 migrations apply fis-backend --remote` applied all 6 ✅.
`migrations list` afterward: "No migrations to apply." Post-migration
verification: every pre-existing row count unchanged
(`enquiries`=7, `clients`=3, `staff`=1, `applications`=6,
`checkout_orders`=2); `checkout_services` grew from 19 to **20**
(exactly migration `0019`'s one new draft row); active-service count
still exactly **1** (`svc-travel-records`, unchanged) — a direct
`unexpected_active` query (active rows excluding `svc-travel-records`)
confirmed **0**.

#### Step 4 — Worker deployed

`wrangler deploy` (bare, no `--env`) from `worker/`. **Version ID
`dbe186df-7ed4-46b9-a42b-93692d844397`**. Bindings confirmed in the
deploy output: `DB`→`fis-backend`, `CLIENT_FILES`→`fis-client-files`,
`BI_FORMS_LIBRARY`→`fis-bi-forms-library`, `AI`, all existing
Access/email environment variables unchanged, route
`api.foreignimmigration.ph/*` unchanged. `RESEND_API_KEY` untouched (a
secret, never touched by `deploy`).

#### Step 5 — Website published

`main` fast-forwarded `604ee6d` → `98609c5` and pushed (confirmed
fast-forward-only via `git merge-base --is-ancestor` immediately
before). GitHub Actions "Build and Deploy" run
[`39273990411`](https://github.com/foreign-imm-ph/foreign-immigration-website/actions/runs/39273990411)
triggered automatically and completed with `conclusion: success`.

#### Step 6 — Production smoke tests

- Public catalogue API: still returns exactly `svc-travel-records` —
  nothing newly activated by this release's migrations or deploy.
- New draft rows from this release (`svc-cgaf-work-visa`, `svc-ntsp`):
  direct access returns **404** — not exposed, not purchasable.
- Staff Portal (`/staff/enquiries/`) and the new catalogue admin route:
  both **302** (Cloudflare Access challenge) — alive, still protected.
- Customer-auth route (`/api/qr-ph-image`): **401** — unchanged.
- Homepage, `/instant-services/`, `/client-portal/`, `/portal/login/`:
  **200**.
- `/instant-services/` in all 6 locales (en/ja/zh-cn/zh-hant/ko/vi):
  **200**.
- Original FIS logo: **200**, unchanged.
- Live `instant-services-catalogue.js` fetched from production and
  confirmed to contain the new preview-button strings — the actual new
  build is being served, not a cached prior version.
- No real payment, refund, booking, catalogue activation, or
  unsolicited customer email was created or sent during this
  verification.

#### Step 7 — This document

Updated and committed as this section.

**Outstanding business configuration**: unchanged from the list above —
nothing here activates, prices, or approves anything new. The owner's
own `svc-travel-records` activation predates this release and was left
exactly as found.

## 15. Sixth Release (PLANNED — prepared, not executed; pending owner approval)

Prepared during the December 2026 autonomous session (see
`docs/FIS_DECEMBER_2026_RESUMPTION.md`). **Nothing here has been
executed**: no production deploy, upload, migration or merge.

### Baseline at preparation time (read-only checks, 2026-12-11)

- Production Worker `dbe186df-7ed4-46b9-a42b-93692d844397` (built from
  `98609c5`); `main` at `8050afd`; no pending D1 migrations; staging
  Worker `7f5dd489-3d29-4ce3-ac85-540825a379ef` (pre-dates the DPI fix).
- Catalogue: 0 active offerings. `svc-bi-clearance` and
  `svc-travel-records` are priced but `paused`; the other 18 are draft
  and unpriced. 3 draft checkout orders, 0 non-draft. Left untouched.
- All 14 `backgrounds/<formId>.png` objects still absent from production
  R2 (`fis-bi-forms-library`).

### What this release publishes

No D1 migration. Worker and site changes, all on
`claude/fis-website-planning-r52sii`:

| Commit | Change | Ships in |
|---|---|---|
| `593c4ec` | Live preview renders at 144 DPI (300 DPI crashed the Worker on 2-page forms) | Worker |
| `b7a4778` | Preview panel: no stray "Official Form Preview" label; enlarge overlay closable (button/Escape/backdrop); mobile collapse | Site |
| `1f9fbe4` | Approval checks the preview background exists **before** writing anything | Worker |
| `7cac4b3` | Middle name/aliases optional; DD/MMM/YYYY date inputs | Worker (form configs) + Site |
| `ca42e78` | Missing required fields marked in place and focused | Site |
| `c5e9939` | Honest email outcome on guest checkout; login errors no longer shown as "link sent"; request loop and stale-submit fixes | Worker + Site |
| `3240df3` | Staff home "Needs your attention" summary | Worker |
| `22c8625` | Language kept through email verification; landing page localized | Worker + Site |
| `489a33c` | Customer emailed when staff verify an order payment (as the payment screen already promises) | Worker |
| `75e90f6` | Client Portal status labels no longer appear in the old language after a language change (race fixed) | Site |

### Required assets

The 14 backgrounds regenerated at 144 DPI from the private originals
(never committed). Regenerate on demand:

```sh
# originals: read-only from production R2 (any R2-read token)
for f in CCS-A-CDR-2016 2014-13-002 2014-13-006 CCS-A-NTSP-2016 2014-08-015 2021-03-001 2014-01-011 ADM05.QF.001 ARD04.QF.003 IRD04.QF.004 BOC04.QF.001 "CGAF-003-Rev 2" CGAF-002-Rev3 BOC04.QF.002; do
  npx wrangler r2 object get "fis-bi-forms-library/originals/$f.pdf" --remote --file "$ORIG/$f.pdf"
done
FIS_BI_ORIGINALS_DIR="$ORIG" node bi-forms-library/engine/scripts/generate-blank-backgrounds.js "$BG"
```

Uploading needs an **R2-write** token (the December token is read-only:
writes return 403):
`npx wrangler r2 object put "fis-bi-forms-library/backgrounds/<id>.png" --remote --file "$BG/<id>.png" --content-type image/png`

### Order (it matters)

1. **Recommended first, on staging**: deploy the branch
   (`cd worker && wrangler deploy --env staging`; site: `STAGING_API_BASE="https://staging-api.foreignimmigration.ph" npm run build:staging`
   then `npx wrangler pages deploy _site --project-name=fis-staging --branch=claude/fis-website-planning-r52sii --commit-dirty=true`, per
   `docs/FIS_STAGING_PLAN.md` §7), upload the 14 backgrounds to
   `fis-bi-forms-library-staging`, then in the real staging site open
   one single-page and one 2-page form's questionnaire (preview renders,
   enlarge/close works) and click Approve once on a 2-page submission.
   This is the only remaining check on real Cloudflare infrastructure.
2. Production Worker: `cd worker && wrangler deploy` (no `--env`).
3. Upload the 14 backgrounds to production R2. **Not before step 2**:
   the current Worker sizes its canvas at 300 DPI whatever background
   it is given, so the 2-page crash would remain.
4. Site: fast-forward `main` to the release commit and push (GitHub
   Pages rebuilds). Independent of 2–3: the new pages tolerate the old
   API and vice versa.

No D1 backup is strictly required (no schema or data change), but take
the routine export anyway.

### Smoke tests

- Catalogue API still lists 0 active offerings; Staff Portal still 302
  (Access); `/api/qr-ph-image` still 401; homepage and
  `/instant-services/` 200 in all six languages.
- `/staff/` shows the "Needs your attention" row (authenticated owner).
- With a test offering on staging (or the owner's own first live order):
  questionnaire live preview renders; a forced-empty required field is
  highlighted; Approve succeeds.

### Rollback

- Worker: `wrangler rollback dbe186df-7ed4-46b9-a42b-93692d844397`, **and
  delete the 14 uploaded backgrounds** (the old Worker would composite
  them at 300 DPI and could crash on 2-page forms again). That restores
  today's state exactly.
- Site: revert the `main` fast-forward; GitHub Pages redeploys.
- No data migration to undo.
