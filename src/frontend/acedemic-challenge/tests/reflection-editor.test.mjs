import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const source = ts.transpileModule(readFileSync(new URL("../app/components/ReflectionEditor/ReflectionEditor.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

function setup({ challenge, fail = false, confirm = true }) {
  const slots = [];
  let cursor = 0;
  const calls = [];
  const notifications = [];
  const jsx = (type, props) => ({ type, props: props || {} });
  const modal = () => {};
  const modules = {
    react: { useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => { slots[index] = value; }];
    } },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    "~/service/service": { service: { updateChallengeReflection: async (...args) => {
      calls.push(args);
      if (fail) throw new Error("failed");
    } } },
    "~/components/error/GlobalErrorContainer": { useAppFeedback: () => ({
      notify: (message) => notifications.push(message),
      confirmAction: async () => confirm,
    }) },
    "~/routes/_index/Home/components/ReflectionModal/ReflectionModal": { ReflectionModal: modal },
    "./reflectionEditor.module.css": new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key }),
  };
  const exports = {};
  runInNewContext(source, { exports, require: (name) => {
    if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
    return modules[name];
  } });
  let saved = 0;
  return {
    calls, notifications, saved: () => saved,
    render() {
      cursor = 0;
      return exports.ReflectionEditor({ challenge, batchId: 10, dayId: 2, onSaved: () => { saved++; } });
    },
    modal,
  };
}

function find(tree, predicate) {
  if (!tree || typeof tree !== "object") return undefined;
  if (predicate(tree)) return tree;
  const children = tree.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const result = find(child, predicate);
    if (result) return result;
  }
}

const completed = { id: 3, completionDate: new Date(), reflection_prompt: "Question", user_answer: null };
const flush = () => new Promise(setImmediate);

test("reflection is offered only for completed challenges with a prompt", () => {
  assert.equal(setup({ challenge: { ...completed, reflection_prompt: null } }).render(), null);
  assert.equal(setup({ challenge: { ...completed, completionDate: null } }).render(), null);
  const app = setup({ challenge: completed });
  assert.equal(find(app.render(), (node) => node.type === "button").props.children, "dashboard:reflection_add");
});

test("saving a reflection uses the exact challenge identifiers and refreshes", async () => {
  const app = setup({ challenge: completed });
  find(app.render(), (node) => node.type === "button").props.onClick();
  find(app.render(), (node) => node.type === app.modal).props.onSubmit("My answer");
  await flush();
  assert.deepEqual(app.calls, [[10, 2, 3, "My answer"]]);
  assert.equal(app.saved(), 1);
  assert.equal(find(app.render(), (node) => node.type === app.modal), undefined);
  assert.equal(app.notifications.at(-1).type, "success");
});

test("edit is prefilled through the challenge and delete requires confirmation", async () => {
  const challenge = { ...completed, user_answer: "Original" };
  const app = setup({ challenge });
  find(app.render(), (node) => node.type === "button").props.onClick();
  const dialog = find(app.render(), (node) => node.type === app.modal);
  assert.equal(dialog.props.challenge.user_answer, "Original");
  dialog.props.onDelete();
  await flush();
  assert.deepEqual(app.calls, [[10, 2, 3, null]]);
  const cancelled = setup({ challenge, confirm: false });
  find(cancelled.render(), (node) => node.type === "button").props.onClick();
  find(cancelled.render(), (node) => node.type === cancelled.modal).props.onDelete();
  await flush();
  assert.equal(cancelled.calls.length, 0);
});

test("a failed save leaves the editor open and reports an error", async () => {
  const app = setup({ challenge: completed, fail: true });
  find(app.render(), (node) => node.type === "button").props.onClick();
  find(app.render(), (node) => node.type === app.modal).props.onSubmit("Draft");
  await flush();
  assert.ok(find(app.render(), (node) => node.type === app.modal));
  assert.equal(app.saved(), 0);
  assert.equal(app.notifications.at(-1).type, "error");
});
