/*
 * Character fitting for official BI form fields -- ONE implementation used
 * by every renderer:
 *   - the PDF engine (pdf-fields.js populateCharField / drawLineText: the
 *     staff document and the customer copy),
 *   - the live preview compositor (svg-compose.js),
 *   - the interactive editor in the browser (src/assets/js/interactive-form.js,
 *     customer and staff), which loads this same file as
 *     /assets/js/char-fit.js (site) or /staff/assets/char-fit.js (Worker).
 * So the customer's screen, the staff editor and the final PDF can never
 * disagree on where a character goes, at what size, or whether it fits.
 *
 * Measurement uses the Helvetica AFM advance widths (the font every
 * generated document is drawn in), so no font engine is needed.
 *
 * Field kinds:
 *   character grid ("charBox")  one character per printed box; when an
 *     answer is longer than the boxes and the field's policy is "adaptive",
 *     narrow punctuation shares its neighbour's box and, where still
 *     needed, up to TWO characters share a box -- one font size for the
 *     whole field, never smaller than MIN_GRID_PT, never truncated (what
 *     cannot fit legibly is reported as overflow). "strict" fields
 *     (passport/ID numbers, dates, phone numbers...) keep one character per
 *     box exactly as the form requires.
 *   continuous line ("line")    a plain rectangle (e.g. an e-mail box):
 *     natural spacing, case preserved where the field says so, font size
 *     reduced to fit down to MIN_LINE_PT, never truncated.
 *
 * Pure ES5, no dependencies. UMD: CommonJS for Node / the Worker bundle,
 * window.FisCharFit in browsers.
 */
