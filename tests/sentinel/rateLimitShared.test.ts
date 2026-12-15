// rateLimitShared asks the database (sentinel_rate_hit) so every server instance shares one count, and falls back to the in-memory
// count when the function is missing or the database does not answer. rateLimitPublic, for links with no login, refuses instead.
import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rateLimitPublic, rateLimitShared, resetRateLimits } from "../../app/sentinel/lib/server";

const adminReturning = (reply: unknown) => ({ rpc: async () => reply }) as unknown as SupabaseClient;
const adminThrowing = () => ({ rpc: async () => { throw new Error("network"); } }) as unknown as SupabaseClient;

test("the database answering 0 lets the request through", async () => {
  assert.equal(await rateLimitShared(adminReturning({ data: 0, error: null }), "u", "b", 2, 60_000), null);
});

test("the database answering a number of seconds refuses with 429 and Retry-After, even on this instance's first request", async () => {
  resetRateLimits();
  const r = await rateLimitShared(adminReturning({ data: 42, error: null }), "u", "b", 2, 60_000);
  assert.ok(r);
  assert.equal(r.error.status, 429);
  assert.equal(r.error.headers.get("Retry-After"), "42");
});

test("it sends the person, the bucket, the limit and the window to the database", async () => {
  let args: any = null;
  const admin = { rpc: async (name: string, a: unknown) => { args = { name, a }; return { data: 0, error: null }; } } as unknown as SupabaseClient;
  await rateLimitShared(admin, "user-1", "narrative", 20, 600_000);
  assert.deepEqual(args, { name: "sentinel_rate_hit", a: { p_bucket: "narrative", p_key: "user-1", p_max: 20, p_window_seconds: 600 } });
});

test("a missing function or a failing database falls back to the in-memory count, which still enforces the limit", async () => {
  for (const admin of [adminReturning({ data: null, error: { message: "function does not exist" } }), adminThrowing(), {} as unknown as SupabaseClient]) {
    resetRateLimits();
    assert.equal(await rateLimitShared(admin, "u", "b", 2, 60_000), null);
    assert.equal(await rateLimitShared(admin, "u", "b", 2, 60_000), null);
    const third = await rateLimitShared(admin, "u", "b", 2, 60_000);
    assert.ok(third, "the third request in the window is refused");
    assert.equal(third.error.status, 429);
  }
});

test("a public link uses the shared count, and refuses with 503 instead of falling back when the database cannot answer", async () => {
  assert.equal(await rateLimitPublic(adminReturning({ data: 0, error: null }), "h", "submit", 10, 60_000), null);
  const wait = await rateLimitPublic(adminReturning({ data: 30, error: null }), "h", "submit", 10, 60_000);
  assert.equal(wait?.error.status, 429);
  const quiet = console.error;
  console.error = () => {};
  try {
    for (const admin of [adminReturning({ data: null, error: { message: "Could not find the function public.sentinel_rate_hit" } }), adminThrowing(), {} as unknown as SupabaseClient]) {
      resetRateLimits();
      const r = await rateLimitPublic(admin, "h", "submit", 10, 60_000);
      assert.ok(r, "no fallback to the per-instance count");
      assert.equal(r.error.status, 503);
      assert.equal(r.error.headers.get("Retry-After"), "60");
    }
  } finally {
    console.error = quiet;
  }
});
