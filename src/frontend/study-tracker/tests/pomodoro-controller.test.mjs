import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import * as focus from "../app/routes/pomodoro/focusClock.ts";

// Exercise the real hook with deterministic React/browser boundaries, no server.
const source = stripTypeScriptTypes(readFileSync(new URL("../app/routes/pomodoro/usePomodoro.ts", import.meta.url), "utf8"))
  .replace(/^import \{([^}]+)\} from "([^"]+)";/gm, 'const {$1} = require("$2");')
  .replace("export function usePomodoro", "function usePomodoro");

function harness(storage = new Map()) {
  let now = 1000000;
  let index = 0;
  const slots = [];
  const effects = [];
  const intervals = new Map();
  const records = [];
  const errors = [];
  const ended = [];
  let ids = [1];
  let fail = false;
  let storageFailure = false;
  const useRef = initial => {
    const position = index++;
    slots[position] ??= { current: initial };
    return slots[position];
  };
  const useState = initial => {
    const position = index++;
    if (!(position in slots)) slots[position] = initial;
    return [slots[position], value => { slots[position] = value; }];
  };
  const useEffect = callback => {
    const position = index++;
    if (!(position in slots)) { slots[position] = true; effects.push(callback); }
  };
  storage.set("tracker_jwt", `head.${Buffer.from(JSON.stringify({ sub: "user" })).toString("base64")}.sig`);
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => {
      if (storageFailure) throw new Error("Storage unavailable");
      storage.set(key, value);
    },
    removeItem: key => storage.delete(key),
  };
  const window = {
    Event: class {},
    dispatchEvent() {},
    addEventListener() {},
    removeEventListener() {},
    setInterval: (callback, delay) => { intervals.set(delay, callback); return delay; },
    clearInterval: delay => intervals.delete(delay),
    setTimeout: () => 1,
    clearTimeout() {},
  };
  const modules = {
    react: { useEffect, useRef, useState },
    "react-i18next": { useTranslation: () => ({ t: key => key.endsWith("motivational_messages") ? ["message"] : key }) },
    "~/service/service": { service: { recordFocusSession: async record => {
      if (fail) throw new Error("offline");
      records.push(JSON.parse(JSON.stringify(record)));
    } } },
    "~/components/error/GlobalErrorContainer": { useSetGlobalError: () => error => errors.push(error.message) },
    "./focusClock": focus,
  };
  const hook = runInNewContext(`${source}\nusePomodoro;`, {
    require: name => modules[name], localStorage, window,
    Date: class extends Date { static now() { return now; } },
    Audio: class { play() { return Promise.resolve(); } pause() {} },
    crypto: { randomUUID: () => `id-${Math.random()}` }, atob: value => Buffer.from(value, "base64").toString(),
    Error,
  });
  const render = () => {
    index = 0;
    const result = hook(minutes => ended.push(minutes), () => {}, () => ids, true);
    while (effects.length) effects.shift()();
    return result;
  };
  render();
  return {
    render, storage, records, errors, ended,
    advance: seconds => { now += seconds * 1000; },
    tick: () => intervals.get(250)(),
    flush: async () => { await new Promise(resolve => setImmediate(resolve)); },
    fail: value => { fail = value; },
    storageFailure: value => { storageFailure = value; },
    ids: value => { ids = value; },
  };
}

test("controller records partial focus excluding pause and no rest on stop", async () => {
  const h = harness();
  h.render().onTimeSelected(50, 5, 1);
  assert.ok(h.render().timerStopDate);
  h.advance(600);
  h.render().onPauseChange(true);
  assert.equal(h.render().paused, true);
  h.advance(600);
  h.render().onPauseChange(false);
  h.advance(900);
  h.render().onStopClick();
  await h.flush();
  assert.equal(h.records.length, 1);
  assert.equal(h.records[0].intervals.reduce((sum, [a, b]) => sum + b - a, 0), 1500);
  assert.equal(h.render().timerStopDate, undefined);
});

test("global expiry records once and rest never contributes focus", async () => {
  const h = harness();
  h.render().onTimeSelected(1, 5, 1);
  h.advance(70);
  h.tick();
  h.tick();
  await h.flush();
  assert.equal(h.records.length, 1);
  assert.equal(h.records[0].completed, true);
  assert.equal(h.render().isStudyPhase, false);
  h.render().onStopClick();
  await h.flush();
  assert.equal(h.records.length, 1);
});

test("paused clock restores without counting reload time", async () => {
  const h = harness();
  h.render().onTimeSelected(50, 5, 1);
  h.advance(600);
  h.render().onPauseChange(true);
  const restored = harness(h.storage);
  assert.equal(restored.render().paused, true);
  restored.advance(1000);
  restored.render().onStopClick();
  await restored.flush();
  assert.equal(restored.records[0].intervals.reduce((sum, [a, b]) => sum + b - a, 0), 600);
});

test("offline focus remains queued and is retried with same UUID", async () => {
  const h = harness();
  h.render().onTimeSelected(50, 5, 1);
  h.fail(true);
  h.advance(60);
  h.render().onStopClick();
  await h.flush();
  const queued = JSON.parse(h.storage.get("tracker_focus:user:pending"));
  assert.equal(queued.length, 1);
  assert.ok(h.errors.includes("study:focus_save_error"));
  const restored = harness(h.storage);
  await restored.flush();
  assert.equal(restored.records[0].id, queued[0].id);
  assert.equal(JSON.parse(h.storage.get("tracker_focus:user:pending")).length, 0);
});

test("malformed stored state does not enable another timer", () => {
  const h = harness(new Map([["tracker_focus:user", '{"end":123}']]));
  assert.equal(h.render().ready, false);
  assert.ok(h.errors.includes("study:focus_restore_error"));
});

test("later cycles retain task attribution after leaving the timer page", async () => {
  const h = harness();
  h.render().onTimeSelected(1, 1, 2);
  h.advance(60); h.tick(); await h.flush();
  h.ids([]);
  h.advance(60); h.tick();
  h.advance(60); h.tick(); await h.flush();
  assert.equal(h.records.length, 2);
  assert.deepEqual(h.records[1].task_ids, [1]);
});

test("storage failure is explicit and does not discard the active clock", () => {
  const h = harness();
  h.render().onTimeSelected(50, 5, 1);
  h.advance(60);
  h.storageFailure(true);
  assert.throws(() => h.render().onStopClick(), /Storage unavailable/);
  assert.ok(h.errors.includes("study:focus_storage_error"));
  assert.ok(h.render().timerStopDate);
  assert.equal(h.records.length, 0);
});
