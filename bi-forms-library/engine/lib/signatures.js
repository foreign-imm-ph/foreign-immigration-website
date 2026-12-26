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

const { rgb, pushGraphicsState, popGraphicsState, setCharacterSqueeze } = require("pdf-lib");
const CharFit = require("./char-fit");
const { MONTH_CODES } = require("./dates");
const { CONSENT_VERSION, signatureConfig, signatoryRoles, printedNameFor, signatureTextPlan, signatureTextIssues } = require("./signature-config");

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

// One fitName() result, centred on its line; the last line sits on the
// rule, the first above it. Condensed type (hScale < 1) narrows the letters
// (PDF horizontal scaling) without changing their height. An omitted entry
// (cannot be printed legibly) is left blank for staff to hand-print.
// Returns the height the text occupies.
function drawFittedName(page, font, entry) {
  const { line, fit } = entry;
  if (fit.omit) return 0;
  const width = line.xEndPt - line.xStartPt;
  const n = fit.lines.length;
  const lift = fit.baselineOffsetPt === undefined ? 1.5 : fit.baselineOffsetPt;
  const k = fit.hScale && fit.hScale < 1 ? fit.hScale : 1;
  if (k < 1) page.pushOperators(pushGraphicsState(), setCharacterSqueeze(Math.round(k * 1000) / 10));
  fit.lines.forEach((t, i) => {
    const w = CharFit.textWidth(t, fit.sizePt) * k;
    // the text matrix position is not affected by horizontal scaling
    const x = line.xStartPt + (width - w) / 2;
    const y = line.baselinePt + lift + (n - 1 - i) * fit.lineGapPt;
    page.drawText(t, { x, y, size: fit.sizePt, font, color: rgb(0, 0, 0) });
  });
  if (k < 1) page.pushOperators(popGraphicsState());
  return n ? lift + fit.sizePt * 0.72 + (n - 1) * fit.lineGapPt : 0;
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
  const plan = signatureTextPlan(coordinateMap, signatures, { businessName: opts.businessName, answers: opts.answers });
  const nameHeight = new Map();
  for (const entry of plan) {
    const h = drawFittedName(pages[entry.page], font, entry);
    if (entry.id.startsWith("printedName.")) nameHeight.set(entry.id.slice(12), h);
  }
  for (const signatory of el.signatories) {
    const sig = byRole.get(signatory.role);
    if (!sig) continue;
    const line = sb[signatory.line];
    if (!line) continue;
    const page = pages[line.page || 0];
    if (sig.method === "electronic" && sig.imagePngBase64 && opts.includeImages !== false) {
      const png = await doc.embedPng(base64ToBytes(sig.imagePngBase64));
      const width = line.xEndPt - line.xStartPt;
      const clear = line.clearAbovePt || 26;
      // the signature sits over the printed name as a hand signature does:
      // its lower part may cross the name's upper half and the rule, never
      // the wording above the measured clear space
      const nameEntry = signatory.printedNameLine ? null : plan.find((p) => p.id === `printedName.${signatory.role}`);
      const nameH = nameEntry ? (nameHeight.get(signatory.role) || 0) : 0;
      // overlap: the strokes may cross the upper half of the TOP name line
      // only, so every line of the name stays legible
      const top = line.baselinePt + clear - 1;
      // where the space allows a comfortable signature above the name, it
      // does not touch the name at all; otherwise it may cross the upper
      // half of the TOP name line only; in a very tight area it keeps a
      // usable height (more overlap)
      let bottom = line.baselinePt + nameH + 0.75;
      if (top - bottom < 16) bottom = line.baselinePt + Math.max(0.5, nameH - (nameEntry ? nameEntry.fit.sizePt * 0.45 : 0));
      if (top - bottom < 14) bottom = Math.max(line.baselinePt + 0.5, top - 14);
      const maxH = Math.min(40, Math.max(8, top - bottom));
      const maxW = width * 0.85;
      // natural proportions: one scale factor for both axes
      const scale = Math.min(maxW / png.width, maxH / png.height);
      const w = png.width * scale, h = png.height * scale;
      const y = Math.max(line.baselinePt - 2, Math.min(bottom, top - h));
      page.drawImage(png, { x: line.xStartPt + (width - w) / 2, y, width: w, height: h });
    }
    drawn.push(signatory.role);
  }
  const applicant = byRole.get("applicant");
  // the signing date only for an electronic signature (a person signing in
  // person dates the paper themselves)
  if (applicant && applicant.method === "electronic" && el.dateLine && sb[el.dateLine]) {
    const dl = sb[el.dateLine];
    drawLineText(pages[dl.page || 0], font, formatSigningDate(applicant.createdAt), dl, 10);
  }
  if (applicant) {
    // the form's own consent tick box (affirmative consent was given)
    const box = el.consentCheckbox;
    if (box) {
      const size = Math.min(9, box.yTopPt - box.yBottomPt - 2);
      const w = CharFit.textWidth("X", size);
      pages[box.page || 0].drawText("X", { x: box.xLeftPt + (box.xRightPt - box.xLeftPt - w) / 2, y: box.yBottomPt + (box.yTopPt - box.yBottomPt - size * 0.718) / 2, size, font, color: rgb(0, 0, 0) });
    }
  }
  return drawn;
}

module.exports = { CONSENT_VERSION, signatureConfig, signatoryRoles, printedNameFor, signatureTextPlan, signatureTextIssues, formatSigningDate, drawSignatures };
