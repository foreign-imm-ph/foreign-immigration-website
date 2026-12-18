// Certification, consent and electronic signatures on the official forms.
//
// Configuration lives in each coordinate-map.json under
// signatureBlock.electronic:
//   allowed            electronic signing permitted (FIS owner direction,
//                      Dec 2026; no wet-ink/notarial requirement printed)
//   signatories[]      { role: "applicant"|"petitioner", line: <signatureBlock
//                      line key>, printedNameFrom: [answer keys in printed
//                      order], printedNameLine?: <line key>, optional? }
//   dateLine           signatureBlock line that receives the signing date
//   consentBlanks[]    the "I, ____, personally or through my agent/
//                      representative ____" blanks: value "applicantName" |
//                      "organisation"
//   organisationName   printed on the representative blank (never editable
//                      by a customer)
//   sworn              the form is a sworn application (swear/affirm wording)
//
// Drawing happens only at document generation, from server-stored signature
// records -- never from anything a browser sends at that moment. Pure apart
// from the pdf-lib document passed in; importable by the Worker.

const { rgb } = require("pdf-lib");
const CharFit = require("./char-fit");
const { MONTH_CODES } = require("./dates");
const { CONSENT_VERSION, signatureConfig, signatoryRoles, printedNameFor } = require("./signature-config");

function formatSigningDate(isoOrSqlite) {
  const d = new Date(String(isoOrSqlite).replace(" ", "T") + (/[zZ+]/.test(String(isoOrSqlite)) ? "" : "Z"));
  if (Number.isNaN(d.getTime())) return "";
  // Philippine date (UTC+8) -- the date the applicant signed, as BI reads it
  const ph = new Date(d.getTime() + 8 * 3600 * 1000);
  return `${String(ph.getUTCDate()).padStart(2, "0")} ${MONTH_CODES[ph.getUTCMonth()]} ${ph.getUTCFullYear()}`;
}

function drawLineText(page, font, text, line, maxPt) {
  if (!text) return;
  const width = line.xEndPt - line.xStartPt;
  const fit = CharFit.fitLine(text, width, maxPt || 11);
  const w = CharFit.textWidth(text, fit.sizePt);
  const x = line.xStartPt + Math.max(CharFit.LINE_PAD, (width - w) / 2);
  page.drawText(text, { x, y: line.baselinePt + 1.5, size: fit.sizePt, font, color: rgb(0, 0, 0) });
}

function base64ToBytes(b64) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(b64, "base64"));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Draws signatures, printed names, the signing date and the consent-blank
 * names onto a generated document.
 * @param {PDFDocument} doc
 * @param {object[]} signatures  active server records:
 *   { role, method, signerName, imagePngBase64, createdAt }
 * @param {object} opts { includeImages: boolean } (the restricted customer
 *   copy omits the signature images; the staff document includes them)
 */
async function drawSignatures(doc, font, coordinateMap, signatures, opts = {}) {
  const el = signatureConfig(coordinateMap);
  if (!el) return [];
  const pages = doc.getPages();
  const sb = coordinateMap.signatureBlock;
  const drawn = [];
  const byRole = new Map((signatures || []).map((s) => [s.role, s]));
  for (const signatory of el.signatories) {
    const sig = byRole.get(signatory.role);
    if (!sig) continue;
    const line = sb[signatory.line];
    if (!line) continue;
    const page = pages[line.page || 0];
    const nameLine = signatory.printedNameLine ? sb[signatory.printedNameLine] : line;
    drawLineText(pages[nameLine.page || 0], font, String(sig.signerName || "").toUpperCase(), nameLine, 9);
    if (sig.method === "electronic" && sig.imagePngBase64 && opts.includeImages !== false) {
      const png = await doc.embedPng(base64ToBytes(sig.imagePngBase64));
      const maxW = (line.xEndPt - line.xStartPt) * 0.8;
      const maxH = 26;
      const scale = Math.min(maxW / png.width, maxH / png.height);
      const w = png.width * scale, h = png.height * scale;
      page.drawImage(png, { x: line.xStartPt + (line.xEndPt - line.xStartPt - w) / 2, y: line.baselinePt + 3, width: w, height: h });
    }
    drawn.push(signatory.role);
  }
  const applicant = byRole.get("applicant");
  // the signing date only for an electronic signature (a person signing in
  // person dates the paper themselves)
  if (applicant && applicant.method === "electronic" && el.dateLine && sb[el.dateLine]) {
    const dl = sb[el.dateLine];
    drawLineText(pages[dl.page || 0], font, formatSigningDate(applicant.createdAt), dl, 9);
  }
  if (applicant) {
    // the form's own consent tick box (affirmative consent was given)
    const box = el.consentCheckbox;
    if (box) {
      const size = Math.min(9, box.yTopPt - box.yBottomPt - 2);
      const w = CharFit.textWidth("X", size);
      pages[box.page || 0].drawText("X", { x: box.xLeftPt + (box.xRightPt - box.xLeftPt - w) / 2, y: box.yBottomPt + (box.yTopPt - box.yBottomPt - size * 0.718) / 2, size, font, color: rgb(0, 0, 0) });
    }
    for (const blank of el.consentBlanks || []) {
      const text = blank.value === "organisation" ? el.organisationName : String(applicant.signerName || "").toUpperCase();
      drawLineText(pages[blank.page || 0], font, text, blank, 9);
    }
  }
  return drawn;
}

module.exports = { CONSENT_VERSION, signatureConfig, signatoryRoles, printedNameFor, formatSigningDate, drawSignatures };
