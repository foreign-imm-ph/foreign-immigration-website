# Staging deployment and owner acceptance — interactive official forms (15 Dec 2026)

Scope: staging only. Nothing in production was changed (no merge into `main`, no
production deploy, no production R2/D1 writes, no DNS/Access/secret changes, no prices
changed, no emails sent, no payments processed). One read-only `SELECT` of the
production catalogue was run for the commercial-readiness summary below.

## Round 2 — owner UAT corrections (18 Dec 2026)

The owner tested BOC04.QF.001 and 2014-13-006 in Safari on macOS on 16–17 Dec
and reported 13 consolidated issues. All were implemented on the dev branch,
verified locally against the real official form backgrounds and originals
(fictional data only) and deployed to **staging only**. Owner acceptance is
**not** complete; the owner resumes manual testing on staging.

### Root cause of the Travel Records assistance and submission failure

Every cell of a repeatable group (the 2014-13-006 travel table: 3 rows × 8
cells) used the **whole group** (`trips`) as its assistance key. Ticking
"I'm not sure" on one cell therefore added `trips` to `__unsureFields`, and
the renderer marked all 24 cells "FIS will help" and treated the table as
delegated — so the review said "Everything required is filled in". The
server, however, only relaxed the group's *presence* check: its per-row rule
("a started row must be complete") ignored the request and still demanded
the departure date and flight of a trip whose departure had not happened.
Submission was refused ("Please complete all required fields"), producing
the two contradictory messages.

Fix (shared, every form):

- Assistance is recorded **per field / per cell** (`trips[0].arrivalFlight`);
  a date is one logical request (its DD/MMM/YYYY together). The old
  whole-group key is still honoured for the classic questionnaire.
- One rule set (`engine/lib/completeness.js customerSubmissionErrors` +
  `questionnaire-answers.js validateAnswers`) is used by submit, final
  approval and — through an identical client mirror — the review screen;
  a refused submission lists each problem by field.
- A departure that has not happened is **not applicable** (row flag
  `notDeparted`), never missing information or a help request.
- Flight numbers and the day of a travel date are optional; a month or
  year the applicant does not know is delegated per cell; nothing is
  invented. Staff approval stays blocked until each delegated cell is
  filled or explicitly resolved.

### Correction matrix

