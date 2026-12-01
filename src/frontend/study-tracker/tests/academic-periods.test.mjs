import test from "node:test";
import assert from "node:assert/strict";
import { academicYearOptions, filterCurricularUnits, isDefinedAcademicPeriod } from "../app/routes/curricular-units/academicPeriods.ts";
import { calculateAverage } from "../app/routes/curricular-units/gradeCalculations.ts";

test("academic periods require a semester and consecutive positive four-digit years", () => {
  for (const period of [
    { semester: null, academic_year: null },
    { semester: 0, academic_year: "2026/2027" },
    { semester: 3, academic_year: "2026/2027" },
    { semester: 1, academic_year: "2026/2028" },
    { semester: 2, academic_year: "0000/0001" },
    { semester: 2, academic_year: "2026-2027" },
    { semester: 2, academic_year: "9999/10000" },
    { semester: null, academic_year: "2026/2027" },
    { semester: 1, academic_year: null },
  ]) assert.equal(isDefinedAcademicPeriod(period), false, JSON.stringify(period));
  assert.equal(isDefinedAcademicPeriod({ semester: 1, academic_year: "2026/2027" }), true);
  assert.equal(isDefinedAcademicPeriod({ semester: 2, academic_year: "2026/2027" }), true);
});

const units = [
  { id: 1, name: "Math", semester: 1, academic_year: "2026/2027", ects: 6, grades: [{ id: 7, value: 8, weight: 100, is_locked: true }] },
  { id: 2, name: "Math", semester: 2, academic_year: "2026/2027", ects: 9, grades: [{ id: 7, value: 18, weight: 100, is_locked: true }] },
  { id: 3, name: "Math", semester: 1, academic_year: "2027/2028", ects: 6, grades: [] },
  { id: 4, name: "Legacy", semester: null, academic_year: null, ects: 6, grades: [] },
];

test("the list and averages use only the selected year and semester", () => {
  const first = filterCurricularUnits(units, { semester: 1, academic_year: "2026/2027" });
  const second = filterCurricularUnits(units, { semester: 2, academic_year: "2026/2027" });
  assert.deepEqual(first.map(unit => unit.id), [1]);
  assert.deepEqual(second.map(unit => unit.id), [2]);
  assert.deepEqual(calculateAverage(first), { average: 8, provisional: false });
  assert.deepEqual(calculateAverage(second), { average: 18, provisional: false });
  assert.deepEqual(filterCurricularUnits(units, { semester: 2, academic_year: "2027/2028" }), []);
  assert.deepEqual(filterCurricularUnits(units, { semester: null, academic_year: null }), []);
});

test("same-name units and overlapping grade IDs do not share simulated values", () => {
  const previews = { 1: { 7: 0 }, 2: { 7: 20 } };
  assert.equal(calculateAverage([units[0]], previews).average, 0);
  assert.equal(calculateAverage([units[1]], previews).average, 20);
});

test("year suggestions retain older data and do not limit manually entered years", () => {
  const years = academicYearOptions([
    ...units, { academic_year: "2010/2011" },
  ], { semester: 1, academic_year: "2035/2036" }, new Date(2026, 11, 1));
  assert.ok(years.includes("2010/2011"));
  assert.ok(years.includes("2035/2036"));
  assert.ok(years.includes("2026/2027"));
  assert.equal(isDefinedAcademicPeriod({ semester: 1, academic_year: "1998/1999" }), true);
});
