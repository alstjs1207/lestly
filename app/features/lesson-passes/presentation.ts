import type { LessonPassEvent, LessonPassSummary } from "./types.ts";

export function passState(pass: LessonPassSummary, today: string) {
  if (pass.cancelled_at)
    return { key: "cancelled", label: "발급 취소", tone: "bad" };
  if (pass.expires_on < today)
    return { key: "expired", label: "만료", tone: "bad" };
  if (pass.starts_on > today)
    return { key: "upcoming", label: "사용 전", tone: "off" };
  if (pass.remaining > 0) {
    const days = Math.round(
      (Date.parse(pass.expires_on) - Date.parse(today)) / 86400000,
    );
    return {
      key: "available",
      label: days <= 7 ? `D-${days} 만료` : "사용 가능",
      tone: days <= 7 ? "warn" : "ok",
    };
  }
  return pass.reserved > 0
    ? { key: "reserved", label: "전량 예약 중", tone: "info" }
    : { key: "spent", label: "소진", tone: "off" };
}

export function addPassMonths(day: string, months: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date, last));
  return target.toISOString().slice(0, 10);
}

export function eligiblePasses(
  passes: LessonPassSummary[],
  program: number,
  day: string,
) {
  return passes
    .filter(
      (p) =>
        !p.cancelled_at &&
        p.program_ids.includes(program) &&
        p.starts_on <= day &&
        p.expires_on >= day &&
        p.remaining > 0,
    )
    .sort(
      (a, b) =>
        a.expires_on.localeCompare(b.expires_on) ||
        a.created_at.localeCompare(b.created_at) ||
        a.pass_id.localeCompare(b.pass_id),
    );
}

export const eventLabels: Record<string, string> = {
  ISSUE: "발급",
  DEBIT: "예약",
  REFUND: "1회 돌려줌",
  RECHARGE: "출결 정정 · 다시 차감",
  ADJUST: "횟수 조정",
  EXTEND: "기간 늘림",
  SHORTEN: "기간 줄임",
  REVOKE: "발급 취소",
  MOVE: "예약 이동",
  CANCEL: "취소 · 돌려주지 않음",
};

// Replay immutable events in ID order; later cancellations never rewrite old balances.
export function passHistory(events: LessonPassEvent[]) {
  let balance = 0;
  const cancelled = new Set(
    events
      .filter(
        (e) => (e.kind === "CANCEL" || e.kind === "REFUND") && e.allocation_id,
      )
      .map((e) => e.allocation_id),
  );
  return [...events]
    .sort((a, b) => a.event_id - b.event_id)
    .map((e) => {
      balance += e.delta;
      return {
        ...e,
        balance,
        cancelled:
          e.kind === "DEBIT" &&
          (e.allocation_closed ?? cancelled.has(e.allocation_id)),
      };
    })
    .reverse();
}

/** Group only an explicitly linked series created together, never unrelated bookings. */
export function groupedPassHistory(events: LessonPassEvent[]) {
  const rows = passHistory(events);
  const groups = new Map<string, typeof rows>();
  for (const event of rows) {
    if (event.kind !== "DEBIT" || !event.booking_group) continue;
    const key = `${event.booking_group}:${event.recorded_at.slice(0, 16)}`;
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  return rows.flatMap((event) => {
    const group =
      event.kind === "DEBIT" && event.booking_group
        ? groups.get(`${event.booking_group}:${event.recorded_at.slice(0, 16)}`)
        : undefined;
    if (group && group[0] !== event) return [];
    return [
      {
        ...event,
        delta: group ? group.reduce((n, e) => n + e.delta, 0) : event.delta,
        entries: group ?? [event],
      },
    ];
  });
}
