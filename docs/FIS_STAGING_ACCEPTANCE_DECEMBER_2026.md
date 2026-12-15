# Staging deployment and owner acceptance — interactive official forms (15 Dec 2026)

Scope: staging only. Nothing in production was changed (no merge into `main`, no
production deploy, no production R2/D1 writes, no DNS/Access/secret changes, no prices
changed, no emails sent, no payments processed). One read-only `SELECT` of the
production catalogue was run for the commercial-readiness summary below.

## 1. What is deployed

| Item | Value |
|---|---|
| Source | branch `claude/fis-website-planning-r52sii` (34 commits ahead of `main` at the time of deploy) |
| Staging Worker | `fis-backend-staging`, version `d8f6391f-74b6-4824-99b2-1c3b0b4ebce4` (custom domain `staging-api.foreignimmigration.ph`) |
| Earlier deploy this session | `5e95be4d-d2d2-4143-887f-eb0bd78db537` (same code minus the cookie fix in §4) |
| Pre-session Worker version (rollback target) | `7f5dd489-3d29-4ce3-ac85-540825a379ef` (19 Oct 2026) |
| Staging site | Pages project `fis-staging`, deployment `6f1e8185` (`https://6f1e8185.fis-staging.pages.dev`), served at `https://staging.foreignimmigration.ph` |
| Bindings (verified before every write) | D1 `fis-backend-staging` (34eb40c1-…), R2 `fis-client-files-staging`, R2 `fis-bi-forms-library-staging`, `PUBLIC_SITE_URL=https://staging.foreignimmigration.ph`, no `RESEND_API_KEY` (emails no-op) |
| Isolation from production | separate Worker, D1, both R2 buckets and Pages project; production is `fis-backend` / `fis-backend` D1 / non-`-staging` buckets |
| Access | unchanged: the whole staging site and `staging-api…/staff/*` require Cloudflare Access (owner email, one-time PIN) |
| D1 migrations | none applied (none needed). Staging's `d1_migrations` table is empty because staging was built by direct SQL, so `wrangler d1 migrations apply` would try to re-run all 22 — do **not** run it; the 0020–0022 effects were verified present directly |

## 2. Form assets (staging R2 `fis-bi-forms-library-staging`)

- 14 restricted customer backgrounds → `backgrounds/<formId>.png`; 14 full staff backgrounds → `staff-backgrounds/<formId>.png`.
- All 28 were downloaded back after upload and hashed: **28 verified, 0 mismatched** against the private manifest (kept outside the repository).
- Customer and staff images are byte-identical only for 2014-01-011 and 2021-03-001 (forms with no government-only portions); for the other 12 the customer image has the government-only areas painted out at the asset level.
- Previous staging `backgrounds/` (14 files, 19 Oct) were backed up outside the repository before overwrite. `originals/` (14) were left untouched.
- No asset, original, generated PDF, screenshot or credential was committed.

## 3. Staging smoke tests — 27/27 passed (fictional data only)

How: the staging site is behind Access, so the browser tests served the exact `_site`
build directory that was uploaded to Pages under the staging origin, while every API, D1
and R2 call went to the live staging Worker. Chromium only (desktop 1366×900 and the
Playwright "iPhone 13" emulation profile). Fictional customers `…@fis-e2e.test`.

