import test from "node:test";
import assert from "node:assert/strict";
import { academicYearOptions, currentAcademicYear, filterCurricularUnits, formatAcademicYearInput, isDefinedAcademicPeriod, isValidAcademicYear, withDefaultAcademicYear } from "../app/routes/curricular-units/academicPeriods.ts";
import { calculateAverage, gradeScenarios, neededGrade, roundGradeUp } from "../app/routes/curricular-units/gradeCalculations.ts";

test("academic periods require a semester and consecutive positive four-digit years", () => {
  for (const period of [
    { semester: null, academic_year: null },
    { semester: 0, academic_year: "2026/2027" },
    { semester: 3, academic_year: "2026/2027" },
    { semester: 1, academic_year: "2026/2028" },
    { semester: 2, academic_year: "0000/0001" },
    { semester: 2, academic_year: "1998/1999" },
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
    ...units, { academic_year: "2010/2011" }, { academic_year: "1998/1999" },
  ], { semester: 1, academic_year: "2035/2036" }, new Date(2026, 11, 1));
  assert.ok(years.includes("2010/2011"));
  assert.ok(years.includes("2035/2036"));
  assert.ok(years.includes("2026/2027"));
  assert.ok(!years.includes("1998/1999"));
  assert.equal(isDefinedAcademicPeriod({ semester: 1, academic_year: "2045/2046" }), true);
});

test("academic years must use the 20XX/20YY format with consecutive years", () => {
  for (const year of ["2026/2027", "2000/2001", "2098/2099"]) assert.equal(isValidAcademicYear(year), true, year);
  for (const year of ["1998/1999", "2099/2100", "2027/2026", "2026/2026", "2026/2028", "26/27", "2026/27", "", null]) {
    assert.equal(isValidAcademicYear(year), false, String(year));
  }
});

test("the current academic year starts in September", () => {
  assert.equal(currentAcademicYear(new Date(2026, 8, 1)), "2026/2027");
  assert.equal(currentAcademicYear(new Date(2027, 6, 31)), "2026/2027");
  assert.equal(currentAcademicYear(new Date(2027, 7, 15)), "2026/2027");
  assert.equal(currentAcademicYear(new Date(2027, 8, 1)), "2027/2028");
  assert.deepEqual(withDefaultAcademicYear({ semester: null, academic_year: null }, new Date(2027, 9, 1)), { semester: null, academic_year: "2027/2028" });
  assert.deepEqual(withDefaultAcademicYear({ semester: 2, academic_year: "2020/2021" }), { semester: 2, academic_year: "2020/2021" });
});

test("typed academic years are kept in the 20XX/20YY shape", () => {
  assert.equal(formatAcademicYearInput("2026", "202"), "2026/2027");
  assert.equal(formatAcademicYearInput("2026/", "2026/2"), "2026/");
  assert.equal(formatAcademicYearInput("2026", "2026/"), "2026");
  assert.equal(formatAcademicYearInput("20262027", ""), "2026/2027");
  assert.equal(formatAcademicYearInput("2026-2027x", ""), "2026/2027");
  assert.equal(formatAcademicYearInput("2026/20271", "2026/2027"), "2026/2027");
  assert.equal(formatAcademicYearInput("1999", "199"), "1999/");
});

test("target scenarios report the grade needed in the remaining component", () => {
  assert.equal(roundGradeUp(neededGrade(14, 6, 50)), 16);
  assert.equal(roundGradeUp(15.21), 15.3);
  assert.equal(roundGradeUp(15.3), 15.3);
  assert.deepEqual(gradeScenarios(6, 50).map(scenario => scenario.finalGrade), [10, 11, 12, 13, 14, 15, 16]);
});
