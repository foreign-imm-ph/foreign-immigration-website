# Catalogue import format (v1)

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
| `offeringType` | yes | purchase mechanism — `document_automated` (online purchase + automated BI form), `document_manual` (online purchase, staff prepare the document), `fixed_price_service` (online purchase, service), `bookable_service` (online booking — **the Airport VIP flight booking flow only**), `enquiry_service` (enquiry only, quoted individually, never purchasable). Several services may share one category and one automated form; the website lists each of them. |
| `biFormId` | automated only | one of the 14 automated forms (e.g. `CCS-A-NTSP-2016`, `CGAF-003-Rev 2`) |
| `processing` | document types | `{ "express": {...}, "regular": {...} }`, each `{ "enabled": true, "price": "1500.00", "minBusinessDays": 2, "maxBusinessDays": 3 }`. An enabled tier needs all three; at least one tier enabled. Disabled tiers may omit the rest. |
| `priceComponents` | fixed_price / bookable | `[{ "type": "service_fee" \| "government_fee" \| "other", "label": "...", "amount": "2500.00" }]`, total above zero |
| — | enquiry_service | no prices at all |
| `supportsDelivery` | no | true / false — domestic (Philippine) delivery is complimentary; international delivery is quoted separately |
| `governmentCharges` | no | `"included"` (default — all-inclusive price, customers see "Listed prices include applicable government fees") or `"assessed_separately"` (customers are told before buying that BI assesses the fees separately; FIS later sends an itemised payment request) |
| `displayOrder` | no | whole number |
| `serviceGroup`, `customerPriceLabel` | no | text |
| `content` | `en` required | per language (`en`, `zh-CN`, `zh-Hant`, `ko`, `ja`, `vi`): `title`, `shortDescription`, `eligibilityText` (required), `noticesText`, `postPurchaseInstructions` (optional). Missing languages are warnings. Imported text is owner-approved and never machine-regenerated. |
| `requirements` | no | supporting documents: `[{ "kind": "document", "label": { "en": "...", "ko": "..." } }, { "kind": "photo", "photoSpec": "2x2", "label": { "en": "2 × 2 photo" } }]`. They become Client Portal document requests when an order starts (never a purchase gate). |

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
- the file is re-validated at apply time against the catalogue as it is then.
