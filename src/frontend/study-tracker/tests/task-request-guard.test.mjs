import test from "node:test";
import assert from "node:assert/strict";
import { createRequestGuard } from "../app/routes/tasks/requestGuard.ts";

test("only the latest request is current", () => {
  const guard = createRequestGuard();
  const first = guard.start();
  const second = guard.start();
  assert.equal(first(), false);
  assert.equal(second(), true);
});

test("requests are ignored after the page is disposed", () => {
  const guard = createRequestGuard();
  const pending = guard.start();
  guard.dispose();
  assert.equal(pending(), false);
});
