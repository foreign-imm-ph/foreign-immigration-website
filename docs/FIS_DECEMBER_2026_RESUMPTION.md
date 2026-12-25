# FIS — December 2026 Resumption Handover

Autonomous session, 11–12 December 2026, on `claude/fis-website-planning-r52sii`.
Supersedes the "Exact next steps for Saturday" in `FIS_SMART_FORMS_HANDOVER.md`
(October); the release plan is `FIS_PRODUCTION_INTEGRATION_AND_RELEASE.md` §15.

## Update 8 — 25 December 2026: round-4 owner decisions implemented, on staging (owner acceptance NOT complete)

All eight owner decisions (A–H) and eight corrections are implemented and on
staging: Worker `88308128-ac1a-424a-9b73-e63402f17ec8`, Pages `84d17a67`,
migration 0024 applied to staging D1, five customer backgrounds replaced in
staging R2 (old ones backed up). Details, status per requirement and
regression results: `FIS_STAGING_ACCEPTANCE_DECEMBER_2026.md` → Round 4;
architecture: `FIS_INTERACTIVE_FORM_ARCHITECTURE.md` §13.

To resume:
- Stages are now customer submission → staff review → ready for final
  approval → approved for preparation → ready for BI filing. Approval takes
  no tick boxes; filing requirements are completed one by one afterwards.
- Staff amendments never require the customer to sign again; signature
  provenance and "signature stands / re-executed offline" decide what prints.
- Owner to enter the real accreditation and representatives in Staff Portal
  → Accreditation & Representatives (nothing was invented or seeded).
- Not done (needs people): real Safari/iPhone test, native-speaker review,
  paper legibility check of the condensed IRD04 consent line, BI acceptance.

## Update 7 — 20 December 2026: round-3 refinements implemented, on staging (owner acceptance NOT complete)

The owner's 18 consolidated refinements (uniform two-per-box typography,
adaptive printed names and signature placement, continuous fields, field
mapping, editing, passport wording, assistance/validation, Travel Records,
additional children, representative line, dates, guidance, processing
option, staff readiness and approval safeguards, languages) are implemented
as shared rules, verified locally with the real form assets and fictional
data, and deployed to **staging only** (Worker `614b6499-…`, Pages
`624f2ce0`). Doing so also found and fixed real mapping defects (signature
lines on five forms, ADM05 dates, NTSP phone boxes, four short grids, the
CGAF-003 signature pointed at a BI-only line). Full record:
`FIS_STAGING_ACCEPTANCE_DECEMBER_2026.md` § "Round 3".

**RESUME POINT:** the owner's next manual acceptance pass on staging (Round 3
test steps, fresh links in the session) and the seven owner decisions listed
there. No new migration this round; production still needs migration 0023
from round 2 when the sixth release is approved. CI: green on the final round-3
code commit `ba6811f`.

## Update 6 — 18 December 2026: owner UAT corrections implemented, on staging (owner acceptance NOT complete)

The owner tested BOC04.QF.001 and 2014-13-006 on staging (Safari, macOS) and
sent 13 consolidated corrections. All are implemented as shared engine /
renderer / server rules (all 14 forms), verified locally with the real form
assets and fictional data, and deployed to **staging only**. Full record —
correction matrix, the Travel Records root cause, verification, deployment,
fresh test links and the decisions still needing the owner — in
`FIS_STAGING_ACCEPTANCE_DECEMBER_2026.md` § "Round 2".

**RESUME POINT:** the owner resumes manual acceptance testing on staging
(Round 2 section, test steps and links). Then fix only genuine release-
blocking defects; the sixth production release follows only on explicit
owner approval. New for production when approved: migration
`0023_bi_form_passport_and_signatures.sql` (staging got the same SQL applied
directly — its `d1_migrations` table is empty, see Update 5), the
`SESSION_COOKIE_HOST_ONLY` var stays staging-only, and no R2 asset changed
in this round.

## Update 5 — 15 December 2026: deployed to STAGING, smoke-tested (production untouched)

Staging Worker `fis-backend-staging` version `d8f6391f-74b6-4824-99b2-1c3b0b4ebce4`,
Pages `fis-staging` deployment `6f1e8185`; 28 backgrounds uploaded to
`fis-bi-forms-library-staging` and verified (28/28); smoke tests 27/27. A pre-existing
staging cookie defect that blocked every customer sign-in was fixed (`2f188c7`,
staging-only var). Full record, owner test steps, commercial readiness and rollback:
`FIS_STAGING_ACCEPTANCE_DECEMBER_2026.md`. Next: owner acceptance on real devices, then
owner approval of the sixth production release.

