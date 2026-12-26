#!/usr/bin/env node
// Non-mutating catalogue dry run. Validates a catalogue import file with
// the Worker's own importer (lib/catalogueImport.js validateImport) against
// an in-memory SQLite copy of the schema (all worker/migrations applied),
// optionally loaded with a read-only snapshot of an existing catalogue.
// Nothing is written anywhere except the optional report file; no network.
//
//   node scripts/catalogue-dry-run.mjs <catalogue.json> [--baseline snapshot.json] [--report report.json]
//                                      [--expected-prices prices.json]
//
// prices.json (owner-directed prices; kept outside the repository):
//   { "svc-bi-clearance": { "regular": "3985.16", "express": "6778.89" }, ... }
//   optional per service: "title" (exact English title), "offeringType"
// Every listed price must appear exactly in the file (exit code 1 otherwise).
// With --baseline, the report also lists, per existing service, every
// deviation from the current catalogue that needs owner approval.
//
// snapshot.json: { "checkout_services": [...rows], "checkout_service_i18n": [...],
//   "checkout_price_components": [...], "checkout_service_requirements": [...],
//   "order_counts": { "<service id>": n } }  -- rows as returned by
//   `wrangler d1 execute <db> --remote --json --command "SELECT * FROM <table>"`.
// Exit code: 0 = no errors (warnings allowed), 1 = errors, 2 = usage.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const OPTS = ["--baseline", "--report", "--expected-prices"];
const file = args.find((a, i) => !a.startsWith("--") && !OPTS.includes(args[i - 1]));
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
if (!file) { console.error("usage: node scripts/catalogue-dry-run.mjs <catalogue.json> [--baseline snapshot.json] [--report report.json]"); process.exit(2); }

const sqlite = new DatabaseSync(":memory:");
const migrations = join(here, "..", "migrations");
for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) sqlite.exec(readFileSync(join(migrations, f), "utf8"));
// start from an empty catalogue (seed rows from early migrations removed) unless a snapshot says otherwise
for (const t of ["checkout_service_requirements", "checkout_price_components", "checkout_service_i18n", "checkout_services"]) sqlite.exec(`DELETE FROM ${t}`);

