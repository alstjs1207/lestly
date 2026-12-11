import { type CSSProperties, Fragment } from "react";
import { Link } from "react-router";

import {
  type AdminSession,
  addDays,
  clock,
  phase,
  sessionHref,
  sessionKey,
} from "../utils/session-board";

export function Meter({
  session: s,
  thin = false,
}: {
  session: AdminSession;
  thin?: boolean;
}) {
  return (
    <span
      className={
        "bar " + (thin ? "thin" : "") + (s.remaining === 0 ? "full" : "")
      }
      style={
        {
          "--p":
            Math.min(
              100,
              (100 * (s.capacity - s.remaining)) / Math.max(1, s.capacity),
            ) + "%",
        } as CSSProperties
      }
    />
  );
}
export function WeekBoard({
  sessions,
  first,
  today,
  now,
  daysOff,
  compact = false,
  selected,
  onSelect,
  canSelect,
}: {
  sessions: AdminSession[];
  first: string;
  today: string;
  now: string;
  daysOff: number[];
  compact?: boolean;
  selected?: string;
  onSelect?: (s: AdminSession) => void;
  canSelect?: (s: AdminSession) => boolean;
}) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const rows = new Map<
    string,
    { label: string; title: string; cells: Map<string, AdminSession> }
  >();
  for (const s of sessions) {
    if (!dates.includes(s.date)) continue;
    const key = [clock(s.start), s.title, s.program, clock(s.end)].join("|");
    if (!rows.has(key))
      rows.set(key, {
        label: clock(s.start),
        title: s.title,
        cells: new Map(),
      });
    rows.get(key)!.cells.set(s.date, s);
  }
  return (
    <div className={"six-week " + (compact ? "mini" : "wk-v2")}>
      <div className={"tb tnum " + (compact ? "compact" : "calendar-grid")}>
        <div>{!compact && <span className="web-schedule">타임</span>}</div>
        {dates.map((d, i) => {
          const daySessions = sessions.filter((s) => s.date === d);
          const single = daySessions.length === 1 ? daySessions[0] : undefined;
          const className =
            "tb-dh " + (d === today ? "today" : d < today ? "past" : "");
          const label = (
            <>
              <span>{"월화수목금토일"[i]}</span>
              <b>{Number(d.slice(-2))}</b>
            </>
          );
          return single && onSelect ? (
            <button
              type="button"
              key={d}
              className={className}
              aria-label={d + " " + single.title + " 명단"}
              disabled={canSelect && !canSelect(single)}
              onClick={() => onSelect(single)}
            >
              {label}
            </button>
          ) : (
            <div key={d} className={className}>
              {label}
            </div>
          );
        })}
        {[...rows.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, r]) => (
            <Fragment key={k}>
              <div className="tb-rh">
                <b>{r.label}</b>
                {!compact && (
                  <small>
                    <i className="dot water" />
                    {r.title}
                  </small>
                )}
              </div>
              {dates.map((d, i) => {
                const s = r.cells.get(d);
                if (!s)
                  return (
                    <div
                      key={d}
                      className={
                        "tc " + (daysOff.includes((i + 1) % 7) ? "off" : "none")
                      }
                    >
                      {daysOff.includes((i + 1) % 7) ? "휴무" : "–"}
                    </div>
                  );
                const value = phase(s, now),
                  key = sessionKey(s),
                  cls =
                    "tc " +
                    (value === "진행 중"
                      ? "live "
                      : value === "종료"
                        ? "past "
                        : "") +
                    (key === selected ? "sel " : "") +
                    (s.booked === 0 ? "empty " : "");
                const body = (
                  <>
                    <span className="n">
                      {s.booked}
                      {!compact && <small>/{s.capacity}</small>}
                    </span>
                    {!compact && (
                      <span className="lab">
                        {value === "진행 중"
                          ? "진행 중"
                          : s.remaining
                            ? s.remaining + "자리"
                            : "마감"}
                      </span>
                    )}
                    <Meter session={s} thin />
                  </>
                );
                const label =
                  d +
                  " " +
                  s.title +
                  " " +
                  r.label +
                  " 예약 " +
                  s.booked +
                  "명, 남은 " +
                  s.remaining +
                  "자리";
                return onSelect ? (
                  <button
                    type="button"
                    className={cls}
                    aria-label={label}
                    key={d}
                    disabled={canSelect && !canSelect(s)}
                    aria-pressed={key === selected}
                    onClick={() => onSelect(s)}
                  >
                    {body}
                  </button>
                ) : (
                  <Link
                    to={sessionHref(s)}
                    className={cls}
                    aria-label={label}
                    key={d}
                  >
                    {body}
                  </Link>
                );
              })}
            </Fragment>
          ))}
      </div>
      {!rows.size && (
        <p className="six-empty">이 주에 예정된 수업이 없습니다.</p>
      )}
    </div>
  );
}
