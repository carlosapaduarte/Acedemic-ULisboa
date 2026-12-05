import { useId, useState } from "react";
import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { FaChevronDown } from "react-icons/fa6";
import type { AcademicPeriod } from "~/service/service";
import { formatAcademicYearInput, isValidAcademicYear } from "./academicPeriods";
import styles from "./curricularUnitsPage.module.css";

export function AcademicPeriodFields({ value, onChange, years, disabled = false }: {
  value: AcademicPeriod;
  onChange: (period: AcademicPeriod) => void;
  years: string[];
  disabled?: boolean;
}) {
  const { t } = useTranslation("curricular_units");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const year = value.academic_year ?? "";
  const invalid = year.length >= 9 && !isValidAcademicYear(year);

  function selectYear(option: string) {
    onChange({ ...value, academic_year: option });
    setOpen(false);
    setActive(-1);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(current => (current + step + years.length) % years.length);
    } else if (event.key === "Enter" && open && active >= 0 && years[active]) {
      event.preventDefault();
      selectYear(years[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className={styles.periodFields}>
      <label htmlFor={`${id}-year`}>
        {t("academic_year")}
        <span className={styles.yearCombobox}>
          <input
            id={`${id}-year`}
            className={styles.input}
            value={year}
            onChange={event => {
              onChange({ ...value, academic_year: formatAcademicYearInput(event.target.value, year) });
              setOpen(false);
            }}
            onKeyDown={handleKeyDown}
            onClick={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-years`}
            aria-autocomplete="none"
            aria-activedescendant={open && active >= 0 ? `${id}-year-${active}` : undefined}
            aria-invalid={invalid}
            aria-describedby={`${id}-hint`}
            inputMode="numeric"
            maxLength={9}
            placeholder={t("academic_year_placeholder")}
            required
            disabled={disabled}
          />
          <button
            type="button"
            className={styles.yearToggle}
            aria-label={t("academic_year_options")}
            onMouseDown={event => event.preventDefault()}
            onClick={() => {
              setActive(years.indexOf(year));
              setOpen(current => !current);
            }}
            disabled={disabled}
            tabIndex={-1}
          >
            <FaChevronDown aria-hidden="true" />
          </button>
          {open && !disabled && (
            <ul id={`${id}-years`} role="listbox" className={styles.yearOptions}>
              {years.map((option, index) => (
                <li
                  key={option}
                  id={`${id}-year-${index}`}
                  role="option"
                  aria-selected={option === year}
                  className={`${styles.yearOption} ${index === active ? styles.yearOptionActive : ""}`}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => selectYear(option)}
                >
                  {option}
                </li>
              ))}
            </ul>
          )}
        </span>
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
