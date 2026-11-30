import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useTimer } from "react-timer-hook";
import styles from "./pomodoroPage.module.css";
import { FaPause } from "react-icons/fa6";

export function Timer({
  title,
  stopDate,
  onStopClick,
  onFinish,
  currentCycle,
  totalCycles,
  paused = false,
  remainingSeconds = 0,
  onPauseChange,
}: {
  title: string;
  stopDate: Date;
  onStopClick: () => void;
  onFinish: () => void;
  currentCycle?: number;
  totalCycles?: number;
  paused?: boolean;
  remainingSeconds?: number;
  onPauseChange?: (paused: boolean) => void;
}) {
  const { t } = useTranslation(["study"]);

  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const {
    seconds,
    minutes,
    hours,
    isRunning,
    restart,
  } = useTimer({ expiryTimestamp: stopDate, autoStart: !paused, onExpire: () => onFinishRef.current() });

  useEffect(() => {
    if (paused) {
      restart(new Date(Date.now() + remainingSeconds * 1000), false);
    } else {
      restart(stopDate);
    }
  }, [stopDate.getTime(), paused, remainingSeconds]);

  return (
    <div className={styles.pomodoroContainer}>
      <h1 className={styles.title}>{title}</h1>
      
      {currentCycle && totalCycles && (
        <div style={{ fontWeight: 'bold', marginBottom: '0.5rem', color: 'var(--text-color-2)', opacity: 0.8 }}>
          {t("study:cycle_count", { current: currentCycle, total: totalCycles })}
        </div>
      )}

      {!isRunning && (
        <span
          className={styles.pausedIndicator}
          role="img"
          aria-label={t("study:timer_paused_accessible")}
        >
          <FaPause aria-hidden="true" />
        </span>
      )}

      <div className={styles.timerDisplay}>
        <span className={`${styles.timerText} ${styles.timerDigit}`}>
          {hours.toString().padStart(2, "0")}
        </span>
        <span className={`${styles.timerText} ${styles.timerSeparator}`}>:</span>
        <span className={`${styles.timerText} ${styles.timerDigit}`}>
          {minutes.toString().padStart(2, "0")}
        </span>
        <span className={`${styles.timerText} ${styles.timerSeparator}`}>:</span>
        <span className={`${styles.timerText} ${styles.timerDigit}`}>
          {seconds.toString().padStart(2, "0")}
        </span>
      </div>
      
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.controlButton}
          onClick={() => onPauseChange?.(!paused)}
        >
          {isRunning ? t("study:timer_pause") : t("study:timer_resume")}
        </button>
        <div className="tutorial-target-pomodoro-start">
          <button
            type="button"
            className={styles.controlButton}
            onClick={onStopClick}
          >
            {t("study:timer_stop")}
          </button>
        </div>
      </div>
    </div>
  );
}
