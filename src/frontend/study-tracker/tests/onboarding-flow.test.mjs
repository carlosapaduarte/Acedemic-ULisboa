import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const apps = [
  { name: "tracker", root: new URL("../", import.meta.url) },
  { name: "challenge", root: new URL("../../acedemic-challenge/", import.meta.url) },
];

const jsxRuntime = {
  jsx: (type, props) => ({ type, props: props || {} }),
  jsxs: (type, props) => ({ type, props: props || {} }),
  Fragment: Symbol("Fragment"),
};

function descendants(node) {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (!node || typeof node !== "object" || !("type" in node)) return [];
  return [node, ...descendants(node.props.children)];
}

function createHooks() {
  const slots = [];
  let cursor = 0;
  let effects = [];
  let dirty = false;
  const sameDependencies = (a, b) =>
    a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));

  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = typeof initial === "function" ? initial() : initial;
      }
      return [slots[index], (value) => {
        const next = typeof value === "function" ? value(slots[index]) : value;
        if (!Object.is(slots[index], next)) {
          slots[index] = next;
          dirty = true;
        }
      }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useEffect(effect, dependencies) {
      const index = cursor++;
      if (!sameDependencies(slots[index]?.dependencies, dependencies)) {
        slots[index] = { dependencies };
        effects.push(effect);
      }
    },
  };

  function render(component) {
    let result;
    let renders = 0;
    do {
      if (++renders > 20) throw new Error("Too many renders");
      cursor = 0;
      effects = [];
      dirty = false;
      result = component();
      effects.forEach((effect) => effect());
    } while (dirty);
    return result;
  }

  return { react, render };
}

