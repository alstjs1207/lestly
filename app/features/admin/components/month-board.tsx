import type { CSSProperties, ReactNode } from "react";

import { ChevronRight, Plus } from "lucide-react";
import { Link } from "react-router";

import {
  calendarGroups,
  calendarOccupancy,
  calendarState,
} from "../utils/calendar-view";
import {
  type AdminSession,
  classTone,
  classToneVar,
  clock,
  closureLabel,
  groupClosure,
  groupOccupancy,
  sessionGroupKey,
  sessionKey,
  teacherLabel,
} from "../utils/session-board";
import { topic } from "./schedule-move-format";
import { useBoardTime } from "./week-board";

export function dayLabel(day: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Seoul",
  }).format(new Date(day + "T12:00:00Z"));
}

export function MonthBoard({
  dates,
  day,
  today,
  now,
  sessions,
  daysOff,
  blockBadge,
  onDay,
}: {
  dates: string[];
  day: string;
  today: string;
  now: string;
  sessions: AdminSession[];
  /** Kept for API symmetry with DaySessions; not needed for the grid. */
  programs?: { id: number; title: string; active: boolean }[];
  daysOff: number[];
  blockBadge?: (date: string) => ReactNode;
  onDay: (date: string, sessions: AdminSession[], mobile: boolean) => void;
}) {
  const time = useBoardTime(now, sessions);
  const cells = dates.map((date, index) => {
    const outside = date.slice(0, 7) !== day.slice(0, 7);
    const rows = sessions.filter((s) => s.date === date);
    const off = !outside && daysOff.includes((index + 1) % 7);
    const calendarOff = daysOff.includes((index + 1) % 7);
    return {
      date,
      rows,
      off,
      calendarOff,
      groups: calendarGroups(rows),
      outside,
      occupancy: calendarOccupancy(rows.filter((s) => !s.closure)),
    };
  });
  const weekdays = Array.from("월화수목금토일");
  return (
    <>
      <div className="mcal tnum sch-m">
        <div className="mcal-w">
          {weekdays.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="mcal-g">
          {cells.map(({ date, rows, off, outside, occupancy }) => (
            <div key={date} className="month-date">
              <button
                aria-label={
                  dayLabel(date) +
                  " 회차 " +
                  rows.length +
                  "개" +
                  (groupClosure(rows) ||
                    (date >= today && rows.length
                      ? occupancy.full
                        ? " · 모두 정원 마감"
                        : ` · 예약 ${occupancy.booked}명 / 정원 ${occupancy.capacity}명`
                      : ""))
                }
                aria-pressed={date === day}
                className={[
                  "mc",
                  outside && "out",
                  date < today && "past",
                  off && "off",
                  date === today && "today",
                  date === day && "sel",
                  date >= today && rows.length > 0 && "occ",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => onDay(date, rows, true)}
              >
                <b>{Number(date.slice(-2))}</b>
                {date >= today && rows.length > 0 ? (
                  groupClosure(rows) ? (
                    <small>{groupClosure(rows)}</small>
                  ) : occupancy.full ? (
                    <i className="mfull" aria-hidden="true" />
                  ) : (
                    <>
                      <small>
                        <u>{occupancy.booked}</u>/{occupancy.capacity}
                      </small>
                      <i
                        className="ob"
                        aria-hidden="true"
                        style={
                          {
                            "--p": `${Math.min(100, (100 * occupancy.booked) / Math.max(1, occupancy.capacity))}%`,
                          } as CSSProperties
                        }
                      />
                    </>
                  )
                ) : (
                  off && <small>휴무</small>
                )}
              </button>
              {blockBadge?.(date)}
            </div>
          ))}
        </div>
        <p className="hint">
          <i
            className="ob lg"
            aria-hidden="true"
            style={{ "--p": "60%" } as CSSProperties}
          />
          예약 인원/정원 <i className="mfull" aria-hidden="true" /> 모두 정원
          마감
        </p>
      </div>
      <div
        className="cal-month tnum sch-web"
        style={{ "--weeks": cells.length / 7 } as CSSProperties}
      >
        {weekdays.map((w) => (
          <div className="h" key={w}>
            {w}
          </div>
        ))}
        {cells.map(({ date, rows, calendarOff, outside, groups }) => (
          <button
            key={date}
            aria-label={dayLabel(date) + " 회차 " + rows.length + "개"}
            aria-pressed={date === day}
            className={[
              "month-cell",
              date < today && "past",
              date === today && "today",
              date === day && "sel",
              calendarOff && "hol",
              outside && "out",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={() => onDay(date, rows, false)}
          >
            <b className="d">
              {date.slice(-2) === "01"
                ? `${Number(date.slice(5, 7))}/1`
                : Number(date.slice(-2))}
            </b>
            {calendarOff && <span className="cal-month-off">휴무</span>}
            {groups.map((group) => {
              const first = group[0];
              const occupancy = groupOccupancy(group);
              return (
                <span
                  className={"cal-month-chip " + calendarState(group, time)}
                  key={sessionGroupKey(first)}
                  title={group
                    .map((s) => `${s.title} ${clock(s.start)}–${clock(s.end)}`)
                    .join("\n")}
                  style={
                    {
                      "--cal-class-color": `var(${classToneVar(first.program)})`,
                    } as CSSProperties
                  }
                >
                  <i />
                  <em>{clock(first.start)}</em>
                  <b>
                    {groupClosure(group) ||
                      occupancy.booked + "/" + occupancy.capacity}
                  </b>
                  <span className="sr-only">
                    {first.title}
                    {group.length > 1 ? ` 회차 ${group.length}개` : ""}
                  </span>
                </span>
              );
            })}
          </button>
        ))}
      </div>
    </>
  );
}

export function DaySessions({
  date,
  rows,
  programs = [],
  select,
  possible,
  now,
  selected,
  desktopOnly = false,
}: {
  date: string;
  rows: AdminSession[];
  programs?: { id: number; title: string; active: boolean }[];
  select: (s: AdminSession) => void;
  possible: (s: AdminSession) => boolean;
  now: string;
  selected?: string;
  desktopOnly?: boolean;
}) {
  const time = useBoardTime(now, rows);
  const sorted = [...rows].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
  const totals = calendarGroups(rows).map(groupOccupancy);
  const students = totals.reduce((n, s) => n + s.booked, 0);
  const capacity = totals.reduce((n, s) => n + s.capacity, 0);
  const missing = programs.filter(
    (p) => p.active && !rows.some((s) => s.program === p.id),
  );
  return (
    <section
      className={"day-sessions" + (desktopOnly ? " sch-web" : "")}
      aria-label={dayLabel(date) + " 회차"}
    >
      <div className="sch-web dsw">
        <header>
          <h3>{dayLabel(date)}</h3>
          <div className="meta tnum">
            수업 {rows.length}개 · 예약 {students} / {capacity}
          </div>
        </header>
        <div className="slots tnum">
          {sorted.map((s) => (
            <button
              type="button"
              key={sessionKey(s)}
              className={[
                "cal-agenda-card",
                calendarState([s], time),
                selected === sessionKey(s) && "sel",
              ]
                .filter(Boolean)
                .join(" ")}
              style={
                {
                  "--cal-class-color": `var(${classToneVar(s.program)})`,
                } as CSSProperties
              }
              aria-pressed={selected === sessionKey(s)}
              disabled={!possible(s)}
              onClick={() => select(s)}
            >
              <span className="cal-agenda-time">
                <b>{clock(s.start)}</b>
                <small>{clock(s.end)}</small>
              </span>
              <span className="cal-agenda-info">
                <b>{s.title}</b>
                <small>{teacherLabel(s.teacher)}</small>
                <span className="cal-seat-meter">
                  <i
                    style={{
                      width: `${Math.min(100, (100 * (s.capacity - s.remaining)) / Math.max(1, s.capacity))}%`,
                    }}
                  />
                </span>
              </span>
              <span className="cal-agenda-count">
                <b>{s.booked}</b>
                <small>/{s.capacity}</small>
                <small>
                  {s.closure
                    ? closureLabel(s)
                    : calendarState([s], time) === "past"
                      ? "끝남"
                      : calendarState([s], time) === "live"
                        ? "진행 중"
                        : s.remaining
                          ? `${s.remaining}자리`
                          : "마감"}
                </small>
              </span>
            </button>
          ))}
        </div>
        {!rows.length && <p className="hint">이 날은 회차가 없어요</p>}
        {rows.length > 0 &&
          missing.map((p) => (
            <p className="hint" key={p.id}>
              {topic(p.title)} 이 날 타임이 없어요
            </p>
          ))}
        <Link
          className="btn cal-agenda-add"
          to={"/admin/schedules/new?date=" + date}
        >
          <Plus className="ic sm" />이 날 일정 등록
        </Link>
      </div>
      <div className="sch-m dsm">
        <div className="stu-group tnum">
          {dayLabel(date)} · 회차 {rows.length}개 · 수강생 {students}명
        </div>
        {sorted.map((s) => (
          <button
            type="button"
            key={sessionKey(s)}
            className="day-session"
            disabled={!possible(s)}
            onClick={() => select(s)}
          >
            <b className="tnum">{clock(s.start)}</b>
            <span>
              <strong>
                <i className={"dot " + classTone(s.program)} />
                {s.title}
              </strong>
              <small>{teacherLabel(s.teacher)}</small>
            </span>
            <span className="tnum k">
              {s.closure ? (
                closureLabel(s)
              ) : (
                <>
                  <b>{s.booked}</b>/{s.capacity}
                </>
              )}
            </span>
            <ChevronRight className="ic sm" aria-hidden="true" />
          </button>
        ))}
        {!rows.length && <p className="hint">이 날은 회차가 없어요</p>}
      </div>
    </section>
  );
}
