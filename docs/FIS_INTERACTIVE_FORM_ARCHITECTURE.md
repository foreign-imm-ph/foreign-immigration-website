# FIS Interactive Official Application Form: Architecture (Prototype)

Status: **prototype, awaiting owner acceptance** (15 December 2026). It is
enabled for one form only, `2014-13-002` (`svc-bi-clearance`). Nothing has
been deployed or uploaded, and nothing has been merged. The classic
questionnaire and its live preview remain the fallback.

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

## 3. Customer experience

- **Sections:** sections with a progress bar and a step list. The current
  section is highlighted and the rest dimmed. A supplementary step holds
  any FIS-only questions (none on 2014-13-002). The last step is review
  and submit.
- **Desktop:** you edit in place over the boxes. The month field is a
  JAN–DEC list. Gender is a radio pair that marks the official checkbox.
  A side panel shows the section's questions, "I'm not sure — let FIS
  help me", and missing, error and overflow messages.
- **Mobile** (≤760 px or touch): tapping a row of boxes opens a bottom
  sheet with the native keyboard. The sheet holds guidance, the control,
  messages, "not sure", and Prev/Next. Characters appear live in the
  boxes. Escape or the close button dismisses it. The page never scrolls
  horizontally and never needs pinch-zoom.
- **Translated guidance:**
  - Desktop shows a 文 indicator per row (hover, focus or click; Escape
    closes it).
  - Mobile shows a tag above the field.
  - A per-section toggle, "Show translated guidance", is remembered.
  - Guidance is styled differently from the official wording and is
    never printed.
  - Hints say not to translate names or ID numbers.
  - Missing translations fall back to English and are listed in
    `missingTranslations`.
- **Validation:** required fields are checked per section. Optional
  names are never forced to "N/A". The date group is validated (invalid
  dates, birth dates in the future). Day and year take digits only, and a
  single-digit day gets a leading zero. **Overflow** is shown as "+n" on
  the field plus a localized message. The value is kept, never truncated,
  and the server guard is unchanged.
- **Persistence:** autosave runs 0.9 s after typing ("Saving…" / "All
  changes saved") and retries on error. A resumed draft opens at the
  first incomplete section. The language is sent with every save, so it
  carries through checkout and the portal.

## 4. Staff mode

- **Layout:** the same renderer on the full official page, with a sticky
  save bar and a dirty counter. Approve is disabled while there are
  unsaved changes.
- **Markers:** customer fields, staff fields, "needs review" (customer
  asked FIS) and protected areas are each drawn differently. These are
  editor markers only and are never printed.
- **Protected areas:** the government-only areas (CCS window, Claim Stub)
  and the wet-ink signature are not editable, and they are listed by
  name.
- **Rules:** customer answers can be corrected but not blanked. Saving
  goes through the existing audited routes. Answers stay separate:
  customer keys go to `customer-fields`, staff keys to `staff-fields`.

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

  The bytes differ only because of the PDF `ModDate`.

## 6. Defect fixed along the way (affects production)

`wrappedPairs` overwrote staff-entered `purposeLine1` and `purposeLine2`
with blanks whenever the combined key was absent. As a result, **Purpose
printed empty on every staff PDF** for 2014-13-002, CCS-A-CDR-2016,
CCS-A-NTSP-2016 and 2014-08-015. This was confirmed with `pdftotext`
before and after the fix. It is now in the dev branch and needs the
owner's release approval.

## 7. Extending to the remaining 13 forms

Per form:

1. Add the form to `PRESENTATIONS` in `biFormInteractive.js`. The import
   of `interactive-presentation.json` is optional; without it, sections
   are generated automatically.
2. Write sections, hints (six languages, native review) and the
   approximate `governmentAreas`. About 1–2 hours each.
3. Generate and upload `staff-backgrounds/<id>.png` with
   `--staff-full-page`. This is an R2 write and needs approval.
4. Add one e2e smoke test.

Readiness from the layout builder:

| Forms | Status |
|---|---|
| 2014-01-011, 2021-03-001, ADM05.QF.001, ARD04.QF.003, IRD04.QF.004, CCS-A-CDR-2016, CCS-A-NTSP-2016, 2014-08-015 | Only direct, checkbox and wrapped-line sources: same shape as 2014-13-002 |
| BOC04.QF.001/002, CGAF-002-Rev3, CGAF-003-Rev 2 | Two pages, 85–110 fields. Stacked pages render and are unit-tested (BOC04.QF.001 smoke test). Needs real-device mobile checks for density. |
| 2014-13-006 | Uses repeatable groups (24 fields) and conditional fallbacks. Values render correctly, but **repeatable groups cannot yet be edited in place**: an "add/remove person" control in the side panel or sheet is needed first. About 1–2 days. |

**Estimate:** about 5–8 working days in total for the 13 forms, including
translations review, mobile checks and tests. The 2014-13-006 work, plus
staff editing of conditional questions, makes up the larger share.

## 8. Effort, infrastructure, maintenance

- **Infrastructure:**
  - No new services, bindings, secrets or costs.
  - The same R2 bucket, with one extra PNG per form (about 0.3–0.6 MB).
  - Per-keystroke work now runs in the browser, so the Worker does less
    work per customer than the classic live preview.
- **Maintenance:**
  - One renderer of about 1,700 lines, with no build step.
  - The geometry comes from the existing coordinate maps, so a corrected
    map fixes the PDF and the editor together.
  - Translations live in the presentation file and need native review.
- **Risks:**
  - The government-area rectangles are approximate (editor markers only,
    never printed).
  - The interactive form has not been tested on real iOS or Android
    devices; only Playwright emulation of a Pixel 7.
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
