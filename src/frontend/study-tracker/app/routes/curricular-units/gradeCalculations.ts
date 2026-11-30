import type { Grade } from "~/service/service";

export function gradePoints(grades: Grade[], previews: Record<number, number> = {}) {
  return grades.reduce((total, grade) => total + (previews[grade.id] ?? grade.value) * grade.weight / 100, 0);
}
