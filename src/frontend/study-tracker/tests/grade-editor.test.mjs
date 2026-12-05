import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { calculateAverage, calculateGradeState, gradePoints } from "../app/routes/curricular-units/gradeCalculations.ts";

const source = stripTypeScriptTypes(readFileSync(new URL("../app/routes/curricular-units/useGradeEditor.ts", import.meta.url), "utf8"))
  .replace(/^import .*;$/m, "const { useEffect, useRef, useState } = react;")
  .replace("export function useGradeEditor", "function useGradeEditor");

function harness(value = 10) {
  let index = 0;
  let persisted = value;
  const slots = [];
  const effects = [];
  const timers = new Map();
  const saves = [];
  const previews = [];
  const errors = [];
  let updated = 0;
  let timerId = 0;
  let save = async number => { saves.push(number); };
  const react = {
    useRef(initial) {
      const position = index++;
      slots[position] ??= { current: initial };
      return slots[position];
    },
    useState(initial) {
      const position = index++;
      if (!(position in slots)) slots[position] = initial;
      return [slots[position], next => { slots[position] = next; }];
    },
    useEffect(callback, dependencies) {
      const position = index++;
      const old = slots[position];
      if (!old || dependencies.some((dep, i) => dep !== old.dependencies[i])) {
        old?.cleanup?.();
        const slot = { dependencies };
        slots[position] = slot;
        effects.push(() => { slot.cleanup = callback(); });
      }
    },
  };
  const hook = runInNewContext(`${source}\nuseGradeEditor`, {
    react,
    setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id),
  });
  const render = () => {
    index = 0;
    const result = hook(persisted, number => save(number), number => previews.push(number),
      () => { updated++; }, error => errors.push(error));
    while (effects.length) effects.shift()();
    return result;
  };
  return {
    render, saves, previews, errors,
    updated: () => updated,
    persisted: number => { persisted = number; },
    save: callback => { save = callback; },
    debounce: async () => {
      for (const [id, callback] of timers) { timers.delete(id); callback(); }
      await new Promise(resolve => setImmediate(resolve));
    },
    unmount: async () => {
      for (const slot of slots) slot?.cleanup?.();
      await new Promise(resolve => setImmediate(resolve));
    },
  };
}

test("typing previews immediately and saves automatically after debounce", async () => {
  const h = harness();
  h.render().changeValue("16");
  assert.deepEqual(h.previews, [16]);
  assert.deepEqual(h.saves, []);
  h.render();
  await h.debounce();
  assert.deepEqual(h.saves, [16]);
  assert.equal(h.updated(), 1);
});
test("rapid edits save only latest value", async () => {
  const h = harness();
  h.render().changeValue("12"); h.render();
  h.render().changeValue("18"); h.render();
  await h.debounce();
  assert.deepEqual(h.saves, [18]);
});
test("changing period flushes a pending grade edit on unmount", async () => {
  const h = harness();
  h.render().changeValue("17");
  h.render();
  await h.unmount();
  assert.deepEqual(h.saves, [17]);
  await h.debounce();
  assert.deepEqual(h.saves, [17]);
});
test("writes are serialized and stale completion does not refresh current draft", async () => {
  const h = harness();
  let complete;
  h.save(number => { h.saves.push(number); return new Promise(resolve => { complete = resolve; }); });
  h.render().changeValue("12"); h.render(); await h.debounce();
  h.render().changeValue("18"); h.render(); await h.debounce();
  assert.deepEqual(h.saves, [12]);
  h.save(async number => { h.saves.push(number); });
  complete();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.saves, [12, 18]);
  assert.equal(h.updated(), 1);
});
test("incoming saved values sync unless an edit is pending", () => {
  const h = harness();
  h.render();
  h.persisted(14); h.render();
  assert.equal(h.render().localValue, "14");
  h.render().changeValue("18"); h.render();
  h.persisted(12); h.render();
  assert.equal(h.render().localValue, "18");
});
test("save failure is surfaced and keeps simulation visible", async () => {
  const h = harness();
  h.save(async () => { throw new Error("offline"); });
  h.render().changeValue("18"); h.render(); await h.debounce();
  assert.equal(h.errors.length, 1);
  assert.equal(h.updated(), 0);
  assert.equal(h.render().localValue, "18");
});
test("UC points and general average use current preview including zero", () => {
  const grades = [{ id: 1, value: 10, weight: 50 }, { id: 2, value: 12, weight: 50 }];
  assert.equal(gradePoints(grades), 11);
  assert.equal(gradePoints(grades, { 1: 18 }), 15);
  assert.equal(gradePoints(grades, { 1: 0 }), 6);
});

test("empty grades and explicit zero stay distinct", async () => {
  const h = harness(null);
  assert.equal(h.render().localValue, "");
  h.render().changeValue("0"); h.render(); await h.debounce();
  assert.deepEqual(h.saves, [0]);
  h.render().changeValue(""); h.render(); await h.debounce();
  assert.deepEqual(h.saves, [0, null]);
});

test("locking can flush a pending edit and save errors stop the lock", async () => {
  const h = harness();
  h.render().changeValue("18");
  await h.render().flush();
  assert.deepEqual(h.saves, [18]);
  h.save(async () => { throw new Error("offline"); });
  h.render().changeValue("19");
  await assert.rejects(h.render().flush(), /offline/);
  assert.equal(h.errors.length, 1);
});

test("grade state treats simulations as flexible and checks complete weights", () => {
  const grades = [
    { id: 1, value: 10, weight: 20, is_locked: true },
    { id: 2, value: null, weight: 30, is_locked: false },
    { id: 3, value: 0, weight: 50, is_locked: false },
  ];
  const result = calculateGradeState(grades);
  assert.equal(result.complete, true);
  assert.equal(result.filled, false);
  assert.equal(result.fixedPoints, 2);
  assert.equal(result.maxPoints, 18);
  assert.equal(result.provisional, true);
  assert.equal(calculateGradeState(grades, { 2: 0 }).filled, true);
  assert.equal(calculateGradeState(grades.slice(0, 1)).complete, false);
  assert.equal(calculateGradeState(grades, { 3: null }).filled, false);
});

test("average includes complete simulations and failed courses weighted by ECTS", () => {
  const units = [
    { id: 1, name: "A", ects: 6, grades: [{ id: 1, value: 16, weight: 100, is_locked: false }] },
    { id: 2, name: "B", ects: 3, grades: [{ id: 2, value: 4, weight: 100, is_locked: true }] },
    { id: 3, name: "C", ects: 9, grades: [{ id: 3, value: null, weight: 100, is_locked: false }] },
    { id: 4, name: "D", ects: 9, grades: [{ id: 4, value: 20, weight: 50, is_locked: true }] },
  ];
  assert.deepEqual(calculateAverage(units), { average: 12, provisional: true });
  assert.deepEqual(calculateAverage([units[1]]), { average: 4, provisional: false });
  assert.deepEqual(calculateAverage([units[2]]), { average: null, provisional: false });
  assert.deepEqual(calculateAverage(units, { 1: { 1: 0 } }), { average: 4 / 3, provisional: true });
});
