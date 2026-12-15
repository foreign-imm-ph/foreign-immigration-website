// Interactive official-form editor (prototype): which forms have it, the
// layout JSON (built by the shared engine from the existing coordinate map
// and questionnaire -- see bi-forms-library/engine/lib/interactive-layout.js)
// and the R2 keys of the two backgrounds it is drawn on.
//
// Customer background = the EXISTING approved, asset-level cropped
// backgrounds/<formId>.png (the same object the approved customer preview
// is composed from), so nothing restricted ever reaches a customer browser.
// Staff background = staff-backgrounds/<formId>.png, a full-page render
// produced offline by generate-blank-backgrounds.js --staff-full-page and
// only ever read by Access-protected /staff/* routes.
//
// The classic questionnaire and the server-rendered live preview remain
// untouched and are the automatic fallback whenever a form is not listed
// here, or its background is missing.
import { buildInteractiveLayout, expandPresentation } from "../../../bi-forms-library/engine/lib/interactive-layout.js";
import vocabulary from "../../../bi-forms-library/engine/lib/interactive-vocabulary.json" with { type: "json" };
import p_2014_01_011 from "../../../bi-forms-library/configs/2014-01-011/interactive-presentation.json" with { type: "json" };
import p_2014_08_015 from "../../../bi-forms-library/configs/2014-08-015/interactive-presentation.json" with { type: "json" };
import p_2014_13_002 from "../../../bi-forms-library/configs/2014-13-002/interactive-presentation.json" with { type: "json" };
import p_2014_13_006 from "../../../bi-forms-library/configs/2014-13-006/interactive-presentation.json" with { type: "json" };
import p_2021_03_001 from "../../../bi-forms-library/configs/2021-03-001/interactive-presentation.json" with { type: "json" };
import p_ADM05_QF_001 from "../../../bi-forms-library/configs/ADM05.QF.001/interactive-presentation.json" with { type: "json" };
import p_ARD04_QF_003 from "../../../bi-forms-library/configs/ARD04.QF.003/interactive-presentation.json" with { type: "json" };
import p_BOC04_QF_001 from "../../../bi-forms-library/configs/BOC04.QF.001/interactive-presentation.json" with { type: "json" };
import p_BOC04_QF_002 from "../../../bi-forms-library/configs/BOC04.QF.002/interactive-presentation.json" with { type: "json" };
import p_CCS_A_CDR_2016 from "../../../bi-forms-library/configs/CCS-A-CDR-2016/interactive-presentation.json" with { type: "json" };
import p_CCS_A_NTSP_2016 from "../../../bi-forms-library/configs/CCS-A-NTSP-2016/interactive-presentation.json" with { type: "json" };
import p_CGAF_002_Rev3 from "../../../bi-forms-library/configs/CGAF-002-Rev3/interactive-presentation.json" with { type: "json" };
import p_CGAF_003_Rev_2 from "../../../bi-forms-library/configs/CGAF-003-Rev 2/interactive-presentation.json" with { type: "json" };
import p_IRD04_QF_004 from "../../../bi-forms-library/configs/IRD04.QF.004/interactive-presentation.json" with { type: "json" };
import { getFormConfig, backgroundTemplateKey } from "./biFormEngine.js";

// Every form with an engine config (14 of the 20 inventoried PDFs -- the
// other six have no coordinate map: certificates, a checklist, and forms on
// hold; see bi-forms-library/inventory/). Each has an
// interactive-presentation.json (sections, hints, optional staff outlines);
// vocabulary references are expanded once here, as config-loader.js does
// for Node. Removing an id here reverts that form to the classic
// questionnaire + live preview, which stay available for every form.
const PRESENTATIONS = {
  "2014-01-011": expandPresentation(p_2014_01_011, vocabulary),
  "2014-08-015": expandPresentation(p_2014_08_015, vocabulary),
  "2014-13-002": expandPresentation(p_2014_13_002, vocabulary),
  "2014-13-006": expandPresentation(p_2014_13_006, vocabulary),
  "2021-03-001": expandPresentation(p_2021_03_001, vocabulary),
  "ADM05.QF.001": expandPresentation(p_ADM05_QF_001, vocabulary),
  "ARD04.QF.003": expandPresentation(p_ARD04_QF_003, vocabulary),
  "BOC04.QF.001": expandPresentation(p_BOC04_QF_001, vocabulary),
  "BOC04.QF.002": expandPresentation(p_BOC04_QF_002, vocabulary),
  "CCS-A-CDR-2016": expandPresentation(p_CCS_A_CDR_2016, vocabulary),
  "CCS-A-NTSP-2016": expandPresentation(p_CCS_A_NTSP_2016, vocabulary),
  "CGAF-002-Rev3": expandPresentation(p_CGAF_002_Rev3, vocabulary),
  "CGAF-003-Rev 2": expandPresentation(p_CGAF_003_Rev_2, vocabulary),
  "IRD04.QF.004": expandPresentation(p_IRD04_QF_004, vocabulary),
};
export const INTERACTIVE_FORM_IDS = Object.keys(PRESENTATIONS);

export function isInteractiveEnabled(biFormId) {
  return INTERACTIVE_FORM_IDS.includes(biFormId);
}

export function staffBackgroundKey(biFormId) {
  if (!isInteractiveEnabled(biFormId)) throw new Error(`Interactive editor not enabled for ${JSON.stringify(biFormId)}`);
  return `staff-backgrounds/${biFormId}.png`;
}

export function customerBackgroundKey(biFormId) {
  return backgroundTemplateKey(biFormId);
}

export function interactiveLayout(biFormId, audience) {
  const { coordinateMap, questionnaire } = getFormConfig(biFormId);
  return buildInteractiveLayout(coordinateMap, questionnaire, { audience, presentation: PRESENTATIONS[biFormId] || null });
}
