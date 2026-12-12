import { useState } from "react";

import {
  type BookingWindow,
  bookingWindowRange,
  bookingWindowSchema,
} from "~/features/app-settings/booking-window";

import { monthDay } from "../utils/settings-format";
import { OpenDayWheel } from "./open-day-wheel";

const MODES = [
  { value: "monthly", label: "월별 오픈" },
  { value: "rolling", label: "오늘 기준 N일" },
] as const;

export function BookingWindowFields({
  window,
  now,
}: {
  window: BookingWindow;
  now: string;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState(window.mode);
  const [openingDay, setOpeningDay] = useState(
    window.mode === "monthly" ? String(window.openingDay) : "25",
  );
  const [daysAhead, setDaysAhead] = useState(
    window.mode === "rolling" ? String(window.daysAhead) : "14",
  );
  const parsed = bookingWindowSchema.safeParse(
    mode === "monthly"
      ? { mode, openingDay: openingDay === "" ? NaN : Number(openingDay) }
      : { mode, daysAhead: daysAhead === "" ? NaN : Number(daysAhead) },
  );
  const range = parsed.success
    ? bookingWindowRange(parsed.data, new Date(now))
    : null;
  const day = Number(openingDay);
  return (
    <>
      <div className="fbar set-chips-row">
        {MODES.map((option) => (
          <label
            key={option.value}
            className={"chipf" + (mode === option.value ? " on" : "")}
          >
            <input
              type="radio"
              name="bookingWindowMode"
              value={option.value}
              className="sr-only"
              checked={mode === option.value}
              onChange={() => setMode(option.value)}
              required
            />
            {option.label}
          </label>
        ))}
      </div>
      <div className="fgrid set-window">
        {mode === "monthly" ? (
          <div className="field">
            <label htmlFor="bookingOpeningDay" id="bookingOpeningDay-label">
              <span>
                다음 달<span className="set-web"> 예약</span> 오픈일
              </span>
            </label>
            <span className="input full val set-num set-web-flex">
              <span aria-hidden="true">매월</span>
              <input
                id="bookingOpeningDay"
                name="bookingOpeningDay"
                type="number"
                inputMode="numeric"
                min="1"
                max="31"
                required
                value={openingDay}
                onChange={(e) => setOpeningDay(e.target.value)}
              />
              <span aria-hidden="true" className="set-suffix">
                일
              </span>
            </span>
            <button
              type="button"
              className={
                "input full val select set-m-flex" + (pickerOpen ? " open" : "")
              }
              aria-expanded={pickerOpen}
              aria-controls="bookingOpeningDay-wheel"
              aria-labelledby="bookingOpeningDay-label bookingOpeningDay-value"
              onClick={() => setPickerOpen(!pickerOpen)}
            >
              <span id="bookingOpeningDay-value">매월 {openingDay}일</span>
            </button>
            <span className="help set-web">
              1~31
              {day > 28 && " · 그 날이 없는 달엔 말일에 열려요"}
            </span>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="bookingDaysAhead">
              <span>
                <span className="set-web">오늘부터 </span>예약 가능한 일수
              </span>
            </label>
            <span className="input full val set-num">
              <input
                id="bookingDaysAhead"
                name="bookingDaysAhead"
                type="number"
                inputMode="numeric"
                min="0"
                max="365"
                required
                value={daysAhead}
                onChange={(e) => setDaysAhead(e.target.value)}
              />
              <span aria-hidden="true">일</span>
            </span>
            <span className="help">0~365 · 0일은 오늘 수업만</span>
          </div>
        )}
        <div className="field">
          <label htmlFor="bookingWindowRange">
            <span className="set-web">현재 기준 신청 가능한 수업 날짜</span>
            <span className="set-m">지금 신청 가능</span>
          </label>
          <output
            id="bookingWindowRange"
            className="input full val tnum"
            aria-live="polite"
          >
            {range
              ? `${monthDay(range.startDate)} ~ ${monthDay(range.endDate)}`
              : "–"}
          </output>
        </div>
      </div>
      {mode === "monthly" && pickerOpen && (
        <div className="set-wheel set-m">
          <OpenDayWheel
            id="bookingOpeningDay-wheel"
            value={Math.max(1, Math.min(31, day || 1))}
            onChange={(next) => setOpeningDay(String(next))}
            labelledBy="bookingOpeningDay-label"
          />
          <div className="dgrid-note">
            29~31일은 그 날이 없는 달엔 말일에 열려요
          </div>
        </div>
      )}
      {!range && (
        <p role="alert" className="errm">
          예약 오픈일 또는 예약 가능한 일수를 확인해 주세요.
        </p>
      )}
    </>
  );
}
