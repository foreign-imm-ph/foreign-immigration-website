// Interactive official-form layout: turns a form's EXISTING
// coordinate-map.json + questionnaire.json (and an optional, purely
// presentational interactive-presentation.json) into the JSON the browser
// renderer (src/assets/js/interactive-form.js) needs to place editable
// controls directly over the official form's own boxes.
//
// No second coordinate or answer schema is introduced:
//  - every rect comes from the coordinate map through the SAME
//    canvas-geometry.js mapping svg-compose.js uses to draw the final
//    customer preview (tests/interactive-layout.test.js asserts the rects
//    equal svg-compose.js highlightRectForField() for every customer field
//    of all 14 forms);
//  - every field's `source` is derived from questionnaire.fieldBindings and
//    reproduces field-bindings.js resolveFieldValues() exactly (also
//    asserted against every form's sample-data.json);
//  - answers stay in the existing customer_answers_json / staff_answers_json
//    shapes (question dataKeys, __unsureFields, staff field keys).
//
// Audience boundary: the "customer" layout contains ONLY fields whose
// roles.visibleTo includes "customer" (fieldsForAudience), lies on the
// approved customer-visible region(s), and is paired with the asset-level
// CROPPED customer background (backgrounds/<formId>.png). Staff-only
// fields, government-reserved sections and the staff full-page geometry
// never appear in it. The "staff" layout stacks FULL pages and is served
// only behind Cloudflare Access.
//
// Pure: no pdf-lib, no fs -- importable by the Worker and its test harness.
const { getRegions, getCanvasDimsForRegions, mapPointToCanvasTdPt } = require("./canvas-geometry");
const { fieldsForAudience } = require("./field-permissions");
const { notApplicableRule } = require("./not-applicable");
const { isContinuous, textCaseOf, fitPolicyOf } = require("./pdf-fields-meta");
const { signatureConfig, nameArea } = require("./signature-config");
const CharFit = require("./char-fit");

const LAYOUT_VERSION = 1;
const FIELD_COLLECTIONS = [
  ["charBoxFields", "charBox"],
  ["checkboxFields", "checkbox"],
  ["freeTextFields", "freeText"],
];

// Number of real PDF pages the form's mapped content occupies (the
// coordinate map records no page count; every field/region/signature
// carries its own optional 0-indexed page).
function pageCountOf(coordinateMap, presentation) {
  if (presentation && Number.isInteger(presentation.pageCount)) return presentation.pageCount;
  let max = 0;
  for (const [coll] of FIELD_COLLECTIONS) {
    for (const f of Object.values(coordinateMap[coll] || {})) max = Math.max(max, f.page || 0);
  }
  for (const r of (coordinateMap.customerVisibleRegions && coordinateMap.customerVisibleRegions.regions) || []) {
    max = Math.max(max, r.page || 0);
  }
  return max + 1;
}

// Full-page regions for the staff editor (and for
// scripts/generate-blank-backgrounds.js --staff-full-page, so the staff
// background and this layout can never disagree on geometry).
function staffRegions(coordinateMap, presentation) {
  const n = pageCountOf(coordinateMap, presentation);
  const regions = [];
  for (let page = 0; page < n; page++) {
    regions.push({ page, xLeftPt: 0, xRightPt: coordinateMap.pageWidthPt, yBottomPt: 0, yTopPt: coordinateMap.pageHeightPt });
  }
  return regions;
}

// Field box in PDF (bottom-up) space -- the same box definitions
// svg-compose.js highlightRectForField() uses.
function fieldBox(kind, f) {
  if (kind === "charBox") return { xMin: f.colsPt[0], xMax: f.colsPt[f.colsPt.length - 1], yBottom: f.yBottomPt, yTop: f.yTopPt };
  if (kind === "checkbox") return { xMin: f.xLeftPt, xMax: f.xRightPt, yBottom: f.yBottomPt, yTop: f.yTopPt };
  const lines = f.maxLines || 1;
  return { xMin: f.xStartPt, xMax: f.xEndPt, yBottom: f.baselinePt - 4 - 12 * (lines - 1), yTop: f.baselinePt + 9 };
}

