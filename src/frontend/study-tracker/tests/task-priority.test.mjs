import test from "node:test";
import assert from "node:assert/strict";
import { priorityCategory, togglePriority } from "../app/routes/tasks/priority.ts";

test("priority is explicitly selected, changed and cleared", () => {
  assert.equal(togglePriority(null, "low"), "low");
  assert.equal(togglePriority("low", "high"), "high");
  assert.equal(togglePriority("high", "high"), null);
});

test("unassigned tasks are distinct from low priority in statistics", () => {
  assert.equal(priorityCategory(null), "none");
  assert.equal(priorityCategory("low"), "low");
  assert.equal(priorityCategory("medium"), "med");
  assert.equal(priorityCategory("high"), "high");
});
