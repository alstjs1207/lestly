import { ChevronRight } from "lucide-react";

import { type AdminSession, clock, sessionKey } from "../utils/session-board";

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
  daysOff: number[];
  onDay: (date: string, sessions: AdminSession[], mobile: boolean) => void;
}) {
  const cells = dates.map((date, index) => {
    const rows = sessions.filter((s) => s.date === date);
    const off = daysOff.includes((index + 1) % 7);
    const groups = new Map<
      number,
      { id: number; title: string; count: number }
    >();
    for (const s of rows)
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
      outside: date.slice(0, 7) !== day.slice(0, 7),
      full:
        date >= today &&
        rows.length > 0 &&
        rows.every((s) => s.remaining === 0),
    };
  });
  const weekdays = Array.from("월화수목금토일");
  return (
    <>
      <div className="mcal tnum mobile-schedule">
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
      <div className="mo tnum web-schedule">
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
              <span className="ln" key={g.id}>
                <i className="dot water" />
                {g.title} {g.count}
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
  select,
  possible,
}: {
  date: string;
  rows: AdminSession[];
  select: (s: AdminSession) => void;
  possible: (s: AdminSession) => boolean;
}) {
  return (
    <section className="day-sessions">
      <h3>
        {dayLabel(date)} · 회차 {rows.length}개 · 수강생{" "}
        {rows.reduce((n, s) => n + s.booked, 0)}명
      </h3>
      {rows.map((s) => (
        <button
          key={sessionKey(s)}
          className="day-session"
          disabled={!possible(s)}
          onClick={() => select(s)}
        >
          <b>{clock(s.start)}</b>
          <span>
            <strong>
              <i className="dot water" />
              {s.title}
            </strong>
            <small>{s.teacher}</small>
          </span>
          <b>
            {s.booked}/{s.capacity}
          </b>
          <ChevronRight className="ic sm" />
        </button>
      ))}
      {!rows.length && (
        <p className="hint">이 날짜에는 예정된 회차가 없습니다.</p>
      )}
    </section>
  );
}