// Per-field value source, mirroring resolveFieldValues() precedence:
// repeatableGroups > conditionalFallback > direct (checkbox marks come
// only from checkboxSelect; wrapped pairs are drawn from their combined
// dataKey when present, else from the per-line direct values).
function sourceFor(fieldKey, kind, bindings) {
  for (const grp of bindings.repeatableGroups || []) {
    for (const sub of grp.subFields) {
      const m = fieldKey.match(new RegExp(`^${sub.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_(\\d+)$`));
      if (m && +m[1] >= 1 && +m[1] <= grp.maxCount) return { type: "repeatItem", dataKey: grp.dataKey, index: +m[1] - 1, subKey: sub };
    }
  }
  for (const cond of bindings.conditionalFallback || []) {
    if (cond.fields.includes(fieldKey)) return { type: "conditionalFallback", gateDataKey: cond.gateDataKey, dataKey: fieldKey, fallbackValue: cond.fallbackValue };
  }
  if (kind === "checkbox") {
    for (const sel of bindings.checkboxSelect || []) {
      for (const [value, key] of Object.entries(sel.options)) {
        if (key === fieldKey) return { type: "checkboxOption", dataKey: sel.dataKey, value };
      }
    }
    return { type: "none" };
  }
  for (const pair of bindings.wrappedPairs || []) {
    if (pair.line1 === fieldKey) return { type: "wrappedLine", dataKey: pair.dataKey, line: 1, otherFieldKey: pair.line2 };
    if (pair.line2 === fieldKey) return { type: "wrappedLine", dataKey: pair.dataKey, line: 2, otherFieldKey: pair.line1 };
  }
  return { type: "direct", dataKey: fieldKey };
}

function questionIndex(questionnaire) {
  const byField = {};
  for (const q of questionnaire.questions || []) {
    for (const key of q.forFields || []) if (!byField[key]) byField[key] = q.id;
    if (q.type === "repeatable-group") {
      for (const sub of q.subQuestions || []) {
        for (let n = 1; n <= (q.maxCount || 0); n++) {
          const key = `${sub.dataKey}_${n}`;
          if (!byField[key]) byField[key] = q.id;
        }
      }
    }
  }
  return byField;
}

// Official BI date boxes are split DD / MMM / YYYY; every config labels the
// parts with an explicit English suffix (same rule as the classic wizard's
// datePartOf in src/assets/js/portal-bi-form.js).
function datePartOfLabel(en) {
  if (/-\s*DD$/.test(en || "")) return "day";
  if (/-\s*MMM$/.test(en || "")) return "month";
  if (/-\s*YYYY$/.test(en || "")) return "year";
  return null;
}

function publicQuestion(q) {
  const out = { id: q.id, type: q.type, labels: q.labels, required: q.required !== false };
  if (q.dataKey) out.dataKey = q.dataKey;
  if (q.groupDataKey) out.groupDataKey = q.groupDataKey;
  if (q.maxCount) out.maxCount = q.maxCount;
  if (q.options) out.options = q.options;
  if (q.showIf) out.showIf = q.showIf;
  if (q.forFields) out.forFields = q.forFields;
  if (q.subQuestions) out.subQuestions = q.subQuestions.map(publicQuestion);
  if (q.rowNotApplicable) out.rowNotApplicable = q.rowNotApplicable;
  if (q.informsStaffOnly) out.informsStaffOnly = true;
  const part = datePartOfLabel(q.labels && q.labels.en);
  if (part) out.datePart = part;
  return out;
}

