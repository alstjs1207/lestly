import { Plus } from "lucide-react";
import { type CSSProperties, Fragment } from "react";
import { Link } from "react-router";

import { calendarGroups, calendarState } from "../utils/calendar-view";
import {
  type AdminSession,
  addDays,
  classToneVar,
  clock,
  groupClosure,
  groupOccupancy,
  sessionGroupKey,
  sessionKey,
} from "../utils/session-board";
import { dayLabel } from "./month-board";
import { useBoardTime } from "./week-board";

export function CalendarLanes({
  sessions,
  first,
  today,
  now,
  daysOff,
  selected,
  onSelect,
  onGroup,
  canSelect,
  from,
  moved,
}: {
  sessions: AdminSession[];
  first: string;
  today: string;
  now: string;
  daysOff: number[];
  selected?: string;
  onSelect: (session: AdminSession) => void;
  onGroup: (sessions: AdminSession[]) => void;
  canSelect: (session: AdminSession) => boolean;
  from?: string;
  moved?: string;
}) {
  const time = useBoardTime(now, sessions, true);
  return (
    <div className="cal-lanes sch-web tnum" aria-label="주간 일정 달력">
      {Array.from({ length: 7 }, (_, index) => {
        const date = addDays(first, index);
        const groups = calendarGroups(sessions.filter((s) => s.date === date));
        const off = daysOff.includes((index + 1) % 7);
        const current = date === today;
        const totals = groups.map(groupOccupancy);
        const sessionCount = groups.reduce((n, group) => n + group.length, 0);
        const booked = totals.reduce((n, s) => n + s.booked, 0);
        const capacity = totals.reduce((n, s) => n + s.capacity, 0);
        const nowAfter = groups.reduce(
          (last, group, index) =>
            Date.parse(group[0].start) <= time ? index : last,
          -1,
        );
        const nowLine = (
          <div
            className="cal-now"
            aria-label={"지금 " + clock(new Date(time).toISOString())}
          >
            <b>지금 {clock(new Date(time).toISOString())}</b>
          </div>
        );
        return (
          <section
            className={["cal-lane", current && "today", off && "off"]
              .filter(Boolean)
              .join(" ")}
            key={date}
            aria-label={dayLabel(date)}
          >
            <header className="cal-lane-heading">
              <span>{"월화수목금토일"[index]}</span>
              <b>{Number(date.slice(-2))}</b>
              <small>
                {groups.length
                  ? `${sessionCount}개 · ${booked}/${capacity}`
                  : "수업 없음"}
              </small>
            </header>
            <div className="cal-lane-body">
              {current && nowAfter === -1 && nowLine}
              {groups.map((group, position) => {
                const firstSlot = group[0];
                const key = sessionGroupKey(firstSlot);
                const { booked, capacity, remaining } = groupOccupancy(group);
                const closed = groupClosure(group);
                const state = calendarState(group, time);
                const matches = (value?: string) =>
                  !!value &&
                  (value === key || group.some((s) => sessionKey(s) === value));
                const multi = group.length > 1;
                const label =
                  `${date} ${firstSlot.title} ${clock(firstSlot.start)} 예약 ${booked}명, 남은 ${remaining}자리` +
                  (closed ? ", " + closed : "") +
                  (state === "live"
                    ? ", 진행 중"
                    : state === "past"
                      ? ", 끝남"
                      : "") +
                  (multi ? `, 회차 ${group.length}개` : "");
                return (
                  <Fragment key={key}>
                    <button
                      type="button"
                      aria-label={label}
                      aria-pressed={matches(selected)}
                      className={[
                        "cal-lane-card",
                        state,
                        multi && "multi",
                        matches(selected) && "sel",
                        matches(from) && "from",
                        matches(moved) && "moved",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      disabled={!group.some(canSelect)}
                      style={
                        {
                          "--cal-class-color": `var(${classToneVar(firstSlot.program)})`,
                        } as CSSProperties
                      }
                      title={group
                        .map(
                          (s) => `${s.title} ${clock(s.start)}–${clock(s.end)}`,
                        )
                        .join("\n")}
                      onClick={() =>
                        multi ? onGroup(group) : onSelect(firstSlot)
                      }
                    >
                      <span className="cal-card-heading">
                        <span>{clock(firstSlot.start)}</span>
                        <i />
                      </span>
                      <b>{firstSlot.title}</b>
                      {multi && (
                        <small className="cal-multi">
                          회차 {group.length}개
                        </small>
                      )}
                      <span className="cal-card-count">
                        <b>{booked}</b>
                        <small>/{capacity}</small>
                        <span>
                          {closed
                            ? closed
                            : state === "past"
                              ? "끝남"
                              : state === "live"
                                ? "진행 중"
                                : remaining
                                  ? `${remaining}자리`
                                  : "마감"}
                        </span>
                      </span>
                      <span className="cal-seat-meter">
                        <i
                          style={{
                            width: closed
                              ? "0%"
                              : `${Math.min(100, (100 * (capacity - remaining)) / Math.max(1, capacity))}%`,
                          }}
                        />
                      </span>
                    </button>
                    {current && position === nowAfter && nowLine}
                  </Fragment>
                );
              })}
              {off && !groups.length && <p className="cal-day-off">휴무</p>}
              {!off && !from && (
                <Link
                  className="cal-day-add"
                  to={"/admin/schedules/new?date=" + date}
                  aria-label={dayLabel(date) + " 일정 등록"}
                >
                  <Plus className="ic sm" />
                </Link>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
