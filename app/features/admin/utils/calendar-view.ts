import {
  type AdminSession,
  groupOccupancy,
  sessionGroupKey,
} from "./session-board.ts";

/** Count shared seats once for durations with the same class and start. */
export function calendarOccupancy(sessions: AdminSession[]) {
  const groups = calendarGroups(sessions).map(groupOccupancy);
  return {
    booked: groups.reduce((total, group) => total + group.booked, 0),
    capacity: groups.reduce((total, group) => total + group.capacity, 0),
    full:
      sessions.length > 0 &&
      sessions.every((session) => session.remaining === 0),
  };
}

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
  sessions=sessions.filter(s=>!s.closure);
  if (sessions.every((s) => Date.parse(s.end) <= time)) return "past";
  if (
    sessions.some(
      (s) => Date.parse(s.start) <= time && time < Date.parse(s.end),
    )
  )
    return "live";
  return sessions.some((s) => s.remaining === 0) ? "full" : "available";
}
