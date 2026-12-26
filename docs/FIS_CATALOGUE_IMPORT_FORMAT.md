# Catalogue import format (v1, specification revision 2.1 — 26 Dec 2026)

Staff Portal → Instant Services Catalogue → **Import the catalogue (bulk)**
(administrators). One JSON file loads the owner-approved catalogue:

1. **Upload** → a preview lists every service as *create*, *update*,
   *unchanged* or *blocked*, with price/processing changes, errors and
   warnings. Nothing changes in the catalogue at this step.
2. **Apply** (only when there are no errors) → one atomic database batch.
   Every imported service is an **inactive draft**; changing an existing
   service clears its earlier approval (kept for rollback). Prices are
   written to price history.
3. **Approve and activate** each service on its catalogue page (existing
   workflow: draft → approved → active, with the approver recorded).
4. **Roll back** an applied import (latest first) if needed: new services
   are removed (or archived if they already have orders), changed services
   are restored, and price history records the restoration. Services that
   have already been activated are never touched by an import or rollback.

**Dry run without the Staff Portal** (no writes, no network): from
`worker/`, `node scripts/catalogue-dry-run.mjs catalogue.json
[--baseline snapshot.json] [--report report.json]` runs the same validation
against an in-memory copy of the schema, optionally loaded with a
read-only snapshot of the current catalogue (`SELECT * FROM` the four
catalogue tables). It prints every field-level error and warning.

Start from the current catalogue: **Export (import format)** downloads
every service with its stable ID; edit it and re-import. The production
baseline export (20 services, before migrations 0023–0027) is provided
separately to the owner.

## File

```json
{
  "formatVersion": 1,
  "services": [ { ...service... } ]
}
```

## Service

