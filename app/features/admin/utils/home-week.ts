import type { ShouldRevalidateFunctionArgs } from "react-router";

import { addDays } from "./session-board.ts";

export function coversHomeWeek(
  ranges: { first: string; last: string }[],
  week: string,
) {
  const end = addDays(week, 6);
  // Ranges are in date order. Sparse future hero sessions can leave a gap.
  let next = week;
  for (const { first, last } of ranges) {
    if (first > next) return false;
    if (last >= end) return true;
    if (last >= next) next = addDays(last, 1);
  }
  return false;
}

export function revalidateHomeWeek({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (
    formMethod ||
    currentUrl.pathname !== "/admin" ||
    nextUrl.pathname !== "/admin" ||
    currentUrl.searchParams.get("week") === nextUrl.searchParams.get("week")
  )
    return defaultShouldRevalidate;
  const before = new URLSearchParams(currentUrl.search);
  const after = new URLSearchParams(nextUrl.search);
  before.delete("week");
  after.delete("week");
  return before.toString() === after.toString()
    ? false
    : defaultShouldRevalidate;
}
