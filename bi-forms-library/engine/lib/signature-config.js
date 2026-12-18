// Electronic-signature configuration helpers (coordinate-map.json
// signatureBlock.electronic) -- dependency-free so the Worker can import
// them statically; drawing lives in signatures.js (pdf-lib, loaded lazily).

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

module.exports = { CONSENT_VERSION, signatureConfig, signatoryRoles, printedNameFor };
