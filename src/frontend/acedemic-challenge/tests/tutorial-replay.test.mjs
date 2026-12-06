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

function setup({ path = "/challenge/calendar", failSave = false, level = "1" } = {}) {
  const slots = [];
  const selectors = new Set(["body"]);
  const saved = [];
  const notifications = [];
  let observer;
  let cursor = 0;
  let dirty = false;
  let pendingEffects = [];
  const location = { pathname: path };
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
    useRef(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { current: initial };
      return slots[index];
    },
    useMemo(factory, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) slots[index] = { value: factory(), deps };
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
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react-joyride": {
      default: "Joyride", __esModule: true,
      STATUS: { FINISHED: "finished", SKIPPED: "skipped" },
      ACTIONS: { PREV: "prev", CLOSE: "close" },
      EVENTS: { STEP_BEFORE: "step:before", TOOLTIP: "tooltip", STEP_AFTER: "step:after", TARGET_NOT_FOUND: "target:not-found" },
    },
    "@remix-run/react": { useLocation: () => location },
    "~/service/service": { service: { markTutorialAsSeen: async (key) => {
      if (failSave) throw new Error("failed");
      saved.push(key);
    } } },
    "react-i18next": { useTranslation: () => ({ t }) },
    "~/components/error/GlobalErrorContainer": { useAppFeedback: () => ({ notify: (item) => notifications.push(item) }) },
    "~/components/LanguageButton/LanguageButton": { LanguageButton: "LanguageButton" },
    "./tutorialKeys": { CHALLENGE_TUTORIAL_KEYS: [] },
    "./challengeTutorial.module.css": { resumeButton: "resumeButton" },
  };
  const document = {
    body: {},
    querySelector(selector) {
      return selectors.has(selector) ? { getAttribute: () => level } : null;
    },
  };
  const exports = {};
  runInNewContext(source, {
    exports, document,
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe() {}
      disconnect() { observer = undefined; }
    },
    require: (name) => {
      if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
      return modules[name];
    },
  });
  const render = (user = { tutorial_progress: [] }, ready = true, resetVersion = 0) => {
    let result;
    let count = 0;
    do {
      if (++count > 10) throw new Error("Too many renders");
      dirty = false;
      cursor = 0;
      pendingEffects = [];
      result = exports.ChallengeTutorial({ user, ready, resetVersion, refreshUser: () => {} });
      pendingEffects.forEach((effect) => effect());
    } while (dirty);
    const children = [result.props.children].flat();
    resumeButton = children.find((child) => child?.type === "button");
    return children.find((child) => child?.type === "Joyride");
  };
  const add = (...items) => items.forEach((item) => selectors.add(item));
  const marker = (name) => `[data-tutorial-page="${name}"]`;
  let resumeButton;
  return {
    render, location, saved, notifications, add, marker,
    resumeButton: () => resumeButton,
    remove: (item) => selectors.delete(item),
    mutate: () => observer?.(),
  };
}

const calendarTargets = [
  ".tutorial-target-calendar-navigation",
  ".tutorial-target-calendar-grid",
  ".tutorial-target-day-info",
];
const settingsTargets = [
  ".tutorial-target-profile", ".tutorial-target-avatar", ".tutorial-target-settings-level",
  ".tutorial-target-settings-save", ".tutorial-target-settings-system",
];

test("waits for all page targets and cancels when navigating away", () => {
  const app = setup();
  app.add(app.marker("calendar"), calendarTargets[0]);
  assert.equal(app.render().props.run, false);
  app.add(...calendarTargets.slice(1));
  app.mutate();
  assert.equal(app.render().props.run, true);
  app.location.pathname = "/challenge/settings";
  assert.equal(app.render().props.run, false);
});

test("replay resets only after leaving settings and returning to a page", async () => {
  const app = setup();
  app.add(app.marker("calendar"), ...calendarTargets);
  let view = app.render();
  assert.equal(view.props.run, true);
  view.props.callback({ type: "tooltip", index: 0 });
  view.props.callback({ status: "finished", index: 2 });
  await new Promise(setImmediate);
  assert.deepEqual(app.saved, ["challenge_calendar"]);
  const seen = { tutorial_progress: ["challenge_calendar"] };
  assert.equal(app.render(seen).props.run, false);
  app.location.pathname = "/challenge/settings";
  app.add(app.marker("settings"), ...settingsTargets);
  app.render(seen);
  assert.equal(app.render({ tutorial_progress: [] }, true, 1).props.run, false);
  app.location.pathname = "/challenge/calendar";
  assert.equal(app.render({ tutorial_progress: [] }, true, 1).props.run, true);
});

test("skipping one page records only that page; failed saves remain unseen", async () => {
  const app = setup({ failSave: true });
  app.add(app.marker("calendar"), ...calendarTargets);
  const view = app.render();
  view.props.callback({ type: "tooltip", index: 0 });
  view.props.callback({ status: "skipped", index: 0 });
  await new Promise(setImmediate);
  assert.deepEqual(app.saved, []);
  assert.equal(app.notifications[0].message, "settings:tutorial_save_error");
  assert.equal(app.render().props.run, false);
});

