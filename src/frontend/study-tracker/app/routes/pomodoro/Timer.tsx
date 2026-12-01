import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import styles from "./pomodoroPage.module.css";
import { FaPause } from "react-icons/fa6";

import timerHook from "react-timer-hook";
const useTimer = timerHook as unknown as typeof import("react-timer-hook").useTimer;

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
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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

      {mounted && !isRunning && (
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
          {(mounted ? hours : 0).toString().padStart(2, "0")}
        </span>
        <span className={`${styles.timerText} ${styles.timerSeparator}`}>:</span>
        <span className={`${styles.timerText} ${styles.timerDigit}`}>
          {(mounted ? minutes : 0).toString().padStart(2, "0")}
        </span>
        <span className={`${styles.timerText} ${styles.timerSeparator}`}>:</span>
        <span className={`${styles.timerText} ${styles.timerDigit}`}>
          {(mounted ? seconds : 0).toString().padStart(2, "0")}
        </span>
      </div>
      
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.controlButton}
          onClick={() => onPauseChange?.(!paused)}
        >
          {mounted && isRunning ? t("study:timer_pause") : t("study:timer_resume")}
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
