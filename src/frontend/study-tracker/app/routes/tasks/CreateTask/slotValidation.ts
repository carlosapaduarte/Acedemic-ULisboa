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

/** Duration of a start/end time pair as "Xh Ymin", wrapping past midnight. */
export function formatSlotDuration(
  startTime: string | undefined,
  endTime: string | undefined,
): string {
  if (!startTime || !endTime) return "";
  const toMinutes = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
  };
  const total = (toMinutes(endTime) - toMinutes(startTime) + 24 * 60) % (24 * 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}min`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}min`;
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
