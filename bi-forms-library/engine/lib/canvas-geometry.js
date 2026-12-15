// Pure canvas geometry shared by every consumer of a form's approved
// customer-visible region(s): the pdf-lib document path
// (render-pipeline.js), the Workers raster compositor (svg-compose.js), the
// offline background generator (scripts/generate-blank-backgrounds.js) and
// the interactive official-form layout builder (interactive-layout.js).
//
// Moved here verbatim from render-pipeline.js / svg-compose.js (both still
// re-export these names unchanged) so that a caller needing ONLY geometry
// does not transitively load pdf-lib or resvg -- the Worker's local test
// harness cannot resolve pdf-lib from a static import graph (see
// worker/src/lib/biFormEngine.js), and the interactive layout endpoint
// must stay testable there. No behaviour change: same functions, same
// constants, same error messages.

function getRegions(coordinateMap) {
  if (coordinateMap.customerVisibleRegions && Array.isArray(coordinateMap.customerVisibleRegions.regions)) {
    return coordinateMap.customerVisibleRegions.regions;
  }
  if (coordinateMap.customerPreviewCropBox) {
    const cb = coordinateMap.customerPreviewCropBox;
    return [{ xLeftPt: cb.xLeftPt, xRightPt: cb.xRightPt, yBottomPt: cb.yBottomPt, yTopPt: cb.yTopPt }];
  }
  throw new Error("No customerVisibleRegions or customerPreviewCropBox defined -- refusing to guess a visible region.");
}

// The same fixed divider height raster-pipeline.js's composeCustomerCanvas
// has always passed to compose_canvas.py ("22"pt) for a multi-region form.
const REGION_DIVIDER_PT = 22;

// Computes the composed multi-region canvas's logical dimensions PURELY
// from coordinateMap -- no raster/Poppler step needed, since every region
// is full-page-width and the only arithmetic involved is summing declared
// region heights plus fixed dividers. tests/run-all.js checks this agrees
// with compose_canvas.py's own Poppler-derived dims for every form.
function getCanvasDims(coordinateMap) {
  const regions = getRegions(coordinateMap);
  return getCanvasDimsForRegions(coordinateMap.pageWidthPt, regions);
}

// Same arithmetic as getCanvasDims, for an explicit region list (the
// interactive staff view stacks FULL pages, not the customer crop).
function getCanvasDimsForRegions(pageWidthPt, regions) {
  const regionHeightsPt = regions.map((r) => r.yTopPt - r.yBottomPt);
  const regionPages = regions.map((r) => (typeof r.page === "number" ? r.page : 0));
  const regionCount = regions.length;
  const dividerPt = regionCount > 1 ? REGION_DIVIDER_PT : 0;
  const heightPt = regionHeightsPt.reduce((s, h) => s + h, 0) + dividerPt * Math.max(0, regionCount - 1);
  return {
    widthPt: pageWidthPt,
    heightPt,
    dividerPt,
    regionHeightsPt,
    regionCount,
    regionPages,
  };
}

// Finds which approved region a point (in the ORIGINAL page's bottom-up
// PDF coordinate space) falls inside, then returns that point's position
// (points, top-down) within the stacked canvas. `hintYBottom`/`hintYTop`
// identify the field the point belongs to; `fieldPage` (0-indexed) must
// also agree, since every page reuses the same y coordinate space. A point
// outside every region is a real coordinate-map/region mismatch -- thrown,
// never guessed at. Tolerance 0.1pt: see the original comment in
// svg-compose.js history (independently rounded edges).
function mapPointToCanvasTdPt(pageHeightPt, regions, dims, yPdf, hintYBottom, hintYTop, fieldPage = 0) {
  const idx = regions.findIndex(
    (r) => (typeof r.page === "number" ? r.page : 0) === fieldPage && hintYBottom >= r.yBottomPt - 0.1 && hintYTop <= r.yTopPt + 0.1
  );
  if (idx === -1) {
    throw new Error(`Field on page ${fieldPage} at [${hintYBottom},${hintYTop}] does not fall within any approved customerVisibleRegions -- refusing to draw it.`);
  }
  const region = regions[idx];
  const regionTdTop = pageHeightPt - region.yTopPt;
  const preceding =
    dims.regionHeightsPt.slice(0, idx).reduce((s, h) => s + h, 0) + idx * (dims.regionCount > 1 ? dims.dividerPt : 0);
  const pointTd = pageHeightPt - yPdf;
  return preceding + (pointTd - regionTdTop);
}

module.exports = { getRegions, getCanvasDims, getCanvasDimsForRegions, REGION_DIVIDER_PT, mapPointToCanvasTdPt };
