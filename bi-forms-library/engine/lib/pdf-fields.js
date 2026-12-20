// Shared PDF field-drawing primitives, extracted verbatim from the three
// prototypes (CCS-A-CDR-2016, 2014-13-002, 2014-13-006), which had
// byte-for-byte identical implementations of these functions. No behavior
// change from what was already approved and committed.
const { rgb } = require("pdf-lib");
const CharFit = require("./char-fit");
const { isContinuous, textCaseOf, printedText, fitPolicyOf } = require("./pdf-fields-meta");

function fitCharFontSize(font, chars, boxW, boxH, maxSize = 13) {
  const hPad = 2.2; // pt padding each side
  const vPad = 2.0;
  let size = maxSize;
  while (size > 4) {
    const widest = Math.max(...chars.map((c) => font.widthOfTextAtSize(c, size)));
    if (widest <= boxW - 2 * hPad && size <= boxH - 2 * vPad) break;
    size -= 0.25;
  }
  return size;
}

// Centers a single character inside [x1,x2] x [yBottom,yTop] (PDF point
// space). Vertical centering uses Helvetica's cap-height ratio (~0.718 of
// font size), appropriate since every value is rendered upper case.
function drawCharInBox(page, font, char, x1, x2, yBottom, yTop, size) {
  if (!char || char === " ") return;
  const w = font.widthOfTextAtSize(char, size);
  const capHeight = size * 0.718;
  const x = x1 + (x2 - x1 - w) / 2;
  const y = yBottom + (yTop - yBottom - capHeight) / 2;
  page.drawText(char, { x, y, size, font, color: rgb(0, 0, 0) });
}

// Populates one character-box field through the shared fitting rules
// (char-fit.js -- the same code the interactive editor and the live
// preview use). A field mapped as a continuous rectangle
// (`layout: "continuous"`, e.g. an e-mail box) is written as one line with
// natural spacing; a character grid keeps one character per box, or, for an
// "adaptive" field, lets punctuation and up to two characters share a box
// at one consistent size. Anything that cannot be placed legibly is pushed
// to overflowReport (approval is refused until staff resolve it) -- never
// silently dropped.
function populateCharField(page, font, coordinateMap, fieldKey, value, overflowReport) {
  const f = coordinateMap.charBoxFields[fieldKey];
  if (!f) throw new Error(`Unknown char-box field: ${fieldKey}`);
  const raw = String(value ?? "");
  if (isContinuous(f)) {
    const text = printedText(fieldKey, f, raw);
    if (!text) return;
    const x0 = f.colsPt[0], x1 = f.colsPt[f.colsPt.length - 1];
    const h = f.yTopPt - f.yBottomPt;
    const fit = CharFit.fitLine(text, x1 - x0, h);
    if (!fit.fits) {
      overflowReport.push({ field: f.label, issue: `Value "${value}" does not fit on the line even at ${CharFit.MIN_LINE_PT}pt (needs ${fit.overflowPt.toFixed(1)}pt more) -- flag for staff review.` });
    }
    const y = f.yBottomPt + (h - fit.sizePt * 0.718) / 2;
    page.drawText(text, { x: x0 + CharFit.LINE_PAD, y, size: fit.sizePt, font, color: rgb(0, 0, 0) });
    return;
  }
  const v = printedText(fieldKey, f, raw);
  const fit = CharFit.fitGrid(v, f.colsPt, f.yTopPt - f.yBottomPt, fitPolicyOf(fieldKey, f));
  if (!fit.fits) {
    overflowReport.push({
      field: f.label,
      issue: `Value "${value}" (${v.length} characters) cannot be printed legibly in the ${f.colsPt.length - 1} boxes on the form -- ${fit.overflow} character(s) would not fit. Flag for staff review.`,
    });
  }
  // each glyph run centred on its slot (char-fit.js): one per box, or two
  // equal slots per box along the whole line -- one size throughout
  for (const cell of fit.cells) {
    for (const g of cell.glyphs) drawTextCentredAt(page, font, g.text, g.cx, f.yBottomPt, f.yTopPt, fit.sizePt);
  }
}

function drawTextCentredAt(page, font, text, cx, yBottom, yTop, size) {
  if (!text || !text.trim()) return;
  const w = CharFit.textWidth(text, size);
  const y = yBottom + (yTop - yBottom - size * 0.718) / 2;
  page.drawText(text, { x: cx - w / 2, y, size, font, color: rgb(0, 0, 0) });
}

