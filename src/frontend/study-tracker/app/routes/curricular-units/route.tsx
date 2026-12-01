import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSetGlobalError } from "~/components/error/GlobalErrorContainer";
import { useAppFeedback } from "~/components/error/GlobalErrorContainer";
import { AcademicPeriod, CurricularUnit, Grade, service } from "~/service/service";
import { RequireAuthn } from "~/components/auth/RequireAuthn";
import styles from "./curricularUnitsPage.module.css";
import { CreateGrade } from "./CreateGrade";
import { useGradeEditor } from "./useGradeEditor";
import { calculateAverage, calculateGradeState, GradePreviews } from "./gradeCalculations";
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
  isModal = false,
}: {
  onCuCreated: () => void;
  onClose?: () => void;
  isModal?: boolean;
}) {
  const { t } = useTranslation(["curricular_units"]);
  const [name, setName] = useState("");
  const [ects, setEcts] = useState("6");
  const [minGrade, setMinGrade] = useState("9.5");
  const [error, setError] = useState<string>();
  const setGlobalError = useSetGlobalError();

  function handleSubmit() {
    const numEcts = parseFloat(ects);
    const numMinGrade = parseFloat(minGrade);
    if (!name.trim() || !Number.isFinite(numEcts) || numEcts <= 0 || !Number.isFinite(numMinGrade) || numMinGrade < 0 || numMinGrade > 20) {
      setError(t("curricular_units:invalid_uc"));
      return;
    }

    service
      .createCurricularUnit(name.trim(), numEcts, numMinGrade)
      .then(() =>
        service
          .createTag({
            name_pt: name.trim(),
            name_en: name.trim(),
            color: "#5DADE2",
            is_uc: true,
          })
          .catch(() => setGlobalError(new Error(t("curricular_units:tag_create_error")))),
      )
      .then(() => {
        setError(undefined);
        onCuCreated();
        if (onClose) onClose();
      })
      .catch((err) => {
        setError(
          t("curricular_units:uc_save_error"),
        );
        console.error(err);
      });
  }

  const wrapperClass = isModal ? styles.formWrapperModal : styles.formWrapperPage;

  return (
    <div>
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
        <p className={styles.errorText}>
          {error}
        </p>
      )}
      {isModal ? (
        <div className={styles.modalActions}>
          <button className={styles.cancelButton} onClick={onClose}>
            {t("curricular_units:btn_cancel")}
          </button>
          <button className={styles.confirmButton} onClick={handleSubmit}>
            {t("curricular_units:btn_create")}
          </button>
        </div>
      ) : (
        <button
          className={styles.confirmButton}
          onClick={handleSubmit}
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
  cuName,
  index,
  onDelete,
  onUpdate,
  onSimulate,
}: {
  g: Grade;
  cuName: string;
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
    value => service.updateGradeValue(cuName, g.id, value),
    onSimulate,
    onUpdate,
    () => setError(new Error(t("curricular_units:grade_save_error"))),
  );

  async function toggleLock() {
    setLocking(true);
    try {
      if (!g.is_locked) await flush();
      await service.updateGradeLock(cuName, g.id, !g.is_locked);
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
          className={`${styles.btnLock} ${!g.is_locked && styles.btnLockUnlocked}`}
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
}: {
  cu: CurricularUnit;
  onRefresh: () => void;
  simulatedValues: GradePreviews;
  onSimulate: (id: number, value: number | null) => void;
}) {
  const { t } = useTranslation(["curricular_units", "common"]);
  const { confirmAction } = useAppFeedback();
  const setGlobalError = useSetGlobalError();
  const [isScenariosOpen, setIsScenariosOpen] = useState(true);

  const [isEditingUC, setIsEditingUC] = useState(false);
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

  useEffect(() => {
    const originalTarget = cu.target_grade != null ? cu.target_grade.toString() : "";

    if (!isEditingUC && localTarget !== originalTarget) {
      const timeoutId = setTimeout(() => {
        handleSaveTarget();
      }, 800);

      return () => clearTimeout(timeoutId);
    }
  }, [localTarget, isEditingUC]);

  const minGrade = cu.min_grade ?? 9.5;
  const targetGrade = parseFloat(localTarget);
  const hasTarget = !isNaN(targetGrade) && localTarget !== "";

  const handleStartEdit = () => {
    setEditName(cu.name);
    setEditEcts((cu.ects ?? 6).toString());
    setEditMinGrade((cu.min_grade ?? 9.5).toString());
    setIsEditingUC(true);
  };

  const handleSaveTarget = async () => {
    const tGrade = localTarget === "" ? null : parseFloat(localTarget);
    if (tGrade !== null && (!Number.isFinite(tGrade) || tGrade < 0 || tGrade > 20)) {
      setGlobalError(new Error(t("curricular_units:invalid_uc")));
      return;
    }
    const revision = targetRevision.current;
    targetQueue.current = targetQueue.current.then(async () => {
      if (revision !== targetRevision.current) return;
      try {
        await service.updateCurricularUnit(cu.name, cu.name, cu.ects ?? 6, minGrade, tGrade);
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
      setGlobalError(new Error(t("curricular_units:invalid_uc")));
      return;
    }

    try {
      await targetQueue.current;
      await service.updateCurricularUnit(
        cu.name,
        editName,
        ects,
        min,
        localTarget === "" ? null : Number(localTarget),
      );
      setIsEditingUC(false);
      onRefresh();
    } catch (e) {
      setGlobalError(e instanceof Error ? e : new Error(String(e)));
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
        await service.deleteCurricularUnit(cu.name);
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
    await service.deleteGrade(cu.name, id);
    onRefresh();
  }

  let neededMessage = "";
  let neededIcon: ReactNode = null;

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
  } else if (gradeState.flexibleWeight > 0) {
    neededMessage = t("curricular_units:insight_needed_general", {
      needed: ((effectiveTarget - lockedPoints) / (gradeState.flexibleWeight / 100)).toFixed(2),
      weight: gradeState.flexibleWeight.toFixed(2),
      target: effectiveTarget,
    });
  } else {
    neededMessage = t("curricular_units:insight_failed");
  }

  const possibleFinalGrades = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  const simulationScenarios =
    canShowScenarios && targetComponent
      ? possibleFinalGrades
          .map((finalGrade) => {
            const needed =
              (finalGrade - lockedPoints) / (targetComponent.weight / 100);
            return { finalGrade, needed };
          })
          .filter((s) => s.needed >= 0 && s.needed <= 20)
      : [];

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
            <button onClick={handleSaveEditUC} className={styles.btnSaveUc}>
              <FaCheck />
            </button>
            <button onClick={() => setIsEditingUC(false)} className={styles.btnCancelUc}>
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

        <div className={styles.simulatorContainer}>
          <div className={styles.progressLabels}>
            <span>
              {t(!gradeState.filled ? "curricular_units:label_partial" : gradeState.provisional ? "curricular_units:label_projection" : "curricular_units:label_current")}{" "}
              <strong style={{ fontSize: "1.2rem" }}>
                {currentPoints.toFixed(2)}
              </strong>{" "}
              val.
            </span>
            <span className={styles.targetInputWrapper}>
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
                min="0"
                max="20"
                step="0.1"
                className={styles.targetInput}
              />
            </span>
          </div>

          <div style={{ position: "relative", marginTop: "30px", marginBottom: "15px" }}>
            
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

          <p className={styles.simulationText}>
            {neededIcon}
            {neededMessage}
          </p>
        </div>

        {canShowScenarios &&
          simulationScenarios.length > 0 &&
          targetComponent && (
            <div className={styles.scenariosContainer}>
              <div
                className={styles.scenariosHeader}
                onClick={() => setIsScenariosOpen(!isScenariosOpen)}
              >
                <h4 className={styles.scenariosTitle}>
                  {t("curricular_units:scenarios_title", {
                    weight: targetComponent.weight,
                  })}
                </h4>
                <span className={styles.scenariosIcon}>
                  {isScenariosOpen ? <FaChevronUp /> : <FaChevronDown />}
                </span>
              </div>
              {isScenariosOpen && (
                <ul className={styles.scenariosList}>
                  {simulationScenarios.map((scenario, i) => (
                    <li key={i} className={styles.scenariosItem}>
                      {t("curricular_units:scenario_item", {
                        needed: scenario.needed.toFixed(1),
                        finalGrade: scenario.finalGrade,
                      })}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

        {cu.grades.length > 0 && (
          <div className={styles.gradeList}>
            {cu.grades.map((g, index) => (
              <GradeRow
                key={g.id}
                g={g}
                cuName={cu.name}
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
            curricularUnit={cu.name}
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

// ==========================================
// 4. PÁGINA PRINCIPAL
// ==========================================
export default function CurricularUnitsPage() {
  const { t } = useTranslation(["curricular_units"]);
  const setGlobalError = useSetGlobalError();
  const [cuList, setCuList] = useState<CurricularUnit[]>([]);
  const [simulatedValues, setSimulatedValues] = useState<Record<string, GradePreviews>>({});
  const [period, setPeriod] = useState<AcademicPeriod>({ semester: null, academic_year: null });
  const [editingPeriod, setEditingPeriod] = useState(false);
  const [semester, setSemester] = useState("1");
  const [year, setYear] = useState("");
  const refreshVersion = useRef(0);
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);

  const refresh = useCallback(() => {
    const version = ++refreshVersion.current;
    service
      .getCurricularUnits()
      .then((list) => {
        if (version !== refreshVersion.current) return;
        setCuList(list);
        setSimulatedValues(previous => {
          const remaining: Record<string, GradePreviews> = {};
          for (const cu of list) {
            for (const grade of cu.grades) {
              const preview = previous[cu.name]?.[grade.id];
              if (preview !== undefined && preview !== grade.value) {
                remaining[cu.name] ??= {};
                remaining[cu.name][grade.id] = preview;
              }
            }
          }
          return remaining;
        });
      })
      .catch(setGlobalError);
  }, [setGlobalError]);

  useEffect(() => {
    refresh();
    service.getAcademicPeriod().then(setPeriod).catch(setGlobalError);
  }, []);

  const stats = useMemo(() => {
    let totalEcts = 0;

    cuList.forEach((cu) => {
      const ects = cu.ects ?? 6;
      totalEcts += ects;
    });
    const { average, provisional } = calculateAverage(cuList, simulatedValues);

    return {
      globalAvg: average === null ? "--" : average.toFixed(1),
      totalEcts,
      count: cuList.length,
      provisional,
    };
  }, [cuList, simulatedValues]);

  return (
    <RequireAuthn>
      <div className={styles.pageContainer}>
        {cuList.length > 0 && (
          <div className={`${styles.dashboardGrid} tutorial-target-uc-stats`}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>
                {t("curricular_units:stat_avg_title")}
              </span>
              <span className={styles.statValue}>{stats.globalAvg}</span>
              <span className={styles.statSub}>
                {t("curricular_units:stat_avg_sub")}
                {stats.provisional && ` · ${t("curricular_units:provisional")}`}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>
                {t("curricular_units:stat_ects_title")}
              </span>
              <span className={styles.statValue}>{stats.totalEcts}</span>
              <span className={styles.statSub}>
                {t("curricular_units:stat_ects_sub", { count: stats.count })}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>
                {t("curricular_units:stat_semester_title")}
              </span>
              {editingPeriod ? (
                <form className={styles.periodForm} onSubmit={async (event) => {
                  event.preventDefault();
                  try {
                    const next = { semester: Number(semester), academic_year: year };
                    await service.updateAcademicPeriod(next);
                    setPeriod(next);
                    setEditingPeriod(false);
                  } catch (error) { setGlobalError(error instanceof Error ? error : new Error(String(error))); }
                }}>
                  <label>{t("curricular_units:semester")}
                    <select className={styles.input} value={semester} onChange={event => setSemester(event.target.value)}>
                      <option value="1">1</option><option value="2">2</option>
                    </select>
                  </label>
                  <label>{t("curricular_units:academic_year")}
                    <input className={styles.input} value={year} onChange={event => setYear(event.target.value)} placeholder="2025/2026" pattern="[0-9]{4}/[0-9]{4}" required />
                  </label>
                  <button className={styles.confirmButton} type="submit">{t("curricular_units:save_period")}</button>
                  <button className={styles.cancelButton} type="button" onClick={() => setEditingPeriod(false)}>{t("curricular_units:btn_cancel")}</button>
                </form>
              ) : (
                <>
                  <span className={styles.statValue}>{period.semester ? `${period.semester}º` : "--"}</span>
                  <span className={styles.statSub}>{period.academic_year ?? t("curricular_units:period_unset")}</span>
                  <button className={styles.btnActionIcon} type="button" onClick={() => {
                    setSemester(String(period.semester ?? 1));
                    setYear(period.academic_year ?? "");
                    setEditingPeriod(true);
                  }}>{t("curricular_units:edit_period")}</button>
                </>
              )}
            </div>
          </div>
        )}

        <div className={styles.headerAction}>
          <h1 className={`${styles.pageTitle} tutorial-target-uc-header`}>
            {t("curricular_units:page_title")}
          </h1>
          {cuList.length > 0 && (
            <button
              className={`${styles.topCreateButton} tutorial-target-uc-create-more`}
              onClick={() => setCreateModalOpen(true)}
            >
              <FaPlus /> {t("curricular_units:btn_new_uc")}
            </button>
          )}
        </div>

        {cuList.length === 0 ? (
          <div
            className={`${styles.emptyStateWrapper} tutorial-target-uc-empty-form`}
          >
            <h2 className={styles.emptyStateTitle}>
              {t("curricular_units:empty_title")}
            </h2>
            <p className={styles.emptyStateText}>
              {t("curricular_units:empty_desc_1")}
              <br />
              {t("curricular_units:empty_desc_2")}
            </p>
            <div>
              <CreateCurricularUnitForm onCuCreated={refresh} />
            </div>
          </div>
        ) : (
          <div className={styles.ucGrid}>
            {cuList.map((cu, idx) => (
              <div
                key={cu.id || cu.name}
                className={
                  idx === 0 ? "tutorial-target-uc-simulator-first" : ""
                }
              >
                <CurricularUnitCard
                  cu={cu}
                  onRefresh={refresh}
                  simulatedValues={simulatedValues[cu.name] ?? {}}
                  onSimulate={(id, value) => setSimulatedValues(previous => ({
                    ...previous,
                    [cu.name]: { ...previous[cu.name], [id]: value },
                  }))}
                />
              </div>
            ))}
          </div>
        )}

        {isCreateModalOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modalContent}>
              <h2 className={styles.modalTitle}>
                {t("curricular_units:modal_new_uc")}
              </h2>
              <CreateCurricularUnitForm
                onCuCreated={refresh}
                onClose={() => setCreateModalOpen(false)}
                isModal={true}
              />
            </div>
          </div>
        )}
      </div>
    </RequireAuthn>
  );
}
