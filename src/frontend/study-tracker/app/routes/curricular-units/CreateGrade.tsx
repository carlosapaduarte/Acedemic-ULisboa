import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FaTriangleExclamation } from "react-icons/fa6";
import { service } from "~/service/service";
import styles from "./curricularUnitsPage.module.css";

export function useCreateGrade(
  curricularUnit: number,
  onCuCreated: () => void,
) {
  const [name, setName] = useState<string>("");
  const [weight, setWeight] = useState<number | undefined>(undefined);

  function createGrade(
    gradeName: string,
    gradeValue: number | null,
    gradeWeight: number,
  ) {
    service
      .createGrade(curricularUnit, gradeName, gradeValue, gradeWeight)
      .then(() => {
        onCuCreated();

        setName("");
        setWeight(undefined);
      })
      .catch(() => setErrorMessage("create"));
  }

  const [errorMessage, setErrorMessage] = useState<string>();
  return { name, setName, weight, setWeight, createGrade, errorMessage, setErrorMessage };
}

export function CreateGrade({
  curricularUnit,
  onGradeCreated,
  totalWeight,
}: {
  curricularUnit: number;
  onGradeCreated: () => void;
  totalWeight: number;
}) {
  const { t } = useTranslation(["curricular_units"]);

  // Usamos o hook que tem o nome agora
  const { name, setName, weight, setWeight, createGrade, errorMessage: saveError, setErrorMessage: setSaveError } =
    useCreateGrade(curricularUnit, onGradeCreated);

  const [errorMessage, setErrorMessage] = useState<string | undefined>();

  // NOTA: Removi a validação de nota (0-20) porque ao CRIAR uma componente,
  // normalmente só precisas de definir o nome e o peso. A nota podes preencher no simulador.
  // Se quiseres pedir a nota logo na criação, os inputs continuam cá em baixo.

  function handleWeightChange(newWeight: number) {
    if (totalWeight + newWeight > 100) {
      setErrorMessage(
        t("curricular_units:error_excessive_weight", {
          max: 100 - totalWeight,
        }),
      );
    } else {
      setErrorMessage(undefined);
    }
    setWeight(newWeight);
  }

  const isInvalid =
    weight === undefined || !Number.isFinite(weight) || weight <= 0 || totalWeight + weight > 100 + 1e-9;

  function handleSubmit() {
    // O nome final: Se o utilizador não escreveu nada, chamamos de "Avaliação"
    const finalName =
      name.trim() === "" ? t("curricular_units:default_evaluation_name") : name;

    if (isInvalid || weight === undefined) return;
    setSaveError(undefined);
    createGrade(finalName, null, weight);
  }

  return (
    <div className={`${styles.addGradeSection} tutorial-target-uc-create-grade`}>
      <h4 className={styles.subTitle}>
        {t("curricular_units:add_component_title", "Adicionar Avaliação")}
      </h4>
      <div className={styles.formGrid}>
        {/* INPUT DO NOME DA AVALIAÇÃO */}
        <div className={styles.formGroup}>
          <label className={styles.label}>
            {t("curricular_units:label_component", "Nome")}
          </label>
          <input
            type="text"
            className={styles.input}
            placeholder={t(
              "curricular_units:placeholder_component",
              "Ex: Projeto de Grupo",
            )}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {/* INPUT DO PESO */}
        <div className={styles.formGroup}>
          <label className={styles.label}>
            {t("curricular_units:label_weight", "Peso (%)")}
          </label>
          <input
            type="number"
            className={styles.input}
            placeholder="Ex: 50"
            value={weight ?? ""}
            onChange={(e) => handleWeightChange(Number(e.target.value))}
            min="1"
            max="100"
          />
        </div>

        {/* Opcional: Input de nota inicial se quiseres. (Eu prefiro deixar o user editar isto depois na lista) */}
      </div>

      {errorMessage && (
        <p className={styles.gradeError} role="alert">
          <FaTriangleExclamation aria-hidden="true" />
          {errorMessage}
        </p>
      )}
      {saveError && (
        <p className={styles.gradeError} role="alert">
          <FaTriangleExclamation aria-hidden="true" />
          {t("curricular_units:error_creating_eval")}
        </p>
      )}

      <button
        className={styles.addButton}
        onClick={handleSubmit}
        disabled={isInvalid}
      >
        {t("curricular_units:btn_add", "Adicionar")}
      </button>
    </div>
  );
}
