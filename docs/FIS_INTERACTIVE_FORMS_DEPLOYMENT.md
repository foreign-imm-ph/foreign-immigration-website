# FIS Interactive Official Forms: Assets and Deployment Instructions

Updated 15 December 2026. **Nothing in this document has been executed.**
No deploy, R2 upload, D1 change, credential change or merge has been done.
The Cloudflare token in use is read-only. Follow these steps only after the
owner authorises, separately and in this order:
1. a **staging** deploy;
2. the sixth **production** release.

## 1. Resources: staging versus production

Both environments are defined in `worker/wrangler.toml`.

| | Staging (`--env staging`) | Production (no `--env`) |
|---|---|---|
| Worker | `fis-backend-staging` | `fis-backend` |
| D1 | `fis-backend-staging` (34eb40c1-…) | `fis-backend` (85d16e91-…) |
| R2: forms library | **`fis-bi-forms-library-staging`** | **`fis-bi-forms-library`** |
| R2: client files | `fis-client-files-staging` | `fis-client-files` |

**Every command below names its bucket and environment explicitly.** Never
rely on a default.

### Guard checks before ANY remote write

Run these and stop if any check fails:

```
# 1. Which account / token? (expect the owner-approved token, write scope only when authorised)
npx wrangler whoami
# 2. Target bucket exists and is the intended one (staging first)
npx wrangler r2 bucket list | grep -x "fis-bi-forms-library-staging"
# 3. Refuse to proceed against production unless the release was approved in writing
[ "$FIS_TARGET" = "staging" ] || { echo "Production write: confirm written release approval"; exit 1; }
# 4. Dry-run listing of what will be written (no network)
ls -la /private/backgrounds /private/staff-backgrounds
```

In every upload loop, use `$BUCKET`, set once from `$FIS_TARGET`:

```
case "$FIS_TARGET" in
  staging)    BUCKET=fis-bi-forms-library-staging ;;
  production) BUCKET=fis-bi-forms-library ;;
  *) echo "set FIS_TARGET=staging|production"; exit 1 ;;
esac
```

## 2. What a deploy needs

| Item | Needed? |
|---|---|
| D1 migrations | **None.** New state lives in the existing JSON answer columns: `__notApplicableFields` and `__originalSubmission` in customer answers, and audit metadata (keys only). |
| Secrets, bindings, DNS, Access | **No change.** |
| Worker code | Dev-branch HEAD. All 14 configured forms are listed in `worker/src/lib/biFormInteractive.js`. |
| R2 objects (forms-library bucket of the target environment) | 14 × `backgrounds/<formId>.png` (customer: approved regions, government-only portions painted out) and 14 × `staff-backgrounds/<formId>.png` (full pages, staff only). |

### If an object is missing

| Missing | Effect |
|---|---|
| `backgrounds/<id>.png` | The portal opens the classic questionnaire. Approval refuses with a clear 501 and writes nothing. The public catalogue "preview official form" button answers 501. |
| `staff-backgrounds/<id>.png` | The staff interactive editor shows a "not installed" message; the standard staff view keeps working. |

Release note: the public preview now uses `backgrounds/<id>.png`, no
longer the original. Production previews therefore need the customer
backgrounds uploaded in the same release.

## 3. Generating the assets (local, confidential, reproducible)

The originals and every PNG derived from them are confidential. **Never
commit them.**

**Persistence:** the copies generated on 15 Dec 2026 live only in this
session's scratchpad (ephemeral). They will **not** be available in a
later session. Regenerate them as follows; the output is deterministic for
the same originals and configs, and the SHA-256 manifest makes it
verifiable.

