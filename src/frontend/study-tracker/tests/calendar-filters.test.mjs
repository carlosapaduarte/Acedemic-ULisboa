import test from "node:test";
import assert from "node:assert/strict";
import { eventHasClassTag, filterCalendarEvents, isPredefinedClassTag } from "../app/routes/calendar/calendarFilters.ts";

const userTags = [
  { id: "1", name_pt: "Estudo", name_en: "Study", user_id: 7, is_custom: false, is_uc: false },
  { id: "2", name_pt: "Aula", name_en: "Class", user_id: 7, is_custom: false, is_uc: false },
  { id: "3", name_pt: "Aula", name_en: "Aula", user_id: 7, is_custom: false, is_uc: true },
  { id: "4", name_pt: "Aulas extra", name_en: "Classes", user_id: 7, is_custom: true, is_uc: false },
];
const tag = id => ({ ...userTags.find(item => item.id === String(id)), id });
const event = (id, tags, recurrence = {}) => ({ id, resource: { tags, ...recurrence } });

const events = [
  event("class-once", [tag(2)]),
  event("class-weekly", [tag(1), tag(2)], { everyWeek: true }),
  event("study-daily", [tag(1)], { everyDay: true }),
  event("uc-named-aula", [tag(3)], { everyWeek: true }),
  event("custom-classes", [tag(4)]),
  event("untagged", []),
  event("no-resource-tags", undefined),
];
const ids = list => list.map(item => item.id);

test("only the predefined Aula tag counts as a class", () => {
  assert.deepEqual(userTags.filter(isPredefinedClassTag).map(item => item.id), ["2"]);
});

test("classes only keeps events with the predefined Aula tag, whatever the tag shape", () => {
  assert.deepEqual(ids(filterCalendarEvents(events, new Set(["classes_only"]), userTags)), ["class-once", "class-weekly"]);
  assert.equal(eventHasClassTag(["2"], userTags), true);
  assert.equal(eventHasClassTag([2], userTags), true);
  assert.equal(eventHasClassTag(["Aula"], userTags), false);
  assert.equal(eventHasClassTag([null, undefined], userTags), false);
});

test("classes only still recognises Aula while user tags are unavailable", () => {
  assert.deepEqual(ids(filterCalendarEvents(events, new Set(["classes_only"]), [])), ["class-once", "class-weekly"]);
});

test("recurring only keeps daily and weekly events", () => {
  assert.deepEqual(ids(filterCalendarEvents(events, new Set(["recurring_only"]), userTags)), ["class-weekly", "study-daily", "uc-named-aula"]);
});

test("combined filters require both conditions and no filter keeps everything", () => {
  assert.deepEqual(ids(filterCalendarEvents(events, new Set(["classes_only", "recurring_only"]), userTags)), ["class-weekly"]);
  assert.equal(filterCalendarEvents(events, new Set(), userTags), events);
  assert.equal(filterCalendarEvents(events, "all", userTags), events);
});
