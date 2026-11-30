export type FocusRecord = {
  id: string;
  ended_at: number;
  planned_seconds: number;
  completed: boolean;
  intervals: [number, number][];
  task_ids: number[];
};

export type FocusClock = {
  id: string;
  plannedSeconds: number;
  intervals: [number, number][];
  runningSince: number | null;
};

export function elapsedFocus(clock: FocusClock, now: number): number {
  const saved = clock.intervals.reduce((total, [start, end]) => total + end - start, 0);
  return Math.min(clock.plannedSeconds, saved + (
    clock.runningSince === null ? 0 : Math.max(0, now - clock.runningSince)
  ));
}

export function pauseFocus(clock: FocusClock, now: number): FocusClock {
  if (clock.runningSince === null) return clock;
  const saved = clock.intervals.reduce((total, [start, end]) => total + end - start, 0);
  const end = Math.min(now, clock.runningSince + clock.plannedSeconds - saved);
  return {
    ...clock,
    runningSince: null,
    intervals: end > clock.runningSince
      ? [...clock.intervals, [clock.runningSince, end]]
      : clock.intervals,
  };
}

export function finishFocus(clock: FocusClock, now: number, taskIds: number[]): FocusRecord {
  const stopped = pauseFocus(clock, now);
  const seconds = elapsedFocus(stopped, now);
  const completed = seconds >= clock.plannedSeconds - 0.001;
  return {
    id: clock.id,
    ended_at: completed ? stopped.intervals.at(-1)![1] : now,
    planned_seconds: clock.plannedSeconds,
    completed,
    intervals: stopped.intervals, task_ids: [...new Set(taskIds)].sort((a, b) => a - b),
  };
}