const baselinePath = opt("--baseline");
const orderCounts = {};
if (baselinePath) {
  const snap = JSON.parse(readFileSync(baselinePath, "utf8"));
  const unwrap = (v) => (Array.isArray(v) && v[0] && Array.isArray(v[0].results) ? v[0].results : v || []);
  for (const t of ["checkout_services", "checkout_service_i18n", "checkout_price_components", "checkout_service_requirements"]) {
    const cols = new Set(sqlite.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name));
    for (const row of unwrap(snap[t])) {
      const keys = Object.keys(row).filter((k) => cols.has(k));
      sqlite.prepare(`INSERT INTO ${t} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => row[k]));
    }
  }
  Object.assign(orderCounts, snap.order_counts || {});
}

// minimal read-only D1 adapter
const db = {
  prepare(sql) {
    if (!/^\s*SELECT/i.test(sql)) throw new Error(`dry run refuses a write: ${sql.slice(0, 60)}`);
    let params = [];
    const stmt = {
      bind(...p) { params = p; return stmt; },
      async first() {
        if (/FROM checkout_orders WHERE service_id/i.test(sql)) return { n: orderCounts[params[0]] || 0 };
        return sqlite.prepare(sql).get(...params) ?? null;
      },
      async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    };
    return stmt;
  },
};

const { validateImport } = await import(join(here, "..", "src", "lib", "catalogueImport.js"));
const text = readFileSync(file, "utf8");
const v = await validateImport(db, text);
// ---- owner-directed prices
const cents = (x) => { const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(x ?? "").replace(/,/g, "").trim()); return m ? Number(m[1]) * 100 + Number(((m[2] || "") + "00").slice(0, 2)) : null; };
const payload = JSON.parse(text);
const byId = new Map((payload.services || []).map((x) => [x.id, x]));
const priceCheck = [];
if (opt("--expected-prices")) {
  const expected = JSON.parse(readFileSync(opt("--expected-prices"), "utf8"));
  for (const [id, want] of Object.entries(expected)) {
    if (id.startsWith("_")) continue;
    const svc = byId.get(id);
    if (want.title !== undefined) {
      const got = svc && svc.content && svc.content.en ? svc.content.en.title : null;
      priceCheck.push({ id, tier: "title (en)", expected: want.title, inFile: svc ? got : "service missing", ok: !!svc && got === want.title });
    }
    if (want.offeringType !== undefined) {
      priceCheck.push({ id, tier: "offering type", expected: want.offeringType, inFile: svc ? svc.offeringType : "service missing", ok: !!svc && svc.offeringType === want.offeringType });
    }
    for (const tier of ["regular", "express"]) {
      if (want[tier] === undefined) continue;
      const t = svc && svc.processing && svc.processing[tier];
      const got = t && t.enabled ? t.price : null;
      const ok = svc && got !== null && cents(got) === cents(want[tier]);
      priceCheck.push({ id, tier, expected: want[tier], inFile: svc ? (got ?? "disabled") : "service missing", ok });
    }
  }
}
const priceFailures = priceCheck.filter((p) => !p.ok);

// ---- deviations from the current catalogue (owner approval needed)
const baselineComparison = [];
if (baselinePath) {
  const q = (sql, ...b) => sqlite.prepare(sql).all(...b);
  for (const x of payload.services || []) {
    const cur = q("SELECT * FROM checkout_services WHERE id = ?", x.id)[0];
    if (!cur) { baselineComparison.push({ id: x.id, kind: "new service", deviations: [] }); continue; }
    const en = q("SELECT * FROM checkout_service_i18n WHERE service_id = ? AND lang = 'en'", x.id)[0] || {};
    const c = (x.content && x.content.en) || {};
    const d = [];
    if (c.title && en.title !== c.title) d.push(`title: "${en.title}" → "${c.title}"`);
    if (cur.service_slug !== x.serviceSlug) d.push(`category: ${cur.service_slug} → ${x.serviceSlug}`);
    if (cur.offering_type !== x.offeringType) d.push(`offering type: ${cur.offering_type} → ${x.offeringType} (refused by the importer)`);
    if (x.biFormId !== undefined && (cur.bi_form_id || "") !== (x.biFormId || "")) d.push(`official form: ${cur.bi_form_id || "none"} → ${x.biFormId || "none"}`);
    for (const tier of ["regular", "express"]) {
      const t = (x.processing && x.processing[tier]) || null;
      const oldOn = !!cur[`${tier}_enabled`] && cur[`${tier}_price_php_centavos`] != null;
      const newOn = !!(t && t.enabled);
      const oldP = oldOn ? cur[`${tier}_price_php_centavos`] : null, newP = newOn ? cents(t.price) : null;
      if (oldOn !== newOn || oldP !== newP) d.push(`${tier} price: ${oldOn ? (oldP / 100).toFixed(2) : "off"} → ${newOn ? (newP / 100).toFixed(2) : "off"}`);
      if (newOn && oldOn && (cur[`${tier}_min_business_days`] !== t.minBusinessDays || cur[`${tier}_max_business_days`] !== t.maxBusinessDays)) d.push(`${tier} days: ${cur[`${tier}_min_business_days`]}–${cur[`${tier}_max_business_days`]} → ${t.minBusinessDays}–${t.maxBusinessDays}`);
    }
    if (c.shortDescription && en.short_description !== c.shortDescription) d.push("description changed (scope)");
    if (c.eligibilityText && en.eligibility_text !== c.eligibilityText) d.push("eligibility changed (scope)");
    if ((cur.government_charges || "included") !== (x.governmentCharges || "included")) d.push(`government charges: ${cur.government_charges || "included"} → ${x.governmentCharges}`);
    if (cur.active || cur.approved_at) d.push(`availability: ${cur.offering_status}${cur.approved_at ? ", approved" : ""} → draft, approval cleared`);
    baselineComparison.push({ id: x.id, kind: "existing service", deviations: d });
  }
  for (const r of q("SELECT id FROM checkout_services")) if (!byId.has(r.id)) baselineComparison.push({ id: r.id, kind: "not in file — unchanged", deviations: [] });
}

const report = { file, baseline: baselinePath || "(empty catalogue)", ok: v.ok && !priceFailures.length, importerOk: v.ok, counts: v.counts, fileErrors: v.fileErrors, priceCheck, baselineComparison,
  rows: v.rows.map((r) => ({ index: r.index, id: r.id, title: r.title, action: r.action, changes: r.changes, errors: r.errors, warnings: r.warnings })) };

console.log(`Catalogue dry run — ${file} against ${report.baseline}`);
console.log(`Result: ${v.ok ? "NO ERRORS" : "ERRORS"} · ${Object.entries(v.counts).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
for (const e of v.fileErrors) console.log(`FILE ERROR  ${e}`);
for (const r of report.rows) {
  if (!r.errors.length && !r.warnings.length) continue;
  console.log(`\nservices[${r.index}] ${r.id || "(no id)"} — ${r.action}${r.title ? ` — ${r.title}` : ""}`);
  for (const e of r.errors) console.log(`  ERROR    ${e}`);
  for (const w of r.warnings) console.log(`  warning  ${w}`);
}
if (priceCheck.length) {
  console.log(`\nOwner-directed prices: ${priceCheck.length - priceFailures.length} of ${priceCheck.length} match exactly`);
  for (const p of priceFailures) console.log(`  PRICE    ${p.id} ${p.tier}: expected ${p.expected}, file has ${p.inFile}`);
}
if (baselineComparison.length) {
  const dev = baselineComparison.filter((b) => b.deviations.length);
  console.log(`\nDeviations from the current catalogue needing owner approval: ${dev.length} existing service(s)`);
  for (const b of dev) console.log(`  ${b.id}: ${b.deviations.join("; ")}`);
}
if (opt("--report")) writeFileSync(opt("--report"), JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
