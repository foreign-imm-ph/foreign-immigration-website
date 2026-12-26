// Release step: upload the private BI-form background assets listed in the
// (private, never committed) asset manifest to an R2 bucket, then download
// each object back and verify its SHA-256 against the manifest.
//
//   node scripts/upload-bi-assets.mjs <manifest.json> <bucket> [--prefix backgrounds/,staff-backgrounds/] [--remote]
//
// The manifest's objects[] carry { r2Key, localFile, sha256 } (see
// docs/FIS_PRODUCTION_RELEASE_CHECKLIST_JANUARY_2027.md). Uses the wrangler
// CLI with CLOUDFLARE_API_TOKEN from the environment; prints nothing secret.
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { execFileSync } from "child_process";

const [manifestPath, bucket, ...rest] = process.argv.slice(2);
if (!manifestPath || !bucket) {
  console.error("usage: node scripts/upload-bi-assets.mjs <manifest.json> <bucket> [--prefix a/,b/]");
  process.exit(2);
}
const prefixArg = rest.find((a) => a.startsWith("--prefix="));
const prefixes = prefixArg ? prefixArg.slice(9).split(",") : ["backgrounds/", "staff-backgrounds/"];
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const objects = manifest.objects.filter((o) => prefixes.some((p) => o.r2Key.startsWith(p)));
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fis-assets-"));
const wr = (args) => execFileSync("npx", ["wrangler", ...args], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

let ok = 0, bad = 0;
for (const o of objects) {
  const local = fs.readFileSync(o.localFile);
  if (sha(local) !== o.sha256) { console.log(`LOCAL MISMATCH ${o.r2Key} (file differs from manifest) -- not uploaded`); bad++; continue; }
  wr(["r2", "object", "put", `${bucket}/${o.r2Key}`, "--remote", "--file", o.localFile, "--content-type", "image/png"]);
  const back = path.join(tmp, "check.bin");
  wr(["r2", "object", "get", `${bucket}/${o.r2Key}`, "--remote", "--file", back]);
  const got = sha(fs.readFileSync(back));
  if (got === o.sha256) { ok++; console.log(`OK   ${o.r2Key} ${got.slice(0, 16)}`); } else { bad++; console.log(`FAIL ${o.r2Key} uploaded ${got.slice(0, 16)} expected ${o.sha256.slice(0, 16)}`); }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${ok}/${objects.length} verified${bad ? `, ${bad} FAILED` : ""}`);
process.exit(bad ? 1 : 0);
