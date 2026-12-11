import { toKSTDateString } from "../../schedules/utils/kst.ts";

export type BoardMember = {
  id: number;
  studentId: string;
  name: string;
  status: string;
  version: number;
  recurring: boolean;
  cancelled?: boolean;
};
export type AdminSession = {
  program: number;
  title: string;
  teacher: string;
  date: string;
  start: string;
  end: string;
  capacity: number;
  booked: number;
  remaining: number;
  regular: boolean;
  members: BoardMember[];
};
export const clock = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
export function addDays(day: string, n: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
export function monday(day: string) {
  return addDays(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
}
export function validDay(value: string | null, fallback: string) {
  if (
    !value ||
    value < "2000-01-01" ||
    value > "2100-12-31" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  )
    return fallback;
  const d = new Date(value + "T00:00:00+09:00");
  return Number.isFinite(+d) && toKSTDateString(d) === value ? value : fallback;
}
export const sessionKey = (s: AdminSession) =>
  [s.program, s.start, s.end].join("|");
export const sessionHref = (s: AdminSession, view = "week") =>
  "/admin/schedules?" +
  new URLSearchParams({ date: s.date, view, session: sessionKey(s) });
export const attHref = (s: AdminSession) =>
  "/admin/attendance?" +
  new URLSearchParams({ date: s.date, session: sessionKey(s) });
export function phase(s: AdminSession, now: string) {
  return s.end <= now ? "종료" : s.start <= now ? "진행 중" : "예정";
}
export function homeCards(
  sessions: AdminSession[],
  today: string,
  now: string,
) {
  const live = sessions.find((s) => phase(s, now) === "진행 중"),
    future = sessions.filter((s) => s.start > now),
    ended = sessions.filter((s) => s.date === today && s.end <= now).reverse();
  const hero = live ?? future[0];
  const upcoming = future.filter((s) => s !== hero);
  const pending = ended.filter((s) =>
    s.members.some((m) => m.status === "PENDING"),
  );
  const recent =
    live && upcoming.some((s) => s.date === today)
      ? ended.slice(0, 1)
      : pending.slice(0, upcoming.length ? 1 : 2);
  return {
    hero,
    pair: [...recent, ...upcoming.slice(0, 2 - recent.length)].sort((a, b) =>
      a.start.localeCompare(b.start),
    ),
    panel:
      live ?? future.find((s) => s.date === today) ?? pending[0] ?? future[0],
  };
}
