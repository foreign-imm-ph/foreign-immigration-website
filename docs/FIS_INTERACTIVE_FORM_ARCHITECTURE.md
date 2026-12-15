# FIS Interactive Official Application Form: Architecture (Prototype)

Status: prototype accepted by the owner (15 December 2026). **The rollout
to all 13 remaining configured forms is implemented and verified on the
dev branch** (see §7), as authorised the same day. It has not been
deployed, uploaded or merged; deployment instructions are in
[`FIS_INTERACTIVE_FORMS_DEPLOYMENT.md`](FIS_INTERACTIVE_FORMS_DEPLOYMENT.md). The owner accepted the architecture, the shared renderer,
the answer model, browser-side rendering and the PDF equivalence for this
form. The refinement in §3–§4 and §4a make the official form itself the
editor. It is enabled for one form only, `2014-13-002`
(`svc-bi-clearance`). Nothing has been deployed or uploaded, and nothing
has been merged. The classic questionnaire and its live preview remain the
fallback.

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
| **Fallback (kept)** | The classic questionnaire and its live preview are untouched. Customers switch with "Prefer a simple list of questions?" and back with "Fill in directly on the official form", which keeps the answers. The interactive form only opens when (a) the form is listed in `INTERACTIVE_FORM_IDS`, (b) its background exists, and (c) the submission is editable. Otherwise the portal falls back silently. Reverting means removing the form from the list. |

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
- **Staff:** see each eligible field as "prints N/A" or "blank — confirm
  N/A or leave blank". They can confirm or withdraw it through the
  existing audited customer-fields route (`notApplicable` in the audit
  metadata, keys only).
- **Engine:**
  - `questionnaire.json` → `officialNotApplicable` (schema-validated),
    on those three forms only:
    - 2014-13-002 and CDR: `middleName`, `otherName1`, `otherName2`
    - ARD04.QF.003: six fields, see §7 decision 2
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
| 2021-03-001 | 1 / 40 | none | ACR/ICR section printed "IF APPLICABLE": see decision 3 |
| ADM05.QF.001 | 1 / 17 | none (no instruction) | Records Section block is staff-filled |
| ARD04.QF.003 | 1 / 44 | **yes**, 6 fields | "If … not applicable, please write N/A. Do not leave any item blank." |
| BOC04.QF.001 | 2 / 85 | none | "Middle Name (if applicable)" is a label, not an N/A instruction |
| BOC04.QF.002 | 2 / 109 | none | as above |
| CCS-A-CDR-2016 | 1 / 16 | **yes**: middle name, aliases | "Write N/A if not applicable." |
| CCS-A-NTSP-2016 | 1 / 16 | none | no instruction text in this form: see decision 1 |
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

**Not done, and why:**
- **Staff editing of repeatable rows and yes/no answers:** no audited
  staff route edits them. The editor says so and points to "request
  revision". Adding a route is a design decision, not a rollout task.
- **Real-device testing** (see §8).

**Owner decisions needed** (current behaviour is preserved meanwhile):
1. **CCS-A-NTSP-2016:** its sister form CDR says "Write N/A if not
   applicable", but NTSP's own PDF text contains no such instruction. Add
   the same rule, or keep blanks?
2. **ARD04.QF.003 N/A list:** `otherNameAlias`, `ssrn`, `spouseName`,
   `parentGuardianName`, `landlineNumber`, `emailAddress` (FIS's reading
   of "if not applicable"). Confirm or adjust.
3. **2021-03-001 ACR/ICR section** ("IF APPLICABLE"): these fields are
   required in the existing questionnaire, so applicants without an ACR
   must type something. Make them optional, add an N/A rule, or keep?
   There is no explicit N/A instruction.
4. **`applicationNumber` inside BI's "DO NOT FILL OUT THIS PORTION" box**
   (BOC04.QF.001/002, CGAF-002, CGAF-003) is configured as an FIS staff
   field. Confirm FIS should fill it, or make it government-only.
5. **Customer crops of the two-page forms** show the page-2 "DO NOT FILL"
   box (the approved December crop). Keep, or re-crop?
6. **Native-speaker review** of the vocabulary and hints (six languages).

## 8. Effort, infrastructure, maintenance

- **Infrastructure:**
  - No new services, bindings, secrets or costs.
  - The same R2 bucket, with one extra PNG per form (about 0.3–0.6 MB).
  - Per-keystroke work now runs in the browser, so the Worker does less
    work per customer than the classic live preview.
- **Maintenance:**
  - One renderer of about 1,900 lines, with no build step.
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
