# Staging deployment and owner acceptance — interactive official forms (15 Dec 2026)

Scope: staging only. Nothing in production was changed (no merge into `main`, no
production deploy, no production R2/D1 writes, no DNS/Access/secret changes, no prices
changed, no emails sent, no payments processed). One read-only `SELECT` of the
production catalogue was run for the commercial-readiness summary below.

## Round 4 — owner decisions and closing corrections (25 Dec 2026)

The owner settled the seven open decisions and listed eight corrections,
under one principle: the customer journey carries no barrier FIS can resolve
after submission. Everything below is implemented on the dev branch,
verified with the real originals and fictional data, and deployed to
**staging only**. Owner acceptance is **not** complete.

### Operational stages (principle 1)

| Stage | Meaning | Who moves it |
|---|---|---|
| Customer submission readiness | passport uploaded, applicant consent + signature (or "sign in person"), required answers given or left to FIS | customer |
| Customer submission accepted — staff review required | blocking items remain: missing answers, FIS-assistance requests, staff-owned fields, passport, unprintable answers | staff resolve |
| Ready for final approval (document preparation) | nothing blocks preparation | staff approve |
| Approved for preparation — filing requirements outstanding | documents generated; signatures to **obtain**, oath to execute, supplementary form to prepare, extra trips to include, names to hand-print | staff mark each done (who / when / note, audited) |
| Ready for BI filing | approved and every filing requirement done | — |

Approval no longer takes tick boxes: acknowledging a requirement is not
completing it, so requirements stay open after approval until marked done
(owner correction 7).

### Decisions implemented

