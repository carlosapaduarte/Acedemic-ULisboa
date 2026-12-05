import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const sourcePath = fileURLToPath(new URL("../app/routes/settings/route.tsx", import.meta.url));
const source = ts.transpileModule(readFileSync(sourcePath, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
}).outputText;

async function setup({ failRefresh = false, failLevel = false, failTutorial = false } = {}) {
  const calls = [];
  const notifications = [];
  const user = {
    username: "student",
    displayName: "Student",
    institutional_email: "student@example.edu",
    avatarFilename: "avatar0.png",
    currentChallengeLevel: 1,
    batches: [{ startDate: 1, level: 1 }],
  };
  let fetchCount = 0;
  const service = {
    fetchUserInfoFromApi: async () => {
      fetchCount += 1;
      if (failRefresh && fetchCount > 1) throw new Error("refresh failed");
      return user;
    },
    updateDisplayName: async (name) => { calls.push(["name", name]); },
    selectAvatar: async (avatar) => { calls.push(["avatar", avatar]); },
    resetTutorial: async () => {
      calls.push(["resetTutorial"]);
      if (failTutorial) throw new Error("reset failed");
    },
    updateChallengeLevel: async (level, confirmed) => {
      calls.push(["level", level, confirmed]);
      if (failLevel) throw new Error("level change failed");
    },
  };
  const state = [];
  let cursor = 0;
  let mounted = false;
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = value; }];
    },
    useEffect(effect) {
      if (!mounted) effect();
    },
  };
  const jsx = (type, props) => ({ type, props: props || {} });
  const modules = {
    react: hooks,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: Symbol("Fragment") },
    "~/service/service": { service },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    "./settingsPage.module.css": new Proxy({}, {
      get: (_, key) => key === "__esModule" ? false : key,
    }),
    classnames: (...values) => values.filter(Boolean).join(" "),
    "react-icons/ri": {},
    "~/components/error/GlobalErrorContainer": {
      useAppFeedback: () => ({ notify: (message) => notifications.push(message) }),
    },
    "~/components/auth/Authn": {
      useAuthn: () => ({
        resetChallengeTutorialProgress: () => calls.push(["resetContext"]),
      }),
    },
  };
  const exports = {};
  runInNewContext(source, {
    exports,
    require: (name) => {
      if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
      return modules[name];
    },
  });
  const render = () => {
    cursor = 0;
    const tree = exports.default();
    mounted = true;
    return tree;
  };
  render();
  await new Promise(setImmediate);
  return { render, calls, notifications };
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

function button(tree, label) {
  return find(tree, (node) => node.type === "button" && node.props.children === label);
}

function save(tree) {
  return find(tree, (node) => node.type === "button" && node.props.className === "saveButton");
}

test("profile displays the institutional email instead of the username", async () => {
  const { render } = await setup();
  const tree = render();
  assert.ok(find(tree, (node) => node.props.children === "settings:email_label"));
  assert.ok(find(tree, (node) => node.props.children === "student@example.edu"));
  assert.equal(find(tree, (node) => node.props.children === "settings:id_label"), undefined);
});

test("avatar card appears immediately after the profile card", async () => {
  const { render } = await setup();
  const wrapper = find(render(), (node) => node.props.className === "sectionsWrapper");
  assert.deepEqual(
    Array.from(wrapper.props.children, (section) => section.props.children[0].props.children),
    ["settings:profile_title", "settings:avatar_title", "settings:challenge_level_title", "settings:system_title"],
  );
});

test("repeating the tutorial updates progress without navigation", async () => {
  const { render, calls, notifications } = await setup();
  const repeat = find(render(), (node) => node.props.className === "tutorialButton");
  await repeat.props.onClick();
  assert.deepEqual(calls, [["resetTutorial"], ["resetContext"]]);
  assert.equal(notifications.at(-1).message, "settings:repeat_tutorial_success");
  assert.equal(find(render(), (node) => node.props.className === "tutorialButton").props.disabled, false);
});

test("failed tutorial reset reports an error without resetting local progress", async () => {
  const { render, calls, notifications } = await setup({ failTutorial: true });
  await find(render(), (node) => node.props.className === "tutorialButton").props.onClick();
  assert.deepEqual(calls, [["resetTutorial"]]);
  assert.equal(notifications.at(-1).message, "settings:repeat_tutorial_error");
  assert.equal(find(render(), (node) => node.props.className === "tutorialButton").props.disabled, false);
});

test("a changed level requires confirmation before any changes are saved", async () => {
  const { render, calls, notifications } = await setup();
  button(render(), "settings:level_intermediate").props.onClick();
  const tree = render();
  assert.ok(find(tree, (node) => node.props.id === "level-confirmation"));
  assert.equal(button(tree, "settings:start_new_program"), undefined);
  await save(tree).props.onClick();
  assert.equal(calls.length, 0);
  assert.equal(notifications.at(-1).message, "settings:level_confirmation_required");
});

test("the general save starts a confirmed program and does not restart it again", async () => {
  const { render, calls } = await setup({ failRefresh: true });
  button(render(), "settings:level_intermediate").props.onClick();
  find(render(), (node) => node.props.id === "level-confirmation").props.onChange({
    target: { checked: true },
  });
  await save(render()).props.onClick();
  assert.deepEqual(calls, [["name", "Student"], ["level", 2, true]]);
  assert.equal(find(render(), (node) => node.props.id === "level-confirmation"), undefined);
  await save(render()).props.onClick();
  assert.equal(calls.filter(([kind]) => kind === "level").length, 1);
});

test("changing the selection clears confirmation; unchanged levels save normally", async () => {
  const { render, calls, notifications } = await setup();
  button(render(), "settings:level_intermediate").props.onClick();
  find(render(), (node) => node.props.id === "level-confirmation").props.onChange({
    target: { checked: true },
  });
  button(render(), "settings:level_advanced").props.onClick();
  await save(render()).props.onClick();
  assert.equal(calls.length, 0);
  assert.equal(notifications.at(-1).message, "settings:level_confirmation_required");
  button(render(), "settings:level_beginner").props.onClick();
  await save(render()).props.onClick();
  assert.deepEqual(calls, [["name", "Student"]]);
});

test("a failed level change keeps the selection and reports an error", async () => {
  const { render, calls, notifications } = await setup({ failLevel: true });
  button(render(), "settings:level_intermediate").props.onClick();
  find(render(), (node) => node.props.id === "level-confirmation").props.onChange({
    target: { checked: true },
  });
  await save(render()).props.onClick();
  assert.deepEqual(calls, [["name", "Student"], ["level", 2, true]]);
  assert.equal(find(render(), (node) => node.props.id === "level-confirmation").props.checked, true);
  assert.equal(notifications.at(-1).type, "error");
});
