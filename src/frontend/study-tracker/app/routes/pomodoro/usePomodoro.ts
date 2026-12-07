import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { service } from "~/service/service";
import { useSetGlobalError } from "~/components/error/GlobalErrorContainer";
import { finishFocus, FocusClock, FocusRecord, pauseFocus } from "./focusClock";

export const FOCUS_RECORDED_EVENT = "tracker:focus-recorded";

type TimerState = {
  clock: FocusClock | null;
  end: number;
  paused: boolean;
  remaining: number;
  studySeconds: number;
  restSeconds: number;
  cycle: number;
  cycles: number;
  studying: boolean;
  taskIds: number[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTimerState(value: unknown): value is TimerState {
  if (!isObject(value)) return false;
  const positive = (number: unknown) => typeof number === "number" && Number.isFinite(number) && number > 0;
  if (!positive(value.end) || !positive(value.studySeconds) || !positive(value.restSeconds)
    || !positive(value.cycle) || !positive(value.cycles) || Number(value.cycle) > Number(value.cycles)
    || typeof value.paused !== "boolean" || typeof value.studying !== "boolean"
    || typeof value.remaining !== "number" || !Number.isFinite(value.remaining) || value.remaining < 0
    || !Array.isArray(value.taskIds) || !value.taskIds.every(id => Number.isInteger(id) && id > 0)) return false;
  if (!value.studying) return value.clock === null;
  const clock = value.clock;
  if (!isObject(clock) || typeof clock.id !== "string" || !positive(clock.plannedSeconds)
    || (!positive(clock.runningSince) && clock.runningSince !== null)
    || !Array.isArray(clock.intervals)) return false;
  let last = 0;
  let seconds = 0;
  for (const interval of clock.intervals) {
    if (!Array.isArray(interval) || interval.length !== 2 || !interval.every(positive)
      || interval[0] < last || interval[1] <= interval[0]) return false;
    seconds += interval[1] - interval[0];
    last = interval[1];
  }
  return seconds <= Number(clock.plannedSeconds) + 0.01
    && (clock.runningSince === null || Number(clock.runningSince) >= last)
    && (value.paused ? clock.runningSince === null : clock.runningSince !== null);
}

function parseTimerState(stored: string): TimerState {
  const value: unknown = JSON.parse(stored);
  if (!isTimerState(value)) throw new Error("Invalid saved timer");
  return value;
}

function storageKey() {
  // Tokens are already application-scoped; do not restore another user's clock.
  const token = localStorage.getItem("tracker_jwt") || localStorage.getItem("tracker_token");
  if (!token) throw new Error("Missing Tracker authentication");
  const subject = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
  if (typeof subject !== "string" || !subject) throw new Error("Invalid Tracker authentication");
  return `tracker_focus:${subject}`;
}

export function usePomodoro(
  onSessionEnd: (mins: number, taskIds: number[]) => void,
  onDismissBlock: () => void,
  taskIds: () => number[],
  enabled: boolean,
) {
  const { t } = useTranslation(["study"]);
  const setError = useSetGlobalError();
  const [state, setState] = useState<TimerState | null>(null);
  const stateRef = useRef<TimerState | null>(null);
  const keyRef = useRef("");
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const flushing = useRef(false);
  const flushAgain = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function writeStorage(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (error) {
      setError(new Error(t("study:focus_storage_error")));
      throw error;
    }
  }

  function publish(next: TimerState | null) {
    if (next) {
      writeStorage(keyRef.current, JSON.stringify(next));
      localStorage.setItem("active_pomodoro_end", String(next.end * 1000));
      localStorage.setItem("pomodoro_state", next.studying ? "study" : "pause");
      localStorage.setItem("pomodoro_final_cycle", String(next.cycle >= next.cycles));
      localStorage.setItem("pomodoro_paused_remaining", next.paused ? String(next.remaining) : "");
    } else {
      writeStorage(keyRef.current, null);
      for (const key of ["active_pomodoro_end", "active_pomodoro_start", "pomodoro_state", "pomodoro_final_cycle", "pomodoro_paused_remaining"]) {
        localStorage.removeItem(key);
      }
    }
    stateRef.current = next;
    setState(next);
    window.dispatchEvent(new window.Event("storage"));
  }

  async function flushPending() {
    if (!keyRef.current) return;
    if (flushing.current) {
      // A record added during a running flush must not wait for the 30s retry.
      flushAgain.current = true;
      return;
    }
    flushing.current = true;
    let saved = 0;
    try {
      const key = `${keyRef.current}:pending`;
      do {
        flushAgain.current = false;
        const records: FocusRecord[] = JSON.parse(localStorage.getItem(key) || "[]");
        for (const record of records) {
          await service.recordFocusSession(record);
          saved += 1;
          const current: FocusRecord[] = JSON.parse(localStorage.getItem(key) || "[]");
          writeStorage(key, JSON.stringify(current.filter(item => item.id !== record.id)));
        }
      } while (flushAgain.current);
    } catch (error) {
      setError(new Error(t("study:focus_save_error")));
    } finally {
      flushing.current = false;
      // Task time is computed from saved focus sessions: let pages refresh it now.
      if (saved > 0) window.dispatchEvent(new window.Event(FOCUS_RECORDED_EVENT));
    }
  }

  useEffect(() => {
    if (!enabled) return;
    audioRef.current = new Audio("/tracker/sounds/bell.mp3");
    try {
      keyRef.current = storageKey();
      const stored = localStorage.getItem(keyRef.current);
      if (stored) {
        const restored = parseTimerState(stored);
        publish(restored);
      } else {
        publish(null);
      }
      setReady(true);
      void flushPending();
    } catch (error) {
      setError(new Error(t("study:focus_restore_error")));
    }
    const sync = (event: StorageEvent) => {
      if (event.key === keyRef.current) {
        try {
          const restored = event.newValue ? parseTimerState(event.newValue) : null;
          stateRef.current = restored;
          setState(restored);
        } catch {
          setError(new Error(t("study:focus_restore_error")));
        }
      }
    };
    window.addEventListener("storage", sync);
    window.addEventListener("online", flushPending);
    const retry = window.setInterval(() => void flushPending(), 30000);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("online", flushPending);
      window.clearInterval(retry);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const interval = window.setInterval(onTimerFinish, 250);
    return () => window.clearInterval(interval);
  }, [enabled]);

  useEffect(() => {
    if (message === null) return;
    const timeout = window.setTimeout(() => setMessage(null), 30000);
    return () => window.clearTimeout(timeout);
  }, [message]);

  function newPhase(studySeconds: number, restSeconds: number, cycles: number, cycle = 1, ids = taskIds()): TimerState {
    studySeconds = Math.round(studySeconds);
    restSeconds = Math.round(restSeconds);
    const now = Date.now() / 1000;
    return {
      clock: { id: crypto.randomUUID(), plannedSeconds: studySeconds, intervals: [], runningSince: now },
      end: now + studySeconds, paused: false, remaining: studySeconds,
      studySeconds, restSeconds, cycle, cycles, studying: true,
      taskIds: [...ids],
    };
  }

  function recordPhase(current: TimerState) {
    if (!current.studying || !current.clock) return;
    const now = Date.now() / 1000;
    const record = finishFocus(current.clock, now, current.taskIds);
    if (record.intervals.length === 0) return;
    const key = `${keyRef.current}:pending`;
    const pending: FocusRecord[] = JSON.parse(localStorage.getItem(key) || "[]");
    if (!pending.some(item => item.id === record.id)) {
      writeStorage(key, JSON.stringify([...pending, record]));
      const minutes = record.intervals.reduce((sum, [a, b]) => sum + b - a, 0) / 60;
      if (minutes >= 1) {
        if (current.taskIds.length > 0) {
          // Persist the question so it survives leaving the Pomodoro page or a refresh.
          const confirmKey = `${keyRef.current}:confirm`;
          const waiting: number[] = JSON.parse(localStorage.getItem(confirmKey) || "[]");
          writeStorage(confirmKey, JSON.stringify([...new Set([...waiting, ...current.taskIds])]));
        }
        onSessionEnd(Math.floor(minutes), current.taskIds);
      }
    }
    void flushPending();
  }

  // Returns (and clears) the tasks whose completion still has to be confirmed.
  function takePendingConfirmation(): number[] {
    if (!keyRef.current) return [];
    const confirmKey = `${keyRef.current}:confirm`;
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(confirmKey) || "[]");
      localStorage.removeItem(confirmKey);
      return Array.isArray(ids) ? ids.filter((id): id is number => Number.isInteger(id) && id > 0) : [];
    } catch {
      localStorage.removeItem(confirmKey);
      return [];
    }
  }

  function onTimeSelected(studyMins: number, restMins: number, cycles: number) {
    if (!ready || stateRef.current) return;
    if (![studyMins, restMins].every(minutes => Number.isSafeInteger(Math.round(minutes * 60)) && minutes > 0)
      || !Number.isSafeInteger(cycles) || cycles <= 0
      || !Number.isFinite(new Date(Date.now() + studyMins * 60000).getTime())) {
      setError(new Error(t("study:timer_invalid_settings")));
      return;
    }
    publish(newPhase(studyMins * 60, restMins * 60, cycles));
    // A new session was started: the "start your next session" warning is fulfilled.
    localStorage.removeItem("streak_deadline");
    if (audioRef.current) audioRef.current.volume = 0;
    audioRef.current?.play().then(() => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.volume = 1;
      }
    }).catch(() => {
      if (audioRef.current) audioRef.current.volume = 1;
      // Browsers may require another user gesture before allowing sound.
    });
  }

  function onStopClick() {
    const current = stateRef.current;
    if (!current) return;
    recordPhase(current);
    publish(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    localStorage.setItem("streak_deadline", String(Date.now() + 300000));
    setMessage(null);
    onDismissBlock();
  }

  function onTimerFinish() {
    const current = stateRef.current;
    if (!current || current.paused || Date.now() / 1000 < current.end) return;
    recordPhase(current);
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      void audioRef.current.play().catch(() => setError(new Error(t("study:timer_sound_error"))));
    }
    if (current.studying) {
      const now = Date.now() / 1000;
      publish({ ...current, clock: null, studying: false, end: now + current.restSeconds, remaining: current.restSeconds });
      const messages = t("study:motivational_messages", { returnObjects: true }) as string[];
      setMessage(messages[Math.floor(Math.random() * messages.length)]);
    } else if (current.cycle < current.cycles) {
      publish(newPhase(current.studySeconds, current.restSeconds, current.cycles, current.cycle + 1, current.taskIds));
      setMessage(null);
    } else {
      publish(null);
      localStorage.setItem("streak_deadline", String(Date.now() + 300000));
      setMessage(null);
      onDismissBlock();
    }
  }

  function onPauseChange(paused: boolean) {
    const current = stateRef.current;
    if (!current || paused === current.paused) return;
    const now = Date.now() / 1000;
    if (paused) {
      publish({
        ...current, paused: true, remaining: Math.max(0, current.end - now),
        clock: current.clock ? pauseFocus(current.clock, now) : null,
      });
    } else {
      publish({
        ...current, paused: false, end: now + current.remaining,
        clock: current.clock ? { ...current.clock, runningSince: now } : null,
      });
    }
  }

  return {
    ready,
    takePendingConfirmation,
    timerStopDate: state ? new Date(state.end * 1000) : undefined,
    onTimeSelected, onStopClick, onTimerFinish, onPauseChange,
    paused: state?.paused ?? false,
    remainingSeconds: state?.remaining ?? 0,
    motivationalMessage: message,
    currentCycle: state?.cycle ?? 1,
    totalCycles: state?.cycles ?? 1,
    isStudyPhase: state?.studying ?? true,
    sessionTaskIds: state?.taskIds ?? [],
  };
}