// Centers a run of one or two characters inside a box (spaces print as
// nothing).
function drawTextInBox(page, font, text, x1, x2, yBottom, yTop, size) {
  if (!text || !text.trim()) return;
  const w = CharFit.textWidth(text, size);
  const capHeight = size * 0.718;
  const x = x1 + (x2 - x1 - w) / 2;
  const y = yBottom + (yTop - yBottom - capHeight) / 2;
  page.drawText(text, { x, y, size, font, color: rgb(0, 0, 0) });
}

function drawCheckbox(page, font, coordinateMap, fieldKey) {
  const f = coordinateMap.checkboxFields[fieldKey];
  if (!f) throw new Error(`Unknown checkbox field: ${fieldKey}`);
  const size = fitCharFontSize(font, ["X"], f.xRightPt - f.xLeftPt, f.yTopPt - f.yBottomPt, 12);
  drawCharInBox(page, font, "X", f.xLeftPt, f.xRightPt, f.yBottomPt, f.yTopPt, size);
}

// Shrink-to-fit sizing for a single line of free text, extracted so a
// caller that only needs the SIZE (not an actual pdf-lib page.drawText
// call -- e.g. the SVG/resvg compositing path in svg-compose.js, which
// draws text itself) can reuse the exact same fitting logic rather than
// re-implementing it. Shrinks from 11pt to a 6pt floor before reporting
// the line doesn't fit (never silently clips without flagging).
function fitFreeTextSize(font, text, availableWidthPt) {
  let size = 11;
  let w = font.widthOfTextAtSize(text, size);
  while (w > availableWidthPt && size > 6) {
    size -= 0.25;
    w = font.widthOfTextAtSize(text, size);
  }
  return { size, width: w, fits: w <= availableWidthPt };
}

// Free-text single-line field, shrinking to a 6pt floor before flagging
// overflow (never silently clips without flagging).
function drawFreeText(page, font, coordinateMap, fieldKey, text, overflowReport) {
  const f = coordinateMap.freeTextFields[fieldKey];
  if (!f) throw new Error(`Unknown free-text field: ${fieldKey}`);
  const available = f.xEndPt - f.xStartPt - 6;
  const { size, width: w, fits } = fitFreeTextSize(font, text, available);
  if (!fits) {
    overflowReport.push({
      field: f.label,
      issue: `Text "${text}" does not fit even at the minimum 6pt floor (needs ${w.toFixed(1)}pt, line provides ${available.toFixed(1)}pt).`,
    });
  }
  page.drawText(text, { x: f.xStartPt + 3, y: f.baselinePt, size, font, color: rgb(0, 0, 0) });
}

// Word-wraps across two freeTextFields entries (e.g. "purposeLine1" /
// "purposeLine2") if the text doesn't fit on the first line.
function drawWrappedFreeText(page, font, coordinateMap, line1Key, line2Key, text, overflowReport) {
  const f1 = coordinateMap.freeTextFields[line1Key];
  const available1 = f1.xEndPt - f1.xStartPt - 6;
  const size = 11;
  const fullWidth = font.widthOfTextAtSize(text, size);
  if (fullWidth <= available1) {
    drawFreeText(page, font, coordinateMap, line1Key, text, overflowReport);
    return;
  }
  const words = text.split(" ");
  let line1 = "";
  let i = 0;
  while (i < words.length) {
    const candidate = line1 ? `${line1} ${words[i]}` : words[i];
    if (font.widthOfTextAtSize(candidate, size) > available1) break;
    line1 = candidate;
    i++;
  }
  const line2 = words.slice(i).join(" ");
  page.drawText(line1, { x: f1.xStartPt + 3, y: f1.baselinePt, size, font, color: rgb(0, 0, 0) });
  const f2 = coordinateMap.freeTextFields[line2Key];
  const available2 = f2.xEndPt - f2.xStartPt - 6;
  if (font.widthOfTextAtSize(line2, size) > available2) {
    overflowReport.push({
      field: f2.label || line2Key,
      issue: `Continuation "${line2}" still exceeds the second line. Needs shortening.`,
    });
  }
  page.drawText(line2, { x: f2.xStartPt + 3, y: f2.baselinePt, size, font, color: rgb(0, 0, 0) });
}

module.exports = {
  isContinuous,
  textCaseOf,
  fitPolicyOf,
  printedText,
  drawTextInBox,
  fitCharFontSize,
  fitFreeTextSize,
  drawCharInBox,
  populateCharField,
  drawCheckbox,
  drawFreeText,
  drawWrappedFreeText,
};
