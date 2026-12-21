import assert from "node:assert/strict";
import test from "node:test";
import { checkHealth } from "./health.mjs";

const env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
};

test("performs a bounded read with no returned records", async () => {
  assert.equal(await checkHealth(env, async (url, options) => {
    assert.equal(url.pathname + url.search, "/rest/v1/profiles?select=id&limit=0");
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.apikey, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    return Response.json([]);
  }), undefined);
});

test("rejects missing configuration and privileged keys before fetching", async () => {
  await assert.rejects(checkHealth({}, assert.fail), /URL/);
  await assert.rejects(checkHealth({ ...env, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_test" }, assert.fail), /PUBLISHABLE_KEY/);
});

test("reports failures without echoing response or exception details", async () => {
  assert.equal(await checkHealth(env, async () => new Response("private", { status: 403 })), "HTTP 403");
  assert.equal(await checkHealth(env, async () => Response.json({})), "unexpected query result");
  assert.equal(await checkHealth(env, async () => new Response("private")), "network or JSON error");
  assert.equal(await checkHealth(env, async () => { throw new DOMException("private", "TimeoutError"); }), "timeout");
});