// Auto-derived sections when a form has no presentation file: fields in
// reading order, split where the vertical gap between consecutive rows is
// large or a section grows past a comfortable size for one screen.
function autoSections(fields) {
  const sorted = fields.slice().sort((a, b) => a.rect.yPt - b.rect.yPt || a.rect.xPt - b.rect.xPt);
  const sections = [];
  let current = null;
  let lastBottom = -Infinity;
  for (const f of sorted) {
    const gap = f.rect.yPt - lastBottom;
    const rows = current ? new Set(current.fieldKeys.map((k) => Math.round(sorted.find((x) => x.key === k).rect.yPt))).size : 0;
    if (!current || gap > 40 || rows >= 6) {
      current = { id: `s${sections.length + 1}`, labels: null, fieldKeys: [] };
      sections.push(current);
    }
    current.fieldKeys.push(f.key);
    lastBottom = Math.max(lastBottom, f.rect.yPt + f.rect.hPt);
  }
  return sections;
}

// Expands vocabulary references in an interactive-presentation.json:
//   sections[].label: "<key>"        -> labels from vocabulary.sections
//   staffSections[].title: "<text>"  -> labels { en } (Staff Portal is English)
//   hintRefs: { fieldKey: "<key>" }  -> hints[fieldKey] from vocabulary.hints
// Explicit `labels` / `hints` always win. Pure: callers pass the
// vocabulary (engine/lib/interactive-vocabulary.json).
function expandPresentation(presentation, vocabulary) {
  if (!presentation) return null;
  const vocab = vocabulary || { sections: {}, hints: {}, intros: {} };
  const section = (s, staff) => {
    let labels = s.labels || null;
    if (!labels && s.label) {
      labels = vocab.sections[s.label];
      if (!labels) throw new Error(`interactive-presentation: unknown section label "${s.label}"`);
    }
    if (!labels && staff && s.title) labels = { en: s.title };
    let intro = null;
    if (s.intro) {
      intro = (vocab.intros || {})[s.intro];
      if (!intro) throw new Error(`interactive-presentation: unknown section intro "${s.intro}"`);
    }
    return { id: s.id, labels, intro, extras: s.extras || null, fields: s.fields };
  };
  const hints = {};
  for (const [field, ref] of Object.entries(presentation.hintRefs || {})) {
    if (!vocab.hints[ref]) throw new Error(`interactive-presentation: unknown hint "${ref}"`);
    hints[field] = vocab.hints[ref];
  }
  Object.assign(hints, presentation.hints || {});
  const out = { ...presentation, hints };
  delete out.hintRefs;
  if (presentation.sections) out.sections = presentation.sections.map((s) => section(s, false));
  if (presentation.staffSections) out.staffSections = presentation.staffSections.map((s) => section(s, true));
  return out;
}

function validatePresentation(presentation, coordinateMap) {
  if (!presentation) return;
  const known = new Set();
  for (const [coll] of FIELD_COLLECTIONS) for (const k of Object.keys(coordinateMap[coll] || {})) known.add(k);
  for (const list of ["sections", "staffSections"]) {
    for (const s of presentation[list] || []) {
      if (!s.id || !Array.isArray(s.fields)) throw new Error(`interactive-presentation: ${list} entries need id and fields`);
      for (const k of s.fields) if (!known.has(k)) throw new Error(`interactive-presentation: unknown field "${k}" in ${list}.${s.id}`);
    }
  }
  for (const k of Object.keys(presentation.hints || {})) {
    if (!known.has(k)) throw new Error(`interactive-presentation: hint for unknown field "${k}"`);
  }
}

/**
 * @param {object} coordinateMap   the form's coordinate-map.json
 * @param {object} questionnaire   the form's questionnaire.json
 * @param {object} opts            { audience: "customer"|"staff", presentation?: object }
 */
