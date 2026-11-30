import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const source = ts.transpileModule(readFileSync(fileURLToPath(
  new URL("../app/components/Tutorial/ChallengeTutorial.tsx", import.meta.url),
), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

function setup() {
  const slots = [];
  const timers = new Map();
  let nextTimer = 0;
  let cursor = 0;
  let dirty = false;
  let pendingEffects = [];
  const location = { pathname: "/challenge/calendar" };
  const t = (key) => key;
  const same = (a, b) => a && a.length === b.length && a.every((value, i) => value === b[i]);
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: initial };
      return [slots[index].value, (value) => {
        if (slots[index].value !== value) {
          slots[index].value = value;
          dirty = true;
        }
      }];
    },
    useMemo(factory, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) {
        slots[index] = { value: factory(), deps };
      }
      return slots[index].value;
    },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) {
        pendingEffects.push(() => {
          slots[index]?.cleanup?.();
          slots[index] = { deps, cleanup: effect() };
        });
      }
    },
  };
  const jsx = (type, props) => ({ type, props: props || {} });
  const modules = {
    react: hooks,
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-joyride": { default: "Joyride", __esModule: true, STATUS: { FINISHED: "finished", SKIPPED: "skipped" } },
    "@remix-run/react": { useLocation: () => location },
    "~/service/service": { service: { markTutorialAsSeen: async () => {} } },
    "react-i18next": { useTranslation: () => ({ t }) },
    "~/components/error/GlobalErrorContainer": { useAppFeedback: () => ({ notify: () => {} }) },
  };
  const exports = {};
  runInNewContext(source, {
    exports,
    require: (name) => {
      if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
      return modules[name];
    },
    setTimeout: (callback) => {
      const id = ++nextTimer;
      timers.set(id, callback);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  const render = (user) => {
    let result;
    let count = 0;
    do {
      if (++count > 10) throw new Error("Too many renders");
      dirty = false;
      cursor = 0;
      pendingEffects = [];
      result = exports.ChallengeTutorial({ user, refreshUser: () => {} });
      pendingEffects.forEach((effect) => effect());
    } while (dirty);
    return result;
  };
  return {
    render,
    location,
    runTimers() {
      const callbacks = [...timers.values()];
      timers.clear();
      callbacks.forEach((callback) => callback());
    },
    timerCount: () => timers.size,
  };
}

test("replay opens the same tutorial after returning to its page", async () => {
  const app = setup();
  const unseen = { tutorial_progress: [] };
  app.render(unseen);
  app.runTimers();
  assert.equal(app.render(unseen).props.run, true);
  await app.render(unseen).props.callback({ status: "finished" });
  const seen = { tutorial_progress: ["challenge_calendar"] };
  assert.equal(app.render(seen).props.run, false);
  app.location.pathname = "/challenge/settings";
  app.render(seen);
  app.render(unseen);
  assert.equal(app.timerCount(), 0);
  app.location.pathname = "/challenge/calendar";
  app.render(unseen);
  app.runTimers();
  assert.equal(app.render(unseen).props.run, true);
});

test("leaving a tutorial page cancels its pending start", () => {
  const app = setup();
  const user = { tutorial_progress: [] };
  app.render(user);
  assert.equal(app.timerCount(), 1);
  app.location.pathname = "/challenge/settings";
  app.render(user);
  assert.equal(app.timerCount(), 0);
  app.runTimers();
  assert.equal(app.render(user).props.run, false);
});
