import test from "node:test";
import assert from "node:assert/strict";
import { elapsedFocus, finishFocus, pauseFocus } from "../app/routes/pomodoro/focusClock.ts";
import { weekRange, completedTasks, weeklyOccurrences, energyTimeline, energyInsights } from "../app/routes/statistics/calculations.ts";

const clock = { id: "session", plannedSeconds: 3000, intervals: [], runningSince: 1000 };
const seconds = record => record.intervals.reduce((sum, [a, b]) => sum + b - a, 0);

test("50-minute session stopped at 25 records 25, not 50", () => {
  const record = finishFocus(clock, 2500, [1, 1, 2]);
  assert.equal(seconds(record), 1500);
  assert.equal(record.completed, false);
  assert.deepEqual(record.task_ids, [1, 2]);
});
test("pause and restored clock exclude paused time", () => {
  const paused = JSON.parse(JSON.stringify(pauseFocus(clock, 1600)));
  assert.equal(elapsedFocus(paused, 5000), 600);
  const resumed = { ...paused, runningSince: 5000 };
  assert.equal(seconds(finishFocus(resumed, 5600, [])), 1200);
});
test("late expiry is capped and completed end time is stable", () => {
  const a = finishFocus(clock, 8000, []);
  const b = finishFocus(clock, 9000, []);
  assert.equal(seconds(a), 3000);
  assert.equal(a.completed, true);
  assert.deepEqual(a, b);
  assert.equal(a.ended_at, 4000);
});
test("zero and sub-minute durations are not rounded up", () => {
  assert.equal(seconds(finishFocus(clock, 1000, [])), 0);
  assert.equal(seconds(finishFocus(clock, 1030, [])), 30);
});
test("Monday-Sunday uses ISO year at New Year", () => {
  const range = weekRange(new Date(2021, 0, 1));
  assert.equal(range.year, 2020);
  assert.equal(range.week, 53);
  assert.equal(range.start.getDay(), 1);
  assert.equal(range.end.getDay(), 1);
  assert.equal(weekRange(new Date(2021, 0, 4)).week, 1);
});
test("nested tasks deduplicate IDs and use exclusive end and current status", () => {
  const { start, end } = weekRange(new Date(2026, 10, 30));
  const task = (id, date, status = "completed", subTasks = []) => ({ id, data: { status, completed_at: date }, subTasks });
  const child = task(2, start.toISOString());
  const tasks = [task(1, start.toISOString(), "completed", [child]), child,
    task(3, end.toISOString()), task(4, start.toISOString(), "pending")];
  assert.deepEqual(completedTasks(tasks, start, end).map(task => task.id), [1, 2]);
});
test("calendar excludes inactive, clips cross-week events and includes same-day recurrence start", () => {
  const { start, end } = weekRange(new Date(2026, 10, 30));
  const date = new Date(start); date.setHours(10);
  const event = { id: 1, isActive: true, startDate: date, endDate: new Date(+date + 3600000), everyDay: true, everyWeek: false, recurrenceStart: date };
  assert.equal(weeklyOccurrences([event], start, end).length, 7);
  assert.equal(weeklyOccurrences([{ ...event, isActive: false }], start, end).length, 0);
  const cross = { ...event, everyDay: false, startDate: new Date(+start - 1800000), endDate: new Date(+start + 1800000) };
  const result = weeklyOccurrences([cross], start, end);
  assert.equal(+result[0].startDate, +start);
  assert.equal(+result[0].endDate - +result[0].startDate, 1800000);
});
test("weekly recurrence ends at its exact recurrence end and never before template", () => {
  const { start, end } = weekRange(new Date(2026, 10, 30));
  const date = new Date(start); date.setHours(10);
  const event = { isActive: true, startDate: date, endDate: new Date(+date + 3600000), everyWeek: true, everyDay: false, recurrenceEnd: date };
  assert.equal(weeklyOccurrences([event], start, end).length, 1);
  assert.equal(weeklyOccurrences([{ ...event, startDate: new Date(+date + 86400000 * 7) }], start, end).length, 0);
});
const log = (date, level, impacts = []) => ({ date, level, impacts, emotions: [], label: "test" });
test("energy starts at the first record, latest per day, never future", () => {
  const now = new Date(2026, 10, 30, 18);
  const timeline = energyTimeline([log(new Date(2026, 10, 30, 9), 1), log(new Date(2026, 10, 30, 12), 5), log(new Date(2026, 11, 1), 2)], now);
  assert.equal(timeline.length, 1);
  assert.equal(timeline.at(-1).level, 5);
  assert.equal(timeline[0].date.getDate(), 30);
});
test("energy shows empty days only after the first record, up to 30 days", () => {
  const now = new Date(2026, 10, 30, 18);
  const timeline = energyTimeline([log(new Date(2026, 10, 27, 9), 4), log(new Date(2026, 10, 30, 9), 3)], now);
  assert.deepEqual(timeline.map(day => day.level), [4, null, null, 3]);
  const old = energyTimeline([log(new Date(2026, 8, 1), 2), log(new Date(2026, 10, 30), 3)], now);
  assert.equal(old.length, 30);
  assert.equal(+old[0].date, +new Date(2026, 10, 1));
});
test("energy associations need repeated unique impacts and no top tie", () => {
  const logs = [log(new Date(2026, 10, 1), 5, ["study", "study"]),
    log(new Date(2026, 10, 2), 5, ["sleep"]), log(new Date(2026, 10, 3), 3)];
  assert.equal(energyInsights(logs).facilitator, null);
  logs[1].impacts = ["study"];
  assert.equal(energyInsights(logs).facilitator, "study");
  assert.equal(energyInsights(logs.slice(0, 1)).hasData, false);
});
test("positive energy must follow, not precede, negative context", () => {
  const logs = [log(new Date(2026, 10, 1), 5, ["study"]),
    log(new Date(2026, 10, 2), 1, ["study"]), log(new Date(2026, 10, 3), 1, ["study"])];
  assert.equal(energyInsights(logs).resilienceEvent, null);
  logs.push(log(new Date(2026, 10, 4), 5, ["study"]));
  assert.equal(+energyInsights(logs).resilienceEvent.date, +logs[3].date);
});
