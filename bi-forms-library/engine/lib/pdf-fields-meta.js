// Field presentation metadata shared by the PDF engine (pdf-fields.js), the
// live preview (svg-compose.js) and the interactive layout
// (interactive-layout.js). Dependency-free (no pdf-lib), so the layout can
// stay importable without the PDF library.
const CharFit = require("./char-fit");

// A plain rectangle on the original (no printed character boxes).
function isContinuous(f) {
  return f.layout === "continuous";
}

// Upper case unless the field preserves case (an e-mail address is printed
// exactly as given).
function textCaseOf(fieldKey, f) {
  if (f.textCase) return f.textCase;
  return /e-?mail/i.test(`${fieldKey} ${f.label || ""}`) ? "preserve" : "upper";
}

function printedText(fieldKey, f, raw) {
  return textCaseOf(fieldKey, f) === "preserve" ? raw : raw.toUpperCase();
}

// "adaptive" (may share boxes when long) | "strict" (one character per box)
function fitPolicyOf(fieldKey, f) {
  return f.fitPolicy || CharFit.defaultPolicy(fieldKey, f.label);
}

module.exports = { isContinuous, textCaseOf, printedText, fitPolicyOf };
