import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSetGlobalError } from "~/components/error/GlobalErrorContainer";
import { useAppFeedback } from "~/components/error/GlobalErrorContainer";
import { AcademicPeriod, CurricularUnit, DefinedAcademicPeriod, Grade, service } from "~/service/service";
import { BackendError } from "~/service/error";
import { RequireAuthn } from "~/components/auth/RequireAuthn";
import styles from "./curricularUnitsPage.module.css";
import { CreateGrade } from "./CreateGrade";
import { useGradeEditor } from "./useGradeEditor";
import { calculateAverage, calculateGradeState, gradeScenarios, GradePreviews, neededGrade, roundGradeUp } from "./gradeCalculations";
import { AcademicPeriodFields } from "./AcademicPeriodFields";
import { academicYearOptions, filterCurricularUnits, isDefinedAcademicPeriod, withDefaultAcademicYear } from "./academicPeriods";
import {
  FaPlus,
  FaLock,
  FaUnlock,
  FaTrash,
  FaBullseye,
  FaPen,
  FaCheck,
  FaXmark,
  FaChevronDown,
  FaChevronUp,
  FaLightbulb,
  FaTriangleExclamation,
  FaCircleCheck,
} from "react-icons/fa6";

// ==========================================
// 2. CRIAR UC
// ==========================================
function CreateCurricularUnitForm({
  onCuCreated,
  onClose,
  period,
  isModal = false,
}: {
  onCuCreated: () => void;
  onClose?: () => void;
  period: DefinedAcademicPeriod;
  isModal?: boolean;
}) {
  const { t } = useTranslation(["curricular_units"]);
  const [name, setName] = useState("");
  const [ects, setEcts] = useState("6");
  const [minGrade, setMinGrade] = useState("9.5");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    const numEcts = parseFloat(ects);
    const numMinGrade = parseFloat(minGrade);
    if (!name.trim() || !Number.isFinite(numEcts) || numEcts <= 0 || !Number.isFinite(numMinGrade) || numMinGrade < 0 || numMinGrade > 20) {
      setError(t("curricular_units:invalid_uc"));
      return;
    }

    if (saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await service.createCurricularUnit(name.trim(), numEcts, numMinGrade, period);
      onCuCreated();
      onClose?.();
    } catch (error) {
      setError(t(error instanceof BackendError && error.status === 409
        ? "curricular_units:error_duplicate_uc" : "curricular_units:uc_save_error"));
    } finally {
      setSaving(false);
    }
  }

  const wrapperClass = isModal ? styles.formWrapperModal : styles.formWrapperPage;

  return (
    <div>
      <p className={styles.periodHint}>{t("curricular_units:showing_period", { year: period.academic_year, semester: period.semester })}</p>
      <div className={wrapperClass}>
        <div className={styles.formColLarge}>
          <label className={styles.modalLabel}>
            {t("curricular_units:label_uc_name")}
          </label>
          <input
            className={styles.modalInput}
            onChange={(e) => {
              setName(e.target.value);
              setError(undefined);
            }}
            placeholder={t("curricular_units:placeholder_uc_name")}
            value={name}
            autoFocus
          />
        </div>
        <div className={styles.formColSmall}>
          <label className={styles.modalLabel}>ECTS</label>
          <input
            type="number"
            className={styles.modalInput}
            onChange={(e) => setEcts(e.target.value)}
            placeholder="6"
            value={ects}
          />
        </div>
        <div className={styles.formColSmall}>
          <label className={styles.modalLabel}>
            {t("curricular_units:label_min_grade", "Nota Min.")}
          </label>
          <input
            type="number"
            className={styles.modalInput}
            onChange={(e) => {
              let v = e.target.value;
              if (v !== "" && parseFloat(v) > 20) v = "20";
              setMinGrade(v);
            }}
            placeholder="9.5"
            value={minGrade}
            min="0"
            max="20"
            step="0.1"
          />
        </div>
      </div>
      {error && (
        <p className={styles.gradeError} role="alert">
          {error}
        </p>
      )}
      {isModal ? (
        <div className={styles.modalActions}>
          <button className={styles.cancelButton} onClick={onClose} disabled={saving}>
            {t("curricular_units:btn_cancel")}
          </button>
          <button className={styles.confirmButton} onClick={handleSubmit} disabled={saving}>
            {t("curricular_units:btn_create")}
          </button>
        </div>
      ) : (
        <button
          className={styles.confirmButton}
          onClick={handleSubmit}
          disabled={saving}
        >
          {t("curricular_units:btn_create_first")}
        </button>
      )}
    </div>
  );
}