(function (root, factory) {
  var api = factory();
  // The Worker serves this exact factory to the staff editor
  // (/staff/assets/char-fit.js) -- one copy of the rules, not a duplicate.
  api.factorySource = String(factory);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FisCharFit = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VERSION = 2;
  var MAX_GRID_PT = 13;
  var MIN_GRID_PT = 5;      // smallest legible size for a crowded grid box
  var MAX_LINE_PT = 11;
  var MIN_LINE_PT = 5;
  var GRID_H_PAD = 2.2;     // pt each side, single character
  var GRID_H_PAD_SHARED = 0.9; // pt each side, a mark sharing its letter's box
  var PAIR_PAD = 0.3;       // pt each side of a character in a paired box's half slot
  var GRID_V_PAD = 2;
  var LINE_PAD = 3;
  var STEP = 0.25;

  // Helvetica advance widths (1/1000 em), WinAnsi printable ASCII 32..126.
  var W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  var EXTRA = { "Ñ": 722, "ñ": 556, "Ü": 722, "ü": 556, "Ö": 778, "ö": 556, "Ä": 667, "ä": 556, "É": 667, "é": 556, "È": 667, "è": 556, "Á": 667, "á": 556, "Í": 278, "í": 278, "Ó": 778, "ó": 556, "Ú": 722, "ú": 556, "Ç": 722, "ç": 500, "’": 222, "‘": 222, "–": 556, "—": 1000 };

  function charWidth(ch) {
    var c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return W[c - 32] / 1000;
    if (EXTRA[ch] !== undefined) return EXTRA[ch] / 1000;
    return 0.6;
  }
  function textWidth(s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) w += charWidth(s.charAt(i));
    return w * size;
  }

  // Narrow marks that may share the box of the character they follow
  // (or, for "(", precede).
  var TRAILING = ",.)'’;:";
  var LEADING = "(";

  // Split into tokens; each token occupies one box. Characters keep their
  // index into the original string so the editor can map a box back to a
  // caret position.
  function tokenize(text, shareMarks) {
    var tokens = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      var last = tokens[tokens.length - 1];
      if (shareMarks && TRAILING.indexOf(ch) !== -1 && last && last.text !== " " && last.text.length === 1 && TRAILING.indexOf(last.text) === -1 && LEADING.indexOf(last.text) === -1) {
        last.text += ch; last.end = i + 1; continue;
      }
      if (shareMarks && last && last.text.length === 1 && LEADING.indexOf(last.text) !== -1 && ch !== " ") {
        last.text += ch; last.end = i + 1; continue;
      }
      tokens.push({ text: ch, start: i, end: i + 1 });
    }
    return tokens;
  }

  // Default fit policy from the field's key/label (a field's explicit
  // `fitPolicy` in coordinate-map.json always wins). Strict = positional
  // formats that must stay one character per box.
  var STRICT_RE = /(\bdd\b|\bmmm\b|\byyyy\b|day$|month$|year$|date|passport|number|\bno\.?$|numero|\btin\b|\bacr\b|\bicr\b|\bcrn\b|ssrn|flight|height|weight|landline|mobile|phone|telephone|contact ?no|accreditation|application ?no|zip ?code$|\bid\b|identification|registration|aep|salary|cm\]|kg\]|count|months)/i;
  function defaultPolicy(key, label) {
    var s = String(key || "") + " " + String(label || "");
    // names, addresses, places, occupations... may compress
    if (/name|alias|address|street|barangay|municipality|city|province|state|country|place|citizenship|nationality|occupation|profession|employer|company|school|institution|course|relationship|status|visa|purpose|position|reason|remarks|agency|court|branch|destination/i.test(s) && !/passport|number|\bno\.?\b|date|flight|tin\b|ssrn|crn|acr/i.test(s)) return "adaptive";
    if (STRICT_RE.test(s)) return "strict";
    return "adaptive";
  }

  function boxWidths(colsPt) {
    var out = [];
    for (var i = 0; i + 1 < colsPt.length; i++) out.push(colsPt[i + 1] - colsPt[i]);
    return out;
  }

  // Largest size (step 0.25 from `max`) at which every box's content fits.
  function sizeFor(contents, widths, heightPt, max, min, padFor) {
    var size = Math.min(max, heightPt - 2 * GRID_V_PAD);
    size = Math.floor(size / STEP) * STEP;
    while (size >= min) {
      var ok = true;
      for (var i = 0; i < contents.length; i++) {
        if (!contents[i]) continue;
        var pad = padFor(contents[i]);
        if (textWidth(contents[i], size) > widths[i] - 2 * pad + 1e-9) { ok = false; break; }
      }
      if (ok) return size;
      size -= STEP;
    }
    return null;
  }

  // Every glyph run is centred in its slot; `cx` is absolute (the same
  // coordinate system as colsPt), so all three renderers and the editor's
  // caret place characters identically.
  function withGlyphs(cells, colsPt, paired) {
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i], a = colsPt[c.box], b = colsPt[c.box + 1];
      if (!paired) { c.glyphs = [{ text: c.text, start: c.start, end: c.end, cx: (a + b) / 2, x0: a, x1: b }]; continue; }
      var half = (b - a) / 2;
      c.glyphs = [];
      for (var k = 0; k < c.text.length; k++) c.glyphs.push({ text: c.text.charAt(k), start: c.start + k, end: c.start + k + 1, cx: a + half * (k + 0.5), x0: a + half * k, x1: a + half * (k + 1) });
    }
    return cells;
  }

  /**
   * Fit a value into a character grid.
   *
   * Three modes, each applied to the WHOLE field (never box by box):
   *   "single"  one character per box -- the official form's normal look;
   *   "shared"  still one character per box, but a narrow punctuation mark
   *             shares its letter's box (e.g. "JR." in three boxes) when that
   *             alone makes the answer fit;
   *   "paired"  the answer is longer than the boxes: EVERY box holds two
   *             consecutive characters in two equal slots, in reading order,
   *             at one font size with one spacing along the line (a last box
   *             with a single remaining character is the only exception).
   *             A word space keeps its slot, so words stay apart and no
   *             artificial space is added between letters.
   * "strict" fields (dates, passport/ACR/ID numbers, phone numbers...)
   * always use "single": an extra character is reported as overflow.
   * The size comes from the real Helvetica widths of the characters
   * present and the box geometry; below MIN_GRID_PT the field is reported
   * as overflow (complete answer kept, staff resolve it) -- never cut.
   * @param {string} text        the value AS PRINTED (callers upper-case it)
   * @param {number[]} colsPt    box boundaries (n+1 values)
   * @param {number} heightPt    box height
   * @param {string} policy      "adaptive" | "strict"
   * @returns {{ cells: Array<{box,text,start,end,glyphs:Array<{text,start,end,cx,x0,x1}>}>,
   *             sizePt:number, mode:string, overflow:number, fits:boolean }}
   */
  function fitGrid(text, colsPt, heightPt, policy) {
    text = String(text === undefined || text === null ? "" : text);
    var widths = boxWidths(colsPt);
    var n = widths.length;
    var minW = Math.min.apply(null, widths);
    var single = function () { return GRID_H_PAD; };
    var cells = [], i;
    if (!text.length) return { cells: [], sizePt: sizeFor(["M"], [minW], heightPt, MAX_GRID_PT, 4, single) || 4, mode: "single", overflow: 0, fits: true };

    if (text.length <= n || policy !== "adaptive") {
      var shown = Math.min(text.length, n);
      for (i = 0; i < shown; i++) cells.push({ box: i, text: text.charAt(i), start: i, end: i + 1 });
      var chars = cells.map(function (c) { return c.text === " " ? "" : c.text; });
      var sz = sizeFor(chars, widths, heightPt, MAX_GRID_PT, 4, single) || 4;
      var over = text.length - shown;
      return { cells: withGlyphs(cells, colsPt, false), sizePt: sz, mode: "single", overflow: over, fits: over === 0 };
    }

    // a mark sharing its letter's box is enough
    var tokens = tokenize(text, true);
    if (tokens.length <= n) {
      var sharedPad = function (s) { return s.length > 1 ? GRID_H_PAD_SHARED : GRID_H_PAD; };
      cells = tokens.map(function (t, j) { return { box: j, text: t.text, start: t.start, end: t.end }; });
      var printed = cells.map(function (c) { return c.text === " " ? "" : c.text; });
      var size1 = sizeFor(printed, widths, heightPt, MAX_GRID_PT, MIN_GRID_PT, sharedPad);
      if (size1 !== null) return { cells: withGlyphs(cells, colsPt, false), sizePt: size1, mode: "shared", overflow: 0, fits: true };
    }

    // uniform two-per-box
    var placed = Math.min(text.length, 2 * n);
    cells = [];
    for (i = 0; 2 * i < placed; i++) cells.push({ box: i, text: text.slice(2 * i, Math.min(placed, 2 * i + 2)), start: 2 * i, end: Math.min(placed, 2 * i + 2) });
    var slots = [], slotW = [];
    for (i = 0; i < cells.length; i++) for (var k = 0; k < cells[i].text.length; k++) {
      var ch = cells[i].text.charAt(k);
      slots.push(ch === " " ? "" : ch); slotW.push(widths[cells[i].box] / 2);
    }
    var size2 = sizeFor(slots, slotW, heightPt, MAX_GRID_PT, MIN_GRID_PT, function () { return PAIR_PAD; });
    var over2 = text.length - placed;
    return {
      cells: withGlyphs(cells, colsPt, true),
      sizePt: size2 === null ? MIN_GRID_PT : size2,
      mode: "paired",
      overflow: over2 > 0 ? over2 : (size2 === null ? Math.max(1, text.length - n) : 0),
      fits: over2 === 0 && size2 !== null,
    };
  }

  /**
   * Fit a value onto a continuous line / rectangle.
   * @returns {{ sizePt:number, widthPt:number, fits:boolean, overflowPt:number }}
   */
  function fitLine(text, widthPt, heightPt) {
    text = String(text === undefined || text === null ? "" : text);
    var avail = widthPt - 2 * LINE_PAD;
    var size = Math.min(MAX_LINE_PT, Math.max(MIN_LINE_PT, heightPt - 3));
    size = Math.floor(size / STEP) * STEP;
    var w = textWidth(text, size);
    while (w > avail && size > MIN_LINE_PT) { size -= STEP; w = textWidth(text, size); }
    return { sizePt: size, widthPt: w, fits: w <= avail + 1e-9, overflowPt: Math.max(0, w - avail) };
  }

  /**
   * Printed name (or other short continuous text) over a signature or
   * consent line, centred. Sized from the line's real width and the clear
   * space above it (measured on the original): one line when it fits
   * comfortably, otherwise two balanced lines broken between words, one
   * font size for both. Never truncated or abbreviated; if even the minimum
   * size cannot hold the complete text, `fits` is false (staff review).
   * @param {string} text
   * @param {{widthPt:number, clearAbovePt:number, maxPt?:number, minPt?:number, padPt?:number, fallback?:"single-line"}} area
   * @returns {{lines:string[], sizePt:number, lineGapPt:number, hScale:number, baselineOffsetPt:number, fits:boolean, omit?:boolean, mode:"single"|"two-line"|"condensed"|"omitted"}}
   */
  function fitName(text, area) {
    text = String(text === undefined || text === null ? "" : text).replace(/\s+/g, " ").trim();
    var pad = area.padPt === undefined ? 4 : area.padPt;
    var avail = area.widthPt - 2 * pad;
    var clear = area.clearAbovePt || 12;
    var max = area.maxPt || Math.min(12, Math.max(9.5, Math.floor(clear * 0.32 / STEP) * STEP));
    var min = area.minPt || 7;
    var GAP = 1.15;
    var CAP = 0.72;
    // the bottom line sits just above the rule (1.5pt on a signature line,
    // less on a consent blank inside running text); the top line's
    // capitals must stay inside the measured clear space
    var lift = area.baselineOffsetPt === undefined ? 1.5 : area.baselineOffsetPt;
    function heightFor(n, s) { return lift + s * CAP + (n - 1) * s * GAP; }
    function largest(widths, n) {
      for (var s = max; s >= min - 1e-9; s -= STEP) {
        var ok = heightFor(n, s) <= clear - 1 + 1e-9;
        for (var i = 0; ok && i < widths.length; i++) if (widths[i] * s > avail + 1e-9) ok = false;
        if (ok) return s;
      }
      return null;
    }
    if (!text) return { lines: [], sizePt: max, lineGapPt: max * GAP, fits: true, mode: "single", hScale: 1, baselineOffsetPt: lift };
    var unit = textWidth(text, 1);
    var s1 = largest([unit], 1);
    // balanced break: between words, or after a hyphen
    var best = null;
    for (var i = 1; i < text.length; i++) {
      var a, b;
      if (text.charAt(i) === " ") { a = text.slice(0, i); b = text.slice(i + 1); }
      else if (text.charAt(i - 1) === "-") { a = text.slice(0, i); b = text.slice(i); }
      else continue;
      if (!a || !b) continue;
      var wa = textWidth(a, 1), wb = textWidth(b, 1);
      var worst = Math.max(wa, wb);
      if (!best || worst < best.worst - 1e-9) best = { lines: [a, b], widths: [wa, wb], worst: worst };
    }
    var s2 = best ? largest(best.widths, 2) : null;
    var comfortable = Math.max(min, max * 0.85);
    var R = function (o) { o.lineGapPt = o.sizePt * GAP; o.baselineOffsetPt = lift; if (!o.hScale) o.hScale = 1; return o; };
    if (s1 !== null && (s1 >= comfortable - 1e-9 || s2 === null || s1 >= s2)) return R({ lines: [text], sizePt: s1, fits: true, mode: "single" });
    if (s2 !== null) return R({ lines: best.lines, sizePt: s2, fits: true, mode: "two-line" });
    // Inside running text (a consent blank) the name stays on ONE line
    // within its blank, never over the form's wording: condensed type
    // (narrower letters, same height) down to 75% width at no less than
    // area.condensedMinPt. If even that cannot hold the complete text, it
    // is not printed at all (omit) and staff hand-print it -- never
    // truncated or abbreviated.
    if (area.fallback === "condensed") {
      var cmin = area.condensedMinPt || 4.5, smin = 0.75;
      var hmax = Math.min(max, (clear - 1 - lift) / CAP);
      var size = Math.floor(hmax * 100) / 100;
      var scale = avail / (unit * size);
      if (scale < smin) { size = Math.floor((avail / (unit * smin)) * 100) / 100; scale = smin; }
      if (size >= cmin - 1e-9) return R({ lines: [text], sizePt: size, hScale: Math.min(1, Math.floor(scale * 1000) / 1000), fits: true, mode: "condensed" });
      return R({ lines: [text], sizePt: cmin, hScale: smin, fits: false, omit: true, mode: "omitted" });
    }
    // a signature line: the complete name on two lines at the minimum size,
    // flagged for staff to check
    return R({ lines: best ? best.lines : [text], sizePt: min, fits: false, mode: best ? "two-line" : "single" });
  }

  function glyphList(fit) {
    var out = [];
    for (var i = 0; i < fit.cells.length; i++) {
      var g = fit.cells[i].glyphs;
      if (g) for (var k = 0; k < g.length; k++) out.push(g[k]);
    }
    return out;
  }

  // Index of the caret boundary nearest to x (pt from the grid's left
  // edge), given a fitGrid() result: 0..text.length.
  function caretFromX(fit, colsPt, x, textLength) {
    var x0 = colsPt[0];
    var gl = glyphList(fit);
    if (!gl.length) return 0;
    for (var i = 0; i < gl.length; i++) {
      var g = gl[i];
      var a = g.x0 - x0, b = g.x1 - x0;
      if (x < a) return g.start;
      if (x <= b) {
        var span = g.end - g.start;
        var rel = (x - a) / Math.max(1e-6, b - a);
        return g.start + Math.max(0, Math.min(span, Math.round(rel * span)));
      }
    }
    return textLength;
  }

  // x (pt from the grid's left edge) at which to draw the caret before
  // character `index`.
  function xFromCaret(fit, colsPt, index, sizePt) {
    var x0 = colsPt[0];
    var gl = glyphList(fit);
    for (var i = 0; i < gl.length; i++) {
      var g = gl[i];
      if (index >= g.start && index < g.end) {
        if (g.end - g.start === 1) return g.x0 - x0 + (fit.mode === "paired" ? 0.3 : 1);
        var w = textWidth(g.text, sizePt);
        var left = g.cx - w / 2 - x0;
        return left + textWidth(g.text.slice(0, index - g.start), sizePt);
      }
    }
    var last = gl[gl.length - 1];
    if (!last) return 1;
    // after the last character: the next slot's start when there is one
    if (fit.mode === "paired" && last.end - last.start === 1 && (last.x1 - last.x0) < (colsPt[colsPt.length - 1] - last.x1) + 1e-9 && last.x1 < colsPt[colsPt.length - 1] - 1e-9) return last.x1 - x0 + 0.3;
    var lastCell = fit.cells[fit.cells.length - 1];
    if (fit.mode !== "paired" && lastCell.box + 1 < colsPt.length - 1) return colsPt[lastCell.box + 1] - x0 + 1;
    var w2 = textWidth(last.text, sizePt);
    return Math.min(last.x1 - x0 - 0.5, last.cx - x0 + w2 / 2 + 0.3);
  }

  return {
    VERSION: VERSION, MIN_GRID_PT: MIN_GRID_PT, MIN_LINE_PT: MIN_LINE_PT, MAX_GRID_PT: MAX_GRID_PT, MAX_LINE_PT: MAX_LINE_PT,
    LINE_PAD: LINE_PAD, GRID_V_PAD: GRID_V_PAD,
    charWidth: charWidth, textWidth: textWidth, tokenize: tokenize,
    defaultPolicy: defaultPolicy, fitGrid: fitGrid, fitLine: fitLine, fitName: fitName,
    caretFromX: caretFromX, xFromCaret: xFromCaret
  };
});
