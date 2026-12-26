# FIS — launch operations (26 Dec 2026)

> **Current state (reconciled 26 Dec 2026):** staging Worker
> `fis-backend-staging` is the latest deployment of this branch (version in
> §8), staging D1 schema = migrations **0001–0028** (verified column by
> column against a fresh local apply). Production is at **0001–0022**
> (verified read-only); the release sequence is in
> `FIS_PRODUCTION_RELEASE_CHECKLIST_JANUARY_2027.md`. Earlier version IDs in
> §5 and §7 are historical.

Target: a working, revenue-generating FIS by 1 January 2027. The BI Forms
Library architecture is **frozen** (14 forms, shared rendering, six-language
interfaces, customer/staff document separation, accreditation settings,
signature provenance, filing readiness). Only material defects are fixed.
Staging only: nothing in production was changed.

## 1. Identity-binding investigation (owner item 1)

| Specimen | Finding | Classification |
|---|---|---|
| 2014-13-002: subject Maria Santos Reyes, requesting party printed "Kenji Watanabe" | The specimen script hard-coded a signer name independently of the form's sample data. On this form the signatory ("Requesting Party") is configured as the applicant and printed from the same name fields as the subject. | Test-fixture inconsistency — **but** it exposed a real defect (below) |
| IRD04.QF.004: applicant Mateo Ferreira Silva, consent/signature printed "Maria Isabel Victoria de los Santos" | Same cause: the specimen passed an unrelated signer name. | Test-fixture inconsistency — same underlying defect |

**Actual defect found and fixed.** The final PDF printed the *typed* signer
name (signature record), while the customer preview and the staff editor
printed the name from the *form answers*; nothing checked that the two
agreed, so a customer could sign as one person while the form named
another, and the customer copy and the final PDF could disagree.

Fix (shared engine + Worker, all forms):
- One identity per signatory: every document (staff PDF, customer copy,
  staff editor, readiness checks) prints the name from the form's own name
  fields; the signer's typed name is used only on forms that do not name
  the signatory (BOC04.QF.002 and CGAF-002-Rev3 petitioner).
- The server refuses a signature whose name differs from the form's name
  for that role (case/spacing-insensitive), with a clear message; the
  signing field is read-only when the form already gives the name. The
  same rule applies to the secure petitioner link.
- If staff later correct a name, the documents print the corrected name and
  the post-signature amendment workflow applies (below).

Verified associations: signatures, consent records, petitioner links,
representative snapshots and filing tasks are all keyed to the
application's submission id; the customer preview, staff editor and final
PDF read the same submission's answers and signature rows (Worker tests
`biForms-round4.test.js`, journeys 18–22).

Specimens regenerated with consistent fictional identities (each signatory's
name fields = the signer): 2014-13-002 *Maria Santos Reyes*, IRD04.QF.004
*Mateo Ferreira Silva*; long-name specimens set the form's name fields to
the long name being tested.

### Amendment basis and authority

- A staff correction to answers the applicant signed now **requires a
  basis** (customer correspondence, verified document, FIS record). Completing
  a field the applicant asked FIS to complete is covered by that request.
  The basis is stored with the change (audit) and listed on the Readiness
  card next to the amendment.
- The post-signature decision no longer offers a generic "signature stands".
  Staff record one of:
  - **Applicant confirmed the amendments** — how (e-mail, portal message,
    call, in person) and a reference are required; shown as "Applicant
    confirmed (recorded by FIS)";
  - **FIS determination: signature stands** — a reason is required; shown as
    "FIS determination — not applicant confirmation";
  - **Re-executed offline (wet ink)**.
- Until one is recorded the signature image is not printed and the
  application is not "Ready for BI filing". Customer submission and payment
  are never affected.

## 2. Defects found in passing (fixed)