| Area | Result |
|---|---|
| Customer sign-in (magic link) reaches the order page | pass (after the fix in §4) |
| 2014-13-002 (one page) interactive form loads | pass |
| Background served to the customer = manifest **customer** hash, ≠ staff hash; only that one image reached the browser; no staff/original paths in the markup | pass |
| BI Clearance N/A rule: an N/A-eligible field left unanswered blocks "Next"; after choosing N/A the form submits; `__notApplicableFields = [otherName1, otherName2]` stored | pass |
| Full customer submission of 2014-13-002 from the form's fictional sample data → status `submitted` | pass |
| BOC04.QF.001 (two-page source) loads as one 1224×3788 canvas with the **redacted** customer background (manifest hash) | pass |
| Public form preview (`/api/instant-services/catalogue/:id/preview-form`) for 2014-13-002 and BOC04.QF.001: one watermarked page at the customer canvas size, built from the restricted background (never the original) | pass |
| Separation, with another customer's session: their background / layout; encoded traversal; `/original`; `/staff-background` → all 404, never a PDF or staff image | pass |
| `/staff/*` (page, background, editor script) with a customer cookie → 302 to Cloudflare Access login | pass |
| Unauthenticated background request → 401 | pass |
| ARD04.QF.003 phone emulation: section crop, bottom sheet opens, no sideways scroll | pass |
| `/instant-services/` and `/portal/` load; catalogue lists the staging services from the live API | pass |

Not run by Claude (Access one-time PIN goes to the owner's email; changing Access was
excluded): **staff corrections, approval, generated PDF and restricted customer copy on
staging**, and the real **payment** step. These are owner steps in §5. The same paths
pass locally with the real originals (journeys 18/19: 47/47, worker 372 tests).

## 4. Defects found during staging testing

1. **Fixed — no customer could sign in on staging (pre-existing).** The Worker derived the
   session-cookie `Domain` from `PUBLIC_SITE_URL`, giving `Domain=.staging.foreignimmigration.ph`
   on responses from `staging-api.foreignimmigration.ph`; browsers reject that cookie. New
   optional var `SESSION_COOKIE_HOST_ONLY="true"` (set only in `[env.staging.vars]`) makes it
   a host-only cookie on the staging API. Production behaviour is unchanged
   (`Domain=.foreignimmigration.ph`) and covered by a test. Commit `2f188c7`.
2. **Open, non-blocking for the interactive form — live preview hits the Worker CPU limit on
   large forms.** `POST /api/bi-forms/:id/preview-image` for BOC04.QF.001 with a filled form
   returned Cloudflare error 1102 (CPU time exceeded) on 2 of 4 attempts. The interactive
   editor does not use it; it affects the *classic* questionnaire's live preview (which falls
   back to "preview not available") and the choice panel's silent probe. Present before this
   release. Options for later: raise `limits.cpu_ms` (plan/cost decision), render at lower
   resolution, or drop the probe.

## 5. Owner acceptance — what to test

### URLs

- Site: `https://staging.foreignimmigration.ph` (Access PIN to the owner email first)
- Staff portal: `https://staging-api.foreignimmigration.ph/staff/` → BI forms → open a submission → "Open the interactive official-form editor"
- Customer sign-in: staging sends **no email**, so ten single-use links (one desktop and one
  phone link per form below, valid 7 days) were issued to fictional "Owner Acceptance Tester"
  customers and handed over in the session, not in this repository. Each link can be used once.

### Minimum representative forms (STAGING TEST services, fictional prices)

| Form | Why |
|---|---|
| 2014-13-002 BI Clearance | one page; "write N/A" rules (middle name, aliases) |
| BOC04.QF.001 | two-page source; government-only areas painted out; application number staff/government-only |
| 2014-13-006 | repeatable travel rows; answers not printed on the form; staff row corrections |
| 2021-03-001 | ACR/ICR now asked first ("does this apply?"), gating the on-form fields |
| ARD04.QF.003 | N/A on required fields; long choices as full-width cards on phone |

### Desktop Safari (macOS)

1. Pass the Access PIN; open a **desktop** link. Choose "Fill it in myself".
2. Fill the form in place; switch the language selector once (labels move to the side rail, never onto the form).
3. On 2014-13-002 leave middle name empty and press Next — it must ask for an answer or "Not applicable"; choose N/A and continue. Submit.
4. Check processing option (Express/Regular), review and the payment page appear. Do **not** pay real money; stop at the payment instructions or use the staging test proof upload only.
5. Staff portal: open the submission, start review, open the interactive editor. Check: full form incl. government areas; customer answers marked with what was originally submitted; correct one repeatable row (2014-13-006) and one yes/no answer, choosing a correction basis; save; issue count reaches 0; Approve.
6. Download the generated PDF and the customer copy: answers on the right lines, N/A printed where chosen, nothing in the government-only areas, customer copy restricted.

