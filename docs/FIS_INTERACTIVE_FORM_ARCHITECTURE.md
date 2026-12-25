# FIS Interactive Official Application Form: Architecture

Status (15 December 2026):
- **Accepted by the owner as the development implementation for all 14
  configured forms.** That acceptance came with final corrections, which
  are implemented on the dev branch (§10).
- **Not deployed.** No staging or production deploy, R2 upload or merge
  has been done; see
  [`FIS_INTERACTIVE_FORMS_DEPLOYMENT.md`](FIS_INTERACTIVE_FORMS_DEPLOYMENT.md).
- **Fallback:** the classic questionnaire and its live preview remain
  available for every form.
- **Linguistic review:**
  [`FIS_INTERACTIVE_FORMS_LINGUISTIC_REVIEW.md`](FIS_INTERACTIVE_FORMS_LINGUISTIC_REVIEW.md);
  native-speaker review is pending.

## 1. Flow

The previous flow was a questionnaire, then a separate server-rendered
preview, then submission. The new flow is **interactive official form →
review → submission**. The customer types straight onto the image of the
actual BI form. Every character appears in the box where it will be
printed, so the server renders nothing per keystroke. Staff open the same
renderer in staff mode, on the full page, and approval produces the
documents exactly as before.

```
coordinate-map.json ─┐                                   ┌─ customer: approved crop/regions only
questionnaire.json  ─┼─ engine/lib/interactive-layout.js ┤
interactive-        ─┘   (pure; no second schema)        └─ staff: full pages + restricted areas
presentation.json (optional: sections, hints, gov. areas)
        │
Worker  GET /api/bi-forms/:id/interactive-layout      (owner only, customer audience)
        GET /api/bi-forms/:id/interactive-background  (backgrounds/<id>.png = approved crop)
        GET /staff/bi-forms/:id/interactive           (Access-protected, staff audience)
        GET /staff/bi-forms/:id/interactive-background (staff-backgrounds/<id>.png)
        │
Browser src/assets/js/interactive-form.js  (one renderer: desktop, mobile, staff)
        saves through the EXISTING routes: draft PATCH / submit (customer);
        /customer-fields + /staff-fields (staff, audited) → existing approveBiForm
```

## 2. Reused, modified and kept as fallback

