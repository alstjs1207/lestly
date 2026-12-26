import { toKSTDateString } from "../../schedules/utils/kst.ts";

export type BoardMember = {
  id: number;
  studentId: string;
  name: string;
  status: string;
  version: number;
  recurring: boolean;
  cancelled?: boolean;
  lessonPassId?: string | null;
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
  closure?: { action: "suspend" | "move_all"; destination: string | null };
  members: BoardMember[];
};
const clockFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
});
export const clock = (value: string) => clockFormatter.format(new Date(value));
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
export const sessionGroupKey = (s: AdminSession) =>
  [s.program, s.date, clock(s.start)].join("|");

export function groupClosure(slots: AdminSession[]) {
  if (!slots.length || !slots.every((s) => s.closure)) return "";
  return slots.every((s) => s.closure?.action === slots[0].closure?.action)
    ? closureLabel(slots[0])
    : "닫힘";
}

export function groupOccupancy(sessions: AdminSession[]) {
  return {
    capacity: sessions[0].capacity,
    booked: sessions.reduce((n, s) => n + s.booked, 0),
    remaining: sessions.every((s) => s.closure)
      ? 0
      : Math.min(...sessions.filter((s) => !s.closure).map((s) => s.remaining)),
  };
}

export const sessionHref = (s: AdminSession, view = "week") =>
  "/admin/schedules?" +
  new URLSearchParams({ date: s.date, view, session: sessionKey(s) });
export const attHref = (s: AdminSession) =>
  "/admin/attendance?" +
  new URLSearchParams({ date: s.date, session: sessionKey(s) });
export function closureLabel(s: AdminSession) {
  return s.closure ? (s.closure.action === "suspend" ? "휴강" : "이동") : "";
}
export function phase(s: AdminSession, now: string) {
  if (s.closure) return closureLabel(s);
  return s.end <= now ? "종료" : s.start <= now ? "진행 중" : "예정";
}
export type BoardProgram = {
  id: number;
  title: string;
  active: boolean;
  weeklyStarts: string[] | null;
  durationMinutes: number;
};

type WeekRow = {
  program: number;
  title: string;
  label: string;
  cells: Map<string, AdminSession[]>;
};

/** Keep timetable labels separate from the sessions that can open a roster. */
export function weekRows(
  sessions: AdminSession[],
  dates: string[],
  programs: BoardProgram[] = [],
) {
  const rows = new Map<string, WeekRow>();
  const startsByProgram = new Map<number, Set<string>>();
  for (const p of programs) {
    if (p.active) startsByProgram.set(p.id, new Set(p.weeklyStarts ?? []));
  }
  const weekdays = new Map(
    dates.map((date) => [date, new Date(date + "T12:00:00Z").getUTCDay()]),
  );
  function row(program: number, title: string, start: string) {
    const key = [program, start].join("|");
    let result = rows.get(key);
    if (!result) {
      result = { program, title, label: start, cells: new Map() };
      rows.set(key, result);
    }
    return result;
  }
  for (const s of sessions) {
    const weekday = weekdays.get(s.date);
    if (weekday === undefined) continue;
    const start = clock(s.start);
    let starts = startsByProgram.get(s.program);
    if (!starts) {
      starts = new Set();
      startsByProgram.set(s.program, starts);
    }
    starts.add(weekday + "@" + start);
    const { cells } = row(s.program, s.title, start);
    const cell = cells.get(s.date);
    if (cell) cell.push(s);
    else cells.set(s.date, [s]);
  }
  for (const p of programs) {
    if (!p.active) continue;
    for (const entry of p.weeklyStarts ?? []) {
      row(p.id, p.title, entry.slice(2));
    }
    // A class using common booking hours has no fixed session time.
    if (!startsByProgram.get(p.id)?.size) row(p.id, p.title, "");
  }
  return [...rows.entries()].sort(
    ([, a], [, b]) =>
      (startsByProgram.get(b.program)?.size ?? 0) -
        (startsByProgram.get(a.program)?.size ?? 0) ||
      a.title.localeCompare(b.title, "ko") ||
      a.program - b.program ||
      a.label.localeCompare(b.label),
  );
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
  // Canvas rules: live + later today → latest ended; live as today's last →
  // up to two ended with pending attendance; otherwise one pending ended.
  const recent =
    live && upcoming.some((s) => s.date === today)
      ? ended.slice(0, 1)
      : pending.slice(0, live || !upcoming.length ? 2 : 1);
  return {
    hero,
    pair: [...recent, ...upcoming.slice(0, 2 - recent.length)].sort((a, b) =>
      a.start.localeCompare(b.start),
    ),
    panel:
      live ?? future.find((s) => s.date === today) ?? pending[0] ?? future[0],
  };
}

/** Teacher label used on boards and rosters: "김하린" → "김하린 강사". */
export function teacherLabel(name: string) {
  const value = name.trim();
  if (!value) return "강사 미지정";
  return value.endsWith("강사") || value.endsWith("미지정")
    ? value
    : value + " 강사";
}

/**
 * Class colour tone for dots, board rows and timeline blocks.
 * Programs have no colour column, so the tone cycles by program id:
 * odd ids → "water" (#a9b4ee), even ids → "draw" (#57524e).
 * Render as `dot ${classTone(id)}` or `var(${classToneVar(id)})`.
 */
export const CLASS_TONES = ["water", "draw"] as const;
export type ClassTone = (typeof CLASS_TONES)[number];
export function classTone(program: number): ClassTone {
  const index = Math.abs(Math.trunc(program) - 1) % CLASS_TONES.length;
  return CLASS_TONES[Number.isFinite(index) ? index : 0];
}
export const classToneVar = (program: number) => "--cls-" + classTone(program);