**Paused 15 Dec 2026 (evening) at the owner's request. RESUME POINT:** the owner runs
staging acceptance (§5 of the acceptance doc) using the ten single-use sign-in links
handed over in the session (stored in staging D1, valid until about 22 Dec 2026).
Then fix only genuine release-blocking defects found, redeploy staging if needed, and
prepare the sixth production release, executed **only on explicit owner approval**.
State frozen at pause: branch head `8e9c8f7` (plus this note); staging Worker
`d8f6391f-74b6-4824-99b2-1c3b0b4ebce4`; Pages `6f1e8185`; 28 staging backgrounds verified;
5 `staging-test-interactive-*` services active on **staging only**; production untouched
(0 active services, `main` at `8050afd`). Open items: classic live-preview CPU limit
(non-blocking), owner-only staff/approval/PDF and payment checks, real Safari/iPhone,
native-speaker review, real email delivery. The session scratchpad (private manifest,
local asset copies, token file) is ephemeral and may be gone; regenerate per
`FIS_INTERACTIVE_FORMS_DEPLOYMENT.md` if needed. The R2 objects themselves are in staging.

## Update 4 — 15 December 2026: final corrections after acceptance (dev branch, now on staging — see Update 5)

The owner accepted the 14-form development implementation, subject to
final corrections. All of them are implemented. Nothing was deployed,
uploaded, migrated or merged, and the Cloudflare token stays read-only.

**Commits:**

| Commit | Content |
|---|---|
| `341b974` | Approval completeness, government-only fields, stale answers |
| `20993eb` | Staff corrections, conditional ACR/ICR, completeness UI, mobile/multilingual |
| `4b7f901` | Linguistic fixes and review record |
| `4772436` | Customer asset redaction; public preview no longer serves originals |
| `99569e1` and later | Documentation |

**Owner decisions, as implemented:**
- NTSP keeps its blanks.
- ARD04: the six N/A fields need explicit confirmation.
- 2021-03-001: ACR/ICR is conditional on non-printed applicability
  questions.
- Application numbers in BI's restricted box, and the IRD04 evaluator
  line, are government-only, enforced in the backend.
- Customer backgrounds exclude government-only portions at asset level.
- The linguistic review is recorded in
  `FIS_INTERACTIVE_FORMS_LINGUISTIC_REVIEW.md`, with native review
  pending.

**Other corrections:**
- Approval is blocked server-side (on both staff paths) until mandatory
  answers are present, help requests are resolved and N/A decisions are
  confirmed. "Leave blank" is gone on "write N/A" forms.
- Staff can correct repeatable rows and yes/no answers, including the
  answers they govern. The original submission is snapshotted, and the
  correction basis is audited.
- Stale conditional answers are never printed.
- Mobile and multilingual fixes:
  - translated labels moved off the form
  - panning and pinning corrected
  - no gap between section and sheet
  - sheet layout reworked
  - choice cards
  - language names in selectors

**Tests (actual):**

| Suite | Result |
|---|---|
| Engine suite (real originals) | 274 tests, 246 pass, 0 fail, 28 skipped (unchanged) |
| Engine unit | 83/83 |
| Worker vitest | 372 passed, 2 skipped, 4 todo |
| E2E, real originals and backgrounds | 47/47: journeys 18; 19 on the 7 forms not re-run earlier in this pass; 1, 6, 8, 9, 10, 12, 13, 14, 15, 16 |
| Journey 19, earlier in the pass, on the 6 directly affected forms | passed |
| CI on `4772436` | success |

**Assets:**
- Regenerated with redaction; the manifest is updated and delivered
  privately.
- They are **not** persistent beyond this session. The reproducible
  regeneration procedure is in `FIS_INTERACTIVE_FORMS_DEPLOYMENT.md` §3.

**Remaining release blockers:**
1. Owner approval of a staging deploy.
2. An R2-write token, or the owner runs the uploads, for 28 objects to
   the staging bucket first.
3. Real-device and WebKit/Safari checks; so far only Chromium emulation
   has been used.
4. Native-speaker review in five languages.
5. Owner approval of the sixth production release.

**Release notes:**
- Submissions already under review on "write N/A" forms will need staff
  to confirm N/A before approval.