| # | Issue | Correction | Verified by |
|---|---|---|---|
| 1 | Assistance marked all 24 travel cells; contradictory review; submission blocked | Per-field/per-cell assistance keys; reversible ("Cancel the help request"); answers never cleared; delegated fields exempt at submit only; client and server share one rule; staff see each request labelled by row/cell ("Travel entries — entry 1: Arrival Flight Number"); approval blocked until resolved; unknown (help) vs not applicable (row flag) kept apart | Journey 20 test 1 (the owner's exact scenario); engine `uat-corrections.test.js` 8–11; worker `biForms-uat.test.js` |
| 2 | Typo in the middle needed deleting later characters | Character boxes are backed by an ordinary text input: click any box to place the caret; insert, replace, Backspace, Delete, arrows, Home/End, shift-click/drag selection, copy/cut/paste, double-click; caret and selection drawn where the characters really are; capitals kept for printed fields; phone sheet uses the native input | Journey 20 test 2 (insert at box 3, Backspace, Delete, shift-select + replace) |
| 3 | Rigid one-character-per-box | `engine/lib/char-fit.js` — ONE implementation for the browser editor (customer and staff), the live preview and the PDF: one per box when it fits; otherwise narrow punctuation shares a box and up to two characters share a box, one font size per field (minimum 5 pt), centred and baseline-aligned; `strict` policy keeps passport/ID numbers, dates, phones, TIN, ACR/CRN/SSRN, flight numbers one per box; anything that still cannot fit is reported (approval refused), never cut | Engine tests (pdf-lib width table, pairs at one size, strict, overflow, caret round-trip, renderer = engine); journey 20 test 2 (47-character name in 42 boxes: one size, nothing cut) |
| 4 | E-mail boxes treated as 20-character grids | 13 genuinely unsegmented rectangles reclassified as continuous lines after a pixel audit of all 14 originals (BOC04.QF.001 applicant/reference/petitioner e-mail; BOC04.QF.002 e-mail and eight address lines; 2014-08-015 e-mail); natural spacing, case preserved for e-mail, size reduced to fit, no character limit. CGAF-003 and others keep their real grids | Engine tests; journey 20 (57-character e-mail stored and printed exactly) ; staff PDF |
| 5 | Selections could not be cleared; dates | Choosing the selected option again clears it, plus "Clear selection"; help requests reversible; calendar picker fills DD/MMM/YYYY; real-calendar validation (client = server, incl. future dates of birth); optional dates may stay blank; dates written "N/A" are not judged as calendar dates; official DD MMM YYYY printing unchanged | Journey 20 test 2; engine date tests |
| 6 | FIS-controlled representative information | Method of Application, BI Accreditation Number, Name of Authorized Representative are staff-owned on BOC04.QF.001, BOC04.QF.002, CGAF-002-Rev3, IRD04.QF.004 (and the representative fields of 2014-01-011): removed from the customer questionnaire, shown on the customer's form as "completed by FIS", never accepted from a customer (server drops them on save and at generation); staff pick Method of Application as one validated choice | Worker + engine tests (forged values dropped); journey 20 test 3 |
| 7 | Certification, consent, signatures | Shared certification component (interactive review and classic questionnaire): consent checkbox, printed name prefilled from the answers and correctable, signature pad (mouse/trackpad/touch, clear/redraw), or "sign in person at FIS"; petitioner signs only with their own declaration (optional — otherwise a staff task); each signature stored with consent version, answers hash, IP hash, user agent, time (migration 0023, `bi_form_signatures`), withdrawn automatically if the answers change; staff PDF prints signature over printed name, the signing date, the consent sentence names (applicant; "FOREIGN IMMIGRATION SERVICES") and the consent tick box (BOC04.QF.001/002, ADM05); BI-only areas untouched. No original contains wet-ink, notarial or personal-appearance wording (text checked); 2021-03-001 is a "sworn application" — see decisions | Worker tests (consent, roles, impersonation, binding, in-person); journey 20 test 3 (PDF contains names, consent, signature image) |
| 8 | Passport upload mandatory | "Required now — Passport" panel with its own control (JPEG/PNG/WebP/PDF), progress, success, replace, error; stored privately, confirmed stored before recording, typed `passport_bio`; a generic upload never satisfies it; enforced at submit for interactive and classic; six languages | Worker tests; journeys 18–20 and classic journeys upload through the UI |
| 9 | BOC04.QF.001 alias mapping | Applicant alias rows now start in the first box (48.5 pt, 41 boxes); spouse alias rows moved up one row to their real boxes (248.5–260.5, 236.0–247.5 pt). A pixel audit of every form found and fixed the same first-box/last-box/drift defects on BOC04.QF.002 (names, aliases, passport, profession, phones, TIN), CGAF-002-Rev3, CGAF-003-Rev 2, CCS-A-NTSP-2016 (rows and heights) and ARD04.QF.003 (SSRN); 2014-13-006 aliases were already correct | Engine alias test; journey 20 (first character in box 1; PDF rows) |
| 10 | BOC04.QF.001 more than two children | "Do you have more than two children?" and a repeatable list (name, date of birth) below the family section; never printed on the BI form; staff see every row and a task "prepare the official supplementary form for N additional children" | Engine + journey 20 test 3 (staff task) |
| 11 | Travel guidance and optionality | The owner's guidance before the travel table (six languages); fewer than three rows fine; optional flight numbers and day; not-departed rows; repeatable "Additional trips" below the form (staff task) plus an optional note; institutional / legal questions unchanged | Journey 20 test 1 |
| 12 | Badges, popover, processing option | "FIS will help" labels replaced by a dashed blue outline + corner mark (never over answers or headings), legend shown when used; on screens ≥ 1280 px the field editor sits in a column beside the form, otherwise below the field without flipping over answers; processing-option radio separated from its label (grid with a fixed gap) | Journey 20 test 4; screenshots |
| 13 | Shared corrections, verification | All of the above are shared engine/renderer/server rules, applied to all 14 forms | See below |

### Verification (local, real form assets, fictional data)

| Suite | Result |
|---|---|
| Engine `run-all.js` (real originals) | 274 tests: 246 pass, 0 fail, 28 skipped |
| Engine `interactive-layout.test.js` | 83/83 |
| Engine `uat-corrections.test.js` (new) | 17/17 |
| Worker vitest | 383 passed, 2 skipped, 4 todo |
| Browser journeys (all 73, real assets, incl. new journey 20) | 73/73 passed |
| CI (GitHub Actions, synthetic stand-in assets, no originals) | success on `7ced74c` (job limit raised to 40 min; the earlier cancelled run hit the 20-min limit) |

### Staging deployment (round 2, 18 Dec 2026)

| Item | Value |
|---|---|
| Code | branch `claude/fis-website-planning-r52sii`, commits `61f0147`, `7ffeabb`, `c18231b` (+ this handover) |
| Staging Worker | `fis-backend-staging` version `f449eb1a-93d9-4944-9efb-de90824a8212` (previous round 1: `d8f6391f-…`; bindings re-verified: staging D1 and staging R2 only) |
| Staging site | Pages `fis-staging` deployment `935bf6d5` (`https://935bf6d5.fis-staging.pages.dev`), served at `https://staging.foreignimmigration.ph`; built files identical to source (`char-fit.js`, `interactive-form.js`) |
| Staging D1 | migration `0023_bi_form_passport_and_signatures.sql` applied directly (`documents.document_type`, `bi_form_signatures`) -- staging's `d1_migrations` table is empty, so `migrations apply` is still not used there |
| Staging R2 | no asset changed this round; all 28 backgrounds re-downloaded and re-verified against the private manifest: 28/28 |
| Production | untouched (no merge, no deploy, no production D1/R2/DNS/Access change) |

Staging smoke tests (fictional data, live staging Worker): **29/29 passed**
— customer sign-in; 2014-13-002 interactive form with the customer
background (manifest hash); N/A rule; passport page through its own control;
consent + electronic signature; submission; BOC04.QF.001 two-page redacted
background; separation (another customer's assets, traversal, originals,
staff backgrounds → 404; staff paths → Access login; unauthenticated → 401);
phone emulation; catalogue and portal pages. Plus the owner's exact Travel
Records case through the live staging API: arrival only with one delegated
cell → only `trips[0].departureMonth` / `departureYear` reported; with "not
yet departed" → only the passport and signature remain; the stored help
request is exactly `trips[0].arrivalFlight`.

Fresh single-use sign-in links (7 days, fictional "Owner Acceptance Tester"
customers; one desktop + one phone link each for 2014-13-002, BOC04.QF.001,
2014-13-006, 2021-03-001, ARD04.QF.003) were handed over in the session, not
in this repository.

### What to test (owner, Safari on macOS and a real iPhone)

1. **2014-13-006** — fill trip 1 arrival only; tick "I'm not sure" on one
   cell (only that cell is outlined); cancel it; tick "I have not left the
   Philippines since this arrival"; leave flight numbers blank on trip 2;
   add an additional trip below; review: passport + sign; submit.
2. **BOC04.QF.001** — click into the middle of a name and correct one
   letter; type a very long surname (two per box, one size); a long e-mail
   (one line, exact case); aliases start in the first box; spouse aliases on
   their own rows; "more than two children" → add one; the representative
   block shows "completed by FIS"; review: passport, certification,
   applicant signature (petitioner optional); submit.
3. **Staff portal** (`https://staging-api.foreignimmigration.ph/staff/`) —
   open the BOC04 submission: tasks (supplementary children form,
   petitioner signature), signatures and passport, choose Method of
   Application, enter accreditation number and representative name,
   approve, open the staff PDF (signature over printed name, date, consent
   names, consent tick box).
4. **Processing option** — the radio no longer touches "Express Processing".

Emulation vs real devices: everything above was verified in Chromium
(desktop and the iPhone 13 profile). Safari/WebKit and real-device behaviour
(on-screen keyboard, signature drawing with a finger, date picker, file
picker / camera for the passport photo) still need the owner's real-device
pass. Native-speaker review remains **pending**.


### Decisions genuinely requiring the owner

1. **Representative identity.** Staff enter the BI accreditation number and
   the authorized representative's name per application. Confirm the values
   to use (the site shows "BI Accredited Consultancy · No. CA‑202623557";
   is that the number to print?) — they could then be prefilled for staff.
2. **2021-03-001 (Travel Pass) is a "sworn application".** Electronic signing
   is enabled with a swear/affirm confirmation; confirm BI accepts this, or
   it can be switched to "sign in person" only for that form.
3. **Petitioner signatures** (BOC04.QF.001/002, CGAF-002-Rev3): a petitioner
   who is not with the applicant cannot sign in the applicant's session
   (impersonation guard); FIS arranges it (staff task). A separate signing
   link for the petitioner could be added later.
4. **The customer copy** (the restricted preview) shows the customer's
   answers but not the signatures, the printed signature names, the signing
   date or the consent-sentence names — those are on the staff document
   that is filed. Confirm, or the printed names could be added to the copy.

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
