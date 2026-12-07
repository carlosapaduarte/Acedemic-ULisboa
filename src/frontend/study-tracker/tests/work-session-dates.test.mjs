import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  endsNextDay,
  formatSlotDuration,
  hasInvalidSlotRanges,
  isTimeRangeInvalid,
  localDateFromInput,
  slotFromInputs,
} from "../app/routes/tasks/CreateTask/slotValidation.ts";

test("past and future sessions are valid when the end follows the start", () => {
  const today = new Date();
  for (const date of [new Date(2001, 1, 3), today, new Date(2099, 11, 1)]) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0);
    const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 1);
    assert.equal(isTimeRangeInvalid("09:15", "10:30"), false);
    assert.equal(hasInvalidSlotRanges([{ start, end }]), false);
    assert.equal(hasInvalidSlotRanges([{ start: end, end: start }]), true);
    assert.equal(hasInvalidSlotRanges([{ start, end: start }]), true);
  }
  assert.equal(isTimeRangeInvalid("10:30", "09:15"), false);
  assert.equal(endsNextDay("21:00", "00:00"), true);
  assert.equal(endsNextDay("09:15", "10:30"), false);
  assert.equal(isTimeRangeInvalid("09:15", "09:15"), true);
});

test("date-only display retains the selected calendar day in different time zones", () => {
  for (const timezone of ["America/Los_Angeles", "Europe/Lisbon", "Pacific/Auckland"]) {
    const result = spawnSync(process.execPath, [
      "--input-type=module", "-e",
      `import { localDateFromInput } from ${JSON.stringify(new URL("../app/routes/tasks/CreateTask/slotValidation.ts", import.meta.url).href)};
       const d = localDateFromInput("2025-01-02");
       if (d.getFullYear() !== 2025 || d.getMonth() !== 0 || d.getDate() !== 2) process.exit(1);`,
    ], { env: { ...process.env, TZ: timezone }, encoding: "utf8" });
    assert.equal(result.status, 0, `${timezone}: ${result.stderr}`);
  }
  assert.equal(localDateFromInput("2025-01-02").getDate(), 2);
});

test("overnight slot duration is formatted for the warning", () => {
  assert.equal(formatSlotDuration("21:00", "00:00"), "3h");
  assert.equal(formatSlotDuration("23:30", "01:00"), "1h 30min");
  assert.equal(formatSlotDuration("21:00", "20:00"), "23h");
  assert.equal(formatSlotDuration("10:00", "10:45"), "45min");
});

test("an overnight slot built from the form ends the next day and is valid", () => {
  const slot = slotFromInputs("2026-12-08", "23:00", "01:00");
  assert.equal(slot.start.getDate(), 8);
  assert.equal(slot.end.getDate(), 9);
  assert.equal(slot.end.getHours(), 1);
  assert.equal((slot.end - slot.start) / 60000, 120);
  assert.equal(hasInvalidSlotRanges([slot]), false);
  const sameDay = slotFromInputs("2026-12-08", "09:00", "10:30");
  assert.equal(sameDay.end.getDate(), 8);
  assert.equal(slotFromInputs("", "09:00", "10:00"), undefined);
});
