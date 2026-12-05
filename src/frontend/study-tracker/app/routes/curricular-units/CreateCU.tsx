import { useState } from "react";
import { DefinedAcademicPeriod, service } from "~/service/service";
import { useTranslation } from "react-i18next";
import styles from "./curricularUnitsPage.module.css";

function useCreateCurricularUnit(onCuCreated: () => void, period: DefinedAcademicPeriod) {
  const [name, setName] = useState<string | undefined>(undefined);
  const [error, setError] = useState(false);

  function createCurricularUnit(name: string) {
    service
      .createCurricularUnit(name, 6, 9.5, period)
      .then(() => {
        onCuCreated();
      })
      .catch(() => setError(true));
  }

  return { name, setName, createCurricularUnit, error };
}

export function CreateCurricularUnit({
  onCuCreated,
  period,
}: {
  onCuCreated: () => void;
  period: DefinedAcademicPeriod;
}) {
  const { t } = useTranslation("curricular_units");
  const { name, setName, createCurricularUnit, error } =
    useCreateCurricularUnit(onCuCreated, period);
  return (
    <div className={styles.cardContainer}>
      <h1 className={styles.cardTitle}>Criar Unidade Curricular</h1>
      <div className={styles.formGroup}>
        <label htmlFor="cuName" className={styles.label}>
          Nome
        </label>
        <input
          id="cuName"
          className={styles.input}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      {error && <p className={styles.gradeError} role="alert">{t("uc_save_error")}</p>}
      {name ? (
        <button
          className={styles.button}
          onClick={() => createCurricularUnit(name)}
        >
          Confirmar
        </button>
      ) : (
        <></>
      )}
    </div>
  );
}
