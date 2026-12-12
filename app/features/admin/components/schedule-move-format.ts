/** Date labels shared by the schedule roster, move editor and toasts. */
const WEEK = "일월화수목금토";

export const weekdayOf = (day: string) =>
  WEEK[new Date(day + "T12:00:00Z").getUTCDay()];

/** "2026-11-18" → "11/18" */
export const md = (day: string) =>
  Number(day.slice(5, 7)) + "/" + Number(day.slice(8, 10));

/** "2026-11-18" → "11/18(수)" */
export const mdw = (day: string) => md(day) + "(" + weekdayOf(day) + ")";

/** "11/18부터 6건" — or just "11/18부터" when the count is unknown. */
export const seriesText = (day: string, count?: number) =>
  md(day) + "부터" + (count != null ? " " + count + "건" : "");

/** Korean ordinal week label: 1 → "첫째", 3 → "셋째". */
export const ordinalWeek = (n: number) =>
  ["첫째", "둘째", "셋째", "넷째", "다섯째", "여섯째"][n - 1] ?? n + "째";

const hasBatchim = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
};
/** "드로잉 기초는", "수채화 정규반은" */
export const topic = (word: string) => word + (hasBatchim(word) ? "은" : "는");

export const objectLabel = (word: string) => word + (hasBatchim(word) ? "을" : "를");