function load(app, path, modules, globals = {}) {
  const source = ts.transpileModule(readFileSync(new URL(path, app.root), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  runInNewContext(source, {
    exports,
    ...globals,
    require(name) {
      if (name === "react/jsx-runtime") return jsxRuntime;
      if (name.endsWith(".module.css")) return {};
      if (name in modules) return modules[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports;
}

function createLogin(app, { loggedIn, setup, visitAction = "welcome" }) {
  const hooks = createHooks();
  const navigation = [];
  const redirects = [];
  const calls = { authenticated: 0, visited: 0 };
  const location = { href: "", replace: (url) => redirects.push(url) };
  const navigate = (url) => navigation.push(url);
  const params = new URLSearchParams(setup ? "setup=true" : "");
  const pages = {
    avatar: function AvatarSelectionPage() {},
    level: function SelectLevelPage() {},
    quiz: function QuizPage() {},
    button: function Button() {},
  };
  const modules = {
    react: hooks.react,
    "@remix-run/react": { useNavigate: () => navigate, useSearchParams: () => [params] },
    "~/routes/log-in/AvatarSelectionPage/AvatarSelectionPage": { default: pages.avatar, __esModule: true },
    "~/routes/log-in/SelectLevelPage/SelectLevelPage": { default: pages.level, __esModule: true },
    "~/routes/log-in/QuizPage/QuizPage": { default: pages.quiz, __esModule: true },
    "~/components/AppBar/AppBarProvider": { useAppBar() {} },
    "~/components/auth/Authn": { useIsLoggedIn: () => loggedIn },
    "~/service/service": { service: { fetchUserInfo: async () => ({ id: 42 }) } },
    "~/components/auth/returningVisit": {
      markAuthenticationSucceeded: () => calls.authenticated++,
      markVisitAuthenticated: () => calls.visited++,
      returningVisitAction: () => visitAction,
    },
    "react-aria-components": { Button: pages.button },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    "react-icons/fa6": { FaTrophy() {} },
    classnames: (...values) => values.filter(Boolean).join(" "),
  };
  const { default: LoginPage } = load(app, "app/routes/log-in/route.tsx", modules, {
    window: { location },
    localStorage: { getItem: () => null },
    console,
  });
  const entry = descendants(LoginPage()).find((element) => element.type.name === "CurrentView");
  assert.ok(entry);
  return {
    render: () => hooks.render(() => entry.type(entry.props)),
    setLoggedIn: (value) => { loggedIn = value; },
    pages,
    navigation,
    redirects,
    location,
    calls,
  };
}

function createAvatar(app, onComplete) {
  const hooks = createHooks();
  const saves = [];
  const errors = [];
  const notifications = [];
  const failure = new Error("Avatar could not be saved");
  let fail = false;
  let completed = 0;
  const modules = {
    react: hooks.react,
    "~/components/error/GlobalErrorContainer": {
      useSetGlobalError: () => (error) => errors.push(error),
      useAppFeedback: () => ({ notify: (message) => notifications.push(message) }),
    },
    "~/service/service": { service: { selectAvatar: async (avatar) => {
      saves.push(avatar);
      if (fail) throw failure;
    } } },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    classnames: (...values) => values.filter(Boolean).join(" "),
  };
  const { default: AvatarSelectionPage } = load(
    app, "app/routes/log-in/AvatarSelectionPage/AvatarSelectionPage.tsx", modules,
  );
  const render = () => hooks.render(() => AvatarSelectionPage({
    onComplete: () => { completed++; onComplete(); },
  }));
  return {
    render,
    saves,
    errors,
    notifications,
    failure,
    setFailure: (value) => { fail = value; },
    get completed() { return completed; },
  };
}

function createCallback(app, isNew) {
  const hooks = createHooks();
  const storage = new Map();
  const timers = [];
  const location = { href: "" };
  const params = new URLSearchParams({ token: "test-token", username: "test-user", new: String(isNew) });
  const modules = {
    react: hooks.react,
    "@remix-run/react": { useSearchParams: () => [params] },
    "~/components/AppBar/AppBarProvider": { useAppBar() {} },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    "react-icons/fa6": { FaLock() {} },
  };
  const { default: SSOCallback } = load(app, "app/routes/sso-callback.tsx", modules, {
    window: { location },
    document: { cookie: "" },
    localStorage: { setItem: (key, value) => storage.set(key, value) },
    sessionStorage: { setItem() {} },
    setTimeout: (callback) => timers.push(callback),
    console: { log() {} },
  });
  hooks.render(() => SSOCallback());
  assert.equal(timers.length, 1);
  timers[0]();
  return { location, storage };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const clickConfirm = (tree) => {
  const button = descendants(tree).find((element) => element.type === "button");
  assert.ok(button);
  button.props.onClick({ preventDefault() {} });
};

for (const app of apps) {
  test(`${app.name}: SSO marks only new users for setup`, () => {
    const newUser = createCallback(app, true);
    assert.equal(newUser.location.href, `/${app.name}/log-in?setup=true`);
    assert.equal(newUser.storage.get(`${app.name}_token`), "test-token");
    const existing = createCallback(app, false);
    assert.equal(existing.location.href, `/${app.name}/log-in`);
  });

  test(`${app.name}: a new user selects and saves an avatar before continuing setup`, async () => {
    const login = createLogin(app, { loggedIn: undefined, setup: true });
    assert.equal(login.render(), null);
    assert.equal(login.calls.authenticated, 0);

    login.setLoggedIn(true);
    const avatarView = login.render();
    assert.equal(avatarView.type, login.pages.avatar);
    assert.equal(login.calls.authenticated, 1);
    assert.equal(login.calls.visited, 0);

    const avatar = createAvatar(app, avatarView.props.onComplete);
    let tree = avatar.render();
    clickConfirm(tree);
    assert.equal(avatar.notifications[0].message, "login:avatar_selection_required");
    assert.equal(avatar.saves.length, 0);
    assert.equal(login.render().type, login.pages.avatar);

    const list = descendants(tree).find((element) => element.type.name === "AvatarList");
    assert.ok(list);
    const firstAvatar = descendants(list.type(list.props)).find((element) =>
      typeof element.props.onClick === "function" &&
      descendants(element).some((child) => child.type === "img"),
    );
    assert.ok(firstAvatar);
    firstAvatar.props.onClick();
    tree = avatar.render();
    avatar.setFailure(true);
    clickConfirm(tree);
    await tick();
    assert.equal(avatar.errors[0], avatar.failure);
    assert.equal(avatar.completed, 0);
    assert.equal(login.render().type, login.pages.avatar);

    avatar.setFailure(false);
    clickConfirm(avatar.render());
    await tick();
    assert.deepEqual(avatar.saves, ["./avatars/avatar0.png", "./avatars/avatar0.png"]);
    assert.equal(avatar.completed, 1);
    const next = login.render();
    if (app.name === "tracker") {
      assert.equal(next.type, login.pages.avatar);
      assert.deepEqual(login.navigation, ["/"]);
    } else {
      assert.equal(next.type, login.pages.level);
      assert.equal(login.navigation.length, 0);
      next.props.onLevelSelected();
      assert.deepEqual(login.navigation, ["/"]);
    }
  });

  test(`${app.name}: existing users still go straight to the dashboard`, () => {
    const login = createLogin(app, { loggedIn: true, setup: false });
    assert.equal(login.render(), null);
    assert.deepEqual(login.navigation, ["/"]);
    assert.equal(login.calls.visited, 1);
    assert.equal(login.calls.authenticated, 0);
  });

  test(`${app.name}: automatic and manual authentication keep their existing behavior`, () => {
    const automatic = createLogin(app, { loggedIn: false, setup: false, visitAction: "sso" });
    automatic.render();
    automatic.render();
    assert.deepEqual(automatic.redirects, [`/api/auth/ulisboa/login?target=${app.name}`]);

    const manual = createLogin(app, { loggedIn: false, setup: false, visitAction: "manual" });
    const button = descendants(manual.render()).find((element) => element.type === manual.pages.button);
    assert.ok(button);
    button.props.onPress();
    assert.equal(manual.location.href, `/api/auth/ulisboa/login?target=${app.name}`);
  });
}

test("challenge: finishing the quiz after the avatar completes setup", () => {
  const login = createLogin(apps[1], { loggedIn: true, setup: true });
  login.render().props.onComplete();
  const level = login.render();
  assert.equal(level.type, login.pages.level);
  level.props.onStartQuizClick();
  const quiz = login.render();
  assert.equal(quiz.type, login.pages.quiz);
  quiz.props.onLevelSelected();
  assert.deepEqual(login.navigation, ["/"]);
});
