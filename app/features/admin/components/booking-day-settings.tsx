import { useState } from "react";

import { BOOKING_WEEKDAYS } from "~/features/app-settings/booking-days";

export function BookingDaySettings({
  disabledDays,
}: {
  disabledDays: number[];
}) {
  const [closed, setClosed] = useState(disabledDays);
  return (
    <>
      <input type="hidden" name="booking_days_present" value="1" />
      <div className="row-between set-days">
        <div className="dayck" role="group" aria-label="수강생 신청 차단 요일">
          {BOOKING_WEEKDAYS.map(({ value, label }) => (
            <label key={value}>
              <input
                type="checkbox"
                name="disabled_weekdays"
                value={value}
                checked={closed.includes(value)}
                aria-label={`${label} 신청 차단`}
                className="sr-only"
                onChange={(event) =>
                  setClosed((current) =>
                    event.target.checked
                      ? [...current, value]
                      : current.filter((day) => day !== value),
                  )
                }
              />
              <span aria-hidden="true">{label.slice(0, 1)}</span>
            </label>
          ))}
        </div>
        <div className="row-between set-days-tools">
          <span className="hint" role="status">
            {closed.length === 0
              ? "모든 요일 신청 가능"
              : closed.length === 7
                ? "모든 요일 차단 · 기존 예약은 유지"
                : `매주 ${closed.length}일 차단`}
          </span>
          <span className="fbar">
            <button
              type="button"
              className="btn sm"
              onClick={() => setClosed([])}
            >
              차단 해제
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => setClosed([6, 0])}
            >
              주말 차단
            </button>
          </span>
        </div>
      </div>
    </>
  );
}