| Defect | Effect | Fix |
|---|---|---|
| Rate-limit window compared ISO timestamps with SQLite text timestamps | Public rate limiting (enquiries, magic links, checkout start) was effectively **off** except 15 minutes after UTC midnight, when it over-counted | Window computed in SQLite (`datetime('now', '-15 minutes')`) |
| Session and magic-link expiry used the same mismatched comparison | Expired sessions and 15-minute sign-in links stayed valid until the end of their UTC day | `datetime(expires_at) > datetime('now')` |
| Order confirmation email template existed but was never sent | Customers received nothing between uploading payment proof and staff verification | Sent when the proof is uploaded (with the service's post-purchase instructions) |

The local browser suite starts many checkouts from one address; its
generated local config (only) scales the limits (`RATE_LIMIT_SCALE`, never
set in `wrangler.toml`).

## 3. Commercial infrastructure — reused vs added

| Capability | Status |
|---|---|
| Configurable catalogue incl. staff-fulfilled services | **Existing** (`checkout_services`; `document_automated`, `document_manual`, `fixed_price_service`, `bookable_service`) — reused |
| Online purchase / online booking / enquiry-based | Purchase and booking **existing**; **added** `enquiry_service` (listed with "Send an enquiry", "Quoted individually", activatable without a price, refused by checkout) |
| Express and Regular prices and processing commitments | **Existing** (independent price + business-day range per tier, activation gate) — reused |
| Service-specific supporting documents | **Added**: per-service requirements (English + approved translations) → document requests in the customer's portal when the order starts; customers in a language without approved text get a staff draft to translate/publish. Never blocks purchase. |
| Post-purchase instructions | **Added**: per language (English fallback) — on the receipt and in the order confirmation email |
| Staff-managed activation without code | **Existing** (draft → approved → active with approval record, price history) — reused |
| Manual QR Ph verification | **Existing**, **extended**: verification records the statement reference, amount received, date, channel; duplicate references, unexplained differences and short payments are refused |
| QR Ph reconciliation | **Added**: Staff Portal → QR Ph Reconciliation (period view, totals, CSV export, admin "mark reconciled against the statement") |
| Order-to-fulfilment workflow | **Existing**: application statuses (documents required → preparing → submitted → awaiting authority → completed), document requests, translated messaging, BI-form readiness/filing, delivery statuses — reused; surfaced on the dashboard |
| Transactional email verification and error handling | **Added**: every send logged (template, recipient, status, provider error); Staff Portal → Email Log with resend of failed messages (sign-in links excluded — never stored) and "Send test email"; failures on the dashboard |
| Staff dashboard | **Added**: Staff Portal home "Today" (existing attention tiles + oldest-first queues: payments to verify, customer messages, documents received, paid staff-fulfilled orders to start, forms in review, approved forms to file, new enquiries, Airport VIP actions, deliveries, waiting on customers, undelivered emails) |

Migration: `0025_launch_operations.sql` (additive).

## 4. Owner decisions / inputs required

1. **Catalogue content, prices and processing commitments** — from the
   owner-reviewed Claude Duet workbook; enter through the Staff Portal
   catalogue (nothing invented here).
2. **Supporting-document requirements and post-purchase instructions per
   service**, with approved translations.
3. **Email provider on staging**: no `RESEND_API_KEY` secret exists on the
   staging Worker, so no email can be delivered there (the Email Log shows
   "not configured"). To verify delivery end to end, the owner adds the
   secret to `fis-backend-staging` (Cloudflare dashboard) and uses
   *Send test email*. Production already has the secret.
4. **QR Ph image and instructions** for production (Payment Settings).
5. **Accreditation and representatives** (Staff Portal settings).
6. Production release (merge, migrations 0024–0025, Worker and site
   deploy, offering activation) — requires explicit owner approval.

## 5. Tests and staging

Targeted (not a full consolidated regression, per the owner's instruction):

| Suite | Result |
|---|---|
| Worker (vitest) | 400 passed, 2 skipped, 4 todo, 0 failed (39 files; new: `launchOperations.test.js` 6, `timeFormats.test.js` 3, identity/amendment tests in `biForms-round4.test.js`) |
| Engine unit tests | 110 / 110 |
| Browser journeys 01, 02, 03, 09, 10, 12, 13, 18, 19 (all 14 forms), 20 | 44 / 44 |
| Browser journeys 21, 22 | 7 / 7 |
| Browser journey 23 (new: requirements, receipt next steps, dashboard, verification, reconciliation, email log) | 1 / 1 |

Staging (`fis-backend-staging` / `fis-staging`):
- Migration 0025 applied directly to staging D1 (verified).
- Worker version `a6dce4c0-2254-426e-afc8-d61457d981df`; Pages deployment `4c86b805`.
- Live checks: smoke 29 / 29; staff operations pages behind Cloudflare Access (4 / 4);
  a signature in another person's name refused, the form's name accepted;
  the verification email attempt logged without its sign-in link.
- Rate limiting could not be demonstrated live from this sandbox: its
  outbound requests use about a dozen rotating addresses, so no single
  address reaches the limit. The window arithmetic was confirmed against
  staging D1 and is covered by `timeFormats.test.js`.

## 6. Not verified here

Real email delivery (no staging key), real QR Ph payments, real devices
and Safari, native-speaker review, BI filing acceptance.

## 7. Complimentary application photographs (26 Dec 2026)

A lightweight extension of the document-request workflow (no separate app,
no change to the BI Forms Library rendering).

**Which applications need a photograph** — only where the official form or
the service says so (`bi-forms-library/engine/lib/photo-specs.js`, quoted
from the originals):

| Form | Requirement (official wording, summarised) | When |
|---|---|---|
| CCS-A-NTSP-2016 | recent 2×2 colour, white background, within 3 months; no scanned copy, no eyewear / coloured lenses | every application — the photo request is created when the order starts |
| CGAF-003-Rev 2 | 2×2 colour, white background, glued in, within 3 months; no scanned photo, no eyewear or headwear | every application |
| IRD04.QF.004 | colour, white background, 2×2 close-up full face, within 3 months; **"Computer generated or photocopied picture is not acceptable"** | only if the applicant overstayed 6+ months — a staff readiness decision ("request photograph" / "not applicable"); the customer is not asked to judge it |
| staff-fulfilled services | per service: catalogue requirement of kind "2 × 2 ID photograph" | when configured |

No other form asks for a photograph; nothing is imposed universally.

**Customer (Client Portal, six languages)**: "Take a photo now" (phone camera
input), "Upload an existing photo" (JPEG/PNG), "I will provide it later";
illustrated instructions (white wall, lighting, camera position, expression,
eyewear/headwear, recent unedited original). Missing, unsuitable or
pending photographs never block submission or payment.

**Staff (application page → Review & prepare photograph)**:
- the original upload, kept unchanged; the form's own requirement quoted;
- crop to 2 × 2 in with a framing guide, conservative whole-image brightness /
  contrast / colour (90–115 %, 85–110 % colour) — no retouching, facial
  changes, generative tools or upscaling;
- preview; the prepared JPEG is stored separately (`photo_preparations`);
- output is at most the source crop's own pixels: 600 × 600 px (300 DPI) when
  the source permits, otherwise saved at its real size, labelled below print
  resolution and **cannot be approved** — request a replacement;
- approval requires the form-specific suitability checklist;
- replacement requests through the Client Portal with a fixed reason shown
  in the customer's language (incl. "studio photograph" for a conventional one);
- downloads after approval: 4 × 6 in print sheet (four photos, cut guides),
  single 2 × 2 in PDF, JPEG tagged 300 DPI.

**Filing readiness (BI forms)**: "Glue the printed, approved photograph into
the form's photograph box before filing" (not embedded in the PDF), with
"done" or "conventional photograph obtained".

**Owner confirmation (26 Dec 2026)**: the FIS owner confirmed that BI accepts
photographs FIS prepares and prints from customer phone pictures for
CCS-A-NTSP-2016, CGAF-003-Rev 2 and IRD04.QF.004. Recorded in
`photo-specs.js` as `digitalPreparation: "owner_confirmed"` (the owner's
confirmation, not published BI policy); the staff page and the filing item
state it, and the "not verified" warning no longer appears. Each form's own
conditions still apply (recent, colour, white background, unaltered; no
eyewear/headwear where stated), and a conventional photograph can still be
recorded. To restore the warning, set the value back to `"unverified"`.

Migration `0026_application_photographs.sql` (additive).

Tests: Worker 404 passed / 0 failed (incl. `photos.test.js`); engine 112/112
(incl. `photo-print.test.js`: 4 × 6 in sheet, exact 2 × 2 in single); journey 24
(phone capture → staff prepare at 600 px/300 DPI → approve → print sheet) and the
affected journeys 05, 06, 09, 13, 19 (NTSP, CGAF-003, IRD04), 22, 23: 23/23.
Staging: migration 0026 applied; Worker `0ee86609-e1fc-426c-a7a1-736d7c860d23`,
Pages `5e407149`; a staging-only NTSP test service
(`staging-test-interactive-ccs-a-ntsp-2016`, fictional test prices copied from
the existing staging test services) for checking; live photo checks 7/7, smoke 29/29.

## 8. Final launch preparation (26 Dec 2026)

- **Production baseline verified (read-only)**: migrations 0001–0022, Worker
  from 19 Oct, no QR Ph settings, 20 inactive services, originals present and
  byte-identical, customer/staff backgrounds absent — see the release checklist.
- **Catalogue bulk import** (`docs/FIS_CATALOGUE_IMPORT_FORMAT.md`): JSON upload
  → preview (create/update/unchanged/blocked, price diffs, errors, duplicate
  warnings; nothing written) → atomic apply as inactive drafts with price
  history (approval cleared on change) → per-service approval/activation →
  rollback (latest first). Export of the current catalogue in import format.
  Migration 0027. The production catalogue baseline (20 service IDs, read-only
  export) was given to the owner for Claude Duet.
- **Launch defect fixed**: the rate limits made effective in §2 were per
  address only (5–8 per 15 min). Many Philippine mobile customers share one
  carrier address, so genuine customers could have been refused on launch
  day. Now: per email address 5 (sign-in, enquiry) / 8 (checkout start) per
  15 min, per address 30–40.
- Tests: Worker 408 passed / 0 failed (incl. `catalogueImport.test.js`,
  rate-limit test); browser journeys 01–08, 12, 17, 23, 24, 25 (checkout,
  payment, booking, portal, email outcome, launch operations, photographs,
  import): 27 / 27.
- Staging: migration 0027 applied (schema = 0001–0027, 478 columns, verified
  against a fresh local apply); Worker `b7039ba9-a44c-41f8-834d-fbac5c7844d9`;
  Pages `5e407149` (no site change since); smoke 29 / 29, photo checks 7 / 7.

## 9. Release rehearsal (26 Dec 2026)

The production release and every rollback were rehearsed on isolated
infrastructure with a fictional 48-service catalogue; results, timings and
the four defects found and fixed (several services per category, government
charges presentation, domestic-only free delivery, bookings without forms)
are in `FIS_PRODUCTION_RELEASE_CHECKLIST_JANUARY_2027.md` §H. Migration 0028
(`government_charges`). Staging Worker `1e15db90-5475-4a1e-9167-2310571cde16`,
Pages `ab07e81d`.