function buildInteractiveLayout(coordinateMap, questionnaire, opts = {}) {
  const audience = opts.audience || "customer";
  if (audience !== "customer" && audience !== "staff") throw new Error(`buildInteractiveLayout: unknown audience ${JSON.stringify(audience)}`);
  const presentation = opts.presentation || null;
  validatePresentation(presentation, coordinateMap);

  const regions = audience === "customer" ? getRegions(coordinateMap) : staffRegions(coordinateMap, presentation);
  const dims = getCanvasDimsForRegions(coordinateMap.pageWidthPt, regions);
  const pageHeightPt = coordinateMap.pageHeightPt;
  const bindings = questionnaire.fieldBindings || {};
  const byField = questionIndex(questionnaire);
  const drawable = fieldsForAudience(coordinateMap, audience);
  const hints = (presentation && presentation.hints) || {};

  let regionTop = 0;
  const canvasRegions = regions.map((r, i) => {
    const out = { page: r.page || 0, yTopPt: r.yTopPt, yBottomPt: r.yBottomPt, topPt: regionTop, heightPt: dims.regionHeightsPt[i] };
    regionTop += dims.regionHeightsPt[i] + (dims.regionCount > 1 ? dims.dividerPt : 0);
    return out;
  });

  const fields = [];
  for (const [coll, kind] of FIELD_COLLECTIONS) {
    for (const [key, f] of Object.entries(drawable[coll])) {
      const box = fieldBox(kind, f);
      const page = f.page || 0;
      let top, bottom;
      try {
        top = mapPointToCanvasTdPt(pageHeightPt, regions, dims, box.yTop, box.yBottom, box.yTop, page);
        bottom = mapPointToCanvasTdPt(pageHeightPt, regions, dims, box.yBottom, box.yBottom, box.yTop, page);
      } catch {
        // Same rule as highlightRectForField: a field outside every
        // approved region is never offered to this audience.
        continue;
      }
      const supplied = f.roles.suppliedBy;
      const field = {
        key,
        kind,
        page,
        label: f.label || key,
        owner: supplied === "customer" ? "customer" : "staff",
        rect: { xPt: box.xMin, yPt: top, wPt: box.xMax - box.xMin, hPt: bottom - top },
        source: sourceFor(key, kind, bindings),
        questionId: byField[key] || null,
      };
      if (kind === "charBox") {
        field.colsPt = f.colsPt.slice();
        field.nBoxes = f.colsPt.length - 1;
        field.textCase = textCaseOf(key, f);
        if (isContinuous(f)) {
          // a plain rectangle on the original: one line, natural spacing
          field.kind = "line";
          delete field.nBoxes;
        } else {
          field.fitPolicy = fitPolicyOf(key, f);
        }
      }
      if (kind === "freeText") {
        field.baselinePt = mapPointToCanvasTdPt(pageHeightPt, regions, dims, f.baselinePt, f.baselinePt, f.baselinePt, page);
        field.maxLines = f.maxLines || 1;
        field.xEndPt = f.xEndPt;
      }
      if (hints[key]) field.hint = hints[key];
      fields.push(field);
    }
  }

  // Customers step only through fields they complete; FIS-owned fields that
  // are visible on their form (e.g. the authorized representative block)
  // are drawn as "completed by FIS", never offered for editing.
  const fieldKeys = new Set(fields.filter((f) => audience === "staff" || f.owner === "customer").map((f) => f.key));
  const pickSections = (list) =>
    list.map((s) => ({ id: s.id, labels: s.labels || null, intro: s.intro || null, extras: s.extras || null, fieldKeys: s.fields.filter((k) => fieldKeys.has(k)) })).filter((s) => s.fieldKeys.length);

  let sections;
  if (presentation && presentation.sections) {
    sections = pickSections(presentation.sections);
    if (audience === "staff") sections = sections.concat(pickSections(presentation.staffSections || []));
    const covered = new Set(sections.flatMap((s) => s.fieldKeys));
    const rest = fields.filter((f) => !covered.has(f.key) && fieldKeys.has(f.key));
    if (rest.length) sections = sections.concat(autoSections(rest).map((s, i) => ({ ...s, id: `extra${i + 1}` })));
  } else {
    sections = autoSections(fields.filter((f) => fieldKeys.has(f.key)));
  }

  // Customer questions with no field on the customer's form (e.g. a yes/no
  // gate, or one that only informs a staff field) are asked in a short
  // supplementary step instead of on the official form.
  // Questions a section lists as `extras` (e.g. additional trips beyond the
  // form's three rows) are asked below the form in THAT section's step.
  const onFormQuestionIds = new Set(fields.filter((f) => f.owner === "customer").map((f) => f.questionId).filter(Boolean));
  const extraIds = new Set(sections.flatMap((s) => s.extras || []));
  const questions = (questionnaire.questions || []).map(publicQuestion);
  const supplementaryQuestionIds = questions.filter((q) => !onFormQuestionIds.has(q.id) && !extraIds.has(q.id)).map((q) => q.id);

  const layout = {
    layoutVersion: LAYOUT_VERSION,
    formId: coordinateMap.formId,
    formTitle: coordinateMap.formTitle,
    audience,
    languages: questionnaire.languages,
    canvas: { widthPt: dims.widthPt, heightPt: dims.heightPt, dividerPt: dims.dividerPt, regions: canvasRegions },
    fields,
    questions,
    sections,
    supplementaryQuestionIds,
  };

  // Certification / consent / electronic signatures (signatureBlock.electronic):
  // who may sign and how the printed name is composed -- no geometry.
  layout.signing = signingInfo(coordinateMap);
  // Fixed text FIS prints on every copy (the agent/representative consent
  // blank: FOREIGN IMMIGRATION SERVICES) -- shown read-only in both
  // editors with the same fitName() layout the PDF uses.
  const fixedTexts = [];
  const sigEl = signatureConfig(coordinateMap);
  for (const blank of (sigEl && sigEl.consentBlanks) || []) {
    if (blank.value !== "organisation") continue;
    const page = blank.page || 0;
    const area = nameArea(blank, "blank");
    const fit = CharFit.fitName(sigEl.organisationName, area);
    const heightPt = Math.max(area.clearAbovePt, fit.sizePt * 0.72 + 2.5);
    let top, base;
    try {
      top = mapPointToCanvasTdPt(pageHeightPt, regions, dims, blank.baselinePt + heightPt, blank.baselinePt, blank.baselinePt + heightPt, page);
      base = mapPointToCanvasTdPt(pageHeightPt, regions, dims, blank.baselinePt, blank.baselinePt, blank.baselinePt + heightPt, page);
    } catch {
      continue;
    }
    if (fit.omit) continue; // staff hand-print it
    fixedTexts.push({ text: sigEl.organisationName, owner: "fis", rect: { xPt: blank.xStartPt, yPt: top, wPt: blank.xEndPt - blank.xStartPt, hPt: base - top }, lines: fit.lines, sizePt: fit.sizePt, lineGapPt: fit.lineGapPt, hScale: fit.hScale || 1, liftPt: fit.baselineOffsetPt });
  }
  if (fixedTexts.length) layout.fixedTexts = fixedTexts;

  // Form-specific "Write N/A if not applicable" rule (lib/not-applicable.js),
  // limited to the listed customer dataKeys that actually have a field here.
  const naRule = notApplicableRule(questionnaire);
  if (naRule) {
    const onForm = new Set(fields.filter((f) => f.owner === "customer" && f.source.type === "direct").map((f) => f.source.dataKey));
    const dataKeys = naRule.dataKeys.filter((k) => onForm.has(k));
    if (dataKeys.length) layout.notApplicable = { value: naRule.value, dataKeys, officialInstruction: naRule.officialInstruction || "" };
  }

  if (audience === "staff") {
    // Government-reserved / wet-ink areas: shown to staff as protected,
    // never editable. Geometry is optional (biOnlySections carry none).
    const areas = ((presentation && presentation.governmentAreas) || []).map((a) => {
      const page = a.page || 0;
      const top = mapPointToCanvasTdPt(pageHeightPt, regions, dims, a.yTopPt, a.yBottomPt, a.yTopPt, page);
      const bottom = mapPointToCanvasTdPt(pageHeightPt, regions, dims, a.yBottomPt, a.yBottomPt, a.yTopPt, page);
      return { label: a.label, kind: a.kind || "government", rect: { xPt: a.xLeftPt, yPt: top, wPt: a.xRightPt - a.xLeftPt, hPt: bottom - top } };
    });
    layout.restricted = {
      biOnlySections: (coordinateMap.biOnlySections || []).map((s) => ({ label: s.label })),
      areas,
      signature: coordinateMap.signatureBlock ? { note: coordinateMap.signatureBlock.note } : null,
    };
    layout.staffFieldRequirements = questionnaire.staffFieldRequirements || {};
  }
  return layout;
}

