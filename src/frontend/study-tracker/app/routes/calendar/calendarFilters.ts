import type { Tag } from "~/service/service";

export type CalendarFilter = "classes_only" | "recurring_only";

type EventTag = string | { id?: string | number | null; name_pt?: string | null; is_uc?: boolean } | null | undefined;

type FilterableEvent = {
  resource?: { tags?: EventTag[]; everyDay?: boolean; everyWeek?: boolean };
};

const CLASS_TAG_NAME_PT = "Aula";

// The predefined "Aula" tag cannot be renamed or deleted, so it is identified by being a non-custom, non-UC tag with that name.
export function isPredefinedClassTag(tag: Tag) {
  return tag.is_custom !== true && !tag.is_uc && tag.name_pt === CLASS_TAG_NAME_PT;
}

export function eventHasClassTag(tags: EventTag[] = [], userTags: Tag[] = []) {
  const classTagIds = new Set(userTags.filter(isPredefinedClassTag).map(tag => String(tag.id)));
  return tags.some(tag => {
    if (tag === null || tag === undefined) return false;
    if (typeof tag !== "object") return classTagIds.has(String(tag));
    if (tag.id !== null && tag.id !== undefined && classTagIds.has(String(tag.id))) return true;
    // Fallback while the user's tags are unavailable.
    return classTagIds.size === 0 && !tag.is_uc && tag.name_pt === CLASS_TAG_NAME_PT;
  });
}

export function isRecurringEvent(event: FilterableEvent) {
  return Boolean(event.resource?.everyDay || event.resource?.everyWeek);
}

export function filterCalendarEvents<T extends FilterableEvent>(
  events: T[],
  filters: "all" | Iterable<unknown>,
  userTags: Tag[],
): T[] {
  if (filters === "all") return events;
  const active = new Set(filters);
  if (active.size === 0) return events;
  return events.filter(event => {
    if (active.has("classes_only") && !eventHasClassTag(event.resource?.tags, userTags)) return false;
    if (active.has("recurring_only") && !isRecurringEvent(event)) return false;
    return true;
  });
}
