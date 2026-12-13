// Short Korean (Asia/Seoul) labels used by the attendance screen (design 6).
import type { AttendanceStatus } from "./attendance.ts";

const WEEKDAYS = "일월화수목금토";
const KST_OFFSET = 9 * 3600000;

function kst(iso: string) {
  const d = new Date(Date.parse(iso) + KST_OFFSET);
  return {
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: WEEKDAYS[d.getUTCDay()],
    time: `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`,
  };
}

/** Plain status labels (history, "이전" column): 미확인 / 출석 / 결석. */
export const attendanceShortLabels: Record<AttendanceStatus, string> = {
  PENDING: "미확인",
  PRESENT: "출석",
  ABSENT: "결석",
};

export const shortStatus = (status: string) =>
  attendanceShortLabels[status as AttendanceStatus] ?? status;

/** "10:00" */
export const kstTime = (iso: string) => kst(iso).time;

/** "10:00–12:00" */
export const kstTimeRange = (start: string, end: string) =>
  `${kstTime(start)}–${kstTime(end)}`;

/** "11/17" */
export function kstMonthDay(iso: string) {
  const { month, day } = kst(iso);
  return `${month}/${day}`;
}

/** "11/17(화)" */
export function kstMonthDayWeekday(iso: string) {
  const { month, day, weekday } = kst(iso);
  return `${month}/${day}(${weekday})`;
}

/** "11/17 12:05" */
export function kstStamp(iso: string) {
  const { month, day, time } = kst(iso);
  return `${month}/${day} ${time}`;
}

/** Civil date "2026-11-17" → weekday index (Sunday = 0). */
export const civilWeekday = (date: string) =>
  new Date(`${date}T00:00:00Z`).getUTCDay();

/** "2026-11-17 (화)" */
export const civilDateLabel = (date: string) =>
  `${date} (${WEEKDAYS[civilWeekday(date)]})`;

/** "11월 17일 화요일" */
export function civilLongLabel(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일 ${WEEKDAYS[civilWeekday(date)]}요일`;
}

export function civilAddDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000)
    .toISOString()
    .slice(0, 10);
}

/** One week of selectable dates on either side of the active attendance day. */
export function attendanceStripDays(date: string) {
  return Array.from({ length: 15 }, (_, i) => civilAddDays(date, i - 7)).filter(
    (day) => day >= "2000-01-01" && day <= "2100-12-31",
  );
}
