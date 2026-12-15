#!/usr/bin/env node
// Generates the pre-rendered blank-region background PNG each form's
// Workers-compatible customer-preview compositor (../lib/svg-compose.js)
// composites the customer's actual field values on top of, replacing the
// per-request Poppler rasterization raster-pipeline.js's composeCustomerCanvas
// does today -- see svg-compose.js's header comment for why a per-request
// raster step has no Workers-compatible equivalent, and why the background
// must instead be pre-rendered exactly once, offline, like this.
//
// Deliberately LOCAL-ONLY and NOT run automatically: this script uses the
// existing, already-proven Poppler-based raster pipeline (raster-pipeline.js),
// which depends on a native binary and a filesystem -- the same reasons
// that pipeline cannot run inside a Worker are exactly why this generation
// step must happen here, ahead of time, rather than at request time.
//
// This script does NOT upload anything to Cloudflare. Phase 2 Stage 5's
// authorization boundary (see bi-forms-library/PHASE2_INTEGRATION_PLAN.md
// and the Stage 5 approval message) explicitly excludes modifying live
// Cloudflare resources without separate approval -- generating these PNGs
// locally is prepared and explained, not applied. Upload them to the
// existing private fis-bi-forms-library R2 bucket (BI_FORMS_LIBRARY
// binding) at backgrounds/<formId>.png, e.g.:
//   wrangler r2 object put fis-bi-forms-library/backgrounds/CCS-A-CDR-2016.png --file=<output>/CCS-A-CDR-2016.png
// only once that's explicitly authorized.
//
// Usage: FIS_BI_ORIGINALS_DIR=/path/to/originals node generate-blank-backgrounds.js [outDir] [--staff-full-page] [--form=<formId>]
// (originals are confidential and never committed -- same convention tests/run-all.js uses)
//
// --staff-full-page renders the interactive Staff Portal editor's
// background instead: every page of the form, uncropped, stacked with the
// same divider (interactive-layout.js staffRegions()). It shows the WHOLE
// official page, restricted government sections included, so it is staff-
// only by construction: upload it (when authorized) to
// staff-backgrounds/<formId>.png, which only the Access-protected /staff/*
// routes read -- never to backgrounds/, which customers are served.
const fs = require("fs");
const path = require("path");

const { loadFormConfig, listFormIds } = require("../lib/config-loader");
const { getCanvasDims } = require("../lib/render-pipeline");
const { staffRegions, customerRestrictedRects } = require("../lib/interactive-layout");
const os = require("os");
const { execFileSync } = require("child_process");
const { composeCustomerCanvas } = require("../lib/raster-pipeline");

const DPI = 144; // must match svg-compose.js's DPI constant exactly

async function main() {
  const originalsDir = process.env.FIS_BI_ORIGINALS_DIR;
  if (!originalsDir) {
    console.error("FIS_BI_ORIGINALS_DIR must be set to a local directory containing <formId>.pdf for each form.");
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const staffFullPage = args.includes("--staff-full-page");
  const onlyForm = (args.find((a) => a.startsWith("--form=")) || "").slice("--form=".length);
  const outDir = args.find((a) => !a.startsWith("--")) || path.join(__dirname, "..", "..", "generated-backgrounds");
  fs.mkdirSync(outDir, { recursive: true });

  for (const formId of listFormIds()) {
    if (onlyForm && formId !== onlyForm) continue;
    const originalPath = path.join(originalsDir, `${formId}.pdf`);
    if (!fs.existsSync(originalPath)) {
      console.warn(`Skipping ${formId}: no original at ${originalPath}`);
      continue;
    }
    const { coordinateMap: loadedMap, presentation } = loadFormConfig(formId);
    // Full-page staff variant: the identical generator, fed full-page
    // regions in place of the approved customer crop.
    const coordinateMap = staffFullPage
      ? { ...loadedMap, customerPreviewCropBox: undefined, customerVisibleRegions: { regions: staffRegions(loadedMap) } }
      : loadedMap;
    const originalBytes = fs.readFileSync(originalPath);

    // The untouched original.pdf bytes, not run through pdf-lib/
    // buildCustomerFieldsDocument at all -- the literal blank original
    // form artwork, no field values of any kind (not even an unmarked
    // gender checkbox -- resolveFieldValues() fails closed on a
    // checkboxSelect with no selection, by design, so a true "draw
    // nothing" pass isn't expressible as data anyway). This is exactly
    // the static background every real submission's values get
    // composited onto at request time.
    const { canvasPng, dims: rasterDims } = await composeCustomerCanvas(originalBytes, coordinateMap, DPI);

    const pureDims = getCanvasDims(coordinateMap);
    if (Math.abs(pureDims.heightPt - rasterDims.heightPt) > 0.5 || pureDims.widthPt !== rasterDims.widthPt) {
      throw new Error(
        `${formId}: getCanvasDims() (pure, used by svg-compose.js) disagrees with composeCustomerCanvas()'s own Poppler-derived dims -- ${JSON.stringify(pureDims)} vs ${JSON.stringify(rasterDims)}. Refusing to generate a background the Workers path would size inconsistently.`
      );
    }

    const outPath = path.join(outDir, `${formId}.png`);
    fs.writeFileSync(outPath, canvasPng);
    // Customer assets only: paint out government-only portions that fall
    // inside the approved crop (staff full pages keep everything).
    if (!staffFullPage) {
      const rects = customerRestrictedRects(loadedMap, presentation);
      if (rects.length) {
        const rectsPath = path.join(os.tmpdir(), `fis-redact-${process.pid}.json`);
        fs.writeFileSync(rectsPath, JSON.stringify(rects));
        execFileSync("python3", [path.join(__dirname, "..", "lib", "raster", "redact_regions.py"), outPath, rectsPath, String(DPI / 72), outPath]);
        fs.rmSync(rectsPath, { force: true });
        console.log(`${formId}: painted out ${rects.length} government-only area(s): ${rects.map((r) => r.label).join("; ")}`);
      }
    }
    console.log(`${formId}: wrote ${outPath} (${rasterDims.widthPt}x${rasterDims.heightPt.toFixed(2)}pt, ${dims_px(rasterDims)}px @ ${DPI}dpi)`);
  }

  function dims_px(d) {
    const scale = DPI / 72;
    return `${Math.round(d.widthPt * scale)}x${Math.round(d.heightPt * scale)}`;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
