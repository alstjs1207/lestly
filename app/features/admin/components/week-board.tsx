import { type CSSProperties, Fragment } from "react";
import { Link } from "react-router";

import {
  type AdminSession,
  type BoardProgram,
  addDays,
  classTone,
  phase,
  sessionHref,
  sessionKey,
  weekRows,
} from "../utils/session-board";

/**
 * Seat meter (`.bar`). `full` (violet) is added when no seats remain.
 * tone="done" greys the fill for ended sessions; tone="dark" uses the
 * ink track for the live cell and the hero card. The canvas class is
 * `.bar.dark`, renamed to `.bar.ink` here because `.dark` is the global
 * theme class (it would re-declare the app's dark tokens on the bar).
 */
export function Meter({
  session: s,
  thin = false,
  tone,
}: {
  session: AdminSession;
  thin?: boolean;
  tone?: "done" | "dark";
}) {
  return (
    <span
      className={[
        "bar",
        thin && "thin",
        s.remaining === 0 && "full",
        tone === "dark" ? "ink" : tone,
      ]
        .filter(Boolean)
        .join(" ")}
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
/** "드로잉 기초" → "드로잉": the mobile board row header shows the first word. */
export const shortTitle = (title: string) => title.trim().split(/\s+/)[0] ?? title;

export function WeekBoard({
  sessions,
  programs,
  first,
  today,
  now,
  daysOff,
  compact = false,
  selected,
  onSelect,
  canSelect,
  from,
  moved,
}: {
  sessions: AdminSession[];
  programs?: BoardProgram[];
  first: string;
  today: string;
  now: string;
  daysOff: number[];
  compact?: boolean;
  selected?: string;
  onSelect?: (s: AdminSession) => void;
  canSelect?: (s: AdminSession) => boolean;
  /** Move mode: key of the session being moved (dashed source cell). */
  from?: string;
  /** Key of a cell to highlight briefly after a move. */
  moved?: string;
}) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const sorted = weekRows(sessions, dates, programs);
  const isOff = (i: number) => daysOff.includes((i + 1) % 7);
  const cellLabel = (s: AdminSession, time: string) =>
    s.date +
    " " +
    s.title +
    " " +
    time +
    " 예약 " +
    s.booked +
    "명, 남은 " +
    s.remaining +
    "자리";
  const board = (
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
        return single && onSelect && !from ? (
          <button
            type="button"
            key={d}
            className={className}
            aria-current={d === today ? "date" : undefined}
            aria-label={d + " " + single.title + " 명단"}
            disabled={canSelect && !canSelect(single)}
            onClick={() => onSelect(single)}
          >
            {label}
          </button>
        ) : (
          <div key={d} className={className} aria-current={d === today ? "date" : undefined}>
            {label}
          </div>
        );
      })}
      {sorted.map(([k, r]) => (
        <Fragment key={k}>
          <div className="tb-rh">
            {r.label && <b>{r.label}</b>}
            {compact ? (
              <small className="home-class-name" title={r.title}>
                {r.title}
              </small>
            ) : (
              <small>
                <i className={"dot " + classTone(r.program)} />
                {r.label ? shortTitle(r.title) : r.title}
              </small>
            )}
          </div>
          {dates.map((d, i) => {
            const s = r.cells.get(d);
            if (!s)
              return (
                <div key={d} className={"tc " + (isOff(i) ? "off" : "none")}>
                  {isOff(i) ? "휴무" : "–"}
                </div>
              );
            const value = phase(s, now),
              key = sessionKey(s),
              blocked = !!canSelect && !canSelect(s),
              cls = [
                "tc",
                value === "진행 중" && "live",
                value === "종료" && "past",
                key === selected && "sel",
                s.remaining === s.capacity && "empty",
                key === from && "from",
                !!from &&
                  blocked &&
                  key !== from &&
                  value !== "종료" &&
                  "dis",
                key === moved && "moved",
              ]
                .filter(Boolean)
                .join(" ");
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
                {s.booked > 0 && (
                  <Meter
                    session={s}
                    thin
                    tone={
                      value === "종료"
                        ? "done"
                        : value === "진행 중"
                          ? "dark"
                          : undefined
                    }
                  />
                )}
              </>
            );
            const label = cellLabel(s, r.label);
            return onSelect ? (
              <button
                type="button"
                className={cls}
                aria-label={label}
                key={d}
                disabled={blocked}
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
  );
  if (compact)
    return (
      <div className="six-week mini">
        {board}
        {!sorted.length && (
          <p className="six-empty">이 주에 예정된 수업이 없어요.</p>
        )}
      </div>
    );
  /* Web board (canvas .wk): rows = class times, columns = weekdays. */
  const web = (
    <div className="wk tnum" role="group" aria-label="주간 타임 보드">
      <div className="hd2 corner">타임</div>
      {dates.map((d, i) => (
        <div key={d} className={"hd2" + (d === today ? " today" : "")}>
          {"월화수목금토일"[i]}
          <b>{Number(d.slice(-2))}</b>
        </div>
      ))}
      {sorted.map(([k, r]) => (
        <Fragment key={k}>
          <div className="rl">
            <b>
              <i className={"dot " + classTone(r.program)} />
              {r.label || r.title}
            </b>
            {r.label && <small>{r.title}</small>}
          </div>
          {dates.map((d, i) => {
            const s = r.cells.get(d);
            if (!s)
              return isOff(i) ? (
                <div key={d} className="off">
                  휴무
                </div>
              ) : (
                <div key={d} className="none" aria-hidden="true" />
              );
            const value = phase(s, now),
              key = sessionKey(s),
              blocked = !!canSelect && !canSelect(s),
              cls = [
                "cell",
                s.remaining === 0 && "full",
                value === "종료" && "past",
                value === "진행 중" && "live",
                key === selected && "sel",
                key === from && "from",
                !!from && blocked && key !== from && "dis",
                key === moved && "moved",
              ]
                .filter(Boolean)
                .join(" ");
            const body = (
              <>
                <span className="n">
                  {s.booked}
                  <small>/{s.capacity}</small>
                </span>
                <span className="lab">
                  {value === "진행 중"
                    ? "진행 중"
                    : s.remaining
                      ? s.remaining + "자리"
                      : "마감"}
                </span>
                {s.booked > 0 && (
                  <span className="wbar">
                    <i
                      style={
                        {
                          "--p":
                            Math.min(
                              100,
                              (100 * (s.capacity - s.remaining)) /
                                Math.max(1, s.capacity),
                            ) + "%",
                        } as CSSProperties
                      }
                    />
                  </span>
                )}
              </>
            );
            const label = cellLabel(s, r.label);
            return onSelect ? (
              <button
                type="button"
                className={cls}
                aria-label={label}
                key={d}
                disabled={blocked}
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
  );
  return (
    <div className="six-week wk-v2">
      <div className="sch-web">{web}</div>
      <div className="sch-m">{board}</div>
      {!sessions.length && (
        <p className="six-empty">이 주에 예정된 수업이 없어요.</p>
      )}
    </div>
  );
}
