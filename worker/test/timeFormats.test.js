// Expiry and rate-limit windows compare correctly whatever the time of day.
// Stored timestamps come in two text formats (ISO "YYYY-MM-DDTHH:MM:SS.sssZ"
// written by the Worker, SQLite "YYYY-MM-DD HH:MM:SS" from datetime('now'));
// a plain text comparison between them is only right across a date change.
import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import worker from "../src/index.js";
import { authedRequest, createTestClient } from "./helpers.js";
import { checkRateLimit, checkPublicRateLimits, PUBLIC_LIMITS } from "../src/lib/abuse.js";
import { sha256Hex, newId } from "../src/lib/crypto.js";

describe("timestamp comparisons", () => {
  it("a magic-link token that expired a minute ago (same UTC day) is refused", async () => {
    const client = await createTestClient();
    const raw = "expired-token-" + newId();
    const expired = new Date(Date.now() - 60 * 1000).toISOString();
    await env.DB.prepare("INSERT INTO auth_tokens (id, client_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").bind(newId(), client.id, await sha256Hex(raw), expired).run();
    const r = await worker.fetch(authedRequest("/api/auth/verify", { method: "POST", body: { token: raw } }), env);
    expect(r.status).not.toBe(200);
    const raw2 = "valid-token-" + newId();
    await env.DB.prepare("INSERT INTO auth_tokens (id, client_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").bind(newId(), client.id, await sha256Hex(raw2), new Date(Date.now() + 10 * 60 * 1000).toISOString()).run();
    const ok = await worker.fetch(authedRequest("/api/auth/verify", { method: "POST", body: { token: raw2 } }), env);
    expect(ok.status).toBe(200);
  });

  it("a session that expired a minute ago is not accepted", async () => {
    const client = await createTestClient();
    const raw = "expired-session-" + newId();
    await env.DB.prepare("INSERT INTO sessions (id, client_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").bind(newId(), client.id, await sha256Hex(raw), new Date(Date.now() - 60 * 1000).toISOString()).run();
    const r = await worker.fetch(authedRequest("/api/applications", { cookie: `fis_session=${raw}` }), env);
    expect(r.status).toBe(401);
  });

  it("the rate limit counts events inside its window at any time of day", async () => {
    const request = new Request("https://example.test/", { headers: { "CF-Connecting-IP": "203.0.113." + Math.floor(Math.random() * 200) } });
    const bucket = "test-bucket-" + newId();
    for (let i = 0; i < 3; i++) await checkRateLimit(env.DB, request, bucket, { maxEvents: 3, windowMinutes: 15 });
    await expect(checkRateLimit(env.DB, request, bucket, { maxEvents: 3, windowMinutes: 15 })).rejects.toThrow(/Too many/);
    // events older than the window no longer count
    await env.DB.prepare("UPDATE rate_limit_events SET created_at = datetime('now', '-20 minutes') WHERE bucket = ?").bind(bucket).run();
    await expect(checkRateLimit(env.DB, request, bucket, { maxEvents: 3, windowMinutes: 15 })).resolves.toBeUndefined();
  });

  it("public limits: generous per shared address, tight per email address", async () => {
    const shared = new Request("https://example.test/", { headers: { "CF-Connecting-IP": "203.0.113.250" } });
    const bucket = "magic_link";
    await env.DB.prepare("DELETE FROM rate_limit_events WHERE bucket LIKE 'magic_link%'").run();
    // many different customers behind one carrier address
    for (let i = 0; i < PUBLIC_LIMITS.magic_link.perEmail + 3; i++) await checkPublicRateLimits(env.DB, shared, bucket, `customer-${i}@example.test`);
    // one inbox hammered from different addresses is stopped
    for (let i = 0; i < PUBLIC_LIMITS.magic_link.perEmail; i++) await checkPublicRateLimits(env.DB, new Request("https://example.test/", { headers: { "CF-Connecting-IP": `198.18.0.${i + 1}` } }), bucket, "same@example.test");
    await expect(checkPublicRateLimits(env.DB, new Request("https://example.test/", { headers: { "CF-Connecting-IP": "198.18.1.1" } }), bucket, "same@example.test")).rejects.toThrow(/Too many/);
  });
});