// ==========================================
// COMPONENTE PARA CADA NOTA
// ==========================================
function GradeRow({
  g,
  cuId,
  index,
  onDelete,
  onUpdate,
  onSimulate,
}: {
  g: Grade;
  cuId: number;
  index: number;
  onDelete: (id: number) => Promise<void>;
  onUpdate: () => void;
  onSimulate: (val: number | null) => void;
}) {
  const { t } = useTranslation(["curricular_units"]);
  const compName =
    g.name || `${t("curricular_units:default_evaluation_name")} ${index + 1}`;

  const setError = useSetGlobalError();
  const [locking, setLocking] = useState(false);
  const { localValue, changeValue, flush } = useGradeEditor(
    g.value,
    value => service.updateGradeValue(cuId, g.id, value),
    onSimulate,
    onUpdate,
    () => setError(new Error(t("curricular_units:grade_save_error"))),
  );

  async function toggleLock() {
    setLocking(true);
    try {
      if (!g.is_locked) await flush();
      await service.updateGradeLock(cuId, g.id, !g.is_locked);
      onUpdate();
    } catch (error) {
      setError(new Error(t("curricular_units:grade_lock_error")));
    } finally {
      setLocking(false);
    }
  }

  async function deleteGrade() {
    setLocking(true);
    try {
      await flush();
      await onDelete(g.id);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setLocking(false);
    }
  }

  return (
    <div className={`${styles.gradeItem} ${g.is_locked ? styles.gradeItemLocked : styles.gradeItemUnlocked}`}>
      <div className={styles.gradeInfoWrapper}>
        <span className={styles.gradeName}>
          {compName} <span className={styles.gradeWeight}>({g.weight}%)</span>
        </span>

        <div className={styles.gradeInputWrapper}>
          <input
            type="number"
            disabled={g.is_locked || locking}
            value={localValue}
            placeholder={t("curricular_units:grade_unset")}
            min="0"
            max="20"
            step="0.1"
            onChange={event => changeValue(event.target.value)}
            onBlur={() => { void flush().catch(() => {}); }}
            className={styles.gradeInput}
          />
          <span className={styles.gradeValLabel}>
            val.
          </span>
          <span>{t(g.is_locked ? "curricular_units:grade_final" : "curricular_units:grade_simulation")}</span>
        </div>
      </div>

      <div className={styles.gradeActionsWrapper}>
        <button
          onClick={toggleLock}
          disabled={locking || (!g.is_locked && localValue === "")}
          aria-label={t(g.is_locked ? "curricular_units:btn_unlock" : "curricular_units:btn_lock")}
          title={t(g.is_locked ? "curricular_units:btn_unlock" : "curricular_units:btn_lock")}
          className={`${styles.btnLock} ${!g.is_locked && styles.btnLockUnlocked} ${index === 0 ? "tutorial-target-uc-lock" : ""}`}
        >
          {g.is_locked ? <FaLock /> : <FaUnlock />}
        </button>
        <button
          onClick={deleteGrade}
          disabled={g.is_locked || locking}
          aria-label={t("curricular_units:btn_delete")}
          className={styles.btnDelGrade}
        >
          <FaTrash />
        </button>
      </div>
    </div>
  );
}

