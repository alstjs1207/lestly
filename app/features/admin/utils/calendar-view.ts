import { type AdminSession, sessionGroupKey } from "./session-board.ts";

/** Keep the existing shared-seat group when several durations start together. */
export function calendarGroups(sessions: AdminSession[]): AdminSession[][] {
  const groups = new Map<string, AdminSession[]>();
  for (const session of [...sessions].sort(
    (a, b) =>
      a.start.localeCompare(b.start) ||
      a.program - b.program ||
      a.end.localeCompare(b.end),
  )) {
    const key = sessionGroupKey(session);
    const group = groups.get(key);
    if (group) group.push(session);
    else groups.set(key, [session]);
  }
  return [...groups.values()];
}

export function calendarState(sessions: AdminSession[], time: number) {
  if (sessions.every((s) => Date.parse(s.end) <= time)) return "past";
  if (
    sessions.some(
      (s) => Date.parse(s.start) <= time && time < Date.parse(s.end),
    )
  )
    return "live";
  return sessions.some((s) => s.remaining === 0) ? "full" : "available";
}
