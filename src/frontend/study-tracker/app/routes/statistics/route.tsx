import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  service,
  Task,
  DailyEnergyStatus,
  Event,
  WeekTimeStudy,
} from "~/service/service";
import styles from "./statistics.module.css";
import { RequireAuthn } from "~/components/auth/RequireAuthn";
import { TasksStats } from "./TasksStats";
import { EnergyStats } from "./Energy";
import { FocusStats } from "./FocusStats";
import { SummaryCards } from "./SummaryCards";
import { DrillDownStats } from "./DrillDownStats";
import { FOCUS_RECORDED_EVENT } from "~/routes/pomodoro/usePomodoro";

export default function Statistics() {
  const { t } = useTranslation(["statistics"]);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [moodHistory, setMoodHistory] = useState<DailyEnergyStatus[]>([]);
  const [weeklyStudyTime, setWeeklyStudyTime] = useState<WeekTimeStudy[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const [allTasks, moodData, studyTime, allEvents] = await Promise.all([
          service.getTasks(false),
          service.fetchEnergyHistory(),
          service.getStudyTimeByWeek(),
          service.getAllUserEvents(),
        ]);

        setTasks(allTasks);
        setMoodHistory(moodData);
        setWeeklyStudyTime(studyTime);
        setEvents(allEvents);
      } catch (error) {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // A session that finishes (or is synced) while this page is open must count too.
  useEffect(() => {
    const refresh = () => {
      service.getStudyTimeByWeek().then(setWeeklyStudyTime).catch(() => {});
    };
    window.addEventListener(FOCUS_RECORDED_EVENT, refresh);
    return () => window.removeEventListener(FOCUS_RECORDED_EVENT, refresh);
  }, []);

  return (
    <RequireAuthn>
      {/* 1. TÍTULO */}
      <div className={styles.pageTitleDiv}>
        <span className={styles.pageTitle}>{t("statistics:title")}</span>
      </div>
      {loading ? <p>{t("statistics:loading")}</p> : loadError ? (
        <p role="alert">{t("statistics:statistics_load_error")}</p>
      ) : <>

      {/* 2. CARTÕES DE RESUMO (TOPO)*/}
      <div className="tutorial-target-stats-summary" style={{ width: "100%" }}>
        <SummaryCards
          tasks={tasks}
          moodHistory={moodHistory}
          weeklyStudyTime={weeklyStudyTime}
          events={events}
        />
      </div>

      <div className={styles.statsContainerPage}>
        {/* 1. PAINEL DE ENERGIA */}
        <div className="tutorial-target-stats-energy" style={{ width: "100%" }}>
          <EnergyStats />
        </div>

        {/* 2. PAINEL DE TAREFAS */}
        <div className="tutorial-target-stats-tasks" style={{ width: "100%" }}>
          <TasksStats tasks={tasks} />
        </div>

        {/* 3. FOCUS STATS (Pomodoro) */}
        <div className="tutorial-target-stats-focus" style={{ width: "100%" }}>
          <FocusStats weeklyStudyTime={weeklyStudyTime} />
        </div>

        {/* 4. DRILL DOWN */}
        <div
          className="tutorial-target-stats-drilldown"
          style={{ width: "100%" }}
        >
          <DrillDownStats />
        </div>
      </div>
      </>}
    </RequireAuthn>
  );
}