// ==========================================
// 3. CARTÃO DE UC
// ==========================================
function CurricularUnitCard({
  cu,
  onRefresh,
  simulatedValues,
  onSimulate,
  years,
}: {
  cu: CurricularUnit;
  onRefresh: () => void;
  simulatedValues: GradePreviews;
  onSimulate: (id: number, value: number | null) => void;
  years: string[];
}) {
  const { t } = useTranslation(["curricular_units", "common"]);
  const { confirmAction } = useAppFeedback();
  const setGlobalError = useSetGlobalError();
  const [isScenariosOpen, setIsScenariosOpen] = useState(false);

  const [isEditingUC, setIsEditingUC] = useState(false);
  const [editPeriod, setEditPeriod] = useState<AcademicPeriod>(withDefaultAcademicYear({ semester: cu.semester, academic_year: cu.academic_year }));
  const [editError, setEditError] = useState<string>();
  const [targetError, setTargetError] = useState<string>();
  const [savingUC, setSavingUC] = useState(false);
  const [editName, setEditName] = useState(cu.name);
  const [editEcts, setEditEcts] = useState((cu.ects ?? 6).toString());
  const [editMinGrade, setEditMinGrade] = useState(
    (cu.min_grade ?? 9.5).toString(),
  );

  const [localTarget, setLocalTarget] = useState(
    cu.target_grade != null ? cu.target_grade.toString() : "",
  );
  const targetRevision = useRef(0);
  const targetQueue = useRef(Promise.resolve());
  const targetTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const originalTarget = cu.target_grade != null ? cu.target_grade.toString() : "";

    if (!isEditingUC && localTarget !== originalTarget) {
      targetTimer.current = setTimeout(() => {
        handleSaveTarget();
      }, 800);

      return () => clearTimeout(targetTimer.current);
    }
  }, [localTarget, isEditingUC]);

  const minGrade = cu.min_grade ?? 9.5;
  const targetGrade = parseFloat(localTarget);
  const hasTarget = !isNaN(targetGrade) && localTarget !== "";

  const handleStartEdit = () => {
    setEditPeriod(withDefaultAcademicYear({ semester: cu.semester, academic_year: cu.academic_year }));
    setEditError(undefined);
    setEditName(cu.name);
    setEditEcts((cu.ects ?? 6).toString());
    setEditMinGrade((cu.min_grade ?? 9.5).toString());
    setIsEditingUC(true);
  };

  const handleSaveTarget = async () => {
    clearTimeout(targetTimer.current);
    const tGrade = localTarget === "" ? null : parseFloat(localTarget);
    if (tGrade !== null && (!Number.isFinite(tGrade) || tGrade < 0 || tGrade > 20)) {
      setTargetError(t("curricular_units:invalid_uc"));
      return;
    }
    setTargetError(undefined);
    const revision = targetRevision.current;
    targetQueue.current = targetQueue.current.then(async () => {
      if (revision !== targetRevision.current) return;
      try {
        await service.updateCurricularUnit(cu.id, cu.name, cu.ects ?? 6, minGrade, tGrade, cu);
        if (revision === targetRevision.current) onRefresh();
      } catch (e) {
        setGlobalError(e instanceof Error ? e : new Error(String(e)));
      }
    });
    await targetQueue.current;
  };

  const handleSaveEditUC = async () => {
    const ects = Number(editEcts);
    const min = Number(editMinGrade);
    if (!editName.trim() || !editEcts || !editMinGrade || !Number.isFinite(ects) || ects <= 0 || !Number.isFinite(min) || min < 0 || min > 20) {
      setEditError(t("curricular_units:invalid_uc"));
      return;
    }
    if (!isDefinedAcademicPeriod(editPeriod)) {
      setEditError(t("curricular_units:invalid_period"));
      return;
    }
    if (savingUC) return;
    setSavingUC(true);
    setEditError(undefined);

    try {
      await targetQueue.current;
      await service.updateCurricularUnit(
        cu.id,
        editName.trim(),
        ects,
        min,
        localTarget === "" ? null : Number(localTarget),
        editPeriod,
      );
      setIsEditingUC(false);
      onRefresh();
    } catch (e) {
      setEditError(t(e instanceof BackendError && e.status === 409
        ? "curricular_units:error_duplicate_uc" : "curricular_units:uc_save_error"));
    } finally {
      setSavingUC(false);
    }
  };

  const handleDeleteUC = async () => {
    const confirmed = await confirmAction({
      title: t("common:confirmation_title"),
      message: t("curricular_units:confirm_delete_uc"),
      cancelLabel: t("common:cancel"),
      confirmLabel: t("curricular_units:delete_uc_confirm_button"),
      danger: true,
    });
    if (confirmed) {
      try {
        await service.deleteCurricularUnit(cu.id);
        onRefresh();
      } catch (e) {
        setGlobalError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  };

  const displayEcts = cu.ects ?? 6;
  const gradeState = calculateGradeState(cu.grades, simulatedValues);
  const totalWeight = gradeState.weight;
  const isTotalWeight100 = gradeState.complete;
  const canShowScenarios = isTotalWeight100 && gradeState.flexible.length === 1;
  const targetComponent = canShowScenarios ? gradeState.flexible[0] : null;
  const lockedPoints = gradeState.fixedPoints;
  const currentPoints = gradeState.points;
  const unlockedPoints = currentPoints - lockedPoints;
  const effectiveTarget = hasTarget ? targetGrade : minGrade;

  async function handleDeleteGrade(id: number) {
    await service.deleteGrade(cu.id, id);
    onRefresh();
  }

  let neededMessage = "";
  let neededIcon: ReactNode = null;
  let targetSummary = "";

  if (!isTotalWeight100) {
    neededMessage = t("curricular_units:weight_incomplete", { weight: Math.max(0, 100 - totalWeight).toFixed(2) });
  } else if (hasTarget && targetGrade < minGrade) {
    neededIcon = <FaLightbulb aria-hidden="true" />;
    neededMessage = t(
      "curricular_units:insight_target_below_min",
      "A tua meta ({{target}}) é inferior à nota mínima ({{min}}). Foca-te em atingir a mínima!",
      { target: targetGrade, min: minGrade },
    );
  } else if (gradeState.maxPoints + 1e-9 < effectiveTarget) {
      neededIcon = <FaTriangleExclamation aria-hidden="true" />;
      neededMessage = t(
        "curricular_units:insight_impossible",
        "Com os pesos atuais, já não é possível atingir a tua meta.",
      );
  } else if (lockedPoints >= effectiveTarget) {
      neededIcon = <FaCircleCheck aria-hidden="true" />;
      neededMessage = t(
        "curricular_units:insight_guaranteed",
        "A tua meta já está garantida!",
      );
  } else if (targetComponent) {
    targetSummary = t(hasTarget ? "curricular_units:scenario_summary_target" : "curricular_units:scenario_summary_min", {
      needed: roundGradeUp(neededGrade(effectiveTarget, lockedPoints, targetComponent.weight)).toFixed(1),
      component: targetComponent.name || `${t("curricular_units:default_evaluation_name")} ${cu.grades.indexOf(targetComponent) + 1}`,
      target: effectiveTarget,
    });
  } else if (gradeState.flexibleWeight > 0) {
    neededMessage = t("curricular_units:insight_needed_general", {
      needed: neededGrade(effectiveTarget, lockedPoints, gradeState.flexibleWeight).toFixed(2),
      weight: gradeState.flexibleWeight.toFixed(2),
      target: effectiveTarget,
    });
  } else {
    neededMessage = t("curricular_units:insight_failed");
  }

  const simulationScenarios = targetComponent ? gradeScenarios(lockedPoints, targetComponent.weight) : [];

  return (
    <div className={`tutorial-target-uc-card`}>
      <div className={styles.cardContainer}>
        {isEditingUC ? (
          <div className={styles.editUcContainer}>
            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className={styles.input}
            />
            <div className={styles.editUcInputGroup}>
              <input
                type="number"
                value={editEcts}
                onChange={(e) => setEditEcts(e.target.value)}
                className={styles.input}
              />
              <span className={styles.editUcLabel}>
                ECTS
              </span>
            </div>
            <div className={styles.editUcInputGroup}>
              <input
                type="number"
                value={editMinGrade}
                onChange={(e) => {
                  let v = e.target.value;
                  if (v !== "" && parseFloat(v) > 20) v = "20";
                  setEditMinGrade(v);
                }}
                className={styles.input}
                min="0"
                max="20"
                step="0.1"
              />
              <span className={styles.editUcLabel}>
                Min
              </span>
            </div>
            <AcademicPeriodFields value={editPeriod} onChange={value => {
              setEditPeriod(value);
              setEditError(undefined);
            }} years={years} disabled={savingUC} />
            {editError && <p className={styles.gradeError} role="alert">{editError}</p>}
            <button onClick={handleSaveEditUC} className={styles.btnSaveUc} disabled={savingUC} aria-label={t("curricular_units:save_period")}>
              <FaCheck />
            </button>
            <button onClick={() => setIsEditingUC(false)} className={styles.btnCancelUc} disabled={savingUC} aria-label={t("curricular_units:btn_cancel")}>
              <FaXmark />
            </button>
          </div>
        ) : (
          <div className={styles.cardHeader}>
            <div className={styles.headerTitleWrapper}>
              <h3 className={styles.cardTitle}>
                {cu.name}
              </h3>
              <span className={styles.ectsBadge}>
                {displayEcts} ECTS
              </span>
              <span className={styles.minGradeBadge}>
                Min: {minGrade}
              </span>
            </div>
            <div className={styles.headerActionsWrapper}>
              <button
                onClick={handleStartEdit}
                className={styles.btnActionIcon}
                title="Editar UC"
              >
                <FaPen size={14} />
              </button>
              <button
                onClick={handleDeleteUC}
                className={styles.btnActionIconDel}
                title={t("curricular_units:btn_delete_uc")}
              >
                <FaTrash size={14} />
              </button>
            </div>
          </div>
        )}

        <div className={`${styles.simulatorContainer} tutorial-target-uc-progress`}>
          <div className={styles.progressLabels}>
            <span>
              {t(!gradeState.filled ? "curricular_units:label_partial" : gradeState.provisional ? "curricular_units:label_projection" : "curricular_units:label_current")}{" "}
              <strong style={{ fontSize: "1.2rem" }}>
                {currentPoints.toFixed(2)}
              </strong>{" "}
              val.
            </span>
            <span className={`${styles.targetInputWrapper} tutorial-target-uc-target`}>
              <FaBullseye color="var(--color-3)" />{" "}
              {t("curricular_units:label_target")}
              <input
                type="number"
                placeholder="--"
                value={localTarget}
                disabled={isEditingUC}
                onChange={(e) => {
                  let v = e.target.value;
                  if (v !== "" && parseFloat(v) > 20) v = "20";
                  targetRevision.current += 1;
                  setLocalTarget(v);
                }}
                onBlur={() => {
                  if (localTarget !== (cu.target_grade?.toString() ?? "")) void handleSaveTarget();
                }}
                min="0"
                max="20"
                step="0.1"
                className={styles.targetInput}
              />
            </span>
          </div>
          {targetError && <p className={styles.gradeError} role="alert">{targetError}</p>}

          <div className="tutorial-target-uc-bar" style={{ position: "relative", marginTop: "30px", marginBottom: "15px" }}>
            
            {/* O estilo dinâmico 'left' permanece inline por obrigação do React */}
            <div className={`${styles.progressMarkerWrapper} ${styles.markerMin}`} style={{ left: `${(minGrade / 20) * 100}%` }}>
              <span className={styles.progressMarkerLabel}>
                {t("curricular_units:label_min_grade")}
              </span>
              <div className={styles.progressMarkerLine}></div>
            </div>

            {hasTarget && (
              <div className={`${styles.progressMarkerWrapper} ${styles.markerTarget}`} style={{ left: `${(targetGrade / 20) * 100}%` }}>
                <span className={styles.progressMarkerLabel}>
                  {t("curricular_units:label_target_short", "Meta")}
                </span>
                <div className={styles.progressMarkerLine}></div>
              </div>
            )}

            <div className={styles.progressBarBg}>
              <div
                className={styles.progressFillLocked}
                style={{ width: `${(lockedPoints / 20) * 100}%` }}
              ></div>
              <div
                className={styles.progressFillUnlocked}
                style={{ width: `${(unlockedPoints / 20) * 100}%` }}
              ></div>
            </div>
          </div>

          {neededMessage && (
            <p className={styles.simulationText}>
              {neededIcon}
              {neededMessage}
            </p>
          )}
        </div>

        {targetSummary && targetComponent && (
          <div className={styles.scenariosContainer}>
            <p className={styles.scenarioSummary}>
              <FaBullseye aria-hidden="true" /> {targetSummary}
            </p>
            {simulationScenarios.length > 0 && (
              <>
                <button
                  type="button"
                  className={styles.scenariosToggle}
                  aria-expanded={isScenariosOpen}
                  aria-controls={`scenarios-${cu.id}`}
                  onClick={() => setIsScenariosOpen(open => !open)}
                >
                  {t(isScenariosOpen ? "curricular_units:scenarios_hide" : "curricular_units:scenarios_show")}
                  {isScenariosOpen ? <FaChevronUp aria-hidden="true" /> : <FaChevronDown aria-hidden="true" />}
                </button>
                {isScenariosOpen && (
                  <div id={`scenarios-${cu.id}`}>
                    <h4 className={styles.scenariosTitle}>
                      {t("curricular_units:scenarios_title", { weight: targetComponent.weight })}
                    </h4>
                    <ul className={styles.scenariosList}>
                      {simulationScenarios.map(scenario => (
                        <li key={scenario.finalGrade} className={styles.scenariosItem}>
                          {t("curricular_units:scenario_item", {
                            needed: roundGradeUp(scenario.needed).toFixed(1),
                            finalGrade: scenario.finalGrade,
                          })}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {cu.grades.length > 0 && (
          <div className={styles.gradeList}>
            {cu.grades.map((g, index) => (
              <GradeRow
                key={g.id}
                g={g}
                cuId={cu.id}
                index={index}
                onDelete={handleDeleteGrade}
                onUpdate={onRefresh} // Adicionado: Refresh na BD
                onSimulate={(val) => onSimulate(g.id, val)}
              />
            ))}
          </div>
        )}

        {!isTotalWeight100 ? (
          <CreateGrade
            curricularUnit={cu.id}
            onGradeCreated={onRefresh}
            totalWeight={totalWeight}
          />
        ) : (
          <div className={styles.evaluationsComplete}>
            {t("curricular_units:evaluations_complete")}
          </div>
        )}
      </div>
    </div>
  );
}

function AssignCurricularUnitPeriod({ cu, initialPeriod, years, onAssigned }: {
  cu: CurricularUnit;
  initialPeriod: AcademicPeriod;
  years: string[];
  onAssigned: () => void;
}) {
  const { t } = useTranslation("curricular_units");
  const [draft, setDraft] = useState(withDefaultAcademicYear(initialPeriod));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  return (
    <form className={styles.assignmentForm} noValidate onSubmit={async event => {
      event.preventDefault();
      if (!isDefinedAcademicPeriod(draft)) {
        setError(t("invalid_period"));
        return;
      }
      if (saving) return;
      setSaving(true);
      setError(undefined);
      try {
        await service.updateCurricularUnit(cu.id, cu.name, cu.ects ?? 6, cu.min_grade ?? 9.5, cu.target_grade ?? null, draft);
        onAssigned();
      } catch (error) {
        setError(t(error instanceof BackendError && error.status === 409 ? "error_duplicate_uc" : "uc_save_error"));
      } finally {
        setSaving(false);
      }
    }}>
      <h3>{cu.name}</h3>
      <AcademicPeriodFields value={draft} onChange={value => {
        setDraft(value);
        setError(undefined);
      }} years={years} disabled={saving} />
      {error && <p className={styles.gradeError} role="alert">{error}</p>}
      <button className={styles.confirmButton} type="submit" disabled={saving}>{t("assign_period")}</button>
    </form>
  );
}

export default function CurricularUnitsPage() {
  const { t } = useTranslation(["curricular_units"]);
  const [cuList, setCuList] = useState<CurricularUnit[]>([]);
  const [simulatedValues, setSimulatedValues] = useState<Record<string, GradePreviews>>({});
  const [period, setPeriod] = useState<AcademicPeriod>({ semester: null, academic_year: null });
  const [draftPeriod, setDraftPeriod] = useState<AcademicPeriod>({ semester: null, academic_year: null });
  const [periodError, setPeriodError] = useState<string>();
  const [dataError, setDataError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [retry, setRetry] = useState(0);
  const refreshVersion = useRef(0);
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);
  // The period form stays open until a period is chosen; afterwards only a one-line summary shows.
  const [periodExpanded, setPeriodExpanded] = useState(true);

  const refresh = useCallback(() => {
    const version = ++refreshVersion.current;
    service.getCurricularUnits().then(list => {
      if (version !== refreshVersion.current) return;
      setDataError(false);
      setCuList(list);
      setSimulatedValues(previous => {
        const remaining: Record<string, GradePreviews> = {};
        for (const cu of list) {
          for (const grade of cu.grades) {
            const preview = previous[cu.id]?.[grade.id];
            if (preview !== undefined && preview !== grade.value) {
              remaining[cu.id] ??= {};
              remaining[cu.id][grade.id] = preview;
            }
          }
        }
        return remaining;
      });
    }).catch(() => {
      if (version === refreshVersion.current) setDataError(true);
    });
  }, []);

  useEffect(() => {
    let active = true;
    const version = ++refreshVersion.current;
    setLoading(true);
    setDataError(false);
    Promise.all([service.getCurricularUnits(), service.getAcademicPeriod()])
      .then(([units, savedPeriod]) => {
        if (!active) return;
        if (version === refreshVersion.current) setCuList(units);
        setPeriod(savedPeriod);
        setDraftPeriod(withDefaultAcademicYear(savedPeriod));
        setPeriodExpanded(!isDefinedAcademicPeriod(savedPeriod));
        if ((savedPeriod.semester !== null || savedPeriod.academic_year !== null) && !isDefinedAcademicPeriod(savedPeriod)) {
          setPeriodError(t("curricular_units:invalid_period"));
        }
      })
      .catch(() => { if (active) setDataError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      refreshVersion.current += 1;
    };
  }, [retry]);

  const years = useMemo(() => academicYearOptions(cuList, period), [cuList, period]);
  const visibleUnits = useMemo(() => filterCurricularUnits(cuList, period), [cuList, period]);
  const unassignedUnits = cuList.filter(cu => cu.semester === null || cu.academic_year === null);
  const hasPeriod = isDefinedAcademicPeriod(period);
  const stats = useMemo(() => {
    const { average, provisional } = calculateAverage(visibleUnits, simulatedValues);
    return {
      globalAvg: average === null ? "--" : average.toFixed(1),
      totalEcts: visibleUnits.reduce((total, cu) => total + (cu.ects ?? 6), 0),
      count: visibleUnits.length,
      provisional,
    };
  }, [visibleUnits, simulatedValues]);

  async function applyPeriod(event: FormEvent) {
    event.preventDefault();
    if (!isDefinedAcademicPeriod(draftPeriod)) {
      setPeriodError(t("curricular_units:invalid_period"));
      return;
    }
    if (loading || savingPeriod) return;
    setSavingPeriod(true);
    setPeriodError(undefined);
    try {
      await service.updateAcademicPeriod(draftPeriod);
      setPeriod(draftPeriod);
      setCreateModalOpen(false);
      setPeriodExpanded(false);
    } catch {
      setPeriodError(t("curricular_units:period_save_error"));
    } finally {
      setSavingPeriod(false);
    }
  }

  return (
    <RequireAuthn>
      <div className={styles.pageContainer}>
        <h1 className={`${styles.pageTitle} tutorial-target-uc-header`}>{t("curricular_units:page_title")}</h1>
        {loading && <p role="status">{t("curricular_units:loading")}</p>}
        {dataError && (
          <div className={styles.gradeError} role="alert">
            <span>{t("curricular_units:period_load_error")}</span>
            <button type="button" className={styles.btnActionIcon} disabled={loading || savingPeriod} onClick={() => setRetry(value => value + 1)}>
              {t("curricular_units:retry")}
            </button>
          </div>
        )}

        <section
          className={`${styles.periodPanel} ${periodExpanded ? "" : styles.periodPanelCollapsed} tutorial-target-uc-period`}
          aria-label={t("curricular_units:consult_period")}
        >
          <div className={styles.periodSummary}>
            <p className={styles.periodSummaryText} aria-live="polite">
              {hasPeriod
                ? t("curricular_units:showing_period", { year: period.academic_year, semester: period.semester })
                : t("curricular_units:select_period_first")}
            </p>
            {hasPeriod && (
              <button
                type="button"
                className={styles.scenariosToggle}
                aria-expanded={periodExpanded}
                aria-controls="uc-period-form"
                onClick={() => setPeriodExpanded(open => !open)}
              >
                {t(periodExpanded ? "curricular_units:hide_period" : "curricular_units:change_period")}
                {periodExpanded ? <FaChevronUp aria-hidden="true" /> : <FaChevronDown aria-hidden="true" />}
              </button>
            )}
          </div>
          {periodExpanded && (
            <form id="uc-period-form" className={styles.periodForm} noValidate onSubmit={applyPeriod}>
              <h2 className={styles.subTitle}>{t("curricular_units:consult_period")}</h2>
              <AcademicPeriodFields value={draftPeriod} onChange={value => {
                setDraftPeriod(value);
                setPeriodError(undefined);
              }} years={years} disabled={loading || savingPeriod} />
              {periodError && <p className={styles.gradeError} role="alert">{periodError}</p>}
              <button className={styles.confirmButton} type="submit" disabled={loading || savingPeriod}>
                {t("curricular_units:apply_period")}
              </button>
            </form>
          )}
        </section>

        {!loading && hasPeriod && (
          <>
            <div className={`${styles.dashboardGrid} tutorial-target-uc-stats`}>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>{t("curricular_units:stat_avg_title")}</span>
                <span className={styles.statValue}>{stats.globalAvg}</span>
                <span className={styles.statSub}>
                  {t("curricular_units:stat_avg_sub")}
                  {stats.provisional && ` · ${t("curricular_units:provisional")}`}
                </span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>{t("curricular_units:stat_ects_title")}</span>
                <span className={styles.statValue}>{stats.totalEcts}</span>
                <span className={styles.statSub}>{t("curricular_units:stat_ects_sub", { count: stats.count })}</span>
              </div>
            </div>
            {visibleUnits.length > 0 ? (
              <>
                <div className={styles.headerAction}>
                  <button className={`${styles.topCreateButton} tutorial-target-uc-create-more`} onClick={() => setCreateModalOpen(true)}>
                    <FaPlus aria-hidden="true" /> {t("curricular_units:btn_new_uc")}
                  </button>
                </div>
                <div className={styles.ucGrid}>
                  {visibleUnits.map((cu, index) => (
                    <div key={cu.id} className={index === 0 ? "tutorial-target-uc-simulator-first" : ""}>
                      <CurricularUnitCard
                        cu={cu}
                        years={years}
                        onRefresh={refresh}
                        simulatedValues={simulatedValues[cu.id] ?? {}}
                        onSimulate={(id, value) => setSimulatedValues(previous => ({
                          ...previous,
                          [cu.id]: { ...previous[cu.id], [id]: value },
                        }))}
                      />
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className={`${styles.emptyStateWrapper} tutorial-target-uc-empty-form`}>
                <h2 className={styles.emptyStateTitle}>{t("curricular_units:empty_period_title")}</h2>
                <p className={styles.emptyStateText}>{t("curricular_units:empty_period_desc")}</p>
                <CreateCurricularUnitForm key={`${period.academic_year}-${period.semester}`} period={period} onCuCreated={refresh} />
              </div>
            )}
          </>
        )}

        {!loading && unassignedUnits.length > 0 && (
          <section className={styles.periodPanel} aria-label={t("curricular_units:unassigned_title")}>
            <h2 className={styles.subTitle}>{t("curricular_units:unassigned_title")}</h2>
            <p className={styles.periodHint}>{t("curricular_units:unassigned_desc")}</p>
            {unassignedUnits.map(cu => (
              <AssignCurricularUnitPeriod
                key={`${cu.id}-${period.academic_year}-${period.semester}`}
                cu={cu}
                initialPeriod={period}
                years={years}
                onAssigned={refresh}
              />
            ))}
          </section>
        )}

        {isCreateModalOpen && hasPeriod && (
          <div className={styles.modalOverlay}>
            <div className={styles.modalContent}>
              <h2 className={styles.modalTitle}>{t("curricular_units:modal_new_uc")}</h2>
              <CreateCurricularUnitForm
                period={period}
                onCuCreated={refresh}
                onClose={() => setCreateModalOpen(false)}
                isModal
              />
            </div>
          </div>
        )}
      </div>
    </RequireAuthn>
  );
}
