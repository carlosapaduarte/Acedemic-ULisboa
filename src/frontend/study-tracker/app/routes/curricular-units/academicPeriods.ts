import type { AcademicPeriod, CurricularUnit, DefinedAcademicPeriod } from "~/service/service";

export function isDefinedAcademicPeriod(period: AcademicPeriod): period is DefinedAcademicPeriod {
  if (period.semester !== 1 && period.semester !== 2) return false;
  if (!period.academic_year || !/^[0-9]{4}\/[0-9]{4}$/.test(period.academic_year)) return false;
  const [first, second] = period.academic_year.split("/").map(Number);
  return first > 0 && second === first + 1;
}

export function filterCurricularUnits(units: CurricularUnit[], period: AcademicPeriod) {
  if (!isDefinedAcademicPeriod(period)) return [];
  return units.filter(unit => unit.semester === period.semester && unit.academic_year === period.academic_year);
}

export function academicYearOptions(units: CurricularUnit[], period: AcademicPeriod, now = new Date()) {
  const firstYear = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  const years = new Set(Array.from({ length: 7 }, (_, index) => {
    const year = firstYear - 5 + index;
    return `${year}/${year + 1}`;
  }));
  for (const unit of units) {
    if (unit.academic_year) years.add(unit.academic_year);
  }
  if (period.academic_year) years.add(period.academic_year);
  return [...years].sort().reverse();
}