| | |
|---|---|
| **Reused unchanged** | Coordinate maps (char boxes, checkboxes, free text, regions), questionnaires, field IDs and data keys, roles (`suppliedBy`/`editableBy`/`visibleTo`, `fieldsForAudience`), field bindings, conditionals (`showIf`), "I'm not sure" (`__unsureFields`), answer storage (`customer_answers_json`/`staff_answers_json`), draft/submit routes, preferred language, staff save routes plus their audit log, `approveBiForm`, the overflow guard (422), the PDF engine, and customer-preview leak-safety (raster from the approved crop). |
| **New** | `engine/lib/canvas-geometry.js` (geometry moved out of `render-pipeline.js` verbatim). `engine/lib/interactive-layout.js` (derives each field's rect, source, owner and section). An optional `configs/<id>/interactive-presentation.json` per form. `src/assets/js/interactive-form.js` (the renderer). `worker/src/lib/biFormInteractive.js` (list of enabled forms). Four read-only routes. One staff page. |
| **Modified** | `field-bindings.js`: a **defect fix**, see §6. `config-loader.js` loads the presentation file. `generate-blank-backgrounds.js` gains `--staff-full-page` and `--form=`. The portal opens the interactive form by default when it is enabled, and the classic questionnaire otherwise. `wrangler.toml` has a Text rule so the Worker can serve the renderer to staff. |
| **Fallback (kept)** | The classic questionnaire and its live preview are untouched. Customers switch with "Prefer a simple list of questions?" and back with "Fill in directly on the official form", which keeps the answers. The interactive form only opens when (a) the form is listed in `INTERACTIVE_FORM_IDS`, (b) its background exists, and (c) the submission is editable. Otherwise the portal falls back silently. All 14 configured forms are listed; reverting a form means removing it from the list. |

Field rects equal the engine's own `highlightRectForField` for all 14
forms. The browser's value logic equals `resolveFieldValues` for all 14
forms, for both audiences, using sample data. Both are unit-tested.

## 3. Customer experience (refined: the document is the editor)

There is **no permanent list of questions** beside or below the form, on
any screen size. Everything happens on the official form.

- **Integrated into checkout:**
  - While the form is open, the checkout column widens to a document
    width (about 950 px of form at 1366 px, up from about 620 px).
  - The step's outer card is flattened, leaving one card with a single
    compact header: back, service, form number, language.
  - One short hint line replaces the three instruction paragraphs.
  - "Questionnaire" is now "Application Form" (申请表, 申請表, 신청서,
    申請書, Đơn đăng ký) in all six checkout languages.
- **Desktop:**
  - Click any row of boxes (or Tab to it) and type: characters go
    straight into the official boxes.
  - A compact **contextual editor** appears for that field only:
    - guidance in the customer's language
    - validation messages
    - "I'm not sure — let FIS help me"
    - "Not applicable" where the form allows it
    - previous/next
  - The editor docks at the document's right edge, under the field, so
    it never covers the start of the rows below.
  - Keyboard: Tab/Shift+Tab, Enter for the next field, Escape to close.
  - Month is a JAN–DEC list; gender marks the official checkbox.
  - Section steps, progress and autosave status sit in one compact
    toolbar above the form.
- **Mobile** (≤760 px or touch):
  - **Only the active section of the actual form** is shown, at a
    readable zoom: about 300 pt of the form across the screen. Boxes are
    about 16 px wide on a 390 px phone and about 12 px at 320 px, versus
    about 8 px for the whole page.
  - The crop comes from the coordinate metadata (the section's field
    rects, plus room for the form's own heading and labels). Labels,
    boxes and geometry are the original ones.
  - Rows longer than the screen **pan sideways inside the form view**,
    following the caret. The page itself never scrolls sideways.
  - Tapping a row opens the bottom-sheet editor. Its position follows
    the visual viewport, so it stays above the on-screen keyboard with
    the active field visible above it.
  - Previous/next move between fields; section navigation sits below.
  - The review step shows the whole customer-accessible form.
- **Multilingual guidance:**
  - The contextual editor and sheet show the customer's language first,
    with the official English label **once**, secondarily ("表格原文:
    Last Name").
  - Desktop row indicators (文, or ? in English) open guidance on hover,
    focus or click.
  - A remembered "Show translations on the form" toggle places
    translated labels beside the official ones. These are styled as
    guidance, labels only (names and IDs are never translated), and
    never printed.
- **Validation** is unchanged:
  - required fields per section
  - optional names never forced
  - date-group checks
  - overflow shown and never truncated, with the server guard kept
- **Persistence** is unchanged: autosave, resume at the first incomplete
  section, and the language saved with the draft.

## 4. Staff mode (refined)

- **Layout:**
  - The full official page, with no side questionnaire.
  - Staff click a field and type into it on the form. Customer
    corrections go to text, date and select fields; staff fields are
    entered directly.
  - The same contextual editor shows, for that field:
    - the customer's original answer, when changed
    - the assistance request, with **Mark resolved**
    - the N/A state
    - staff-required and validation messages
    - per-field history (who resolved or corrected what, and when, from
      the audit log)
  - Keyboard: Tab/Shift+Tab/Enter.
- **Issue summary:** a sticky bar above the form lists only what needs
  attention, as buttons that select the field:
  - customer help requests
  - required staff fields
  - overflow and invalid dates
  - N/A decisions
- **Approve:** disabled while there are unsaved changes or outstanding
  issues, with the reason shown. The server-side checks are unchanged.
- **Assistance requests:** the customer's request stays visible until
  staff supply a value or mark it resolved. The resolution is recorded in
  the audit row (`resolvedAssistanceRequests`, keys only), so it remains
  visible afterwards.
- **Protected areas:** the CCS window, Claim Stub and wet-ink signature
  are shown as protected and never editable. Authorization (Cloudflare
  Access), separate answer stores and audited routes are unchanged. A
  customer answer cannot be blanked.

## 4a. Official "Write N/A if not applicable" (forms whose instructions say so)

Three forms instruct the applicant to write N/A where an item does not
apply:
- 2014-13-002 and CCS-A-CDR-2016: "Write N/A if not applicable".
- ARD04.QF.003: "If the information required is not applicable, please
  write N/A. Do not leave any item blank".

The December fix made middle name and aliases optional. Three states are
now kept apart in the existing customer answers:

| State | Stored as | Printed |
|---|---|---|
| Unanswered | blank | blank |
| Needs FIS assistance | `__unsureFields` (existing) | blank until staff supply a value |
| Confirmed not applicable | `__notApplicableFields` | **N/A**, only on the final documents |

- **Customer:** one "Not applicable — I don't have one" choice in the
  editor. They never type N/A. It shows as a grey pending N/A: "FIS staff
  review it before N/A is printed".
- **Staff:** see each eligible field as "prints N/A" or as blocking:
  "blank — enter it or confirm N/A". There is no "leave blank" option on
  these forms. A withdrawn N/A must then be answered. Changes go through
  the existing audited customer-fields route (`notApplicable` in the
  audit metadata, keys only).
- **Approval (server-side, both staff paths):** refused while a listed
  field is neither answered nor confirmed (§10).
- **Engine:**
  - `questionnaire.json` → `officialNotApplicable` (schema-validated),
    on those three forms only:
    - 2014-13-002 and CDR: `middleName`, `otherName1`, `otherName2`
    - ARD04.QF.003: `otherNameAlias`, `ssrn`, `spouseName`,
      `parentGuardianName`, `landlineNumber`, `emailAddress`
  - On ARD04, where some listed fields are required, an explicit N/A
    confirmation satisfies the requirement at submission. A blank never
    does.
  - `lib/not-applicable.js` applies it once, at approval, to blank and
    confirmed fields.
  - Unanswered fields, staff fields, government areas, continuation
    lines and signatures are never touched. Forms without an explicit
    instruction have no rule (§7 lists the decisions this leaves).
- **Verified:** on the final staff PDF, a confirmed middle name prints
  N/A and the unanswered aliases stay blank.

## 5. Assessment

- **Is server-side rasterization needed for data entry? No.** The
  browser draws the characters itself, and the server serves one static,
  approved PNG per form. The per-keystroke preview render is not used on
  the interactive path. It stays only behind the classic fallback.
- **Does approval depend on backgrounds? Yes, it still does.** The
  customer copy is raster-composed from the approved crop, which is what
  guarantees no staff or government content leaks into it. The `1f9fbe4`
  precondition (background must exist before anything is generated) is
  **kept**. The interactive editor also needs the backgrounds:
  `backgrounds/<id>.png` (customer) and the new
  `staff-backgrounds/<id>.png` (full page, staff only). Neither may ever
  be committed.
- **Equivalence**, measured in journey 18 with the real original: the
  same fictional answers went through the classic questionnaire and
  through the interactive form.

  | Check | Result |
  |---|---|
  | Stored answers | identical (12 keys) |
  | Resolved field values | identical (15) |
  | Staff PDF | text identical; 0 of 1,105,016 pixels differ at 100 dpi |
  | Customer copy | text identical; 0 of 538,065 pixels differ |

  The bytes differ only because of the PDF `ModDate`. Re-measured after
  the design refinement, with identical results (the refinement changes
  no answer shapes).

## 6. Defect fixed along the way (affects production)

`wrappedPairs` overwrote staff-entered `purposeLine1` and `purposeLine2`
with blanks whenever the combined key was absent. As a result, **Purpose
printed empty on every staff PDF** for 2014-13-002, CCS-A-CDR-2016,
CCS-A-NTSP-2016 and 2014-08-015. This was confirmed with `pdftotext`
before and after the fix. It is now in the dev branch and needs the
owner's release approval.

## 7. Rollout to the remaining 13 forms (implemented)

**Scope, reconciled with `bi-forms-library/inventory/`:**
- The inventory lists 20 PDFs. 14 of them have engine configs; the
  remaining 13 are those 14 minus 2014-13-002.
- The other 6 are out of scope because they have no coordinate map:
  - `2015-08-006`: hold, "cannot be reproduced"
  - `ARD04.QF.001` and `ARD04.QF.002`: issued certificates
  - `BIFORM2021-03-002`: a checklist
  - `CCS-C-CPA-2016`: no config
  - `IRD04.QF.008`: hold

**What each form got:**
- An `interactive-presentation.json` with:
  - sections authored from the form's own field layout, every field
    placed
  - section names and hints from the shared, translated
    `engine/lib/interactive-vocabulary.json` (32 section names, 9 hints,
    6 languages; native review pending)
  - staff sections
  - protected outlines (`governmentAreas`), located from the original's
    own text and checked to overlap no field
- A local staff full-page background.
- Coverage in journey 19.

**Renderer additions:**
- In-place editing of repeatable rows (2014-13-006 travel entries), with
  row-level validation.
- Supplementary yes/no gates re-render immediately.
- Staff-editable court fields, only when the customer said a court is
  involved.
- Mobile crops always include the page's left margin and never go
  narrower than the reading width.

| Form | Pages / customer fields | N/A rule | Notes |
|---|---|---|---|
| 2014-01-011 | 1 / 26 | none (no instruction) | letter-style form |
| 2014-08-015 | 1 / 17 | none (no instruction) | |
| 2014-13-006 | 1 / 40 | none (no instruction) | repeatable travel rows; yes/no gates in the supplementary step |
| 2021-03-001 | 1 / 40 | none | ACR/ICR conditional on two non-printed applicability questions (asked first) |
| ADM05.QF.001 | 1 / 17 | none (no instruction) | Records Section block is staff-filled |
| ARD04.QF.003 | 1 / 44 | **yes**, 6 fields | "If … not applicable, please write N/A. Do not leave any item blank." |
| BOC04.QF.001 | 2 / 85 | none | "Middle Name (if applicable)" is a label, not an N/A instruction |
| BOC04.QF.002 | 2 / 109 | none | as above |
| CCS-A-CDR-2016 | 1 / 16 | **yes**: middle name, aliases | "Write N/A if not applicable." |
| CCS-A-NTSP-2016 | 1 / 16 | none | no N/A instruction in its own text: blanks preserved |
| CGAF-002-Rev3 | 2 / 109 | none (no instruction) | |
| CGAF-003-Rev 2 | 2 / 85 | none (no instruction) | |
| IRD04.QF.004 | 1 / 59 | none (no instruction) | evaluator line is a staff field |

**Verified on the real originals** (journey 19, local, 15 Dec):
- **Customer:** for all 13 forms, the customer filled every field from
  the form's fictional sample data, in place, and submitted. The stored
  answers equal the entered values.
- **Staff:** completed the staff fields on the form, saved, and
  approved. The generated staff PDF contains the applicant's name, and
  `customer_preview` was produced.
- **Mobile:** a phone check of every form (section crop, sheet, no
  sideways page scroll).
- **Classic fallback:** journeys 1, 8–16 pass with the real originals.

**Owner decisions (resolved 15 Dec 2026, implemented in §10):**
1. **CCS-A-NTSP-2016:** blanks are preserved. Its own instructions
   contain no N/A requirement.
2. **ARD04.QF.003:** the six N/A-eligible fields are accepted. Each needs
   explicit confirmation; a blank is never treated as N/A.
3. **2021-03-001:** ACR/ICR is conditional on two non-printed
   applicability questions.
4. **`applicationNumber` in BI's restricted box, and the IRD04 evaluator
   line:** government-only, enforced in the backend.
5. **Customer backgrounds:** government-only portions are painted out of
   customer assets. Staff keep full pages.
6. **Linguistic review:** consolidated review done; native-speaker review
   recorded as pending.

## 8. Effort, infrastructure, maintenance

- **Infrastructure:**
  - No new services, bindings, secrets or costs.
  - The same R2 bucket, with one extra PNG per form (about 0.3–0.6 MB).
  - Per-keystroke work now runs in the browser, so the Worker does less
    work per customer than the classic live preview.
- **Maintenance:**
  - One renderer of about 2,300 lines, with no build step.
  - The geometry comes from the existing coordinate maps, so a corrected
    map fixes the PDF and the editor together.
  - Translations live in the presentation file and need native review.
- **Risks:**
  - The government-area rectangles are approximate (editor markers only,
    never printed).
  - The interactive forms have **not** been tested on real iOS or Android
    devices, nor in WebKit/Safari: no WebKit build is installed in this
    environment. Mobile checks are Chromium emulation of a Pixel 7
    (412 px) and an iPhone SE-class profile (320 px, touch). The
    keyboard-avoidance code (visualViewport) is therefore unverified on
    a real on-screen keyboard.
  - Hints are machine-quality and await native review.

## 9. How the owner can test

Locally:

1. Run `npm ci` in `/`, `worker/` and `bi-forms-library/engine/`.
2. Create `worker/.dev.vars` as in `e2e/README.md`.
3. Put the 2014-13-002 original, customer background and staff
   background in a private folder, and generate the backgrounds as
   described in `FIS_PRODUCTION_INTEGRATION_AND_RELEASE.md` §15, plus
   `--staff-full-page --form=2014-13-002`.
4. Run:
   ```
   FIS_BI_ORIGINALS_DIR=… FIS_BI_BACKGROUNDS_DIR=… FIS_BI_STAFF_BACKGROUNDS_DIR=… \
     npx playwright test e2e/tests/18-interactive-official-form.spec.js
   ```
5. To explore by hand, start `npx eleventy --serve` and `wrangler dev`,
   create a test order for `svc-bi-clearance`, then choose "fill it in
   myself". Staff: `/staff/bi-forms/<id>` → "Open the interactive
   official-form editor".

On staging, after an approved staging deploy and background upload,
follow the same steps with a fictional applicant.

## 10. Final corrections after acceptance (15 Dec 2026)

### Completeness and N/A (server-side, shared by every approval path)

`engine/lib/completeness.js` is called by `approveBiForm`. Both the classic
staff view and the interactive editor post to that route. Approval is
refused (422, nothing generated) until:
- mandatory applicant answers are present,
- no help request is still open, and
- on "write N/A" forms, every listed field is answered or confirmed N/A.

Customers can still submit with help requests. The interactive form asks
for an answer, "Not applicable" or a help request on those fields, and
never asks the customer to type N/A. Nothing is filled in automatically.

### Conditional answers

`dropInapplicableAnswers` keeps answers whose controlling yes/no is
"no" out of every generated document and the live preview. The stored
answers are kept as history. In the editor such fields are blank and
disabled.

### Staff corrections

The audited customer-fields route now also accepts:
- yes/no answers
- whole repeatable groups (`__group.<key>`, validated against the
  group's columns and size), plus the answers they govern

Further changes:
- The customer's own submission is snapshotted once
  (`__originalSubmission`) and shown to staff.
- An enumerated correction basis (customer correspondence, document
  verified, FIS record) goes into the audit row. Staff can therefore
  resolve a form from verified correspondence without a resubmission.
- The editor gains in-place row editing and an "answers not printed on
  the form" block.

### Government-only fields

`applicationNumber` (in BI's "DO NOT FILL OUT THIS PORTION" box on 4
forms) and IRD04's evaluator/assessor line now have role `bi_staff`.
No route accepts them, approval doesn't require them, and they're never
drawn.

### Customer asset restriction

`customerRestrictedRects` together with `raster/redact_regions.py` paint
government-only outlines out of the customer background where they fall
inside an approved region. That one asset feeds:
- the interactive form
- the live preview
- the generated customer copy
- the public catalogue preview, which no longer reads the original

Customers can't reach staff backgrounds or originals; this is tested
against another customer's id, encoded traversal, alternate paths and
staff routes.

### Mobile and multilingual

- Translated labels never sit on the form: there is a rail beside the
  document on desktop and a strip above the section on phones.
- Panning keeps the start of the row in view unless the caret needs it,
  and the crop is pinned to its section.
- The section sits directly above the sheet.
- The sheet has a head, a scrolling body and a fixed foot, so its
  controls are always reachable.
- Long choices become full-width cards.
- The editor card no longer covers the guidance indicators.
- Language selectors show language names.
- An interface scan found no untranslated strings.

Mobile checks are Chromium emulation only. Real devices and WebKit/Safari
are not verified.

## 11. Owner acceptance corrections (18 Dec 2026) — architecture notes

- **One fitting implementation** — `bi-forms-library/engine/lib/char-fit.js`
  (UMD). The PDF engine (`pdf-fields.js`), the live preview
  (`svg-compose.js`) and the browser editor all call it; the site serves the
  same file as `/assets/js/char-fit.js` (Eleventy passthrough) and the Worker
  serves its factory to staff as `/staff/assets/char-fit.js`. Helvetica AFM
  widths (identical to pdf-lib, unit-tested). Per-field `fitPolicy`
  (`adaptive` | `strict`, default from key/label) and `layout: "continuous"`
  / `textCase` in `coordinate-map.json`; `pdf-fields-meta.js` derives them.
- **Assistance keys** — `__unsureFields` holds `dataKey` (ordinary),
  `group[i].subKey` (one cell) or `group` (legacy / classic, whole group).
  `validateAnswers(q, answers, { exempt })` exempts exactly those;
  `completeness.customerSubmissionErrors` is the one submit rule; the
  renderer mirrors it (`entryMissing`, `questionMissing`).
- **Row flags** — repeatable groups may declare `rowNotApplicable`
  (`{ key, subKeys, labels }`); flagged cells are not applicable, printed
  blank (`dropInapplicableAnswers`).
- **Ownership** — `completeness.sanitizeCustomerAnswers` on every customer
  save and `customerOwnedAnswers` at generation; staff-owned checkbox
  choices are one staff answer (`staffOwnedFields(coordinateMap,
  questionnaire)` → `coll: "checkboxGroup"`).
- **Certification and signatures** — `coordinate-map.json
  signatureBlock.electronic` (signatories, printed-name sources, date line,
  consent blanks and tick box, `sworn`); `signature-config.js` (pure) and
  `signatures.js` (drawing, pdf-lib); records in `bi_form_signatures`
  (migration 0023), bound to an answers hash and withdrawn on change;
  `FisInteractiveForm.mountCertification` is the one UI for the interactive
  review, the classic review and the assisted review.
- **Passport** — `documents.document_type = 'passport_bio'` via
  `POST /api/bi-forms/:id/documents?documentType=passport_bio`; required at
  submit (`hasPassportUpload`).
- **Sections** may declare `intro` (vocabulary `intros`) and `extras`
  (questions asked below the form in that step, e.g. additional trips /
  children); `supplementaryQuestionIds` excludes extras.

## 12. Round 3 refinements (20 Dec 2026) — architecture notes

- **Grid typography (`char-fit.js`, VERSION 2).** `fitGrid` returns one
  `mode` for the whole field — `single`, `shared` (a narrow mark shares its
  letter's box, only when that alone fits) or `paired` (box *j* holds
  characters 2*j*, 2*j*+1 in two equal half-slots) — and, per cell,
  `glyphs: [{text, start, end, cx, x0, x1}]` in absolute points. The PDF
  (`pdf-fields.js`), the live preview (`svg-compose.js`) and the browser
  editor all draw glyph runs centred on `cx`; the editor's caret maps
  through the same glyph extents (`caretFromX` / `xFromCaret`). The earlier
  per-box merge optimiser is gone.
- **Printed names (`fitName`).** Inputs: the line's width and its measured
  `clearAbovePt` (new property on every signature, printed-name and consent
  line in `coordinate-map.json`, measured on the originals). Output: one or
  two balanced lines at one size. Consent blanks use `fallback:
  "single-line"` so an unfittable name never runs into the form's wording.
  `signature-config.js signatureTextPlan()` is the single plan used to draw
  (`signatures.js`), to show FIS's fixed text in both editors
  (`layout.fixedTexts`) and the customer preview, and to flag what does not
  fit (`signatureTextIssues`).
- **Readiness (`worker/src/lib/biFormReadiness.js`).** `computeReadiness`
  → `{stage, sections[{key,label,items[{level: blocking|confirm|info}]}],
  blocking, confirmations}`. Rendered in both staff views; `approveBiForm`
  refuses blocking items and requires a `confirm=<id>` form value for every
  confirmation, recorded in the status-history note.
- **Legacy answers.** `completeness.js upgradeLegacyAnswers` converts an
  answer saved under a key a form has since split (ADM05 `dateRequested` →
  day/month/year) on read and on save; nothing is invented when the old value
  is not a readable date.
- **Audit tooling** (outside the repository, scratchpad): a 288-dpi grid
  audit comparing printed dividers with `colsPt`, and a rule finder for
  signature lines. The repository keeps the invariants as tests: signature
  areas never overlap customer fields; customer hit areas never overlap.

## 13. Round 4 (25 Dec 2026) — stages, filing requirements, representatives, petitioner signing

- **Readiness** (`worker/src/lib/biFormReadiness.js`): stages
  `awaiting_customer`, `staff_review_required`, `ready_for_final_approval`,
  `approved_for_preparation`, `ready_for_filing`. Items are `blocking`
  (stop approval), `filing` (must be marked done before "ready for
  filing"; completion rows in `bi_form_filing_tasks`, withdrawable,
  audited) or `info`. `printableSignatures()` decides what the documents
  print (image only over the signed answers or after a recorded
  "signature stands"; never on sworn forms).
- **Signature provenance**: `bi_form_signatures.signed_answers_json`,
  `signed_via` (`customer_session` | `petitioner_link`). Customer edits
  before submission still withdraw a signature; staff edits never do.
- **Representatives** (`worker/src/lib/fisRepresentatives.js`,
  `routes/staffSettings.js`): `fis_accreditation_settings` (append-only
  history), `fis_representatives`, `bi_form_representative_assignments`
  (snapshot JSON). Field mapping by key: `biAccreditationNumber`,
  `representativeAccreditationNo` → accreditation number;
  `nameOfAuthorizedRep` → "LAST, FIRST MIDDLE"; `methodOfApplication` →
  the "Authorized Representative" option. The consent-line business name
  comes from the snapshot, else the settings, else the default.
- **Petitioner links** (`worker/src/lib/biFormPetitioner.js`,
  `routes/petitionerSign.js`): `/sign/petitioner/:token` page + JSON on
  the API origin (outside the CORS API), same-origin POST, no-referrer,
  token hash only, single use, 7-day expiry, revocation.
- **Engine**: `fitName` gains `baselineOffsetPt`, condensed fallback
  (`hScale` ≥ 0.75, ≥ 4.5pt; PDF `Tz`, SVG `scale(k 1)`, CSS `scaleX`) and
  `omit` (staff hand-print). `svg-compose` takes `extras {signatures,
  businessName}` for printed names on the customer copy. Customer regions
  may include a narrow `signature_band` (snapped to the 300-dpi grid).
- Migration `0024_representatives_filing_petitioner.sql`.