test("missing targets cannot mark an unpresented tutorial complete", async () => {
  const app = setup();
  app.add(app.marker("calendar"), ...calendarTargets);
  let view = app.render();
  for (let index = 0; index < 3; index++) {
    view.props.callback({ type: "target:not-found", index, action: "next" });
    view = app.render();
  }
  await new Promise(setImmediate);
  assert.deepEqual(app.saved, []);
});

test("existing calendar progress is preserved and empty badges work", () => {
  const app = setup();
  app.add(app.marker("calendar"), ...calendarTargets);
  assert.equal(app.render({ tutorial_progress: ["challenge_calendar"] }).props.run, false);
  app.location.pathname = "/challenge/badges";
  app.add(app.marker("badges"), ".tutorial-target-badges-header");
  const view = app.render({ tutorial_progress: ["challenge_calendar"] });
  assert.equal(view.props.run, true);
  assert.equal(view.props.steps.length, 1);
});

test("all tutorial translations have matching keys", () => {
  const pt = JSON.parse(readFileSync(new URL("../public/locales/pt/tutorial.json", import.meta.url)));
  const en = JSON.parse(readFileSync(new URL("../public/locales/en/tutorial.json", import.meta.url)));
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  for (const value of [...Object.values(pt), ...Object.values(en)]) assert.ok(value.trim());
  for (const match of source.matchAll(/text:\s*["']([^"']+)["']/g)) {
    const key = match[1];
    if (key !== "challenges_details") assert.ok(pt[key], `Missing translation: ${key}`);
  }
  assert.ok(pt.challenges_details_basic && pt.challenges_details_advanced);
});

test("tutorial buttons use the Challenge accent and readable text", () => {
  const { styles } = setup().render().props;
  assert.equal(styles.options.primaryColor, "#491351");
  assert.equal(styles.buttonNext.backgroundColor, "var(--color-3)");
  assert.equal(styles.buttonNext.color, "var(--text-color-2)");
  for (const button of ["buttonBack", "buttonSkip", "buttonClose"]) {
    assert.equal(styles[button].color, "var(--color-3)");
  }
});

// Steps with a language selector wrap their text together with the language buttons.
const stepText = (step) => typeof step.content === "string" ? step.content : step.content.props.children[0];

test("selection tutorial transitions to the home tutorial without navigation", async () => {
  const app = setup({ path: "/challenge/" });
  app.add(app.marker("level-selection"), ".tutorial-target-level-options", ".tutorial-target-level-confirm");
  let view = app.render();
  assert.equal(stepText(view.props.steps[0]), "tutorial:level_options");
  view.props.callback({ type: "tooltip", index: 0 });
  view.props.callback({ status: "skipped", index: 0 });
  await new Promise(setImmediate);
  assert.deepEqual(app.saved, ["challenge_level_selection"]);
  app.remove(app.marker("level-selection"));
  app.add(app.marker("home"), ".tutorial-target-progress", ".tutorial-target-home-challenge", ".tutorial-target-home-notes",
    ".tutorial-target-navigation", ".tutorial-target-preferences");
  app.mutate();
  view = app.render();
  assert.equal(view.props.run, true);
  assert.equal(stepText(view.props.steps[0]), "tutorial:home_welcome");
});

test("selection disappears safely while its tutorial is running", () => {
  const app = setup({ path: "/challenge/" });
  app.add(app.marker("level-selection"), ".tutorial-target-level-options", ".tutorial-target-level-confirm");
  assert.equal(app.render().props.run, true);
  app.remove(app.marker("level-selection"));
  app.add(app.marker("home"), ".tutorial-target-progress", ".tutorial-target-home-challenge", ".tutorial-target-home-notes",
    ".tutorial-target-navigation", ".tutorial-target-preferences");
  app.mutate();
  assert.equal(stepText(app.render().props.steps[0]), "tutorial:home_welcome");
  assert.deepEqual(app.saved, []);
});

test("challenge tutorial reflects both basic and advanced layouts", () => {
  for (const [level, expected] of [["1", "tutorial:challenges_details_basic"], ["2", "tutorial:challenges_details_basic"], ["3", "tutorial:challenges_details_advanced"]]) {
    const app = setup({ path: "/challenge/challenges", level });
    app.add(app.marker("challenges"), ".tutorial-target-challenges-list");
    const view = app.render();
    assert.equal(view.props.steps[1].content, expected);
  }
});

test("closing a step pauses the tour on that step until the resume button is pressed", () => {
  const app = setup();
  app.add(app.marker("calendar"), ...calendarTargets);
  let view = app.render();
  view.props.callback({ type: "tooltip", index: 0 });
  view.props.callback({ type: "step:after", action: "close", index: 1 });
  view = app.render();
  assert.equal(view.props.run, false);
  assert.equal(view.props.stepIndex, 1);
  assert.deepEqual(app.saved, []);
  const button = app.resumeButton();
  assert.ok(button);
  button.props.onClick();
  view = app.render();
  assert.equal(view.props.run, true);
  assert.equal(view.props.stepIndex, 1);
  assert.equal(app.resumeButton(), undefined);
});
