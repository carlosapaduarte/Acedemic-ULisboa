import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import React from "react";
import ts from "typescript";
import * as periods from "../app/routes/curricular-units/academicPeriods.ts";

const require = createRequire(import.meta.url);
const source = ts.transpileModule(readFileSync(new URL("../app/routes/curricular-units/AcademicPeriodFields.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const descendants = node => React.isValidElement(node)
  ? [node, ...React.Children.toArray(node.props.children).flatMap(descendants)] : [];

function harness(initial) {
  const slots = [];
  let index = 0;
  let value = initial;
  const react = {
    useId: () => "id",
    useState(start) {
      const current = index++;
      if (!(current in slots)) slots[current] = start;
      return [slots[current], next => { slots[current] = typeof next === "function" ? next(slots[current]) : next; }];
    },
  };
  const module = { exports: {} };
  new Function("require", "exports", "module", source)(name => {
    if (name === "react") return react;
    if (name === "react-i18next") return { useTranslation: () => ({ t: key => key }) };
    if (name === "./academicPeriods") return periods;
    if (name.endsWith(".module.css")) return { default: {} };
    return require(name);
  }, module.exports, module);
  const render = () => {
    index = 0;
    return module.exports.AcademicPeriodFields({ value, years: ["2027/2028", "2026/2027", "2025/2026"], onChange: next => { value = next; } });
  };
  return { render, value: () => value };
}

const find = (tree, predicate) => descendants(tree).find(predicate);

test("the academic year combobox lists options and accepts typed years", () => {
  const h = harness({ semester: 1, academic_year: "2026/2027" });
  let tree = h.render();
  const input = () => find(tree, element => element.props.role === "combobox");
  assert.equal(find(tree, element => element.props.role === "listbox"), undefined);
  find(tree, element => element.type === "button").props.onClick();
  tree = h.render();
  const options = descendants(tree).filter(element => element.props.role === "option");
  assert.deepEqual(options.map(option => option.props.children), ["2027/2028", "2026/2027", "2025/2026"]);
  assert.equal(options[1].props["aria-selected"], true);
  options[0].props.onClick();
  assert.deepEqual(h.value(), { semester: 1, academic_year: "2027/2028" });
  tree = h.render();
  assert.equal(find(tree, element => element.props.role === "listbox"), undefined);

  input().props.onChange({ target: { value: "203" } });
  tree = h.render();
  assert.equal(h.value().academic_year, "203");
  input().props.onChange({ target: { value: "2030" } });
  assert.equal(h.value().academic_year, "2030/2031");
  tree = h.render();
  assert.equal(input().props["aria-invalid"], false);
});

test("keyboard navigation selects an academic year and invalid years are flagged", () => {
  const h = harness({ semester: 2, academic_year: "2026/2028" });
  let tree = h.render();
  const input = () => find(tree, element => element.props.role === "combobox");
  assert.equal(input().props["aria-invalid"], true);
  input().props.onKeyDown({ key: "ArrowDown", preventDefault() {} });
  tree = h.render();
  input().props.onKeyDown({ key: "ArrowDown", preventDefault() {} });
  tree = h.render();
  input().props.onKeyDown({ key: "Enter", preventDefault() {} });
  assert.deepEqual(h.value(), { semester: 2, academic_year: "2026/2027" });
});
