import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { AcademicPeriod } from "~/service/service";
import styles from "./curricularUnitsPage.module.css";

export function AcademicPeriodFields({ value, onChange, years, disabled = false }: {
  value: AcademicPeriod;
  onChange: (period: AcademicPeriod) => void;
  years: string[];
  disabled?: boolean;
}) {
  const { t } = useTranslation("curricular_units");
  const id = useId();
  return (
    <div className={styles.periodFields}>
      <label>
        {t("academic_year")}
        <input
          className={styles.input}
          value={value.academic_year ?? ""}
          onChange={event => onChange({ ...value, academic_year: event.target.value })}
          list={`${id}-years`}
          aria-describedby={`${id}-hint`}
          placeholder={t("academic_year_placeholder")}
          required
          disabled={disabled}
        />
        <datalist id={`${id}-years`}>
          {years.map(year => <option key={year} value={year} />)}
        </datalist>
      </label>
      <label>
        {t("semester")}
        <select
          className={styles.input}
          value={value.semester ?? ""}
          onChange={event => onChange({ ...value, semester: event.target.value ? Number(event.target.value) : null })}
          required
          disabled={disabled}
        >
          <option value="">{t("select_semester")}</option>
          <option value="1">1</option>
          <option value="2">2</option>
        </select>
      </label>
      <small id={`${id}-hint`} className={styles.periodHint}>{t("academic_year_hint")}</small>
    </div>
  );
}
