// Electronic-signature configuration helpers (coordinate-map.json
// signatureBlock.electronic) -- dependency-free apart from the shared
// char-fit rules, so the Worker can import them statically; drawing lives in
// signatures.js (pdf-lib, loaded lazily).

const CharFit = require("./char-fit");

const CONSENT_VERSION = "2026-12-v1";

function signatureConfig(coordinateMap) {
  const sb = coordinateMap && coordinateMap.signatureBlock;
  const el = sb && sb.electronic;
  if (!el || !el.allowed) return null;
  return el;
}

function signatoryRoles(coordinateMap) {
  const el = signatureConfig(coordinateMap);
  return el ? el.signatories.map((s) => s.role) : [];
}

function printedNameFor(coordinateMap, role, answers) {
  const el = signatureConfig(coordinateMap);
  const s = el && el.signatories.find((x) => x.role === role);
  if (!s) return "";
  // "N/A" placeholders (e.g. no middle name) are never part of a printed name
  return (s.printedNameFrom || []).map((k) => String((answers && answers[k]) || "").trim()).filter((v) => v && !/^n\/?a$/i.test(v)).join(" ").toUpperCase();
}

// The area a printed name may occupy: the line's own width and the clear
// space above it, both measured on the official original (clearAbovePt in
// coordinate-map.json). Default and minimum sizes follow from that space
// (CharFit.fitName); a consent blank sits inside running text, so it keeps
// the size of the surrounding wording.
function nameArea(line, kind) {
  const blank = kind === "blank";
  return {
    widthPt: line.xEndPt - line.xStartPt,
    clearAbovePt: line.clearAbovePt || (blank ? 9 : 14),
    maxPt: line.maxNamePt || (blank ? 9 : undefined),
    minPt: line.minNamePt || (blank ? 5 : 7),
    padPt: blank ? 1.5 : 4,
    baselineOffsetPt: blank ? 0.8 : 1.5,
    fallback: blank ? "condensed" : undefined,
    condensedMinPt: 4.5,
  };
}

const ROLE_LABEL = { applicant: "Applicant", petitioner: "Petitioner" };

/**
 * Every piece of text the signature drawing will print, with its fit --
 * the single source for the PDF drawing and for the staff "does not fit
 * legibly" review flags.
 * @param {object[]} signatures active records { role, method, signerName }
 * @returns {Array<{id, label, page, line, text, fit}>}
 */
function signatureTextPlan(coordinateMap, signatures, opts = {}) {
  const el = signatureConfig(coordinateMap);
  if (!el) return [];
  const sb = coordinateMap.signatureBlock;
  const byRole = new Map((signatures || []).map((s) => [s.role, s]));
  // One identity per signatory: the name the form's own answers give
  // (printedNameFrom) -- the same source as the customer preview and the
  // staff editor -- else the name the signer gave (forms that do not name
  // the signatory). The signature record keeps what was typed.
  const nameOf = (role, sig) => (opts.answers && printedNameFor(coordinateMap, role, opts.answers)) || String(sig.signerName || "").replace(/\s+/g, " ").trim().toUpperCase();
  const out = [];
  for (const signatory of el.signatories) {
    const sig = byRole.get(signatory.role);
    if (!sig) continue;
    const nameLine = sb[signatory.printedNameLine || signatory.line];
    if (!nameLine) continue;
    const text = nameOf(signatory.role, sig);
    out.push({ id: `printedName.${signatory.role}`, label: `${ROLE_LABEL[signatory.role] || signatory.role} printed name`, page: nameLine.page || 0, line: nameLine, text, fit: CharFit.fitName(text, nameArea(nameLine, "signature")) });
  }
  const applicant = byRole.get("applicant");
  (el.consentBlanks || []).forEach((blank, i) => {
    // the representative is always FIS; the applicant's own name only once
    // they have signed (it is their consent)
    if (blank.value !== "organisation" && !applicant) return;
    // the full accredited business name (Staff Portal settings / the
    // application's representative snapshot), never abbreviated
    const text = blank.value === "organisation" ? String(opts.businessName || el.organisationName) : nameOf("applicant", applicant);
    out.push({ id: `consentBlank.${i}`, label: blank.value === "organisation" ? "Consent: agent/representative name" : "Consent: applicant name", page: blank.page || 0, line: blank, text, fit: CharFit.fitName(text, nameArea(blank, "blank")) });
  });
  return out;
}

// Printed text that cannot be held legibly (complete) in its area. omitted:
// not printed at all -- staff hand-print it; otherwise printed complete at
// the minimum size and flagged for staff to check.
function signatureTextIssues(coordinateMap, signatures, opts = {}) {
  return signatureTextPlan(coordinateMap, signatures, opts).filter((p) => p.text && !p.fit.fits).map((p) => ({ id: p.id, label: p.label, text: p.text, omitted: !!p.fit.omit }));
}

module.exports = { CONSENT_VERSION, signatureConfig, signatoryRoles, printedNameFor, nameArea, signatureTextPlan, signatureTextIssues };
