// Application photographs (Dec 2026): physical sizes and the form-specific
// photograph requirements, transcribed from each official original's own
// wording (checked against the originals, Dec 2026). Forms not listed here
// ask for no photograph -- there is no universal photo requirement.
// Dependency-free so the Worker and the browser can share it.

const PHOTO_SPECS = {
  "2x2": { key: "2x2", label: "2 × 2 inch (51 × 51 mm)", widthIn: 2, heightIn: 2, printDpi: 300, printPx: 600 },
};

// when: "always" -- every application needs it; "staff_determines" -- only
// in the circumstances the form states (staff decide from the case, the
// customer is never asked to judge it).
// digitalPreparation: "owner_confirmed" -- the FIS owner confirmed on
// 26 Dec 2026 that BI accepts photographs FIS prepares and prints from
// customer phone pictures for this form (recorded as the owner's
// confirmation, not as published BI policy). "unverified" would keep the
// staff warning. A conventional photograph can still be recorded instead.
// attachment: "physical" -- the photograph is glued/pasted onto the printed
// form; it is never embedded into the generated PDF.
const FORM_PHOTO_REQUIREMENTS = {
  "CCS-A-NTSP-2016": {
    spec: "2x2", when: "always", attachment: "physical", digitalPreparation: "owner_confirmed",
    official: "Paste here recent 2x2 colored picture with white background. The photo must be taken within the last three (3) months from the date of application. A scanned copy photo and photo wearing eyewear like eyeglasses or colored contact lenses will not be accepted.",
    checks: ["colour", "whiteBackground", "recent3Months", "noEyewear", "notScanned"],
  },
  "CGAF-003-Rev 2": {
    spec: "2x2", when: "always", attachment: "physical", digitalPreparation: "owner_confirmed",
    official: "Attach your 2x2 colored photograph with white background using permanent glue in the Photograph box. The photograph must be taken within the last three (3) months from the date of application. A scanned photograph is not allowed. A photograph of the applicant wearing eyewear (i.e. sunglasses, colored contact lenses, etc.) or headwear is not acceptable.",
    checks: ["colour", "whiteBackground", "recent3Months", "noEyewear", "noHeadwear", "notScanned"],
  },
  "IRD04.QF.004": {
    spec: "2x2", when: "staff_determines", attachment: "physical", digitalPreparation: "owner_confirmed",
    condition: "the applicant overstayed for six (6) months or more than the allowable stay",
    official: "If the applicant overstayed for six (6) months or more than the allowable stay, kindly attach a colored photograph with white background using permanent glue in the photograph box. The photo size should be 2x2 inches and must be in standard close-up full-face photo, taken within the past three (3) months. Computer generated or photocopied picture is not acceptable.",
    checks: ["colour", "whiteBackground", "recent3Months", "fullFaceCloseUp", "notComputerGenerated"],
  },
};

// Staff suitability checklist wording (English, Staff Portal).
const DIGITAL_PREPARATION_CONFIRMATION = {
  by: "FIS owner",
  on: "2026-12-26",
  text: "The FIS owner confirmed on 26 Dec 2026 that BI accepts photographs FIS prepares and prints from customer phone pictures for this form.",
};

const CHECK_LABELS = {
  colour: "Colour photograph",
  whiteBackground: "Plain white background, no shadows behind the head",
  recent3Months: "Customer confirms it was taken within the last three months",
  noEyewear: "No eyeglasses, sunglasses or coloured contact lenses",
  noHeadwear: "No headwear",
  notScanned: "An original digital photograph, not a scan of a printed photo",
  fullFaceCloseUp: "Standard close-up, full face, looking at the camera",
  notComputerGenerated: "A real, unaltered photograph (not computer-generated or a photocopy)",
  faceClear: "Face fully visible, in focus, evenly lit, neutral expression, eyes open",
};

function photoRequirementForForm(biFormId) {
  const r = FORM_PHOTO_REQUIREMENTS[biFormId];
  return r ? { ...r, specDetail: PHOTO_SPECS[r.spec], checks: ["faceClear", ...r.checks] } : null;
}

// Conservative staff adjustments (applied uniformly to the whole image --
// never to facial features): brightness/contrast/saturation within these
// bounds, in percent of the original.
const ADJUSTMENT_LIMITS = { brightness: [90, 115], contrast: [90, 115], saturate: [85, 110] };

module.exports = { PHOTO_SPECS, FORM_PHOTO_REQUIREMENTS, DIGITAL_PREPARATION_CONFIRMATION, CHECK_LABELS, ADJUSTMENT_LIMITS, photoRequirementForForm };
