import type { CurricularUnit, Grade } from "~/service/service";

export type GradePreviews = Record<number, number | null>;

export function gradeValue(grade: Grade, previews: GradePreviews = {}) {
  return Object.prototype.hasOwnProperty.call(previews, grade.id) ? previews[grade.id] : grade.value;
}

export function gradePoints(grades: Grade[], previews: GradePreviews = {}) {
  return grades.reduce((total, grade) => total + (gradeValue(grade, previews) ?? 0) * grade.weight / 100, 0);
}

export function calculateGradeState(grades: Grade[], previews: GradePreviews = {}) {
  const weight = grades.reduce((total, grade) => total + grade.weight, 0);
  const complete = Math.abs(weight - 100) < 1e-7;
  const definitive = grades.filter(grade => grade.is_locked);
  const flexible = grades.filter(grade => !grade.is_locked);
  const fixedPoints = gradePoints(definitive, previews);
  const flexibleWeight = flexible.reduce((sum, grade) => sum + grade.weight, 0);
  return {
    weight,
    complete,
    fixedPoints,
    flexibleWeight,
    maxPoints: fixedPoints + 20 * flexibleWeight / 100,
    points: gradePoints(grades, previews),
    filled: grades.every(grade => gradeValue(grade, previews) !== null),
    provisional: flexible.length > 0,
    flexible,
  };
}

export function roundGradeUp(value: number) {
  return Math.ceil(value * 10 - 1e-9) / 10;
}

export function neededGrade(target: number, fixedPoints: number, weight: number) {
  return (target - fixedPoints) / (weight / 100);
}

export function gradeScenarios(fixedPoints: number, weight: number, finalGrades = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) {
  return finalGrades
    .map(finalGrade => ({ finalGrade, needed: neededGrade(finalGrade, fixedPoints, weight) }))
    .filter(scenario => scenario.needed >= 0 && scenario.needed <= 20);
}

export function calculateAverage(units: CurricularUnit[], previews: Record<string, GradePreviews> = {}) {
  let weighted = 0;
  let ects = 0;
  let provisional = false;
  for (const unit of units) {
    const state = calculateGradeState(unit.grades, previews[unit.id]);
    if (!state.complete || !state.filled) continue;
    const unitEcts = unit.ects ?? 6;
    weighted += state.points * unitEcts;
    ects += unitEcts;
    provisional ||= state.provisional;
  }
  return { average: ects > 0 ? weighted / ects : null, provisional };
}