| Field | Required | Rules |
|---|---|---|
| `id` | yes | stable service ID, 3–64 of `a-z 0-9 -` (e.g. `svc-ntsp`). Existing ID = update. |
| `serviceSlug` | yes | website category: visa-applications, work-visas, extensions-compliance, residency-status, family-spousal, corporate-mobility, status-review, motions-blacklist, legal-support, airport-vip, lost-passport, acr-icard, exit-clearance, document-verification, complex-tailored, property-transfer, other |
| `offeringType` | yes | purchase mechanism — `document_automated` (online purchase + automated BI form), `document_manual` (online purchase, staff prepare the document), `fixed_price_service` (online purchase, service), `bookable_service` (online booking — **the Airport VIP flight booking flow only**), `enquiry_service` (enquiry only, quoted individually, never purchasable). Several services may share one category and one automated form; the website lists each of them. **An existing service's offering type cannot be changed by an import** (error) — the platform's purchase mechanisms are authoritative; an owner-approved change is made on the service's catalogue page. |
| `biFormId` | automated: yes; manual / fixed-price / enquiry: optional | the official BI form. Automated: one of the 14 automated forms (e.g. `CCS-A-NTSP-2016`, `CGAF-003-Rev 2`). Staff-prepared, fixed-price and enquiry-only services keep it as the service's official-form reference. **Omitting `biFormId` when updating keeps the existing association.** An import never changes or removes an existing service's form (error); adding one to an existing service is flagged for owner approval. Bookings never store one. |
| `processingBasis` | recommended for document types | what the business-day range measures, shown to customers in their language: `fis_preparation` (FIS prepares the documents; BI processing not included), `fis_preparation_and_filing` (prepared and filed; BI processing after filing not included), `appointment_arrangement` (FIS arranges the appointment; date depends on availability), `complete_fulfilment` (the whole service, start to finish), `government_dependent` (estimate only — depends on BI). Missing = warning. |
| `processing` | document types | `{ "express": {...}, "regular": {...} }`, each `{ "enabled": true, "price": "1500.00", "minBusinessDays": 2, "maxBusinessDays": 3 }`. An enabled tier needs all three; at least one tier enabled. Disabled tiers may omit the rest. |
| `priceComponents` | fixed_price / bookable | `[{ "type": "service_fee" \| "government_fee" \| "other", "label": "...", "amount": "2500.00" }]`, total above zero |
| — | enquiry_service | no prices at all |
| `supportsDelivery` | no | true / false — domestic (Philippine) delivery is complimentary; international delivery is quoted separately |
| `governmentCharges` | no | `"included"` (default — all-inclusive price, customers see "Listed prices include applicable government fees") or `"assessed_separately"` (customers are told before buying that BI assesses the fees separately; FIS later sends an itemised payment request) |
| `displayOrder` | no | whole number |
| `serviceGroup` | no | text |
| `customerPriceLabel` | no | English price label (e.g. "Preparation fee"). Per-language labels go in `content.<lang>.priceLabel`; without one, customers see the standard label in their own language ("Document price", "Service price", "Quoted on enquiry" — all six languages), never English on a non-English page. |
| `content` | `en` required | per language (`en`, `zh-CN`, `zh-Hant`, `ko`, `ja`, `vi`): `title`, `shortDescription`, `eligibilityText` (required); optional `noticesText`, `postPurchaseInstructions`, `inclusions` and `exclusions` (lists of up to 30 items, each ≤ 300 characters — shown as "Included" / "Not included"), `priceLabel` (≤ 60), `processingNote` (what the processing time covers for this service, ≤ 1000), `expressNote` (what Express actually speeds up, e.g. "Express shortens FIS preparation only; BI processing time is unchanged"), `regularNote`; and provenance — `translationSource` (`original` for English; `owner_approved_ai`, `professional` or `original` for other languages; `machine_unreviewed` is refused) and `linguisticVerification` (`unverified` default, or `native_speaker_verified` with `linguisticVerifiedBy`: the verifier's name). Imported text is published (owner-approved) but is **not** recorded as native-speaker verified unless the file says who verified it. Missing languages and missing `translationSource` are warnings. |
| `requirements` | no | supporting documents: `[{ "kind": "document", "label": { "en": "...", "ko": "..." } }, { "kind": "photo", "photoSpec": "2x2", "label": { "en": "2 × 2 photo" } }]`. `photoSpec`: `2x2`, `1x1`, `35x45mm`, or `staff_confirms` (size confirmed by FIS staff per case; staff choose the size when preparing). Purchasable services: each becomes a Client Portal document request when an order starts (never a purchase gate). Enquiry-only services: shown on the catalogue as guidance; nothing is requested from the customer to enquire. Photographs stay complimentary (FIS crops, checks and prints). An automated form that already requires a photograph (NTSP and CGAF-003 always; IRD04 when staff decide) requests it itself: the same size is not stored twice (warning), a different size is an error. One photograph request per application. |

**Prices are exact strings** (`"1500"`, `"1500.00"`, `"1,500.50"`), never
numbers, so no rounding can occur. Amounts are PHP, VAT/fee treatment as
written in the owner's workbook.

## Checks performed

- exact prices, positive whole business days, max ≥ min;
- purchase mechanism consistent with prices (enquiry services unpriced);
- known category and automated form;
- duplicate IDs and duplicate English titles within the file (errors);
- an existing service with the same English title or the same automated
  form under a different ID (warnings — possible duplicates);
- approved or live existing services are **blocked** (change them on their
  own page, or set them to draft/paused first);
- the file is re-validated at apply time against the catalogue as it is then;
- a `displayOrder` already used by another service in the file or by a service the file leaves alone (warning);
- services **not in the file are never changed** (an import is not a
  replacement of the whole catalogue);
- processing basis, translation provenance and verification, photograph
  sizes against the form's own rule (above).

## Owner decision IMP-04 — stated quantities (26 Dec 2026)

FIS keeps all-inclusive pricing. The advertised price covers the standard
service as defined: applicable standard government fees, FIS professional
and administrative fees, ordinary preparation, filing and collection,
operational transport, complimentary photograph preparation and printing
and complimentary domestic delivery where applicable. International
shipping is charged separately.

Where a government fee varies with quantity, duration or eligibility, the
file defines what the price covers in `inclusions` and what it does not in
`exclusions` (six languages), and `noticesText` must say the same — never
"the government fee is included" without the covered quantity. Customers
see the lists on the service page, at the checkout review and on the
receipt, with "Anything not included is quoted and agreed with you before
any additional charge"; the lists are frozen into each order. Additional
documents, extensions beyond the scope, and genuinely case-specific fines
are collected only through the existing itemised payment request, after
disclosure. A service whose government fee is not yet confirmed stays
inactive for owner review. Use `governmentCharges: "assessed_separately"`
only where the owner decides so for a specific service.

## Final validation (before import)

`node scripts/catalogue-dry-run.mjs <file> --baseline <read-only production snapshot> --expected-prices <owner prices> --report <report.json>`
— importer errors and warnings, owner-directed prices checked to the
centavo, and every deviation of an existing service from production
(title, category, offering type, form, prices and days, scope text,
government charges, availability) listed for owner approval. Services not
in the file are reported as unchanged.

## Commercial policies the format supports

| Policy | How |
|---|---|
| All-inclusive pricing | `governmentCharges: "included"` (default) |
| BI fees charged separately | `governmentCharges: "assessed_separately"` — disclosed on the catalogue card, at review and on the receipt (six languages); the fee is later collected with an itemised Staff Portal payment request, recorded and reconciled like any payment |
| Complimentary domestic delivery | `supportsDelivery: true`; any address outside the Philippines is international and quoted separately |
| Express disabled | `"express": { "enabled": false }` — only Regular is offered or accepted |
| Express speeds up only part of the work | `processingBasis` plus `content.<lang>.expressNote` |
| Enquiry-only | `offeringType: "enquiry_service"`, no prices; `requirements` are guidance |
| Included quantities / scope | `content.<lang>.inclusions` / `exclusions` (e.g. "Government fee for one document of up to 10 pages"); amounts beyond the stated quantity are collected by itemised payment request. Different quantities at different prices can also be separate services sharing a category and form. There is no per-unit price calculator. |

## Approval after import and after direct edits

An import always leaves services as inactive drafts and clears an earlier
approval. On the Staff Portal, a direct change to an **approved** service's
material terms — any price or tier on/off, processing days, processing
basis, offering type, official form, government charges, delivery, the
English title, description, eligibility, notices, included / not included
items, processing or Express / Regular notes, price label, or post-purchase
instructions — also clears the approval and
takes the service off sale (status *ready_for_review*) until an
administrator approves it again. The page shows what changed and who
changed it; the audit log keeps the earlier approval. Orders already
placed keep the price and terms they were bought on. Non-material edits
(display order, non-English translations, supporting-document requirements)
keep the approval.

The Staff Portal (catalogue page and guided *New service* form) edits the
same fields as this format, with the same validation and approval rules;
the visual service-page builder changes only the page's presentation
(photographs and editorial blocks), never these terms.
