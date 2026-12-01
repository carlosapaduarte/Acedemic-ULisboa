import type { Task, Event, DailyEnergyStatus } from "~/service/service";

export function weekRange(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  const thursday = new Date(start);
  thursday.setDate(start.getDate() + 3);
  const year = thursday.getFullYear();
  const first = new Date(year, 0, 4);
  first.setHours(0, 0, 0, 0);
  first.setDate(first.getDate() - (first.getDay() + 6) % 7);
  // Use calendar dates in UTC to avoid DST changing the week number.
  const days = (Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
    - Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) / 86400000;
  return { start, end, year, week: 1 + Math.round(days / 7) };
}

export function flattenTasks(tasks: Task[]): Task[] {
  const result = new Map<number, Task>();
  function visit(task: Task) {
    if (result.has(task.id)) return;
    result.set(task.id, task);
    task.subTasks.forEach(visit);
  }
  tasks.forEach(visit);
  return [...result.values()];
}

export function completedTasks(tasks: Task[], start: Date, end: Date) {
  return flattenTasks(tasks).filter(task => {
    if (task.data.status !== "completed" || !task.data.completed_at) return false;
    const date = new Date(task.data.completed_at);
    return date >= start && date < end;
  });
}

export function localDay(date: Date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function weeklyOccurrences(events: Event[], start: Date, end: Date): Event[] {
  const occurrences: Event[] = [];
  for (const event of events) {
    if (!event.isActive) continue;
    const duration = event.endDate.getTime() - event.startDate.getTime();
    if (!Number.isFinite(duration) || duration <= 0) continue;
    const add = (date: Date) => {
      if (event.everyDay || event.everyWeek) {
        const recurrenceStart = event.recurrenceStart ?? event.startDate;
        if (date < event.startDate || date < recurrenceStart) return;
        if (event.recurrenceEnd) {
          const lastDay = new Date(event.recurrenceEnd);
          lastDay.setHours(23, 59, 59, 999);
          if (date > lastDay) return;
        }
      }
      const occurrenceEnd = date.getTime() + duration;
      if (date >= end || occurrenceEnd <= start.getTime()) return;
      occurrences.push({
        ...event,
        startDate: new Date(Math.max(date.getTime(), start.getTime())),
        endDate: new Date(Math.min(occurrenceEnd, end.getTime())),
      });
    };
    if (!event.everyDay && !event.everyWeek) {
      add(event.startDate);
      continue;
    }
    // Include occurrences starting before Monday but overlapping the week.
    const cursor = new Date(start.getTime() - duration);
    cursor.setHours(event.startDate.getHours(), event.startDate.getMinutes(), event.startDate.getSeconds(), event.startDate.getMilliseconds());
    for (; cursor < end; cursor.setDate(cursor.getDate() + 1)) {
      if (event.everyDay || cursor.getDay() === event.startDate.getDay()) add(new Date(cursor));
    }
  }
  return occurrences;
}

export function energyTimeline(history: DailyEnergyStatus[], now: Date): DailyEnergyStatus[] {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const first = new Date(today);
  first.setDate(first.getDate() - 29);
  const logs = new Map<string, DailyEnergyStatus>();
  for (const log of [...history].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    if (log.date > now || log.level === null) continue;
    logs.set(localDay(log.date), log);
  }

  const recorded = history.filter(log => log.date <= now && log.level !== null);
  if (!recorded.some(log => log.date >= first)) return [];
  // Days before the user's very first record are hidden instead of shown as blanks.
  const start = new Date(Math.max(first.getTime(), Math.min(...recorded.map(log => log.date.getTime()))));
  start.setHours(0, 0, 0, 0);
  const days: DailyEnergyStatus[] = [];
  for (const date = new Date(start); date <= today; date.setDate(date.getDate() + 1)) {
    const day = new Date(date);
    days.push(logs.get(localDay(day)) ?? { date: day, level: null, label: "no_record", emotions: [], impacts: [] });
  }
  return days;
}

export function energyInsights(history: DailyEnergyStatus[]) {
  const validLogs = history.filter(log => log.level !== null).sort((a, b) => a.date.getTime() - b.date.getTime());
  if (!validLogs.length) return null;
  const top = (logs: DailyEnergyStatus[]) => {
    const counts = new Map<string, number>();
    for (const log of logs) {
      for (const impact of new Set(log.impacts ?? [])) counts.set(impact, (counts.get(impact) ?? 0) + 1);
    }
    const sorted = [...counts].sort((a, b) => b[1] - a[1]);
    return sorted.length && sorted[0][1] >= 2 && sorted[0][1] !== sorted[1]?.[1] ? sorted[0][0] : null;
  };
  const negative = validLogs.filter(log => log.level !== null && log.level <= 2);
  const positive = validLogs.filter(log => log.level !== null && log.level >= 4);
  const barrier = top(negative);
  const later = barrier ? positive.find(log => log.impacts?.includes(barrier)
    && negative.some(old => old.date < log.date && old.impacts?.includes(barrier))) : undefined;
  return {
    facilitator: top(positive),
    barrier,
    resilienceEvent: later && barrier ? { date: later.date, impact: barrier } : null,
    hasData: validLogs.length >= 3,
    sampleSize: validLogs.length,
  };
}
