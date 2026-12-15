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
import { buildInteractiveLayout } from "../../../bi-forms-library/engine/lib/interactive-layout.js";
import presentation002 from "../../../bi-forms-library/configs/2014-13-002/interactive-presentation.json" with { type: "json" };
import { getFormConfig, backgroundTemplateKey } from "./biFormEngine.js";

// Prototype scope: one form. Extending to another form = add its id here
// (and, optionally, an interactive-presentation.json for named sections,
// translated section titles, hints and staff protected-area outlines).
const PRESENTATIONS = {
  "2014-13-002": presentation002,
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
