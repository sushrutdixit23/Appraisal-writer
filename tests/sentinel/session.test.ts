// Sentinel's sign-in: where a signed-out visitor is sent, and that the page to come back to can only be a Sentinel page.

import test from "node:test";
import assert from "node:assert/strict";
import { safeNext, signInHref } from "../../app/sentinel/lib/session";

test("session: the page to come back to is kept, Sentinel paths only", () => {
  assert.equal(safeNext("/sentinel/statements?workspace=abc"), "/sentinel/statements?workspace=abc");
  assert.equal(safeNext("/sentinel"), "/sentinel");
  for (const bad of [null, undefined, "", "/dashboard", "https://evil.example/sentinel", "//evil.example/sentinel", "/sentinel/sign-in?next=/x", "/sentinel/auth", "/sentinel@evil.example", "/sentinelx"]) {
    assert.equal(safeNext(bad as string), "/sentinel/projects", String(bad));
  }
});

test("session: the sign-in address carries the page, and leaves it off for the default", () => {
  assert.equal(signInHref("/sentinel/projects"), "/sentinel/sign-in");
  assert.equal(signInHref("/sentinel/kpi?workspace=1"), "/sentinel/sign-in?next=%2Fsentinel%2Fkpi%3Fworkspace%3D1");
  assert.equal(signInHref("https://evil.example/"), "/sentinel/sign-in");
});
