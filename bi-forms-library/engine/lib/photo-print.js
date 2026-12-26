// Application photograph print output (Dec 2026): PDF at exact physical
// size (points, independent of pixel density) -- a 4 x 6 inch sheet with
// four copies and cut guides, or the single photograph. The image is
// embedded unchanged (no resampling here).
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

/**
 * Print sheet at exact physical size (PDF points, not pixel density):
 * a 4 × 6 inch sheet with four copies and cut guides, or the single photo.
 */
async function photoPrintPdf(jpegBytes, spec, { layout = "sheet", label = "" } = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`FIS application photograph ${spec.label}`);
  doc.setCreator("FIS Staff Portal");
  const img = await doc.embedJpg(jpegBytes);
  const w = spec.widthIn * 72, h = spec.heightIn * 72;
  if (layout === "single") {
    const page = doc.addPage([w, h]);
    page.drawImage(img, { x: 0, y: 0, width: w, height: h });
    return doc.save();
  }
  const page = doc.addPage([4 * 72, 6 * 72]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const gap = 0; // photos abut; cut along the guides
  const x0 = (4 * 72 - 2 * w - gap) / 2, y0 = 6 * 72 - 0.5 * 72 - 2 * h - gap;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) page.drawImage(img, { x: x0 + c * (w + gap), y: y0 + r * (h + gap), width: w, height: h });
  const grey = rgb(0.55, 0.55, 0.55);
  for (const x of [x0, x0 + w, x0 + 2 * w]) { page.drawLine({ start: { x, y: y0 - 14 }, end: { x, y: y0 - 4 }, thickness: 0.5, color: grey }); page.drawLine({ start: { x, y: y0 + 2 * h + 4 }, end: { x, y: y0 + 2 * h + 14 }, thickness: 0.5, color: grey }); }
  for (const y of [y0, y0 + h, y0 + 2 * h]) { page.drawLine({ start: { x: x0 - 14, y }, end: { x: x0 - 4, y }, thickness: 0.5, color: grey }); page.drawLine({ start: { x: x0 + 2 * w + 4, y }, end: { x: x0 + 2 * w + 14, y }, thickness: 0.5, color: grey }); }
  page.drawText(`Print at 100% (actual size) on 4 x 6 in paper. Each photo: ${spec.label}.`, { x: 14, y: 30, size: 7, font, color: grey });
  if (label) page.drawText(label.slice(0, 90), { x: 14, y: 18, size: 7, font, color: grey });
  return doc.save();
}


// page sizes in points (tests / checks)
async function pdfPageSizes(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => p.getSize());
}

module.exports = { photoPrintPdf, pdfPageSizes };
