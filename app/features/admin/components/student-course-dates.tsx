import { useState } from "react";

import { Input } from "~/core/components/ui/input";

import { addMonthsToDateString } from "../lib/student-class-dates";
import { kstToday } from "../utils/students-format";

const PERIODS = [1, 3, 6, 12] as const;

/**
 * Course start/end dates with period chips (1개월 · 3개월 · 6개월 · 1년).
 * - `form`: two `.field`s. On web they sit in the parent 2-column grid with the
 *   chips under the end date; on mobile each has a full row and the chips get
 *   their own row below (`.m-chips`).
 * - `bulk`: one row "start ~ end [chips]" for the bulk page.
 */
export default function StudentCourseDates({
  creating,
  startDate = "",
  endDate = "",
  errors,
  variant = "form",
  onEndChange,
  onStartChange,
}: {
  creating: boolean;
  startDate?: string;
  endDate?: string;
  errors?: { class_start_date?: string[]; class_end_date?: string[] };
  variant?: "form" | "bulk";
  onEndChange?: (value: string) => void;
  onStartChange?: (value: string) => void;
}) {
  const [start, setStart] = useState(startDate);
  const [end, setEnd] = useState(endDate);
  // Creating: an empty start date is saved as today, so chips count from today.
  const base = start || (creating ? kstToday() : "");
  const endRequired = creating || Boolean(start);

  const updateEnd = (value: string) => {
    setEnd(value);
    onEndChange?.(value);
  };

  const chips = (className: string) => (
    <div className={className} role="group" aria-label="수강 기간 선택">
      {PERIODS.map((months) => {
        const value = base ? addMonthsToDateString(base, months) : "";
        return (
          <button
            key={months}
            type="button"
            className="chipf"
            disabled={!base}
            aria-pressed={Boolean(value) && end === value}
            onClick={() => updateEnd(value)}
          >
            {months === 12 ? "1년" : `${months}개월`}
          </button>
        );
      })}
    </div>
  );

  const startError = errors?.class_start_date?.[0];
  const endError = errors?.class_end_date?.[0];

  if (variant === "bulk") {
    return (
      <div className="stu-period">
        <div className="fbar">
          <Input
            id="class_start_date"
            name="class_start_date"
            type="date"
            aria-label="수업 시작일"
            className="tnum"
            value={start}
            onChange={(event) => {
              setStart(event.target.value);
              onStartChange?.(event.target.value);
            }}
            aria-invalid={Boolean(startError)}
          />
          <span aria-hidden="true">~</span>
          <Input
            id="class_end_date"
            name="class_end_date"
            type="date"
            aria-label="수업 종료일"
            className="tnum"
            value={end}
            min={start || undefined}
            required={endRequired}
            onChange={(event) => updateEnd(event.target.value)}
            aria-invalid={Boolean(endError)}
          />
          {chips("stu-chips")}
        </div>
        {(startError || endError) && (
          <p role="alert" className="errm">
            {startError || endError}
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="stu-dates">
        <div className="field stu-o-start">
          <label htmlFor="class_start_date">
            수업 시작일 <span className="optl">선택</span>
          </label>
          <div className="stu-date-control">
            <Input
              id="class_start_date"
              name="class_start_date"
              type="date"
              className="tnum"
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
                onStartChange?.(event.target.value);
              }}
              aria-invalid={Boolean(startError)}
              aria-describedby="course-start-help"
            />
          </div>
          {startError && (
            <p role="alert" className="errm">
              {startError}
            </p>
          )}
          <p id="course-start-help" className="help stu-start-help">
            {creating
              ? "비우면 오늘로 저장돼요"
              : "비우면 새 예약을 받을 수 없어요"}
          </p>
        </div>
        <div className="field stu-o-end">
          <label htmlFor="class_end_date">
            수업 종료일{" "}
            {endRequired ? (
              <span className="req" aria-hidden="true">
                *
              </span>
            ) : (
              <span className="optl">선택</span>
            )}
          </label>
          <div className="stu-date-control">
            <Input
              id="class_end_date"
              name="class_end_date"
              type="date"
              className="tnum"
              value={end}
              min={start || undefined}
              required={endRequired}
              onChange={(event) => updateEnd(event.target.value)}
              aria-invalid={Boolean(endError)}
            />
          </div>
          {chips("fbar stu-chips stu-w")}
          {endError && (
            <p role="alert" className="errm">
              {endError}
            </p>
          )}
        </div>
      </div>
      {chips("m-chips stu-chips stu-m stu-o-chips")}
    </>
  );
}
