/**
 * Display helpers for the concept-6 student screens (list, detail, dialogs).
 * Pure formatting only: no date math that changes stored values.
 */

const KST = "Asia/Seoul";

export function formatStudentPhone(value: string | null | undefined) {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) {
    return digits.replace(/(\d{3})(\d{4})(\d{4})/, "$1-$2-$3");
  }
  if (digits.length === 10) {
    return digits.startsWith("02")
      ? digits.replace(/(\d{2})(\d{4})(\d{4})/, "$1-$2-$3")
      : digits.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3");
  }
  return value;
}

/** "2027-02-28" → "2/28" */
export function monthDay(value: string) {
  const [, m, d] = value.slice(0, 10).split("-");
  return `${Number(m)}/${Number(d)}`;
}

function kstParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: KST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export function kstWeekday(date: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    weekday: "short",
  }).format(date);
}

/** KST "11/18" */
export function kstMonthDay(date: Date | string) {
  const p = kstParts(new Date(date));
  return `${Number(p.month)}/${Number(p.day)}`;
}

/** KST "2026-11-18" */
export function kstIsoDay(date: Date | string) {
  const p = kstParts(new Date(date));
  return `${p.year}-${p.month}-${p.day}`;
}

/** KST "15:00" (24h) */
export function kstTime(date: Date | string) {
  const p = kstParts(new Date(date));
  return `${p.hour}:${p.minute}`;
}

/** KST "15:00–18:00" */
export function kstTimeRange(start: Date | string, end: Date | string) {
  return `${kstTime(start)}–${kstTime(end)}`;
}

export type StudentStatusTone = "ok" | "off" | "bad";

/** Status pill for a student. A NORMAL student whose course starts later is "수강 예정". */
export function studentStatus(
  state: string,
  classStartDate: string | null | undefined,
  today: string,
): { label: string; tone: StudentStatusTone } {
  if (state === "DELETED") return { label: "탈퇴", tone: "bad" };
  if (state === "GRADUATE") return { label: "수강 종료", tone: "off" };
  if (classStartDate && classStartDate > today)
    return { label: "수강 예정", tone: "off" };
  return { label: "수강 중", tone: "ok" };
}

export const studentStateLabels: Record<string, string> = {
  NORMAL: "수강 중",
  GRADUATE: "수강 종료",
  DELETED: "탈퇴",
};

/** Today in KST as YYYY-MM-DD. */
export function kstToday(now = new Date()) {
  return kstIsoDay(now);
}

/** "https://lestly.app/invite/3f9a8d2c41e07b5a9c21" → "lestly.app/invite/3f9a…c21" (display only). */
export function shortInviteUrl(url: string) {
  const bare = url.replace(/^[a-z]+:\/\//i, "");
  const cut = bare.lastIndexOf("/") + 1;
  const token = bare.slice(cut);
  return token.length > 10
    ? `${bare.slice(0, cut)}${token.slice(0, 4)}…${token.slice(-3)}`
    : bare;
}