- The public blank-form preview requires the customer backgrounds.

## Update 3 — 15 December 2026: rollout to all 13 remaining forms (implemented, not deployed)

**Authorisation:** the owner authorised implementing the remaining 13
eligible forms on the dev branch. Not authorised: the sixth release,
staging deploys, R2 writes and merges. None of those was done. The
Cloudflare token stays read-only.

**Commits** on `claude/fis-website-planning-r52sii`:

| Commit | Content |
|---|---|
| `4795ddd` | All forms enabled, presentations, N/A rules, repeatable rows |
| `fbe525a` | Protected outlines, journey 19, helper fix |
| `8e235d8` | Mobile crop fix |

Then this docs commit.

**Scope:** inventory-reconciled. 14 of the 20 inventoried PDFs have engine
configs (13 new + 2014-13-002); the other 6 are certificates, a
checklist, or forms on hold or without a config.

**N/A:** implemented where the form instructs it (CCS-A-CDR-2016,
ARD04.QF.003; 2014-13-002 already had it). Elsewhere current behaviour is
preserved and 6 owner decisions are recorded in
`FIS_INTERACTIVE_FORM_ARCHITECTURE.md` §7.

**Tests (actual, local):**

| Suite | Result |
|---|---|
| Engine unit | 80/80 |
| Engine suite (real originals) | 246 pass, 0 fail, 28 skipped (re-run before this rollout) |
| Worker vitest | 18/18 in the interactive file; full suite green after fixing an unrelated date time bomb |
| Journey 19, real originals | 13/13 desktop+staff (customer fills the actual form, submits, staff completes and approves, PDF checked); 13/13 mobile after a test fix |
| Journey 18 | passes |
| Classic journeys 1, 8–16 | pass, including 9, 10, 12, 13, 15 with real originals |
| CI on `4795ddd` | 1 failure (journey 16, a test-helper bug), fixed in `fbe525a` |
| CI on `8e235d8` (all journeys incl. 19 on all 13 forms, synthetic mode) | **success** |

- **Unrelated fix:** `airportVipBooking.test.js` hard-coded a departure
  that stopped being more than 120 hours away on 15 Dec, so the test
  turned red. It now uses dates relative to the current time.

**Assets and deployment:**
- 28 confidential PNGs (customer and staff backgrounds) were generated
  locally with a SHA-256 manifest. They are delivered privately, never
  committed.
- Upload, verification and rollback steps are in
  [`FIS_INTERACTIVE_FORMS_DEPLOYMENT.md`](FIS_INTERACTIVE_FORMS_DEPLOYMENT.md).
- No migrations are needed.

**Still open:**
- Real-device and WebKit testing.
- Native translation review.
- Staff editing of repeatable rows and yes/no answers (needs a new
  audited route; a design decision).
- The 6 owner decisions.
- The sixth release.

## Update 2 — 15 December 2026: design refinement (**accepted**)

**Accepted by the owner on 15 December 2026** ("Accept prototype"): the
refined BI Clearance (2014-13-002) prototype — document-first editing,
mobile section crops, staff issue summary and the confirmed-N/A rule.
This acceptance does **not** authorise the rollout to the other 13 forms,
the sixth release, any staging/production deploy, R2 upload or merge;
each still needs separate explicit approval.


**Owner decision (15 Dec).**

- Accepted: the architecture, shared renderer, answer model,
  browser-side rendering and PDF equivalence for 2014-13-002. Also
  approved: keeping the Purpose-line fix on the dev branch.
- Not yet accepted: the visual implementation, or any rollout to the
  other 13 forms.

**Done.** Refined on `claude/fis-website-planning-r52sii`:

| Commit | Content |
|---|---|
| `81a9861` | Document-first editing, mobile section crops, staff issue summary, confirmed N/A |
| `8b5aa22` | Polish |

Then this docs commit. Details are in
[`FIS_INTERACTIVE_FORM_ARCHITECTURE.md`](FIS_INTERACTIVE_FORM_ARCHITECTURE.md)
§3, §4 and §4a.

- **Customer:**
  - No permanent question list.
  - Typing goes into the official boxes, with a compact contextual
    editor for the selected field.
  - The form is integrated into the checkout card at document width;
    "Application Form" wording in six languages.
- **Mobile:**
  - Only the active section of the actual form, at a readable zoom.
  - The form view follows the caret; the page never scrolls sideways.
  - The bottom sheet stays above the keyboard.
  - The whole form at review.
