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
  // as many copies as fit a 4 x 6 inch sheet (max 2 x 3), cut guides at each edge
  const page = doc.addPage([4 * 72, 6 * 72]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const cols = Math.max(1, Math.min(2, Math.floor((4 * 72) / w))), rows = Math.max(1, Math.min(3, Math.floor((6 * 72 - 90) / h)));
  const x0 = (4 * 72 - cols * w) / 2, y0 = 6 * 72 - 0.5 * 72 - rows * h;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) page.drawImage(img, { x: x0 + c * w, y: y0 + r * h, width: w, height: h });
  const grey = rgb(0.55, 0.55, 0.55);
  for (let c = 0; c <= cols; c++) { const x = x0 + c * w; page.drawLine({ start: { x, y: y0 - 14 }, end: { x, y: y0 - 4 }, thickness: 0.5, color: grey }); page.drawLine({ start: { x, y: y0 + rows * h + 4 }, end: { x, y: y0 + rows * h + 14 }, thickness: 0.5, color: grey }); }
  for (let r = 0; r <= rows; r++) { const y = y0 + r * h; page.drawLine({ start: { x: x0 - 14, y }, end: { x: x0 - 4, y }, thickness: 0.5, color: grey }); page.drawLine({ start: { x: x0 + cols * w + 4, y }, end: { x: x0 + cols * w + 14, y }, thickness: 0.5, color: grey }); }
  page.drawText(`Print at 100% (actual size) on 4 x 6 in paper. Each photo: ${spec.label.replace(/×/g, 'x')}.`, { x: 14, y: 30, size: 7, font, color: grey });
  if (label) page.drawText(label.slice(0, 90), { x: 14, y: 18, size: 7, font, color: grey });
  return doc.save();
}


// page sizes in points (tests / checks)
async function pdfPageSizes(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => p.getSize());
}

module.exports = { photoPrintPdf, pdfPageSizes };
