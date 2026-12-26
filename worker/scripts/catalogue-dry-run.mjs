#!/usr/bin/env node
// Non-mutating catalogue dry run. Validates a catalogue import file with
// the Worker's own importer (lib/catalogueImport.js validateImport) against
// an in-memory SQLite copy of the schema (all worker/migrations applied),
// optionally loaded with a read-only snapshot of an existing catalogue.
// Nothing is written anywhere except the optional report file; no network.
//
//   node scripts/catalogue-dry-run.mjs <catalogue.json> [--baseline snapshot.json] [--report report.json]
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
const file = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--baseline" && args[args.indexOf(a) - 1] !== "--report");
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
const report = { file, baseline: baselinePath || "(empty catalogue)", ok: v.ok, counts: v.counts, fileErrors: v.fileErrors,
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
if (opt("--report")) writeFileSync(opt("--report"), JSON.stringify(report, null, 2));
process.exit(v.ok ? 0 : 1);