- **Translations:** the customer's language first, the English label
  once.
- **Staff:**
  - Click-to-edit on the form, with a sticky issue summary.
  - Assistance requests can be resolved without changing the value; the
    resolution is audited (keys only) and stays visible as history.
  - Approve is gated on unsaved changes and outstanding issues.
- **N/A (2014-13-002 only):** printed only for a blank field explicitly
  confirmed not applicable (by the customer or staff), at approval.
  Unanswered fields stay blank.

**Tests (local, actual):**

| Suite | Result |
|---|---|
| Engine unit (layout + N/A) | 79/79 |
| Engine suite (real originals) | 274 tests, 246 pass, 0 fail, 28 skipped (unchanged) |
| Worker vitest | 365 passed, 2 skipped, 4 todo |
| Journey 18 (6 tests incl. 320 px phone and equivalence) | 6/6 with real assets; 6/6 synthetic |
| Journeys 1, 6, 8, 12, 14, 16 | pass; 9 and 10 skip without originals |
| CI on `81a9861` | success |

- **Equivalence after refinement:** identical answers and field values,
  PDF text identical, 0 differing pixels.

**Blockers and limits:**

- No WebKit/Safari build here, and no real devices. Mobile was checked by
  Chromium emulation only (Pixel 7; iPhone SE-class at 320 px), so
  on-screen-keyboard behaviour is unverified.
- Translated hints still need native review.
- The government-area outlines are approximate.
- Repeatable groups (2014-13-006) still cannot be edited in place.
- Staging and production deploys, and R2 uploads, are still not
  authorised. The `staff-backgrounds/` asset is not yet in any bucket.

Stopped here for acceptance — accepted 15 December 2026; no further work started.

## Update — 15 December 2026: interactive official-form prototype

Status: **built, awaiting owner acceptance. Stopped here** as instructed.
No rollout and no sixth release have been done. Nothing was deployed,
uploaded, merged, migrated or activated. Only fictional data was used.
The architecture, assessment, extension plan and owner test steps are in
[`FIS_INTERACTIVE_FORM_ARCHITECTURE.md`](FIS_INTERACTIVE_FORM_ARCHITECTURE.md).

- **Commits:**
  - `f3b68d6`: renderer, layout builder, Worker routes, staff editor,
    tests, and a fix for the blank Purpose line.
  - `15f9a12`: equivalence test.
  - Then this docs commit.
- **Scope:** `svc-bi-clearance` / form 2014-13-002, customer (desktop and
  mobile) and staff. Approval and the final PDF work through the existing
  code path. The classic questionnaire stays as the fallback.
- **Production-relevant fix:** staff-entered Purpose printed blank on the
  staff PDF for 2014-13-002, CDR, NTSP and 2014-08-015 (`wrappedPairs`).
  It is fixed on the dev branch and needs release approval.
- **Tests (local):**
  - Layout unit tests: 76/76.
  - Worker vitest: 363 passed, 2 skipped, 4 todo (35 files).
  - Journey 18 with the real original and backgrounds: 5/5, and 5/5 again
    with synthetic assets (CI mode).
  - Journeys 6, 8, 12, 14 and 16 pass; journey 15 skips without assets.
  - Journey 12 failed once locally because a stale original was left in
    the local R2 state from earlier real-asset runs. It passed once that
    was removed. Journey 18 now clears its own stale copy.
  - Equivalence, classic vs interactive: identical answers, field values,
    PDF text, and 0 differing pixels.
- **New confidential asset type:** `staff-backgrounds/<id>.png`, a full
  official page for staff only. Generate it with
  `generate-blank-backgrounds.js --staff-full-page`. Never commit it.

## State

| | |
|---|---|
| Production Worker | `dbe186df…` from `98609c5` (fifth release) — unchanged since October |
| `main` / site | `8050afd` — unchanged |
| Staging Worker | `7f5dd489…` (October) — not redeployed (no R2-write access, see blockers) |
| Dev branch | `75e90f6` (last code commit) + this handover; all pushed, working tree clean |
| Production catalogue | 0 active; `svc-bi-clearance` + `svc-travel-records` priced but paused; 18 drafts unpriced. Untouched. |

Nothing was deployed, uploaded, merged, migrated, activated or repriced.
Production was only read (deployment list, migration list, row counts,
catalogue snapshot, and the 14 BI originals, downloaded read-only to the
session scratchpad and never committed).