function signingInfo(coordinateMap) {
  const el = signatureConfig(coordinateMap);
  if (!el) return null;
  return {
    signatories: el.signatories.map((s) => ({ role: s.role, optional: !!s.optional, printedNameFrom: s.printedNameFrom || [] })),
    sworn: !!el.sworn,
    organisationName: el.organisationName || null,
  };
}

// Evaluates one field's `source` against an answers object -- the browser
// renderer carries an identical copy (interactive-form.js valueForField);
// both are checked against resolveFieldValues() in
// tests/interactive-layout.test.js. Returns {text} for text fields,
// {marked} for checkboxes, or null when nothing would be drawn.
function valueForField(field, data) {
  const s = field.source;
  if (s.type === "checkboxOption") {
    const v = data[s.dataKey];
    return { marked: v !== undefined && v !== null && v !== "" && v === s.value };
  }
  if (s.type === "none") return { marked: false };
  if (s.type === "repeatItem") {
    const items = Array.isArray(data[s.dataKey]) ? data[s.dataKey] : [];
    if (s.index >= items.length) return directValue(data, field.key);
    const item = items[s.index] || {};
    return { text: item[s.subKey] ?? "" };
  }
  if (s.type === "conditionalFallback") {
    return { text: data[s.gateDataKey] ? String(data[s.dataKey] ?? s.fallbackValue) : s.fallbackValue };
  }
  if (s.type === "wrappedLine") {
    const combined = data[s.dataKey];
    if (combined !== undefined && combined !== null) return { wrapped: String(combined), line: s.line };
    return directValue(data, field.key);
  }
  return directValue(data, s.dataKey);
}

