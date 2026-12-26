import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { Link } from "react-router";

import {
  type AdminSession,
  type BoardProgram,
  addDays,
  classTone,
  groupClosure,
  groupOccupancy,
  sessionGroupKey,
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
  session: Pick<AdminSession, "capacity" | "remaining">;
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
/** Hydrate with the loader clock, then refresh only when a session changes phase. */
export function useBoardTime(
  now: string,
  sessions: AdminSession[],
  minuteTick = false,
) {
  const [time, setTime] = useState(() => Date.parse(now));
  useEffect(() => {
    let timer: number | undefined;
    function refresh() {
      window.clearTimeout(timer);
      const current = Date.now();
      setTime(current);
      let next = minuteTick
        ? (Math.floor(current / 60_000) + 1) * 60_000
        : Infinity;
      for (const session of sessions) {
        for (const timestamp of [session.start, session.end]) {
          const boundary = Date.parse(timestamp);
          if (boundary > current && boundary < next) next = boundary;
        }
      }
      if (Number.isFinite(next)) {
        timer = window.setTimeout(
          refresh,
          Math.min(next - current, 2_147_483_647),
        );
      }
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [now, sessions, minuteTick]);
  return time;
}

export function WeekBoard({
  sessions,
  programs,
  first,
  today,
  now,
  daysOff,
  blockBadge,
  compact = false,
  selected,
  onSelect,
  onGroup,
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
  blockBadge?: (date: string) => ReactNode;
  compact?: boolean;
  selected?: string;
  onSelect?: (s: AdminSession) => void;
  onGroup?: (sessions: AdminSession[]) => void;
  canSelect?: (s: AdminSession) => boolean;
  /** Move mode: key of the session being moved (dashed source cell). */
  from?: string;
  /** Key of a cell to highlight briefly after a move. */
  moved?: string;
}) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const sorted = weekRows(sessions, dates, programs);
  const isOff = (i: number) => daysOff.includes((i + 1) % 7);
  const time = useBoardTime(now, sessions);
  const liveSessions = new Set(
    sessions.filter(
      (s) =>
        !s.closure && Date.parse(s.start) <= time && time < Date.parse(s.end),
    ),
  );
  const liveRows = new Set(
    sorted
      .filter(([, row]) =>
        [...row.cells.values()].some((slots) =>
          slots.some((s) => liveSessions.has(s)),
        ),
      )
      .map(([key]) => key),
  );

  function cell(
    row: (typeof sorted)[number][1],
    date: string,
    index: number,
    web: boolean,
  ) {
    const slots = row.cells.get(date);
    if (!slots) {
      const off = isOff(index);
      return (
        <div
          key={date}
          className={(web ? "" : "tc ") + (off ? "off" : "none")}
          aria-hidden={(web && !off) || undefined}
        >
          {off ? "휴무" : web ? null : "–"}
        </div>
      );
    }
    const firstSlot = slots[0];
    const multi = slots.length > 1;
    const closed = groupClosure(slots);
    const { booked, capacity, remaining } = groupOccupancy(slots);
    const live = slots.some((s) => liveSessions.has(s));
    const past = slots.every((s) => Date.parse(s.end) <= time);
    const matches = (key?: string) =>
      !!key && slots.some((s) => sessionKey(s) === key);
    const active = matches(selected) || sessionGroupKey(firstSlot) === selected;
    const blocked = !!canSelect && !slots.some(canSelect);
    const cls = [
      web ? "cell" : "tc",
      multi && "multi",
      live && "live",
      past && "past",
      active && "sel",
      web && !remaining && "full",
      !web && remaining === capacity && "empty",
      matches(from) && "from",
      from && blocked && !matches(from) && !past && "dis",
      matches(moved) && "moved",
    ]
      .filter(Boolean)
      .join(" ");
    const label =
      date +
      " " +
      row.title +
      " " +
      row.label +
      " 예약 " +
      booked +
      "명, 남은 " +
      remaining +
      "자리" +
      (closed ? ", " + closed : "") +
      (live ? ", 진행 중" : "") +
      (multi ? ", 회차 " + slots.length + "개" : "");
    const body = (
      <>
        <span className="n">
          {closed || booked}
          {!compact && !closed && <small>/{capacity}</small>}
        </span>
        {multi && (
          <i className="mx" aria-hidden="true">
            {slots.length}
          </i>
        )}
        {!compact && !closed && (
          <span className="lab">
            {live ? "진행 중" : remaining ? remaining + "자리" : "마감"}
          </span>
        )}
        {booked > 0 &&
          (web ? (
            <span className="wbar">
              <i
                style={
                  {
                    "--p":
                      Math.min(
                        100,
                        (100 * (capacity - remaining)) / Math.max(1, capacity),
                      ) + "%",
                  } as CSSProperties
                }
              />
            </span>
          ) : (
            <Meter
              session={{ capacity, remaining }}
              thin
              tone={past ? "done" : live ? "dark" : undefined}
            />
          ))}
      </>
    );
    if (onSelect && (!multi || onGroup)) {
      return (
        <button
          type="button"
          key={date}
          className={cls}
          aria-label={label}
          disabled={blocked}
          aria-pressed={active}
          onClick={() =>
            multi && onGroup ? onGroup(slots) : onSelect(firstSlot)
          }
        >
          {body}
        </button>
      );
    }
    const href = multi
      ? "/admin/schedules?" +
        new URLSearchParams({
          date,
          view: "week",
          group: sessionGroupKey(firstSlot),
        })
      : sessionHref(firstSlot);
    return (
      <Link key={date} to={href} className={cls} aria-label={label}>
        {body}
      </Link>
    );
  }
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
        const header =
          single && onSelect && !from ? (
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
            <div
              key={d}
              className={className}
              aria-current={d === today ? "date" : undefined}
            >
              {label}
            </div>
          );
        const badge = blockBadge?.(d);
        return badge ? (
          <div key={d} className="week-date">
            {header}
            {badge}
          </div>
        ) : (
          header
        );
      })}
      {sorted.map(([k, r]) => (
        <Fragment key={k}>
          <div className={liveRows.has(k) ? "tb-rh live" : "tb-rh"}>
            {r.label && <b>{r.label}</b>}
            {compact ? (
              <small className="home-class-name" title={r.title}>
                {r.title}
              </small>
            ) : (
              <small>
                <i className={"dot " + classTone(r.program)} />
                {r.title}
              </small>
            )}
          </div>
          {dates.map((d, i) => cell(r, d, i, false))}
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
          <div className={liveRows.has(k) ? "rl live" : "rl"}>
            <b>
              <i className={"dot " + classTone(r.program)} />
              {r.label || r.title}
            </b>
            {r.label && <small>{r.title}</small>}
          </div>
          {dates.map((d, i) => cell(r, d, i, true))}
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
