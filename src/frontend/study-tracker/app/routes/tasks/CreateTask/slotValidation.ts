import type { SlotToWorkDto } from "~/service/output_dtos";

export function localDateFromInput(dateString: string): Date {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** An end time earlier than the start (e.g. 21:00 → 00:00) means the slot ends the next day. */
export function endsNextDay(
  startTime: string | undefined,
  endTime: string | undefined,
): boolean {
  if (!startTime || !endTime) return false;
  return endTime < startTime;
}

/** Only an empty (zero-length) range is invalid; overnight ranges end the next day. */
export function isTimeRangeInvalid(
  startTime: string | undefined,
  endTime: string | undefined,
): boolean {
  if (!startTime || !endTime) return false;
  return endTime === startTime;
}

export function isSlotRangeInvalid(slot: SlotToWorkDto): boolean {
  return slot.end.getTime() <= slot.start.getTime();
}

export function hasInvalidSlotRanges(slots: SlotToWorkDto[]): boolean {
  return slots.some(isSlotRangeInvalid);
}
