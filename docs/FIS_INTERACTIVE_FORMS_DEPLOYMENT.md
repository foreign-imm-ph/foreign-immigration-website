# FIS Interactive Official Forms: Assets and Deployment Instructions

Prepared 15 December 2026. **Nothing in this document has been executed.**
No deploy, R2 upload, migration or merge has been done. The Cloudflare token
in use is read-only. Follow these steps only after the owner authorises a
staging deploy, and later the sixth production release.

## 1. What a deploy needs

| Item | Needed? |
|---|---|
| D1 migrations | **None.** Answers keep their existing shapes: `__notApplicableFields` and staff resolutions live in the existing JSON answer columns and audit-log metadata (keys only). |
| Secrets, bindings, DNS, Access | **No change.** The `/staff/*` interactive routes sit behind the existing `requireStaff`. |
| Worker code | Dev-branch HEAD. All 14 configured forms are listed in `worker/src/lib/biFormInteractive.js`. |
| R2 objects, private `fis-bi-forms-library` bucket (`BI_FORMS_LIBRARY`) | 14 × `backgrounds/<formId>.png` (customer crops, needed by **approval** and the customer editor) and 14 × `staff-backgrounds/<formId>.png` (full pages, **staff editor only**). |

**If a background is missing:**
- *Customer background:* the portal silently opens the classic questionnaire
  instead, and approval refuses with a clear 501 (`1f9fbe4`). No broken
  editor and no orphan documents.
- *Staff background:* the staff editor shows a "not installed" message,
  and the standard staff view keeps working.

## 2. Generating the assets (local, confidential)

The originals and every PNG derived from them are confidential. **Never
commit them.**

```
# originals: download read-only to a private folder (FIS_BI_ORIGINALS_DIR)
cd bi-forms-library/engine
FIS_BI_ORIGINALS_DIR=/private/originals node scripts/generate-blank-backgrounds.js /private/backgrounds
FIS_BI_ORIGINALS_DIR=/private/originals node scripts/generate-blank-backgrounds.js /private/staff-backgrounds --staff-full-page
```

Both commands were run locally on 15 Dec 2026 for all 14 forms. The
results are in the session scratchpad: 28 PNGs, 10.2 MB, with a
manifest of keys, sizes, SHA-256 hashes and pixel sizes
(`interactive-r2-manifest.json`), delivered privately. The files are
144 DPI:
- customer crops: the approved regions
- staff full pages: 1224 px wide, 1872–3788 px tall

## 3. Upload, staging first (needs an R2-write token; do not run until authorised)

```
cd worker
for f in /private/backgrounds/*.png; do
  npx wrangler r2 object put "fis-bi-forms-library/backgrounds/$(basename "$f")" --file="$f" --content-type=image/png --remote
done
for f in /private/staff-backgrounds/*.png; do
  npx wrangler r2 object put "fis-bi-forms-library/staff-backgrounds/$(basename "$f")" --file="$f" --content-type=image/png --remote
done
```

Use the staging bucket name or environment for staging (see
`FIS_PRODUCTION_INTEGRATION_AND_RELEASE.md` §15).

Then verify:
1. `wrangler r2 object get … --remote --file=/tmp/x.png` for a sample of
   keys, with `sha256sum` matching the manifest.
2. Open each form on the deployed site with a fictional test order:
   - the customer editor appears (not the classic fallback);
   - the staff editor shows the full page with protected outlines;
   - one approval per form family produces `staff_pdf` and
     `customer_preview`.

**Never upload `staff-backgrounds/*` under `backgrounds/`.** Customers
are served `backgrounds/`.

## 4. Rollback

- **One form:** remove its id from `PRESENTATIONS` in
  `worker/src/lib/biFormInteractive.js` and redeploy. That form returns
  to the classic questionnaire and live preview; answers are unaffected.
- **All forms:** empty the list.
- **Customer opt-out:** customers can always choose "use the classic
  questionnaire" per submission.
- **R2 objects** can stay in place: nothing reads them once a form is
  disabled.

## 5. Production-relevant behaviour changes in this release

| Change | Effect |
|---|---|
| Purpose-line fix (`wrappedPairs`) | Staff-entered Purpose now prints on 2014-13-002, CDR, NTSP and 2014-08-015 |
| Confirmed N/A | Printed only where the form instructs it (2014-13-002, CCS-A-CDR-2016, ARD04.QF.003) and the field is explicitly confirmed. On ARD04 a confirmed N/A satisfies a required field at submission. |
| Staff customer-fields route | Accepts `__resolveAssistance` and `__notApplicableFields`; audit metadata gains `resolvedAssistanceRequests` and `notApplicable` (keys only) |
| Checkout wording | "Questionnaire" becomes "Application Form" in six languages |
