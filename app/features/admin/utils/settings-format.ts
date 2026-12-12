import { toKST } from "../../schedules/utils/kst.ts";

/**
 * Allowed class lengths are no longer edited on the settings screen (design:
 * "허용 수업 길이" removed), but the class_defaults section still posts the
 * stored list. Keep it untouched and only add the chosen default when it is
 * missing, as the old +30분/+1시간 chips did.
 */
export function allowedLengthsWithDefault(
  saved: number[],
  defaultMinutes: number,
) {
  return saved.includes(defaultMinutes) || !Number.isInteger(defaultMinutes)
    ? saved
    : [...saved, defaultMinutes];
}

/** "11/17" — the canvas shows the bookable range as M/D in Korea time. */
export function monthDay(date: Date) {
  const { month, day } = toKST(date);
  return `${month + 1}/${day}`;
}