### Mobile Safari (iPhone)

1. Pass the Access PIN on the phone; open a **phone** link.
2. Tap a row of boxes: the bottom sheet opens with the field's label; the form section stays visible above it; the keyboard does not hide the active field; no sideways scrolling.
3. Use Previous/Next in the sheet, "I'm not sure", and N/A; rotate once; switch language once.
4. Submit and confirm the order continues to the processing option.

### Emulation vs real devices

Everything Claude verified on mobile is **Chromium with an iPhone profile** (layout,
touch events, viewport). It is **not** WebKit/Safari and not a real device: on-screen
keyboard behaviour, Safari's address-bar resizing, date/select pickers, font rendering and
PDF download/opening on iOS remain **unverified until the owner tests on a real iPhone and
a Mac**.

### Language review

Native-speaker review of the zh-CN, zh-Hant, ko, ja and vi wording is **still pending**
(`docs/FIS_INTERACTIVE_FORMS_LINGUISTIC_REVIEW.md`). It has not been done and must not
be described as done.

## 6. Commercial readiness (sixth production release)

| Area | Status |
|---|---|
| Sixth production release | ready to prepare once the owner accepts staging: merge the branch into `main`, deploy Worker + site, upload the 28 backgrounds to production R2 (`docs/FIS_INTERACTIVE_FORMS_DEPLOYMENT.md`, `FIS_TARGET=production`), production must **not** set `SESSION_COOKIE_HOST_ONLY`. No D1 migration needed. Needs explicit owner approval. |
| Catalogue (production, read-only check today) | 20 services, **0 active**. Priced but paused: BI Clearance (Express ₱10,000, 1–2 business days; Regular ₱5,000, 4–7) and Travel Records (Express ₱7,880, 1–3; Regular ₱3,880, 7–14). 18 services have no price or processing times. |
| Supporting documents / off-form instructions | per-form instructions exist in the configs but are not yet shown to customers; wording needs owner approval before display. |
| Express/Regular pricing and times | owner to set for each service to be launched (only the two above are set). |
| Payment | manual QR Ph model (customer uploads proof; staff confirm). No card gateway. Owner to confirm the QR/payee details shown are the live ones before activation. |
| Transactional email | **unverified end to end** — staging has no Resend key, and real delivery (sign-in links, order and status emails, in all six languages) has not been observed. Must be tested in production with a real inbox before taking orders, since sign-in depends on it. |

Minimum before accepting paying customers:

1. Owner staging acceptance (§5), including at least one real-iPhone and one Mac Safari pass.
2. Owner approval and execution of the sixth production release.
3. Choose the launch services; set and approve their Express/Regular prices and times; activate only those.
4. Approve and enable the supporting-document / off-form instructions for those services.
5. Verify real email delivery (sign-in link and order confirmation) to a real inbox in production.
6. One end-to-end production test order with a small real QR Ph payment, staff confirmation and approval, then refund or void it.
7. Native-speaker review before advertising the non-English versions (English can launch first).

## 7. Rollback (staging)

- Worker: `npx wrangler rollback 7f5dd489-3d29-4ce3-ac85-540825a379ef --env staging` (from `worker/`).
- Backgrounds: re-upload the backed-up `backgrounds/` (held outside the repository); delete `staff-backgrounds/` if needed (`wrangler r2 object delete fis-bi-forms-library-staging/staff-backgrounds/<id>.png --remote`).
- Site: redeploy an earlier Pages deployment from the Cloudflare dashboard (`fis-staging` → Deployments).
- Test data: STAGING TEST services `staging-test-interactive-*` (5) can be set `active = 0`; fictional customers use `@fis-e2e.test` addresses.
