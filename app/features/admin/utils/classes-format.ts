/**
 * Display helpers for the class (programs) and instructor screens
 * (concept-6 design). Pure functions; no data or booking logic.
 */

export type ProgramStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";

export const PROGRAM_STATUS: Record<
  string,
  { label: string; tone: "ok" | "off" }
> = {
  ACTIVE: { label: "활성", tone: "ok" },
  DRAFT: { label: "초안", tone: "off" },
  ARCHIVED: { label: "보관됨", tone: "off" },
};

export const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "초급",
  INTERMEDIATE: "중급",
  ADVANCED: "고급",
};

export const DAY_NAMES = "일월화수목금토";
/** Monday-first weekday order used by every day picker. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** "2025-02-10" in Asia/Seoul. */
export function ymd(value: string | Date | null | undefined) {
  if (!value) return "";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "";
  return new Date(time + 9 * 3600000).toISOString().slice(0, 10);
}

export function won(value: number | null | undefined) {
  return value == null ? "" : value.toLocaleString("ko-KR") + "원";
}

/** 180 → "3시간", 90 → "1시간 30분", 45 → "45분". */
export function durationLabel(minutes: number | null | undefined) {
  if (!minutes || minutes < 1) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return m + "분";
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

/** "18:00" + 180 → "21:00" (wraps past midnight). */
export function endTime(start: string, minutes: number) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(start);
  if (!match || !Number.isFinite(minutes) || minutes < 1) return "";
  const total = (Number(match[1]) * 60 + Number(match[2]) + minutes) % 1440;
  const h = Math.floor(total / 60);
  return String(h).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
}

export type DayGroup = { days: number[]; times: string[] };

/** Group "d@HH:MM" entries into weekday groups that share the same times. */
export function groupWeeklyStarts(entries: readonly string[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const day of WEEK_ORDER) {
    const times = entries
      .filter((t) => t.startsWith(day + "@"))
      .map((t) => t.slice(2))
      .sort();
    if (!times.length) continue;
    const key = times.join();
    const group = groups.get(key) ?? { days: [], times };
    group.days.push(day);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Rows of the mobile 타임 section: one row per start time with its days. */
export function rowsByTime(entries: readonly string[]) {
  const rows = new Map<string, Set<number>>();
  for (const entry of entries) {
    const time = entry.slice(2);
    const set = rows.get(time) ?? new Set<number>();
    set.add(Number(entry[0]));
    rows.set(time, set);
  }
  return [...rows.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([time, days]) => ({ time, days }));
}

/** "월–토", "토·일", "월·수·금" (Monday-first). */
export function dayRangeLabel(days: readonly number[]) {
  const order = WEEK_ORDER.filter((d) => days.includes(d));
  if (!order.length) return "";
  const index = order.map((d) => WEEK_ORDER.indexOf(d));
  const contiguous = index.every((v, i) => !i || v === index[i - 1] + 1);
  if (contiguous && order.length >= 3)
    return DAY_NAMES[order[0]] + "–" + DAY_NAMES[order[order.length - 1]];
  return order.map((d) => DAY_NAMES[d]).join("·");
}

/** Small caption under a day range: 평일 / 주말 / 매일 / 일요일 없음. */
export function dayRangeNote(days: readonly number[]) {
  const set = new Set(days);
  const has = (list: number[]) =>
    list.length === set.size && list.every((d) => set.has(d));
  if (set.size === 7) return "매일";
  if (has([1, 2, 3, 4, 5])) return "평일";
  if (has([6, 0])) return "주말";
  if (set.size === 6) {
    const missing = WEEK_ORDER.find((d) => !set.has(d))!;
    return DAY_NAMES[missing] + "요일 없음";
  }
  return "주 " + set.size + "일";
}

/** "하루 2개" when every day has the same count, else "하루 최대 N개". */
export function perDayLabel(entries: readonly string[]) {
  const counts = new Map<string, number>();
  for (const entry of entries)
    counts.set(entry[0], (counts.get(entry[0]) ?? 0) + 1);
  const values = [...counts.values()];
  if (!values.length) return "";
  const max = Math.max(...values);
  return values.every((v) => v === max)
    ? `하루 ${max}개`
    : `하루 최대 ${max}개`;
}

export function initial(name: string | null | undefined) {
  return (name ?? "").trim().slice(0, 1) || "?";
}

const REGION_TOKEN =
  /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$|(?:시|도|군|구)$/;

/**
 * Mobile class detail shows the street part only (design: "성미산로 12, 2층"
 * for "서울 마포구 성미산로 12, 2층"). Leading 시·도·구·군 tokens are dropped,
 * keeping at least the last two tokens.
 */
export function shortAddress(address: string) {
  const parts = address.trim().split(/\s+/);
  let start = 0;
  while (start < parts.length - 2 && REGION_TOKEN.test(parts[start])) start++;
  return parts.slice(start).join(" ");
}