function directValue(data, key) {
  const v = data[key];
  return typeof v === "string" || typeof v === "number" ? { text: v } : null;
}

// Government-only outlines (presentation.governmentAreas, kind
// "government") clipped to the form's APPROVED customer regions and mapped
// to customer-canvas points (top-down). The customer background generator
// paints these out at asset level, so a BI-only portion that happens to
// sit inside an approved rectangular crop (e.g. a "DO NOT FILL OUT THIS
// PORTION" box beside applicant fields) is never sent to a customer
// browser, preview or customer copy -- not merely hidden by CSS. Wet-ink
// signature outlines are the applicant's own and stay visible.
function customerRestrictedRects(coordinateMap, presentation) {
  const regions = getRegions(coordinateMap);
  const dims = getCanvasDimsForRegions(coordinateMap.pageWidthPt, regions);
  const pageHeightPt = coordinateMap.pageHeightPt;
  const out = [];
  for (const a of (presentation && presentation.governmentAreas) || []) {
    if ((a.kind || "government") !== "government") continue;
    const page = a.page || 0;
    for (const r of regions) {
      if ((r.page || 0) !== page) continue;
      const yTop = Math.min(a.yTopPt, r.yTopPt);
      const yBottom = Math.max(a.yBottomPt, r.yBottomPt);
      const xLeft = Math.max(a.xLeftPt, r.xLeftPt === undefined ? 0 : r.xLeftPt);
      const xRight = Math.min(a.xRightPt, r.xRightPt === undefined ? coordinateMap.pageWidthPt : r.xRightPt);
      if (yTop <= yBottom || xRight <= xLeft) continue;
      const top = mapPointToCanvasTdPt(pageHeightPt, regions, dims, yTop, yBottom, yTop, page);
      const bottom = mapPointToCanvasTdPt(pageHeightPt, regions, dims, yBottom, yBottom, yTop, page);
      out.push({ label: a.label, xPt: xLeft, yPt: top, wPt: xRight - xLeft, hPt: bottom - top });
    }
  }
  return out;
}

module.exports = { signingInfo, buildInteractiveLayout, staffRegions, valueForField, pageCountOf, LAYOUT_VERSION, expandPresentation, customerRestrictedRects };
