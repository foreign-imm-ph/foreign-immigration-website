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

  var VERSION = 1;
  var MAX_GRID_PT = 13;
  var MIN_GRID_PT = 5;      // smallest legible size for a crowded grid box
  var MAX_LINE_PT = 11;
  var MIN_LINE_PT = 5;
  var GRID_H_PAD = 2.2;     // pt each side, single character
  var GRID_H_PAD_SHARED = 0.9; // pt each side, two characters sharing a box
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

  // Chooses which adjacent token pairs to merge (exactly `k` merges) so
  // merges are spread through the field and avoid swallowing a word space;
  // deterministic (ties: earlier merge first). O(T * k).
  function chooseMerges(tokens, k) {
    var T = tokens.length;
    if (k <= 0) return [];
    var INF = 1e9;
    // cost of merging token i with i+1
    function mcost(i) {
      var a = tokens[i].text, b = tokens[i + 1].text;
      if (a === " " || b === " ") return 4;
      return 1;
    }
    // best[i][m] = min cost to place tokens i..T-1 using m merges
    var best = [], pick = [];
    for (var i = 0; i <= T; i++) { best.push([]); pick.push([]); for (var m = 0; m <= k; m++) { best[i].push(INF); pick[i].push(0); } }
    best[T][0] = 0;
    for (i = T - 1; i >= 0; i--) {
      for (var mm = 0; mm <= k; mm++) {
        var single = best[i + 1][mm];
        var merged = INF;
        if (mm > 0 && i + 1 < T && best[i + 2][mm - 1] < INF) {
          // spread: a merge right after another merge costs a little more
          var adj = (i + 2 < T && pick[i + 2][mm - 1] === 2) ? 0.35 : 0;
          merged = best[i + 2][mm - 1] + mcost(i) + adj;
        }
        if (merged < INF && merged <= single) { best[i][mm] = merged; pick[i][mm] = 2; }
        else { best[i][mm] = single; pick[i][mm] = 1; }
      }
    }
    if (best[0][k] >= INF) return null;
    var out = [];
    i = 0; var left = k;
    while (i < T) {
      if (pick[i][left] === 2) { out.push(i); i += 2; left--; }
      else i += 1;
    }
    return out;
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

  /**
   * Fit a value into a character grid.
   * @param {string} text        the value AS PRINTED (callers upper-case it)
   * @param {number[]} colsPt    box boundaries (n+1 values)
   * @param {number} heightPt    box height
   * @param {string} policy      "adaptive" | "strict"
   * @returns {{ cells: Array<{box:number,text:string,start:number,end:number}>,
   *             sizePt:number, mode:string, overflow:number, fits:boolean }}
   *   cells: box index, printed text in that box, and the [start,end) range
   *   of the source string it holds. overflow = characters that cannot be
   *   placed legibly (0 when everything fits).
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
      return { cells: cells, sizePt: sz, mode: "single", overflow: over, fits: over === 0 };
    }

    // adaptive: punctuation shares, then up to two tokens per box
    var tokens = tokenize(text, true);
    var shared = function (s) { return s.length > 1 ? GRID_H_PAD_SHARED : GRID_H_PAD; };
    var groups;
    if (tokens.length <= n) {
      groups = tokens.map(function (t) { return [t]; });
    } else {
      var k = tokens.length - n;
      var merges = k <= Math.floor(tokens.length / 2) ? chooseMerges(tokens, k) : null;
      if (!merges) {
        // more than two per box would be needed: place what fits two per
        // box, report the rest (never truncated silently)
        groups = [];
        for (i = 0; i < n && 2 * i < tokens.length; i++) groups.push(tokens.slice(2 * i, 2 * i + 2));
        var placed = groups.reduce(function (a, g) { return a + g.length; }, 0);
        var lastEnd = groups.length ? groups[groups.length - 1][groups[groups.length - 1].length - 1].end : 0;
        var contents0 = groups.map(function (g) { return g.map(function (t) { return t.text; }).join(""); });
        var sz0 = sizeFor(contents0, widths, heightPt, MAX_GRID_PT, MIN_GRID_PT, shared) || MIN_GRID_PT;
        cells = groups.map(function (g, j) { return { box: j, text: contents0[j], start: g[0].start, end: g[g.length - 1].end }; });
        return { cells: cells, sizePt: sz0, mode: "adaptive", overflow: text.length - lastEnd + (tokens.length - placed > 0 ? 0 : 0), fits: false };
      }
      groups = [];
      var mi = 0;
      for (i = 0; i < tokens.length; i++) {
        if (mi < merges.length && merges[mi] === i) { groups.push([tokens[i], tokens[i + 1]]); i++; mi++; }
        else groups.push([tokens[i]]);
      }
    }
    var contents = groups.map(function (g) { return g.map(function (t) { return t.text; }).join(""); });
    var printed = contents.map(function (c) { return c === " " ? "" : c; });
    var size = sizeFor(printed, widths, heightPt, MAX_GRID_PT, MIN_GRID_PT, shared);
    cells = groups.map(function (g, j) { return { box: j, text: contents[j], start: g[0].start, end: g[g.length - 1].end }; });
    if (size === null) {
      // even the minimum legible size is too large for some box: report
      return { cells: cells, sizePt: MIN_GRID_PT, mode: "adaptive", overflow: Math.max(1, text.length - n), fits: false };
    }
    return { cells: cells, sizePt: size, mode: "adaptive", overflow: 0, fits: true };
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

  // Index of the caret boundary nearest to x (pt from the grid's left
  // edge), given a fitGrid() result: 0..text.length.
  function caretFromX(fit, colsPt, x, textLength) {
    var x0 = colsPt[0];
    if (!fit.cells.length) return 0;
    for (var i = 0; i < fit.cells.length; i++) {
      var c = fit.cells[i];
      var a = colsPt[c.box] - x0, b = colsPt[c.box + 1] - x0;
      if (x < a) return c.start;
      if (x <= b) {
        var span = c.end - c.start;
        var rel = (x - a) / Math.max(1e-6, b - a);
        return c.start + Math.max(0, Math.min(span, Math.round(rel * span)));
      }
    }
    return textLength;
  }

  // x (pt from the grid's left edge) at which to draw the caret before
  // character `index`.
  function xFromCaret(fit, colsPt, index, sizePt) {
    var x0 = colsPt[0];
    for (var i = 0; i < fit.cells.length; i++) {
      var c = fit.cells[i];
      if (index >= c.start && index < c.end) {
        var a = colsPt[c.box] - x0, b = colsPt[c.box + 1] - x0;
        if (c.end - c.start === 1) return a + 1;
        var w = textWidth(c.text, sizePt);
        var left = a + (b - a - w) / 2;
        return left + textWidth(c.text.slice(0, index - c.start), sizePt);
      }
    }
    var last = fit.cells[fit.cells.length - 1];
    if (!last) return 1;
    if (index >= last.end && last.box + 1 < colsPt.length - 1) return colsPt[last.box + 1] - x0 + 1;
    var a2 = colsPt[last.box] - x0, b2 = colsPt[last.box + 1] - x0;
    var w2 = textWidth(last.text, sizePt);
    return Math.min(b2 - 1, a2 + (b2 - a2 + w2) / 2);
  }

  return {
    VERSION: VERSION, MIN_GRID_PT: MIN_GRID_PT, MIN_LINE_PT: MIN_LINE_PT, MAX_GRID_PT: MAX_GRID_PT, MAX_LINE_PT: MAX_LINE_PT,
    LINE_PAD: LINE_PAD, GRID_V_PAD: GRID_V_PAD,
    charWidth: charWidth, textWidth: textWidth, tokenize: tokenize,
    defaultPolicy: defaultPolicy, fitGrid: fitGrid, fitLine: fitLine,
    caretFromX: caretFromX, xFromCaret: xFromCaret
  };
});
