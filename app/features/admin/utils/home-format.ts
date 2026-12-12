import { type AdminSession, addDays } from "./session-board";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-11-23" → "11/23" */
export function md(day: string) {
  return +day.slice(5, 7) + "/" + +day.slice(8, 10);
}

/** "2026-11-23" → "11/23(월)" */
export function mdw(day: string) {
  return (
    md(day) + "(" + WEEKDAYS[new Date(day + "T12:00:00Z").getUTCDay()] + ")"
  );
}

/** Relative labels for the next two days in the home cards. */
export function relDay(day: string, today: string) {
  if (day === addDays(today, 1)) return "내일";
  return day === addDays(today, 2) ? "모레" : null;
}

/** Week range: "11/16 – 22" (same month) or "11/30 – 12/6". `tight` drops the spaces. */
export function weekRange(first: string, tight = false) {
  const last = addDays(first, 6);
  const end =
    last.slice(5, 7) === first.slice(5, 7) ? String(+last.slice(8)) : md(last);
  return md(first) + (tight ? "–" : " – ") + end;
}

/** "한소리 12/09 · 강유진 12/16" → "한소리 12/9 · 강유진 12/16" (drops zero padding). */
export function unpadDates(value: string) {
  return value.replace(/\b0?(\d{1,2})\/0?(\d{1,2})\b/g, "$1/$2");
}

export const pendingOf = (s: AdminSession) =>
  s.members.filter((m) => m.status === "PENDING");
export const presentOf = (s: AdminSession) =>
  s.members.filter((m) => m.status === "PRESENT");
