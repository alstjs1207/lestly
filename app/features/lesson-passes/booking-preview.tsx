import "./lesson-passes.css";

import type { LessonPassSummary } from "./types";

import { useRef } from "react";
import { Link } from "react-router";

import { eligiblePasses } from "./presentation";

export function useStudentPassBooking({
  mode,
  passes,
  program,
  date,
}: {
  mode?: string;
  passes?: LessonPassSummary[];
  program: number;
  date: string | null;
}) {
  const needed = mode === "lesson_pass";
  const available = date
    ? eligiblePasses(
        (passes ?? []).filter((p) => p.usable),
        program,
        date,
      )
    : [];
  const selected = available[0];
  const request = useRef<{ body: string; key: string } | null>(null);
  function payload(body: Record<string, string>) {
    const values = {
      ...body,
      ...(needed && selected ? { lesson_pass_id: selected.pass_id } : {}),
    };
    const signature = JSON.stringify(values);
    if (request.current?.body !== signature)
      request.current = { body: signature, key: crypto.randomUUID() };
    return {
      ...values,
      ...(needed ? { request_key: request.current.key } : {}),
    };
  }
  return { needed, selected, count: available.length, payload };
}

export function BookingPassPreview({
  needed,
  selected,
  count,
}: {
  needed: boolean;
  selected?: LessonPassSummary;
  count: number;
}) {
  if (!needed) return null;
  return (
    <div className="lp-booking-preview" role="status">
      {selected ? (
        <>
          <b>{selected.name}에서 1회 사용</b>
          <span>
            {selected.remaining}번 → {selected.remaining - 1}번 ·{" "}
            {selected.expires_on}까지
          </span>
          {count > 1 && <small>먼저 끝나는 수강권부터 써요</small>}
        </>
      ) : (
        <>
          <b>이 수업 날짜에 쓸 수 있는 수강권이 없어요.</b>
          <span>
            수강권의 기간과 남은 횟수를 확인해 주세요. 시간표는 볼 수 있어요.
          </span>
          <br />
          <Link to="/dashboard/lesson-passes" className="underline">
            내 수강권
          </Link>
        </>
      )}
    </div>
  );
}