```
# 1. Originals: download read-only from the PRODUCTION forms-library bucket
#    into a private folder outside the repository (a read-only token suffices)
mkdir -p /private/originals && cd worker
for id in 2014-01-011 2014-08-015 2014-13-002 2014-13-006 2021-03-001 ADM05.QF.001 ARD04.QF.003 \
          BOC04.QF.001 BOC04.QF.002 CCS-A-CDR-2016 CCS-A-NTSP-2016 CGAF-002-Rev3 "CGAF-003-Rev 2" IRD04.QF.004; do
  npx wrangler r2 object get "fis-bi-forms-library/originals/$id.pdf" --remote --file="/private/originals/$id.pdf"
done
# 2. Generate (needs poppler-utils and python3-pil)
cd ../bi-forms-library/engine && npm ci
FIS_BI_ORIGINALS_DIR=/private/originals node scripts/generate-blank-backgrounds.js /private/backgrounds
FIS_BI_ORIGINALS_DIR=/private/originals node scripts/generate-blank-backgrounds.js /private/staff-backgrounds --staff-full-page
# 3. Verify against the manifest (sha256 per object)
sha256sum /private/backgrounds/*.png /private/staff-backgrounds/*.png
```

**Manifest** (`interactive-r2-manifest.json`, delivered privately):
- 28 objects, 9.9 MB.
- Customer and staff images are identical only for 2014-01-011 and
  2021-03-001. Those forms have no government-only portion, so the full
  page is their approved customer region.

For six forms, the generator logs each painted-out area:
- BOC04.QF.001/002 and CGAF-002-Rev3: claim stub and "do not fill" box
- CGAF-003-Rev 2: "do not fill" box and approval block
- ADM05.QF.001: official-use strip
- IRD04.QF.004: evaluator line

## 4. Upload (staging first; do not run until authorised)

```
FIS_TARGET=staging   # later, and only with written release approval: production
# … guard checks from §1 …
cd worker
for f in /private/backgrounds/*.png; do
  npx wrangler r2 object put "$BUCKET/backgrounds/$(basename "$f")" --file="$f" --content-type=image/png --remote
done
for f in /private/staff-backgrounds/*.png; do
  npx wrangler r2 object put "$BUCKET/staff-backgrounds/$(basename "$f")" --file="$f" --content-type=image/png --remote
done
npx wrangler deploy --env staging      # production: `npx wrangler deploy` (release only)
```

**Never upload `staff-backgrounds/*` under `backgrounds/`.** Customers are
served `backgrounds/`.

**Verification (staging):**
1. Fetch a sample of keys with `wrangler r2 object get … --remote` and
   compare `sha256sum` against the manifest.
2. With a fictional order per form family:
   - the customer editor appears;
   - the staff editor shows the full page with protected outlines;
   - approval is refused while an N/A decision or help request is open,
     and succeeds once resolved;
   - `staff_pdf` and `customer_preview` are produced;
   - the customer copy and public preview show no government-only
     portion.

## 5. Rollback

- **One form:** remove its id from `PRESENTATIONS` in
  `worker/src/lib/biFormInteractive.js` and redeploy. That form returns to
  the classic questionnaire and preview; answers are unaffected. Its
  public blank-form preview also turns off: there are no approved regions.
- **R2 objects** can stay; nothing reads them once a form is disabled.
- **Customer opt-out:** "use the classic questionnaire" remains available
  per submission.

## 6. Behaviour changes that reach production with the release

| Change | Effect |
|---|---|
| Purpose-line fix | Staff-entered Purpose now prints (2014-13-002, CDR, NTSP, 2014-08-015) |
| Approval completeness, both staff paths | Refused until mandatory answers are present, help requests resolved and, on "write N/A" forms (2014-13-002, CCS-A-CDR-2016, ARD04.QF.003), every listed field answered or confirmed N/A. Existing submissions under review may need staff to confirm N/A before approval. |
| Government-only fields | `applicationNumber` (BOC04.QF.001/002, CGAF-002-Rev3, CGAF-003-Rev 2) and the IRD04 evaluator line are no longer accepted, required or printed by FIS |
| 2021-03-001 | ACR/ICR answers are only asked, and only printed, when the applicant has them |
| Stale conditional answers | Never printed |
| Staff corrections | Yes/no answers and repeatable rows are now correctable through the audited route; the original submission is snapshotted; a correction basis is recorded |
| Public preview | Built from the restricted customer background |
| Checkout and language selectors | "Application Form" wording; language names instead of codes |
