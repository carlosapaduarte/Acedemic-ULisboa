import type { AcademicPeriod, CurricularUnit, DefinedAcademicPeriod } from "~/service/service";

export function isValidAcademicYear(value: string | null | undefined): value is string {
  if (!value || !/^20[0-9]{2}\/20[0-9]{2}$/.test(value)) return false;
  const [first, second] = value.split("/").map(Number);
  return second === first + 1;
}

export function isDefinedAcademicPeriod(period: AcademicPeriod): period is DefinedAcademicPeriod {
  if (period.semester !== 1 && period.semester !== 2) return false;
  return isValidAcademicYear(period.academic_year);
}

// Academic years start in September (Sept 2026 – Jul 2027 is 2026/2027); August still belongs to the year ending.
export function currentAcademicYear(now = new Date()) {
  const first = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  return `${first}/${first + 1}`;
}

export function withDefaultAcademicYear(period: AcademicPeriod, now = new Date()): AcademicPeriod {
  return period.academic_year ? period : { ...period, academic_year: currentAcademicYear(now) };
}

// Keeps typed input in the 20XX/20YY shape and completes the second year once the first is typed.
export function formatAcademicYearInput(raw: string, previous = "") {
  const digits = raw.replace(/[^0-9]/g, "").slice(0, 8);
  const typing = raw.length > previous.length;
  if (digits.length === 4) {
    const first = Number(digits);
    if (typing && digits.startsWith("20") && first < 2099) return `${digits}/${first + 1}`;
    return typing || raw.endsWith("/") ? `${digits}/` : digits;
  }
  return digits.length > 4 ? `${digits.slice(0, 4)}/${digits.slice(4)}` : digits;
}

export function filterCurricularUnits(units: CurricularUnit[], period: AcademicPeriod) {
  if (!isDefinedAcademicPeriod(period)) return [];
  return units.filter(unit => unit.semester === period.semester && unit.academic_year === period.academic_year);
}

export function academicYearOptions(units: CurricularUnit[], period: AcademicPeriod, now = new Date()) {
  const firstYear = Number(currentAcademicYear(now).slice(0, 4));
  const years = new Set(Array.from({ length: 7 }, (_, index) => {
    const year = firstYear - 5 + index;
    return `${year}/${year + 1}`;
  }));
  for (const unit of units) {
    if (isValidAcademicYear(unit.academic_year)) years.add(unit.academic_year);
  }
  if (isValidAcademicYear(period.academic_year)) years.add(period.academic_year);
  return [...years].sort().reverse();
}