## Changes (each verified, committed and pushed)

| Commit | Problem → root cause → fix | Evidence |
|---|---|---|
| `b7a4778` | **Dark grey overlay / stray "Official Form Preview" label** (owner-reported). (1) `.portal-bi-form-preview-img {display:block}` overrode `hidden`, so an unavailable preview rendered a broken image + alt text; (2) the enlarge overlay covered its own close control — no button/Escape/backdrop; (3) mobile "Hide preview" toggle was CSS-hidden once expanded. Fixed all three; enlarge disabled until an image exists; dialog semantics + focus return; close label ×6 languages. | New journey 14: 3/3 pass, 3/3 **fail on the pre-fix code**; pre-fix screenshot reproduces the report. |
| `ed4f02d`, `f8047dd` | October left `CGAF-002-Rev3`/`CGAF-003-Rev 2` 2-page previews **inferred** safe, never tested. New journey 15 renders all four 2-page forms + a control with the real 144 DPI backgrounds (gated on `FIS_BI_BACKGROUNDS_DIR`, never committed). | 5/5 pass with real assets; 5 skipped without. |
| `1f9fbe4` | **Staff cannot approve any BI form in production today.** Approval wrote the staff PDF + `documents` row, *then* needed the (missing) preview background → 501, never "approved", an orphan PDF per retry. Now checked before anything is generated. Also pinned vitest's `PUBLIC_SITE_URL`/staff bypass so the e2e `.dev.vars` can't break unit tests (cost a debugging cycle twice). | New test: 501, 0 documents rows, still `under_review`. |
| `7cac4b3` | **Middle name + both alias lines required** in 11 of 14 forms (forcing "N/A" onto official forms); BI's own form says "(if applicable)". Now optional with an "(optional)" marker. **Dates**: month is a JAN–DEC dropdown (official code, localized names, old drafts mapped), day/year numeric with maxlength 2/4. | New journey 16 + journeys 8, 14: 8/8; worker BI suites 51/51. |
| `ca42e78` | Missing required field only produced a generic line under the buttons ("fields below" — wrongly placed). Each missing field is now highlighted inline, `aria-invalid`, first one focused. | Journey 16 + 8: 5/5. |
| `c5e9939` | **"We've sent a confirmation link" shown even when the email failed** — `begin` swallowed the failure. Now returns `emailSent` (provider *acceptance*, never claimed as delivery); page shows the address, spam/expiry guidance, Resend (60s cooldown + server rate limit), change-email; or an honest failure screen with retry. Also: login showed "link sent" on 429/400/500; failed application creation re-POSTed in an **endless loop**; a failed draft save submitted the **older** answers; journey 12 failed in any fresh checkout (always approved without the confidential original). | Worker: 3 new outcome tests (no key / provider rejects / accepts). Journeys 1, 2, 6, 12 (with and without originals), 17. |
| `3240df3` | Operator had no view of waiting work. Staff home now opens with counts — new enquiries, order and application payments to verify, BI forms awaiting review, customer messages awaiting reply — each linking to the **existing** list/filter. | New test with decoys asserts exact counts and links. |
| `22c8625` | **Language lost after email verification**: link had no `lang`, landing page defaulted to English and redirected with `&lang=en`. Link now carries the email's language (checkout + staff resend); landing page localized ×6 (old "Instant Checkout" name fixed). | New worker test (`&lang=ja` in the emailed link); journey 17 extended. |
| `489a33c` | Payment screen promises "a confirmation by email once your payment has been verified", but verifying an Order & Book Online payment sent nothing. Now sends the existing six-language payment-confirmation email, once, best-effort. (The separate order-submitted email remains an owner decision.) | New test: verify twice → exactly one email to the client. |
| `75e90f6` | **English status labels inside a Chinese/Korean portal** (and journey 6's long-standing flakiness): the dashboard saved the language preference and loaded applications in parallel; the backend localizes labels from the stored preference, so the load sometimes won. Now loads after the save settles. | The combination that failed earlier: 11/11; journey 6 ×3: 24/24. |
| `ee8f809` | **CI never ran a test** since at least 18 Oct: `ubuntu-latest` became 26.04, unsupported by the pinned Playwright. Test job pinned to `ubuntu-24.04`. | See "Tests". |

Verified, no change needed: final official PDF quality is unaffected by
the DPI change (staff PDF is vector-filled with pdf-lib; only the preview
is rasterized); overflow is warned live and blocks approval (October);
only staff routes can mark a payment `paid`; no token, original, backup or
PDF exists anywhere in git history; all transactional string tables
complete in six languages.

## Tests (final checkpoint)

- Worker vitest: **349 passed**, 0 failed, 2 skipped, 4 todo (34 files).
- Engine (`bi-forms-library/tests/run-all.js`, real originals): **274 tests,
  246 passed, 0 failed, 28 skipped** (pre-existing: no golden reference
  committed for several forms — same as October).
- E2E: every journey touched above run locally (preinstalled Chromium via
  an uncommitted local config, since the container's browser build differs
  from the pinned one) — journeys 1, 2, 6, 8, 12, 14, 15, 16, 17 pass.
  Journey 6's flakiness was a real race, fixed in `75e90f6`.
- CI (GitHub Actions, now able to run): result for the final code commit
  is reported in the session summary.

## Commercial readiness

| Component | Status |
|---|---|
| Public site, catalogue browsing, enquiries | **Ready** |
| Guest checkout, email verification, Express/Regular selection, delivery | **Ready subject to owner configuration** (needs a priced, active offering); real email delivery **not independently verified** |
| Guided questionnaire (14 forms), assisted completion, save/resume | **Ready** once the sixth release ships (usability fixes are on the dev branch) |
| Live official-form preview | **Blocked** in production (backgrounds not uploaded; needs R2-write + release); verified on the local Workers runtime only |
| Staff review → final official PDF approval | **Blocked** in production today (approval fails without backgrounds); fixed path verified locally, pending release + upload |
| Manual QR Ph payment + staff verification | **Ready subject to owner configuration** — confirm the real QR Ph image is set in Payment Settings (not checked this session) |
| Client Portal (status, messages, attachments, six languages) | **Ready**; language-race fix pending release |
| Staff Portal daily operation | **Ready**; "Needs your attention" summary pending release |
| Catalogue configuration (20 offerings) | **Ready subject to owner configuration** (18 drafts unpriced; 2 priced but paused) |
| Delivery tracking, Airport VIP | **Not independently verified** this session (covered by existing journeys 2–5; Airport VIP unpriced) |

## Blockers

1. **No R2-write access.** The December token reads R2 but returns 403 on
   writes, so the 144 DPI backgrounds could not be put on staging (or
   production, which needed approval anyway). Staging therefore still
   runs the October Worker and backgrounds; the DPI fix and approval fix
   are verified on the local Workers runtime only.
2. **Off-form instructions never reach customers.** Every form config has
   customer guidance (photo, ID copy, sign-in-person) in
   `offFormInstructions`, but nothing displays it, so the Documents step
   gives no list of what to upload. Not surfaced: 12 of 14 are marked
   "DRAFT, English only, needs translation and FIS review" — needs owner
   wording approval first (then a small display change).
3. Real email delivery untestable (no provider key on staging/local).

## Owner actions (priority order)

1. **Rotate all three Cloudflare tokens** pasted into chat (two from
   October, one from December).
2. Approve the sixth release (§15) and supply an R2-write token or run
   the two upload loops yourself — staging first.
3. On staging after step 2: open one 1-page and one 2-page questionnaire
   (preview + enlarge/close), and click Approve once on a 2-page form.
4. Approve the off-form instruction wording (blocker 2) — then they can be
   shown on the Documents step in all six languages.
5. Catalogue: for each offering you want to sell — English content,
   Express/Regular prices and business days, then activate. Decide when
   to un-pause `svc-bi-clearance` / `svc-travel-records`.
6. Optional: a `RESEND_API_KEY` on staging to test real email end to end.
7. Carried over: golden-reference sign-off; CGAF-002-Rev3 catalogue
   status; whether to send `sendInstantServicesConfirmation`.

## Resuming

- Fresh container: `npm ci` in `/`, `worker/`, `bi-forms-library/engine/`.
- E2E locally: `worker/.dev.vars` (see `e2e/README.md`). If the pinned
  Playwright's browser build is missing, point `launchOptions.executablePath`
  at a preinstalled Chromium in an uncommitted config (as done here).
- Real-asset tests: re-download originals read-only, regenerate
  backgrounds (commands in §15), set `FIS_BI_ORIGINALS_DIR` /
  `FIS_BI_BACKGROUNDS_DIR`. Never commit either.
