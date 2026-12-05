import React, { useMemo } from "react";
import styles from "./statistics.module.css";
import {
  Task,
  DailyEnergyStatus,
  Event,
  WeekTimeStudy,
} from "~/service/service";
import { weekRange, weeklyOccurrences, completedTasks } from "./calculations";
import { useTranslation } from "react-i18next";

interface SummaryProps {
  tasks: Task[];
  moodHistory: DailyEnergyStatus[];
  weeklyStudyTime: WeekTimeStudy[];
  events: Event[];
}

export function SummaryCards({ tasks, moodHistory, weeklyStudyTime, events }: SummaryProps) {
  const { t } = useTranslation(["statistics"]);
  const stats = useMemo(() => {
    const today = new Date();
    const { start, end, year, week } = weekRange(today);

    const weeklyFocusMinutes =
      weeklyStudyTime.find((record) => record.year === year && record.week === week)?.total ?? 0;

    const displayMinutes = Math.floor(weeklyFocusMinutes);
    const hours = Math.floor(displayMinutes / 60);
    const mins = displayMinutes % 60;
    const focusText = hours > 0
      ? t("statistics:time_hours_minutes_short", { hours, minutes: mins })
      : t("statistics:time_minutes_short", { minutes: mins });

    const tasksDone = completedTasks(tasks, start, end).length;

    const logsCount = moodHistory.filter((m) => {
      if (m.level === null) return false;

      const logDate = new Date(m.date);
      return logDate >= start && logDate < end;
    }).length;

    const eventsCount = weeklyOccurrences(events, start, end).length;

    return { focusText, tasksDone, logsCount, eventsCount };
  }, [tasks, moodHistory, weeklyStudyTime, events, t]);

  return (
    <div className={styles.summaryGrid}>
      {/* Card 1: Foco */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryValue}>{stats.focusText}</div>
        <div className={styles.summaryLabel}>{t("statistics:summary_focus_week")}</div>
      </div>

      {/* Card 2: Tarefas (Atualizado) */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryValue}>{stats.tasksDone}</div>
        <div className={styles.summaryLabel}>
          {t("statistics:tasks_completed_week")}
        </div>
      </div>

      {/* Card 3: Registos */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryValue}>{stats.logsCount}</div>
        <div className={styles.summaryLabel}>
          {t("statistics:mood_records_week")}
        </div>
      </div>

      {/* Card 4: Eventos */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryValue}>{stats.eventsCount}</div>
        <div className={styles.summaryLabel}>{t("statistics:events_this_week")}</div>
      </div>
    </div>
  );
}
