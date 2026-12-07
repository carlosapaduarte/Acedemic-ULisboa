import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import React from "react";
import ts from "typescript";
import * as periods from "../app/routes/curricular-units/academicPeriods.ts";
import * as calculations from "../app/routes/curricular-units/gradeCalculations.ts";

const require = createRequire(import.meta.url);
const source = ts.transpileModule(readFileSync(new URL("../app/routes/curricular-units/route.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const translations = JSON.parse(readFileSync(new URL("../public/locales/en/curricular_units.json", import.meta.url), "utf8"));
const descendants = node => React.isValidElement(node)
  ? [node, ...React.Children.toArray(node.props.children).flatMap(descendants)] : [];
const tick = () => new Promise(resolve => setImmediate(resolve));
function AcademicPeriodFields() {}

function harness(units, savedPeriod = { semester: null, academic_year: null }, overrides = {}) {
  const slots = [];
  const effects = [];
  const saves = [];
  const writes = [];
  let index = 0;
  let failSave = false;
  const globalErrors = [];
  const react = {
    useState(initial) {
      const current = index++;
      if (!(current in slots)) slots[current] = initial;
      return [slots[current], next => {
        slots[current] = typeof next === "function" ? next(slots[current]) : next;
      }];
    },
    useRef(initial) {
      const current = index++;
      return slots[current] ??= { current: initial };
    },
    useMemo: callback => callback(),
    useCallback: callback => callback,
    useEffect(callback, dependencies) {
      const current = index++;
      const old = slots[current];
      if (!old || dependencies.some((value, i) => value !== old.dependencies[i])) {
        old?.cleanup?.();
        const slot = slots[current] = { dependencies };
        effects.push(() => { slot.cleanup = callback(); });
      }
    },
  };
  const service = {
    getCurricularUnits: async () => units,
    getAcademicPeriod: async () => savedPeriod,
    updateAcademicPeriod: async period => {
      if (failSave) throw new Error("offline");
      saves.push(period);
    },
    updateCurricularUnit: async (...args) => { writes.push(args); },
    ...overrides,
  };
  const module = { exports: {} };
  const load = name => {
    if (name === "react") return react;
    if (name === "react-i18next") return { useTranslation: () => ({ t: (key, options) => {
      let text = translations[key.split(":").at(-1)] ?? key;
      for (const [name, value] of Object.entries(options ?? {})) text = text.replaceAll(`{{${name}}}`, String(value));
      return text;
    } }) };
    if (name === "~/service/service") return { service };
    if (name === "~/components/error/GlobalErrorContainer") return {
      useSetGlobalError: () => error => globalErrors.push(error), useAppFeedback: () => ({}),
    };
    if (name === "~/components/auth/RequireAuthn") return { RequireAuthn() {} };
    if (name === "~/service/error") return { BackendError: class BackendError extends Error {} };
    if (name === "./AcademicPeriodFields") return { AcademicPeriodFields };
    if (name === "./academicPeriods") return periods;
    if (name === "./gradeCalculations") return calculations;
    if (name === "./CreateGrade") return { CreateGrade() {} };
    if (name === "./useGradeEditor") return {};
    if (name.endsWith(".module.css")) return { default: { periodForm: "periodForm", statValue: "statValue", targetInput: "targetInput" } };
    return require(name);
  };
  new Function("require", "exports", "module", source)(load, module.exports, module);
  let root = module.exports.default;
  const render = () => {
    index = 0;
    const tree = root();
    while (effects.length) effects.shift()();
    return tree;
  };
  return {
    render, saves, writes, globalErrors,
    renderElement: element => {
      for (const slot of slots) slot?.cleanup?.();
      slots.length = 0;
      root = () => element.type(element.props);
      return render();
    },
    failSave: value => { failSave = value; },
    fields: tree => descendants(tree).find(element => element.type === AcademicPeriodFields),
    form: tree => descendants(tree).find(element => element.type === "form" && element.props.className === "periodForm"),
    cards: tree => descendants(tree).filter(element => element.type.name === "CurricularUnitCard").map(element => element.props.cu.id),
    stats: tree => descendants(tree).filter(element => element.props.className === "statValue").map(element => element.props.children),
  };
}

test("the selector is available before the first UC and new units inherit the saved selection", async () => {
  const h = harness([]);
  h.render(); await tick();
  let tree = h.render();
  assert.ok(h.fields(tree));
  assert.equal(h.fields(tree).props.disabled, false);
  h.fields(tree).props.onChange({ semester: 1, academic_year: "2026/2028" });
  tree = h.render();
  await h.form(tree).props.onSubmit({ preventDefault() {} });
  assert.equal(h.saves.length, 0);
  assert.ok(descendants(h.render()).some(element => element.props.role === "alert"));
  h.fields(h.render()).props.onChange({ semester: 2, academic_year: "2026/2027" });
  await h.form(h.render()).props.onSubmit({ preventDefault() {} });
  tree = h.render();
  const create = descendants(tree).find(element => element.type.name === "CreateCurricularUnitForm");
  assert.deepEqual(create.props.period, { semester: 2, academic_year: "2026/2027" });
  assert.deepEqual(h.saves, [{ semester: 2, academic_year: "2026/2027" }]);
});

test("changing period filters cards and statistics; a failed save keeps the previous view", async () => {
  const units = [
    { id: 1, name: "Math", semester: 1, academic_year: "2026/2027", ects: 6, grades: [{ id: 1, weight: 100, value: 8, is_locked: true }] },
    { id: 2, name: "Math", semester: 2, academic_year: "2026/2027", ects: 9, grades: [{ id: 1, weight: 100, value: 18, is_locked: true }] },
  ];
  const h = harness(units, { semester: 1, academic_year: "2026/2027" });
  h.render(); await tick();
  let tree = h.render();
  assert.deepEqual(h.cards(tree), [1]);
  assert.deepEqual(h.stats(tree), ["8.0", 6]);
  // With a saved period only the summary shows; the form opens on demand.
  assert.equal(descendants(tree).some(element => element.props.id === "uc-period-form"), false);
  descendants(tree).find(element => element.props["aria-controls"] === "uc-period-form").props.onClick();
  tree = h.render();
  h.fields(tree).props.onChange({ semester: 2, academic_year: "2026/2027" });
  h.failSave(true);
  await h.form(h.render()).props.onSubmit({ preventDefault() {} });
  tree = h.render();
  assert.deepEqual(h.cards(tree), [1]);
  assert.deepEqual(h.stats(tree), ["8.0", 6]);
  assert.equal(h.globalErrors.length, 0);
  assert.ok(descendants(tree).some(element => element.props.role === "alert"));
  h.failSave(false);
  await h.form(tree).props.onSubmit({ preventDefault() {} });
  assert.deepEqual(h.cards(h.render()), [2]);
  assert.equal(descendants(h.render()).some(element => element.props.id === "uc-period-form"), false);
  assert.deepEqual(h.stats(h.render()), ["18.0", 9]);
});

test("legacy unassigned units remain available for explicit association", async () => {
  const legacy = { id: 1, name: "Legacy", semester: null, academic_year: null, grades: [] };
  const h = harness([legacy]);
  h.render(); await tick();
  const tree = h.render();
  assert.deepEqual(h.cards(tree), []);
  const assignment = descendants(tree).find(element => element.type.name === "AssignCurricularUnitPeriod");
  assert.equal(assignment.props.cu, legacy);
});

test("leaving the target input saves immediately before consulting another period", async () => {
  const unit = { id: 1, name: "Math", ects: 6, semester: 1, academic_year: "2026/2027", grades: [] };
  const h = harness([unit], { semester: 1, academic_year: "2026/2027" });
  h.render(); await tick();
  const card = descendants(h.render()).find(element => element.type.name === "CurricularUnitCard");
  let tree = h.renderElement(React.cloneElement(card, { onRefresh() {} }));
  let input = descendants(tree).find(element => element.props.className === "targetInput");
  input.props.onChange({ target: { value: "17" } });
  tree = h.render();
  input = descendants(tree).find(element => element.props.className === "targetInput");
  input.props.onBlur();
  await tick();
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.writes[0], [1, "Math", 6, 9.5, 17, unit]);
});

test("a late retry response cannot replace newer refreshed UC data", async () => {
  const unit = { id: 1, name: "Math", semester: 1, academic_year: "2026/2027", grades: [] };
  let finishLoad;
  let finishRefresh;
  let requests = 0;
  const h = harness([], { semester: 1, academic_year: "2026/2027" }, {
    getCurricularUnits: () => {
      requests++;
      if (requests === 1) return Promise.resolve([unit]);
      return new Promise(resolve => {
        if (requests === 2) finishLoad = resolve;
        else finishRefresh = resolve;
      });
    },
  });
  h.render(); await tick();
  let tree = h.render();
  const card = descendants(tree).find(element => element.type.name === "CurricularUnitCard");
  card.props.onRefresh();
  finishLoad(Promise.reject(new Error("offline")));
  await tick();
  tree = h.render();
  const retry = descendants(tree).find(element => element.type === "button" && element.props.children === translations.retry);
  retry.props.onClick();
  h.render();
  const initialRetry = finishRefresh;
  card.props.onRefresh();
  finishRefresh([unit, { ...unit, id: 2, name: "Other" }]);
  await tick();
  initialRetry([unit]);
  await tick();
  assert.deepEqual(h.cards(h.render()), [1, 2]);
});

test("an invalid historical preference shows an error without hiding legacy assignment", async () => {
  const legacy = { id: 1, name: "Legacy", semester: null, academic_year: null, grades: [] };
  const h = harness([legacy], { semester: 1, academic_year: "2026/2028" });
  h.render(); await tick();
  const tree = h.render();
  assert.deepEqual(h.cards(tree), []);
  assert.ok(descendants(tree).some(element => element.props.role === "alert"));
  assert.ok(descendants(tree).some(element => element.type.name === "AssignCurricularUnitPeriod"));
});

test("the academic year is prefilled with the current one when no period is saved", async () => {
  const h = harness([{ id: 1, name: "Legacy", semester: null, academic_year: null, grades: [] }]);
  h.render(); await tick();
  const tree = h.render();
  assert.equal(h.fields(tree).props.value.academic_year, periods.currentAcademicYear());
  const assignment = descendants(tree).find(element => element.type.name === "AssignCurricularUnitPeriod");
  const assignTree = h.renderElement(assignment);
  assert.equal(h.fields(assignTree).props.value.academic_year, periods.currentAcademicYear());
});

test("scenarios show only the grade needed for the target until expanded", async () => {
  const unit = {
    id: 1, name: "Math", ects: 6, min_grade: 9.5, target_grade: 14, semester: 1, academic_year: "2026/2027",
    grades: [
      { id: 1, name: "Test", weight: 50, value: 12, is_locked: true },
      { id: 2, name: "Exam", weight: 50, value: null, is_locked: false },
    ],
  };
  const h = harness([unit], { semester: 1, academic_year: "2026/2027" });
  h.render(); await tick();
  const card = descendants(h.render()).find(element => element.type.name === "CurricularUnitCard");
  let tree = h.renderElement(React.cloneElement(card, { onRefresh() {} }));
  const text = tree => descendants(tree).flatMap(element => React.Children.toArray(element.props.children))
    .filter(child => typeof child === "string").join(" ");
  assert.match(text(tree), /If you score 16\.0 in Exam, you will reach your target of 14\./);
  assert.doesNotMatch(text(tree), /you finish with/);
  const toggle = descendants(tree).find(element => element.type === "button" && element.props["aria-expanded"] === false);
  assert.ok(toggle);
  toggle.props.onClick();
  tree = h.render();
  assert.match(text(tree), /If you score 8\.0 you finish with 10/);
  assert.match(text(tree), /If you score 20\.0 you finish with 16/);
  assert.ok(descendants(tree).some(element => element.type === "button" && element.props["aria-expanded"] === true));
});
