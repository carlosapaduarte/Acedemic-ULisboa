import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { Trans } from "react-i18next";
import { FaLock } from "react-icons/fa6";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

function luminance(hex) {
  const channels = hex.match(/\w\w/g).map(value => {
    const channel = parseInt(value, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

test("excessive weight shows a readable alert and prevents submission", () => {
  const css = read("../app/routes/curricular-units/curricularUnitsPage.module.css");
  const rule = css.match(/\.gradeError\s*\{([^}]+)\}/)[1];
  const foreground = rule.match(/(?:^|;)\s*color:\s*#([0-9a-f]{6})/i)[1];
  const background = rule.match(/background-color:\s*#([0-9a-f]{6})/i)[1];
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  assert.ok((values[0] + 0.05) / (values[1] + 0.05) >= 4.5);

  const translations = JSON.parse(read("../public/locales/pt/curricular_units.json"));
  const slots = [];
  let index = 0;
  const react = {
    ...React,
    useState(initial) {
      const current = index++;
      if (!(current in slots)) slots[current] = initial;
      return [slots[current], value => { slots[current] = value; }];
    },
  };
  const source = ts.transpileModule(read("../app/routes/curricular-units/CreateGrade.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  const load = name => {
    if (name === "react") return react;
    if (name === "react-i18next") return {
      useTranslation: () => ({
        t: (key, options) => {
          const value = translations[key.split(":")[1]] ?? options;
          return typeof options === "object" ? value.replace("{{max}}", options.max) : value;
        },
      }),
    };
    if (name === "~/service/service") return { service: {} };
    if (name.endsWith(".module.css")) return { default: { addGradeSection: "addGradeSection", gradeError: "gradeError" } };
    return require(name);
  };
  new Function("require", "exports", "module", source)(load, module.exports, module);

  const render = () => {
    index = 0;
    return module.exports.CreateGrade({ curricularUnit: 1, onGradeCreated() {}, totalWeight: 90 });
  };
  const descendants = node => React.isValidElement(node)
    ? [node, ...React.Children.toArray(node.props.children).flatMap(descendants)]
    : [];
  let tree = render();
  descendants(tree).find(element => element.type === "input" && element.props.type === "number")
    .props.onChange({ target: { value: "20" } });
  tree = render();
  const alert = descendants(tree).find(element => element.props.role === "alert");
  assert.match(renderToStaticMarkup(alert), /Peso excessivo\. Máximo restante: 10%/);
  assert.match(renderToStaticMarkup(alert), /<svg/);
  assert.equal(alert.props.className, "gradeError");
  assert.equal(descendants(tree).find(element => element.type === "button").props.disabled, true);

  descendants(tree).find(element => element.type === "input" && element.props.type === "number")
    .props.onChange({ target: { value: "10" } });
  tree = render();
  assert.equal(descendants(tree).some(element => element.props.role === "alert"), false);
  assert.equal(descendants(tree).find(element => element.type === "button").props.disabled, false);
});

for (const language of ["pt", "en"]) {
  test(`${language} tutorial renders a lock icon in its translated instruction`, async () => {
    const tutorial = JSON.parse(read(`../public/locales/${language}/tutorial.json`));
    const i18n = i18next.createInstance();
    await i18n.init({ lng: language, resources: { [language]: { tutorial } } });
    const markup = renderToStaticMarkup(React.createElement(Trans, {
      i18n,
      i18nKey: "tutorial:uc_lock_closed",
      components: { lockIcon: React.createElement(FaLock, { "aria-hidden": true }), b: React.createElement("strong") },
    }));
    assert.match(markup, /<svg/);
    assert.doesNotMatch(markup, /lockIcon|[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
    for (const file of ["tutorial", "appbar", "study"]) {
      const text = read(`../public/locales/${language}/${file}.json`);
      assert.doesNotMatch(text, /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
    }
  });
}
