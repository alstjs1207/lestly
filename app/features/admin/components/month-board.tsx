import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";

import {
  type AdminSession,
  classTone,
  clock,
  sessionKey,
  teacherLabel,
} from "../utils/session-board";
import { topic } from "./schedule-move-format";
import { shortTitle } from "./week-board";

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
  sessions,
  daysOff,
  onDay,
}: {
  dates: string[];
  day: string;
  today: string;
  sessions: AdminSession[];
  /** Kept for API symmetry with DaySessions; not needed for the grid. */
  programs?: { id: number; title: string; active: boolean }[];
  daysOff: number[];
  onDay: (date: string, sessions: AdminSession[], mobile: boolean) => void;
}) {
  const cells = dates.map((date, index) => {
    const outside = date.slice(0, 7) !== day.slice(0, 7);
    const rows = sessions.filter((s) => s.date === date);
    const off = !outside && daysOff.includes((index + 1) % 7);
    const groups = new Map<
      number,
      { id: number; title: string; count: number }
    >();
    for (const s of outside ? [] : rows)
      groups.set(s.program, {
        id: s.program,
        title: s.title,
        count: (groups.get(s.program)?.count ?? 0) + 1,
      });
    return {
      date,
      rows,
      off,
      groups: [...groups.values()],
      outside,
      full:
        date >= today &&
        rows.length > 0 &&
        rows.every((s) => s.remaining === 0),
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
          {cells.map(({ date, rows, off, outside, full }) => (
            <button
              key={date}
              aria-label={dayLabel(date) + " 회차 " + rows.length + "개"}
              aria-pressed={date === day}
              className={[
                "mc",
                outside && "out",
                date < today && "past",
                off && "off",
                date === today && "today",
                date === day && "sel",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onDay(date, rows, true)}
            >
              <b>{Number(date.slice(-2))}</b>
              {off && <small>휴무</small>}
              {full && <i className="mfull" />}
            </button>
          ))}
        </div>
        <p className="hint">
          <i className="mfull" />
          그날 회차가 모두 정원 마감 · 바 없는 날은 자리가 남아 있어요
        </p>
      </div>
      <div
        className="mo tnum sch-web"
        style={{ "--weeks": cells.length / 7 } as CSSProperties}
      >
        {weekdays.map((w) => (
          <div className="h" key={w}>
            {w}
          </div>
        ))}
        {cells.map(({ date, rows, off, outside, groups }) => (
          <button
            key={date}
            aria-label={dayLabel(date) + " 회차 " + rows.length + "개"}
            aria-pressed={date === day}
            className={[
              "month-cell",
              date === today && "today",
              date === day && "sel",
              off && "hol",
              outside && "out",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={() => onDay(date, rows, false)}
          >
            <b className="d">{Number(date.slice(-2))}</b>
            {off && <span className="ln">휴무</span>}
            {groups.map((g) => (
              <span className="ln" key={g.id} title={g.title}>
                <i className={"dot " + classTone(g.id)} />
                <span className="nm">{shortTitle(g.title)}</span>
                {g.count}
              </span>
            ))}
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
}: {
  date: string;
  rows: AdminSession[];
  programs?: { id: number; title: string; active: boolean }[];
  select: (s: AdminSession) => void;
  possible: (s: AdminSession) => boolean;
}) {
  const students = rows.reduce((n, s) => n + s.booked, 0);
  const missing = programs.filter(
    (p) => p.active && !rows.some((s) => s.program === p.id),
  );
  return (
    <section className="day-sessions" aria-label={dayLabel(date) + " 회차"}>
      <div className="sch-web dsw">
        <header>
          <h3>{dayLabel(date)}</h3>
          <div className="meta tnum">
            회차 {rows.length}개 · 수강생 {students}명
          </div>
        </header>
        <div className="slots tnum">
          {rows.map((s) => (
            <button
              type="button"
              key={sessionKey(s)}
              className="slot"
              disabled={!possible(s)}
              onClick={() => select(s)}
            >
              <span className="t">{clock(s.start)}</span>
              <span className="c">
                <i className={"dot " + classTone(s.program)} /> {s.title}
                <small>
                  {clock(s.start)}–{clock(s.end)} · {s.teacher}
                </small>
              </span>
              <span className="k">
                <b>{s.booked}</b>/{s.capacity}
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
        <p className="hint foot">
          회차를 누르면 주간 보기에서 명단이 열려요
        </p>
      </div>
      <div className="sch-m dsm">
        <div className="stu-group tnum">
          {dayLabel(date)} · 회차 {rows.length}개 · 수강생 {students}명
        </div>
        {rows.map((s) => (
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
              <b>{s.booked}</b>/{s.capacity}
            </span>
            <ChevronRight className="ic sm" aria-hidden="true" />
          </button>
        ))}
        {!rows.length && <p className="hint">이 날은 회차가 없어요</p>}
      </div>
    </section>
  );
}