| Decision | Implementation |
|---|---|
| A. FIS assistance | Customers submit and continue to checkout with open assistance requests; they are blocking items in the Staff Portal (resolved by staff, never by returning the application). Passport and applicant signature/consent remain the only customer prerequisites. |
| B. Staff amendments | A staff correction never revokes the customer's signature or asks them to sign again. The answers as signed are stored with the signature (`signed_answers_json`, `signed_via`); the Readiness card lists exactly which answers FIS changed afterwards. The electronic signature is printed only over the answers it covered, or once staff record "signature stands for these amendments"; otherwise staff record "re-executed offline (wet ink)". Nothing is presented as signed in its amended form without that record. |
| C. IRD04 consent line | FOREIGN IMMIGRATION SERVICES in full, in condensed type (same height, 75% width, 4.7pt — comparable to the form's own ~6pt text) inside the blank. If a name cannot be held legibly even so, it is left blank and becomes a "hand-print before filing" requirement — never truncated or abbreviated. |
| D. CGAF-003-Rev 2 | Kept: no applicant signature collected or printed. No FIS authorisation is mixed into the official document. |
| E. Accreditation & representatives | Staff Portal → *Accreditation & Representatives*: business name, BI accreditation number, validity dates, office address and contacts (every save kept as history), and a roster of representatives. Admins edit; others read. Assigning a representative to an application stores a **snapshot** and fills that form's accreditation number / representative name / method fields; later settings changes never alter it (re-assign to update). Expired accreditation blocks approval when filing through a representative. Nothing is seeded — the owner enters and verifies the real details. |
| F. Sworn applications | 2021-03-001 submits and pays like any other. "Sworn application: oath/affirmation to be formally executed" is a filing requirement; the electronic signature is never printed as an oath (printed name only). Customer wording says FIS arranges the oath. |
| G. Petitioner signing | Only forms with a petitioner line (BOC04.QF.001/002, CGAF-002-Rev3). Staff create a single-use, 7-day, revocable link (only its hash stored); the petitioner opens a six-language page on the API origin, sees the application and declarations, and signs with their own name, identity declaration and drawn signature. Created / opened / signed / cancelled are audited. It never blocks the applicant. |
| H. Customer copy | The applicant's printed name appears in its signature area on the customer preview (never a signature image). Five forms whose approved customer crop excluded the signature line (2014-08-015, 2014-13-002, 2014-13-006, CCS-A-CDR-2016, CCS-A-NTSP-2016) gained a narrow band containing only the signature/date lines and captions; their customer backgrounds were regenerated. |

### Corrections

1. **Duplicate passport panels** — one component: the portal's upload panel is mounted inside the review.
2. **Mobile section mismatch** (reproduced: Previous/Next in the phone sheet crossed into another section without switching it) — the section indicator, progress and viewport now follow the field being edited.
3. **Long mobile answers** — the phone sheet uses an auto-growing wrapping field (still one line of data; Enter moves on); nothing hidden, nothing truncated.
4. **Review messaging** — "Your application is ready to submit" is separate from "After you submit, FIS will take care of: …" (assistance items, petitioner signature, oath, in-person signing, supplementary children form, extra trips) and "You do not need to do anything else now". Six languages.
5. **Staff action bar** — sits below the document; pinned only while changes are unsaved (save row only). The issues list no longer sticks over the form.
6. **Signature over the name** — the signature sits clear of the printed name wherever the measured space allows; overlap only in tight areas.
7. **Approved vs ready for filing** — see the stages above.
8. **Processing option** — the business-day note and the site's existing sentence "Government processing times remain subject to the relevant authority". No price or processing time changed.

Also fixed: a consent tick or a just-drawn signature no longer disappears when the review re-renders (e.g. a passport upload finishing).

### Verification

Consolidated final regression (dev branch, real originals and backgrounds,
fictional data):

| Suite | Result |
|---|---|
| Engine `tests/run-all.js` (14 forms, golden references) | 274 tests: 246 passed, 0 failed, 28 skipped (render-dependent tests skip only where no original exists) |
| Engine unit tests (corrections, layout, round 4) | 110 / 110 passed |
| Worker (vitest) | 389 passed, 2 skipped, 4 todo, 0 failed (37 files), incl. 6 new round-4 tests |
| Browser journeys 01–22 (Chromium; desktop + iPhone 13 profile; all 14 forms in journey 19; six languages in journeys 06/18/22) | 79 / 80 in the consolidated run; the one failure was the round-3 travel test still expecting approval tick boxes, updated to the round-4 filing model and re-run: passed. Journey 22 (round 4): 4 / 4. |

CI (GitHub Actions, synthetic backgrounds): **success** on `7cda597`
(round-4 commits `718f029`, `8c737cb`, `5a0e728`, `682e07e`, `7cda597`).

Three customer golden references (2014-13-002, 2014-13-006, CCS-A-CDR-2016)
were regenerated because their approved customer region gained the
signature band; no other reference changed.

### Staging deployment (round 4)

| Item | Value |
|---|---|
| Migration | `0024_representatives_filing_petitioner.sql` applied directly to staging D1 `fis-backend-staging` (5 tables, 2 columns; verified) |
| R2 | 5 customer backgrounds replaced in `fis-bi-forms-library-staging` (previous objects backed up first; uploads verified by SHA-256 against the private manifest) |
| Worker | `fis-backend-staging` version `88308128-ac1a-424a-9b73-e63402f17ec8` |
| Pages | `fis-staging` deployment `84d17a67` (https://staging.foreignimmigration.ph) |
| Live checks | smoke 29 / 29; round-3 checks 6 / 6; round-4 checks 11 / 11 (settings behind Access; invalid petitioner link refused; submission with two open assistance requests; signature provenance; petitioner link opens, refuses cross-origin signing, signs once, then 410; audit rows) |

Production untouched: no merge into `main`, no production deploy, no
production D1/R2 writes, no catalogue, price, DNS, Access or secret changes,
no emails to customers, no payments.

### Still requiring human verification

- Real Safari / iPhone behaviour (finger signing, keyboard with the sheet, camera/file picker) — only Chromium (desktop and iPhone 13 profile) was used.
- Native-speaker review of the six-language wording (rounds 2–4).
- The owner's real accreditation number, validity dates, office details and representatives (Settings; nothing was invented).
- Legibility of the condensed IRD04 consent line on a real printed copy.
- BI acceptance of the filing approach (electronic signatures where used, formal oath execution for 2021-03-001, petitioner e-signatures) — not tested with BI.

## Round 3 — consolidated refinements (20 Dec 2026)

The owner reviewed the round-2 screenshots and PDF specimens and asked for 18
refinements. All were implemented as shared rules (engine, renderer, server —
one implementation for all 14 forms), verified locally against the real
official originals and backgrounds with fictional data, and deployed to
**staging only**. Owner acceptance is **not** complete.

### Corrections

| # | Request | What changed |
|---|---|---|
| 1 | Uniform character-box typography | `char-fit.js` now chooses ONE mode per field: one character per box; one per box with a punctuation mark sharing its letter's box (only when that alone fits); or **paired** — every box holds two consecutive characters in two equal slots along the whole line, one size, one spacing (a last box with one remaining character is the only exception). Word spaces keep their slot; nothing is added or cut; below 5pt the answer is flagged for staff. Strict fields (dates, passport/ACR/ID numbers, phone numbers, flight numbers) never pair. Glyph positions are shared by the PDF, the live preview and the editor caret. |
| 2 | Printed names and signatures | `fitName`: centred, sized from each line's **measured** width and clear space (default up to 12pt, minimum 7pt on signature lines), two balanced lines broken between words or after a hyphen, one size for both; never truncated; flagged when even that fails. The signature keeps its proportions and crosses only the upper part of the top name line. Signature/date/consent lines were re-measured on every original — see "Defects found". |
| 3 | E-mail and unboxed fields | Kept; CGAF-003-Rev 2's e-mail was also a plain rectangle and is now a continuous line (14 such fields in all). |
| 4 | Field mapping | BOC04.QF.001 alias rows verified in the browser (each line selects itself, first box first). An automated pixel audit of every grid field against the originals at 288 dpi found and fixed the defects listed below; a test now asserts that no two customer hit areas overlap. |
| 5 | Text editing | Kept and re-verified with paired lines: clicking the right half of a paired box puts the caret between those two characters; insert, Backspace, Shift-select and replace work. |
| 6 | Passport | The owner's wording, six languages, on the upload panel and the review step; server enforcement unchanged; staff approval now also refuses a missing passport. |
| 7 | Assistance and validation | Kept; "ready to submit" is removed when the server refuses, so it never appears beside a refusal. |
| 8 | Travel Records | "I have not left the Philippines since this arrival" is now its own trip-level block ("Entry N as a whole") in the editor; additional trips are fully optional (a year alone is accepted). |
| 9 | Additional children | Kept; the supplementary form is now a readiness item staff must confirm at approval, separate from missing answers. |
| 10 | Representative | FOREIGN IMMIGRATION SERVICES is printed on every copy (staff document and customer preview) and shown read-only in both editors, with adaptive sizing. Individual accreditation number / representative name stay staff-owned. |
| 11 | Dates | Kept; ADM05.QF.001 dates corrected (below). |
| 12 | Guidance | Field hints now describe the field's real behaviour (strict one-per-box, two-per-box when long, or continuous line). |
| 13 | Processing option | Unchanged (already corrected). |
| 14 | Staff readiness | New Readiness card in both staff views: stage (*Customer submission accepted — staff review required* / *Ready for final approval* / *Approved — ready for filing*) and categories (customer information, FIS assistance, staff-owned, signatures, supplementary documents, supporting documents, rendering/overflow, government-reserved). Approval refuses every blocking item and needs an explicit, recorded tick for each operational item (a signature still to be given or re-given, the supplementary children form, additional trips, a printed name that does not fit). "No outstanding issues" no longer appears. |
| 15 | Languages | 6 new/changed strings × 6 languages (103 keys per language, all present). Native-speaker review still pending. |

### Defects found while doing this (fixed)

- **CGAF-003-Rev 2:** round 2 had pointed the applicant's electronic signature
  at BI's own *Recommending Approval* line (the form has no applicant
  signature or certification). Withdrawn: no signature is collected or drawn
  for this form.
- **Signature/date lines 6–17pt off the printed rule:** 2014-08-015,
  2021-03-001, ADM05.QF.001, ARD04.QF.003 (also its consent blanks) and
  CGAF-002-Rev3 (names would have printed under the captions); smaller
  offsets elsewhere. All now sit on the measured rule.
- **Signing date over customer fields:** 2014-01-011 (top Date) and ADM05
  (Date Requested) — removed; those forms have no signing-date line.
- **ADM05.QF.001:** Date of Birth started one box early (typing began in blank
  space); Date Requested mapped 8 of its 9 cells. Both now DD/MMM/YYYY on the
  printed ticks; an earlier single-field draft is converted automatically.
- **CCS-A-NTSP-2016 Landline/Mobile** (staff fields) sat 16–20pt below their
  boxes.
- **Grids shorter than printed:** Place of Issuance on BOC04.QF.001 (+1),
  CGAF-002-Rev3 (+6), CGAF-003-Rev 2 (+1); CGAF-003 *Relationship with the
  Applicant* (22 → 42 boxes).
- Overlapping hit areas: BOC04.QF.002 spouse aliases, 2021-03-001 civil
  status boxes.
- Browser vs PDF: a single last character in a paired box was centred in the
  whole box on screen but in its left half in the PDF (fixed; caught by the
  new journey).

### Verification (local, real form assets, fictional data)

| Suite | Result |
|---|---|
| Engine `run-all.js` (real originals) | 274 tests: 246 pass, 0 fail, 28 skipped |
| Engine `interactive-layout.test.js` + `uat-corrections.test.js` | 105/105 (uat: 22, incl. 6 new) |
| Worker vitest | 385 passed, 2 skipped, 4 todo (incl. readiness and approval-confirmation tests) |
| Browser journeys (real assets, incl. new journey 21) | one consolidated run: 71/76 passed; the 5 failures were the new safeguards exposing two genuine defects (Readiness did not refresh after a staff save; a finished passport upload wiped a just-ticked consent) plus two test updates (journey 13 now sees the overflow before clicking; CGAF-003 has no signature step). After the fixes the affected journeys — 13, all of 19 (14 forms), 20, 21 — were re-run: 34/34 |
| CI (GitHub Actions, synthetic stand-in assets) | **success on `ba6811f`** (the final code commit); the earlier run on `ce96046` had failed on exactly the journey-19 issues fixed in `fe08b93` / `ba6811f` |

Specimens (fictional data, real originals — kept outside the repository and
sent in the session): uniform paired lines, long names with spaces and
punctuation, a long e-mail (BOC04.QF.001); printed names — short, moderate
single line, two balanced lines, natural overlap, exceptionally long
(flagged); ADM05 dates and consent; IRD04 consent blanks; customer and staff
screenshots from journey 21.

### Staging deployment (round 3)

| Item | Value |
|---|---|
| Code | branch `claude/fis-website-planning-r52sii`: `a8a71a5`, `cb6499e`, `8b7a098`, `ce96046`, `fe08b93`, `ba6811f` (+ this handover) |
| Staging Worker | `fis-backend-staging` version `614b6499-f170-464d-a0ae-cd0b96754cd8` (previous: `f449eb1a-…`); dry run confirmed staging D1 / staging R2 bindings only |
| Staging site | Pages `fis-staging` deployment `624f2ce0` (`https://624f2ce0.fis-staging.pages.dev`), served at `https://staging.foreignimmigration.ph`; built with `STAGING_API_BASE`; built renderer and fitting files byte-identical to source; 3 changed files uploaded |
| Staging D1 | no migration this round (no schema change); only fictional test customers/orders created by the checks below |
| Staging R2 | unchanged (the corrections are coordinates and code; backgrounds are unaffected) |
| Production | untouched — no merge, no deploy, no production D1/R2/DNS/Access/price change |

Staging smoke tests (live staging Worker, fictional data): **29/29**. Round-3
live checks: **6/6** — Travel Records with two trips, no flight numbers, the
latest not departed, one FIS-assisted cell and a year-only extra trip leaves
only the passport and signature outstanding; BOC04.QF.001 shows FOREIGN
IMMIGRATION SERVICES read-only, names adaptive / passport strict / e-mail a
line, aliases start at the first box, Place of Issuance has its 23 boxes; the
new staff readiness endpoint is behind Cloudflare Access.

Ten fresh single-use links (7 days; 2014-13-002, BOC04.QF.001, 2014-13-006,
2021-03-001, ARD04.QF.003 — desktop and phone) were handed over in the
session, not in this repository.

### What to test (owner)

1. **BOC04.QF.001** — type a surname longer than 42 boxes: the whole line
   switches to two characters per box, evenly; shorten it and it returns to
   one per box. Click between two characters of a paired box and correct
   one. Click each alias line's first box. The representative consent line
   shows FOREIGN IMMIGRATION SERVICES (read-only).
2. **2014-13-006** — two trips, no flight numbers, "not departed" on the
   latest trip (its own block), one cell left to FIS, an additional trip
   with only a year; passport; sign; submit.
3. **Staff portal** — the Readiness card on the submission; resolve the
   help request, complete staff fields; tick the confirmations; approve;
   open the staff PDF (printed name sizes, signature placement, consent
   names).
4. ADM05.QF.001 is not offered as a staging test service; its corrected
   dates are covered by journey 19 and the PDF specimen.

Emulation vs real devices: Chromium only (desktop, iPhone 13 profile). Real
Safari/iPhone behaviour (finger signing, on-screen keyboard with the
bottom sheet, date picker, camera/file picker) still needs the owner's
real-device pass.

### Decisions for the owner (new this round, plus the four still open)

1. **Staff completing a field the customer left to FIS changes the answers
   the customer signed**, so the electronic signature no longer prints and
   approval asks staff to confirm a new or in-person signature. This is the
   conservative reading; the alternative is to treat FIS-completed delegated
   fields as covered by the customer's signature.
2. **IRD04.QF.004 consent blanks are tiny** (the form's own text is about
   6pt): "FOREIGN IMMIGRATION SERVICES" fits its 62pt blank only at about
   3.3pt. It is printed complete inside the blank and flagged for staff on
   every IRD04 application. Options: accept; approve an abbreviation; or
   staff hand-print it.
3. **CGAF-003-Rev 2 has no applicant signature or certification line** — no
   electronic signature is collected for it. Confirm.
4.–7. Still open from round 2: representative identity / accreditation
   number; 2021-03-001 sworn application (e-signing or in person only);
   a separate petitioner signing link; printed names on the customer copy.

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
