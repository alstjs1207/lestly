import type { Route } from "./+types/calendar";

import {
  CalendarMinus,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Info,
  ListChecks,
  Plus,
  Repeat,
} from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link, data, useFetcher, useSearchParams } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/core/components/ui/dropdown-menu";
import makeServerClient from "~/core/lib/supa-client.server";
import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";
import {
  type BookingBlock,
  matchesBookingBlock,
} from "~/features/app-settings/booking-blocks";
import { getAdminBookingBlocks } from "~/features/app-settings/booking-blocks.server";
import { PassCancellationFields } from "~/features/lesson-passes/cancellation-fields";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import {
  type BlockDraft,
  BookingBlockDialog,
  BookingBlockReleaseDialog,
} from "../../components/booking-block-manager";
import { CalendarLanes } from "../../components/calendar-lanes";
import { DaySessions, MonthBoard } from "../../components/month-board";
import { MoveEditor } from "../../components/schedule-move-editor";
import {
  md,
  mdw,
  objectLabel,
  ordinalWeek,
} from "../../components/schedule-move-format";
import { useAdminNotice } from "../../components/schedule-toast";
import { SessionActions } from "../../components/session-actions";
import { type Scope, SessionRoster } from "../../components/session-roster";
import { WeekBoard } from "../../components/week-board";
import { requireAdminRole } from "../../guards.server";
import { durationLabel } from "../../utils/classes-format";
import { readSeriesCounts } from "../../utils/schedule-move.server";
import {
  type AdminSession,
  type BoardMember,
  addDays,
  classTone,
  clock,
  closureLabel,
  groupOccupancy,
  monday,
  sessionGroupKey,
  sessionKey,
  teacherLabel,
  validDay,
} from "../../utils/session-board";
import {
  readSessionBoard,
  readSessionStudents,
} from "../../utils/session-board.server";

function monthStart(day: string, offset: number) {
  const d = new Date(day.slice(0, 7) + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 10);
}
export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const params = new URL(request.url).searchParams,
    now = new Date(),
    today = toKSTDateString(now);
  const legacy =
    params.has("year") && params.has("month")
      ? params.get("year") + "-" + params.get("month")!.padStart(2, "0") + "-01"
      : null;
  const day = validDay(params.get("date") ?? legacy, today),
    monthly =
      params.get("view") === "month" || (!!legacy && !params.has("view"));
  const first = monday(monthly ? monthStart(day, 0) : day),
    last = monthly
      ? addDays(monday(addDays(monthStart(day, 1), -1)), 6)
      : addDays(first, 6);
  const board = await readSessionBoard(
    client,
    organizationId,
    first,
    last,
    today,
  );
  const requestedSession = params.get("session");
  const requestedGroup = params.get("group");
  const grouped =
    !monthly && requestedGroup && !requestedSession
      ? board.sessions.filter((s) => sessionGroupKey(s) === requestedGroup)
      : [];
  const selected = requestedSession
    ? board.sessions.find((s) => sessionKey(s) === requestedSession)
    : grouped.length === 1
      ? grouped[0]
      : undefined;
  const [candidates, series, bookingBlocks] = await Promise.all([
    selected && !selected.closure
      ? readSessionStudents(
          client,
          organizationId,
          selected,
          now.toISOString(),
          board.programs.some((p) => p.id === selected.program && p.active),
        )
      : [],
    selected
      ? readSeriesCounts(client, organizationId, selected)
      : ({} as Record<number, number>),
    getAdminBookingBlocks(client, organizationId, first, last),
  ]);
  headers.set("Cache-Control", "private, no-store");
  return data(
    {
      ...board,
      bookingBlocks,
      selected,
      candidates,
      series,
      first,
      last,
      day,
      today,
      monthly,
      now: now.toISOString(),
    },
    { headers },
  );
}
type Mode = {
  kind: "move" | "cancel";
  scope: Scope;
  source: AdminSession;
  member: BoardMember;
  /** Future bookings in the member's series (for "이후 회차까지"). */
  series?: number;
};
function ScheduleBoard({
  week,
  onStep,
  children,
}: {
  week?: string;
  onStep: (direction: -1 | 1) => void;
  children: ReactNode;
}) {
  const board = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const suppressTap = useRef(false);
  const previousWeek = useRef(week);
  useLayoutEffect(() => {
    const previous = previousWeek.current;
    previousWeek.current = week;
    if (
      !previous ||
      !week ||
      previous === week ||
      !window.matchMedia(
        "(max-width: 767px) and (prefers-reduced-motion: no-preference)",
      ).matches
    )
      return;
    const animation = board.current?.firstElementChild?.animate(
      [
        { transform: `translateX(${week > previous ? 48 : -48}px)` },
        { transform: "translateX(0)" },
      ],
      { duration: 180, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [week]);

  function resetDrag() {
    start.current = null;
    board.current?.style.removeProperty("--week-drag");
  }

  return (
    <div
      ref={board}
      className={week ? "six-board swipe-week" : "six-board"}
      onPointerDownCapture={() => {
        suppressTap.current = false;
      }}
      onTouchStart={(e) => {
        resetDrag();
        suppressTap.current = false;
        if (
          !week ||
          e.touches.length !== 1 ||
          !window.matchMedia("(max-width: 767px)").matches
        )
          return;
        const { clientX: x, clientY: y } = e.touches[0];
        start.current = { x, y };
      }}
      onTouchMove={(e) => {
        if (!start.current) return;
        const dx = e.touches[0].clientX - start.current.x;
        const dy = e.touches[0].clientY - start.current.y;
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          resetDrag();
        } else if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          board.current?.style.setProperty(
            "--week-drag",
            Math.max(-48, Math.min(48, dx / 3)) + "px",
          );
        }
      }}
      onTouchCancel={resetDrag}
      onTouchEnd={(e) => {
        if (!start.current) return;
        const dx = e.changedTouches[0].clientX - start.current.x;
        const dy = e.changedTouches[0].clientY - start.current.y;
        resetDrag();
        if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          suppressTap.current = true;
          onStep(dx < 0 ? 1 : -1);
        }
      }}
      onClickCapture={(e) => {
        if (suppressTap.current && e.detail) {
          suppressTap.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {children}
    </div>
  );
}

function SessionChoices({
  slots,
  choose,
  possible,
}: {
  slots: AdminSession[];
  choose: (s: AdminSession) => void;
  possible: (s: AdminSession) => boolean;
}) {
  const first = slots[0];
  const { capacity, booked, remaining } = groupOccupancy(slots);
  const sameRemaining = slots.every((s) => s.remaining === remaining);
  return (
    <section className="session-choices" aria-label="회차 목록">
      <header className="wr-head">
        <i className={"dot " + classTone(first.program)} />
        <div className="mid">
          <b>
            {first.title}{" "}
            <span className="session-time">{clock(first.start)} 시작</span>
          </b>
          <small>
            회차 {slots.length}개 · {teacherLabel(first.teacher)} · {booked}/
            {capacity}
            {sameRemaining && " · " + remaining + "자리 남음"}
          </small>
        </div>
      </header>
      {slots.map((s) => (
        <button
          type="button"
          key={sessionKey(s)}
          disabled={!possible(s)}
          onClick={() => choose(s)}
        >
          <span>
            <b className="session-time">
              {clock(s.start)}–{clock(s.end)}
            </b>
            <small>
              {durationLabel((Date.parse(s.end) - Date.parse(s.start)) / 60000)}
            </small>
          </span>
          <span>
            {closureLabel(s) || s.booked + "명 예약"}
            {!sameRemaining && " · " + s.remaining + "자리 남음"}
          </span>
          <ChevronRight className="ic sm" aria-hidden="true" />
        </button>
      ))}
      <p className="hint">
        시간이 겹치는 회차는 정원 {capacity}자리를 함께 써요.
      </p>
    </section>
  );
}

export default function Calendar({ loaderData: d }: Route.ComponentProps) {
  const [p, set] = useSearchParams(),
    [mode, setMode] = useState<Mode | null>(null),
    [moveGroup, setMoveGroup] = useState<string | null>(null),
    [target, setTarget] = useState<AdminSession | null>(null),
    [confirm, setConfirm] = useState(false),
    [moved, setMoved] = useState<string>();
  const showNotice = useAdminNotice();
  const [previousSlot, setPreviousSlot] = useState<{
    target: string;
    source: string;
    day: string;
  }>();
  const [releaseBlocks, setReleaseBlocks] = useState<BookingBlock[] | null>(
    null,
  );
  const [blockDraft, setBlockDraft] = useState<BlockDraft | null>(null);
  const f = useFetcher<{ success: boolean; error?: string }>(),
    busy = f.state !== "idle";
  const [done, setDone] = useState(f.data);
  useEffect(() => {
    if (f.state === "idle" && f.data && f.data !== done) {
      setDone(f.data);
      if (f.data.success && mode) {
        const name = mode.member.name;
        if (mode.kind === "move" && target) {
          showNotice(
            objectLabel(name) +
              " " +
              mdw(target.date) +
              " " +
              clock(target.start) +
              "로 옮겼어요",
          );
          setMoved(sessionKey(target));
        } else
          showNotice(
            name +
              " " +
              md(mode.source.date) +
              (mode.scope === "future" ? "부터" : "") +
              " 예약을 취소했어요",
          );
        setMode(null);
        setTarget(null);
        setConfirm(false);
      }
    }
  }, [f.state, f.data, done]);
  useEffect(() => {
    if (!moved) return;
    const t = setTimeout(() => setMoved(undefined), 3000);
    return () => clearTimeout(t);
  }, [moved]);
  function go(values: Record<string, string | null>) {
    const next = new URLSearchParams(p);
    next.delete("roster");
    next.delete("group");
    next.delete("year");
    next.delete("month");
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    set(next, { preventScrollReset: values.roster !== "full" });
  }
  const moving = mode?.kind === "move";
  const program = p.get("class") ?? "",
    rows = d.sessions.filter(
      (s) => moving || !program || s.program === Number(program),
    );
  const blockHistory =
    "/admin/settings?blocks_date=" + d.day + "#booking-blocks";
  const visibleBlocks = d.bookingBlocks.filter(
    (b) =>
      !program || b.program_id === null || b.program_id === Number(program),
  );
  function blockBadge(date: string) {
    if (moving) return null;
    const blocks = visibleBlocks.filter((b) => b.blocked_date === date);
    if (!blocks.length) return null;
    const all = blocks.some((b) => b.program_id === null);
    const label = all ? "예약 차단" : "일부 차단";
    return (
      <button
        type="button"
        className="calendar-block-badge"
        aria-label={date + " " + label + " " + blocks.length + "건 확인"}
        onClick={() => setReleaseBlocks(blocks)}
      >
        <span>{label}</span>
      </button>
    );
  }
  const sel = d.selected,
    selected =
      sel && rows.some((s) => sessionKey(s) === sessionKey(sel))
        ? sel
        : undefined;
  const blockSession =
    selected &&
    selected.date >= d.today &&
    d.programs.some((c) => c.id === selected.program && c.active)
      ? () =>
          setBlockDraft({
            date: selected.date,
            programId: selected.program,
            startTime: clock(selected.start),
          })
      : undefined;
  const groupKey = moving
    ? moveGroup
    : selected
      ? sessionGroupKey(selected)
      : p.get("group");
  const siblings =
    !d.monthly && groupKey
      ? rows
          .filter((s) => sessionGroupKey(s) === groupKey)
          .sort((a, b) => a.end.localeCompare(b.end))
      : [];
  const siblingConflicts = new Map<string, string>();
  if (selected && siblings.length > 1) {
    for (const slot of siblings) {
      if (sessionKey(slot) === sessionKey(selected)) continue;
      const range = clock(slot.start) + "–" + clock(slot.end);
      for (const member of slot.members) {
        if (!member.cancelled) siblingConflicts.set(member.studentId, range);
      }
    }
  }
  const showChoices = siblings.length > 0 && (moving || !selected);
  function openGroup(slots: AdminSession[]) {
    const group = sessionGroupKey(slots[0]);
    if (moving) setMoveGroup(group);
    else go({ date: slots[0].date, group, session: null });
  }
  const possible = (s: AdminSession) =>
    !moving ||
    (!s.closure &&
      s.start > d.now &&
      s.remaining > 0 &&
      d.programs.some((p) => p.id === s.program && p.active) &&
      sessionKey(mode.source) !== sessionKey(s));
  function choose(s: AdminSession) {
    if (!possible(s)) return;
    if (moving) {
      setMoveGroup(null);
      setTarget(s);
      return;
    }
    go({ date: s.date, session: sessionKey(s) });
  }
  function openConfirmation() {
    f.reset();
    setConfirm(true);
  }
  function stop() {
    setMoveGroup(null);
    setMode(null);
    setTarget(null);
    setConfirm(false);
  }
  const dates = Array.from(
    {
      length:
        Math.round((Date.parse(d.last) - Date.parse(d.first)) / 86400000) + 1,
    },
    (_, i) => addDays(d.first, i),
  );
  const from = (n: number) =>
    d.monthly ? monthStart(d.day, n) : addDays(d.day, n * 7);
  const stepPeriod = (direction: -1 | 1) =>
    go({ date: from(direction), session: null });
  const fields = (s: AdminSession) => (
    <>
      <input type="hidden" name="program_id" value={s.program} />
      <input type="hidden" name="date" value={s.date} />
      <input type="hidden" name="start_time" value={clock(s.start)} />
      <input
        type="hidden"
        name="duration_minutes"
        value={(Date.parse(s.end) - Date.parse(s.start)) / 60000}
      />
      <input
        type="hidden"
        name="time_mode"
        value={s.regular ? "regular" : "manual"}
      />
    </>
  );
  const full = !!selected && p.get("roster") === "full" && !mode;
  const monthNumber = Number(d.day.slice(5, 7));
  const weekThursday = addDays(d.first, 3);
  const weekNumber = Math.ceil(Number(weekThursday.slice(8)) / 7);
  const weekMonth = Number(weekThursday.slice(5, 7));
  const sameMonth = d.last.slice(0, 7) === d.first.slice(0, 7);
  const lastLabel =
    (sameMonth ? "" : Number(d.last.slice(5, 7)) + "/") +
    Number(d.last.slice(8));
  const monthLabel = Number(d.day.slice(0, 4)) + "년 " + monthNumber + "월";
  const webLabel = d.monthly
    ? monthLabel
    : weekMonth +
      "월 " +
      ordinalWeek(weekNumber) +
      " 주 · " +
      md(d.first) +
      " – " +
      lastLabel;
  const mobileLabel = d.monthly
    ? monthLabel
    : weekMonth + "월 " + weekNumber + "주 · " + md(d.first) + "–" + lastLabel;
  const dayRows = rows.filter((s) => s.date === d.day);
  function openDay(day: string, sessions: AdminSession[], mobile: boolean) {
    if (moving) {
      go({ date: day, session: null });
      return;
    }
    if (mobile && sessions.length === 1)
      go({ date: day, session: sessionKey(sessions[0]) });
    else go({ date: day, session: null });
  }
  const when = (s: AdminSession) =>
    mdw(s.date) + " " + clock(s.start) + "–" + clock(s.end);
  const scopeLabel = (m: Mode) =>
    m.scope === "single" ? "이 회차만" : "이후 회차까지";
  const scopeCount = (m: Mode) =>
    m.scope === "single"
      ? "1건"
      : m.series != null
        ? m.series + "건"
        : md(m.source.date) + "부터";
  const moveScreen = moving && d.monthly;
  const editor = (variant: "web" | "mobile") =>
    mode && (
      <MoveEditor
        variant={variant}
        source={mode.source}
        member={mode.member}
        scope={mode.scope}
        onScope={(scope) => setMode({ ...mode, scope })}
        sessions={d.sessions}
        programs={d.programs}
        days={
          variant === "mobile"
            ? dates
            : d.monthly
              ? Array.from({ length: 7 }, (_, i) =>
                  addDays(monday(mode.source.date), i),
                )
              : dates
        }
        month={d.day}
        today={d.today}
        daysOff={d.daysOff}
        target={target}
        onTarget={setTarget}
        possible={possible}
        series={mode.series}
        onClose={stop}
        onSave={openConfirmation}
        onMonth={(n) => go({ date: monthStart(d.day, n), session: null })}
      />
    );
  return (
    <div
      className={
        "six-ui pg six-calendar" +
        (full ? " full-roster" : "") +
        (d.monthly ? " month-view" : "") +
        (moving ? " moving" : "") +
        (moveScreen ? " move-screen" : "")
      }
    >
      <header className="pg-head">
        <h1>
          일정<span className="web-schedule"> 관리</span>
        </h1>
        <div className="actions">
          <span className="seg2" role="group" aria-label="보기">
            {[false, true].map((month) => (
              <button
                type="button"
                key={String(month)}
                aria-pressed={month === d.monthly}
                className={month === d.monthly ? "on" : ""}
                onClick={() =>
                  go({ view: month ? "month" : "week", session: null })
                }
              >
                {month ? "월" : "주"}
              </button>
            ))}
          </span>
          <Link
            className="btn schedule-register"
            to={"/admin/schedules/new?date=" + d.day}
          >
            <Plus className="ic sm" />
            일정 등록
          </Link>
          {!moving && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="sch-m btn schedule-more"
                  aria-label="일정 더보기"
                >
                  <Ellipsis size={19} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="schedule-more-menu"
              >
                <DropdownMenuItem
                  onSelect={() =>
                    setBlockDraft({
                      date: d.day < d.today ? d.today : d.day,
                      programId: d.programs.find(
                        (c) => c.id === Number(program) && c.active,
                      )?.id,
                    })
                  }
                >
                  <CalendarMinus /> 특정 날짜 예약 차단
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to={blockHistory}>
                    <ListChecks /> 차단 내역 관리
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>
      {!moving && (
        <div className="booking-block-toolbar sch-web">
          <button
            type="button"
            className="btn sm"
            disabled={d.day < d.today}
            onClick={() =>
              setBlockDraft({
                date: d.day,
                programId: program ? Number(program) : undefined,
              })
            }
          >
            {d.day} 예약 차단
          </button>
          {selected && (
            <button
              type="button"
              className="btn sm"
              disabled={!blockSession}
              onClick={blockSession}
            >
              이 회차 예약 차단
            </button>
          )}
          <Link className="btn sm" to={blockHistory}>
            차단 관리
          </Link>
          {visibleBlocks
            .filter((b) => b.blocked_date === d.day)
            .map((b) => (
              <span key={b.block_id} className="booking-block-tag">
                예약 차단 · {b.program_title ?? "전체 클래스"} ·{" "}
                {b.start_time ?? "하루 전체"}
              </span>
            ))}
        </div>
      )}
      {selected &&
        !selected.closure &&
        d.bookingBlocks.some((b) =>
          matchesBookingBlock(
            b,
            selected.date,
            selected.program,
            clock(selected.start),
          ),
        ) && (
          <p role="status" className="booking-block-notice">
            이 회차는 학생 신규 예약이 차단되어 있어요. 기존 예약{" "}
            {selected.booked}건은 유지하며 관리자 추가·이동은 가능해요.
          </p>
        )}
      <div className="sc-bar sch-m">
        <button
          type="button"
          className="ab"
          aria-label="이전 기간"
          onClick={() => stepPeriod(-1)}
        >
          <ChevronLeft className="ic" />
        </button>
        <b className="tnum">{mobileLabel}</b>
        <button
          type="button"
          className="ab"
          aria-label="다음 기간"
          onClick={() => stepPeriod(1)}
        >
          <ChevronRight className="ic" />
        </button>
        {program && !moving && (
          <button
            type="button"
            className="btn sm"
            onClick={() => go({ class: null, session: null })}
          >
            필터 해제
          </button>
        )}
        <button
          type="button"
          className="btn today-filter"
          onClick={() => go({ date: d.today, session: null })}
        >
          오늘
        </button>
      </div>
      <div className="fbar sc-fbar sch-web">
        <button
          type="button"
          className="btn sm"
          aria-label="이전 기간"
          onClick={() => stepPeriod(-1)}
        >
          <ChevronLeft className="ic sm" />
        </button>
        <span className="input val tnum sc-range">{webLabel}</span>
        <button
          type="button"
          className="btn sm"
          aria-label="다음 기간"
          onClick={() => stepPeriod(1)}
        >
          <ChevronRight className="ic sm" />
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={() => go({ date: d.today, session: null })}
        >
          오늘
        </button>
        <span className="sp" />
        <span className="cal-legend">
          <i />
          예약 가능
          <i className="live" />
          진행 중<i className="full" />
          마감
        </span>
        <span className="input select val sc-class">
          <select
            aria-label="클래스 필터"
            value={moving ? "" : program}
            disabled={moving}
            onChange={(e) =>
              go({ class: e.target.value || null, session: null })
            }
          >
            <option value="">전체 클래스</option>
            {d.programs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </span>
      </div>
      <div className="sc-wrap">
        <ScheduleBoard
          week={d.monthly ? undefined : d.first}
          onStep={stepPeriod}
        >
          {d.monthly ? (
            <MonthBoard
              blockBadge={blockBadge}
              dates={dates}
              sessions={rows}
              programs={d.programs}
              day={d.day}
              today={d.today}
              now={d.now}
              daysOff={d.daysOff}
              onDay={openDay}
            />
          ) : (
            <>
              <CalendarLanes
                first={d.first}
                today={d.today}
                sessions={rows}
                now={d.now}
                daysOff={d.daysOff}
                selected={
                  moving
                    ? target
                      ? sessionKey(target)
                      : undefined
                    : selected
                      ? sessionKey(selected)
                      : (groupKey ?? undefined)
                }
                onSelect={choose}
                onGroup={openGroup}
                canSelect={possible}
                from={moving ? sessionKey(mode.source) : undefined}
                moved={moved}
              />
              <div className="sch-m">
                <WeekBoard
                  blockBadge={blockBadge}
                  programs={
                    moving
                      ? undefined
                      : d.programs.filter(
                          (p) => !program || p.id === Number(program),
                        )
                  }
                  first={d.first}
                  today={d.today}
                  sessions={rows}
                  now={d.now}
                  daysOff={d.daysOff}
                  selected={
                    moving
                      ? target
                        ? sessionKey(target)
                        : undefined
                      : selected
                        ? sessionKey(selected)
                        : (groupKey ?? undefined)
                  }
                  onSelect={choose}
                  onGroup={openGroup}
                  canSelect={possible}
                  from={moving ? sessionKey(mode.source) : undefined}
                  moved={moved}
                />
              </div>
            </>
          )}
        </ScheduleBoard>
        <aside
          className={
            "schedule-panel" +
            (!selected && !showChoices && !d.monthly && !moving
              ? " no-selection"
              : "") +
            (moving ? " editing" : "")
          }
        >
          {selected &&
            !moving &&
            previousSlot?.target === sessionKey(selected) && (
              <button
                type="button"
                className="session-list-back"
                onClick={() => {
                  go({ date: previousSlot.day, session: previousSlot.source });
                  setPreviousSlot(undefined);
                }}
              >
                <ChevronLeft className="ic sm" aria-hidden="true" /> 원래 회차
                보기 · {md(previousSlot.day)}
              </button>
            )}
          {showChoices && (
            <SessionChoices
              slots={siblings}
              choose={choose}
              possible={possible}
            />
          )}
          {selected && siblings.length > 1 && !moving && !full && (
            <button
              type="button"
              className="session-list-back"
              onClick={() => openGroup(siblings)}
            >
              <ChevronLeft className="ic sm" aria-hidden="true" /> 회차 목록
            </button>
          )}
          {moving ? (
            <>
              <div className="sch-web">{editor("web")}</div>
              {d.monthly ? (
                <div className="sch-m">{editor("mobile")}</div>
              ) : (
                <section className="sch-m mv-panel" aria-label="예약 옮기기">
                  <header className="wr-head">
                    <Repeat className="ic" aria-hidden="true" />
                    <div className="mid">
                      <b>
                        {mode.member.name} 옮기기 · {scopeLabel(mode)}
                      </b>
                      <small>보드에서 옮길 칸을 골라요</small>
                    </div>
                    <button type="button" className="btn sm" onClick={stop}>
                      그만두기
                    </button>
                  </header>
                  <div className="mv-route tnum">
                    <div>
                      <small>지금</small>
                      <b>{when(mode.source)}</b>
                      <span>{mode.source.title}</span>
                    </div>
                    <ChevronRight className="ic" aria-hidden="true" />
                    <div className={target ? "to" : "to empty"}>
                      <small>옮길 곳</small>
                      <b>{target ? when(target) : "칸을 골라요"}</b>
                      <span>
                        {target
                          ? target.title +
                            " · " +
                            target.booked +
                            "/" +
                            target.capacity
                          : "보드에서 선택"}
                      </span>
                    </div>
                  </div>
                  <p className="hint">
                    <Info className="ic sm" aria-hidden="true" />
                    점선 칸이 지금 예약 · 흐린 칸(마감·진행 중·지난 회차)은 못
                    골라요 · 다른 클래스 칸도 고를 수 있어요
                  </p>
                  <div ref={reserveMobileDockSpace} className="m-dock">
                    <div className="sum">
                      <b className="tnum">
                        {when(mode.source)} →{" "}
                        {target ? when(target) : "칸을 골라요"}
                      </b>
                      <span>
                        {mode.member.name} · {scopeLabel(mode)}{" "}
                        {scopeCount(mode)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={!target}
                      onClick={openConfirmation}
                    >
                      옮기기
                    </button>
                  </div>
                </section>
              )}
            </>
          ) : (
            <>
              {d.monthly && (
                <DaySessions
                  date={d.day}
                  rows={dayRows}
                  programs={d.programs}
                  possible={possible}
                  now={d.now}
                  selected={selected ? sessionKey(selected) : undefined}
                  desktopOnly={!!selected}
                  select={(s) => {
                    go({
                      date: s.date,
                      session: sessionKey(s),
                      view: "month",
                    });
                  }}
                />
              )}
              {selected ? (
                <SessionRoster
                  key={sessionKey(selected)}
                  session={selected}
                  actions={
                    !mode && selected.start > d.now ? (
                      <SessionActions
                        session={selected}
                        today={d.today}
                        siblings={rows}
                        onVisit={choose}
                        onBlock={blockSession}
                        onDone={(message, target, closed) => {
                          setPreviousSlot(
                            target && (closed || selected.regular)
                              ? {
                                  target: sessionKey(target),
                                  source: sessionKey(selected),
                                  day: selected.date,
                                }
                              : undefined,
                          );
                          showNotice(message);
                          choose(target ?? selected);
                        }}
                      />
                    ) : null
                  }
                  students={
                    siblingConflicts.size
                      ? d.candidates.map((c) => ({
                          ...c,
                          reason:
                            c.reason &&
                            (siblingConflicts.get(c.id) ?? c.reason),
                        }))
                      : d.candidates
                  }
                  full={full}
                  month={d.monthly}
                  now={d.now}
                  fields={fields(selected)}
                  moving={!!mode}
                  series={d.series}
                  onToast={showNotice}
                  onFull={() => go({ roster: "full" })}
                  onBack={() =>
                    go({ session: d.monthly ? null : sessionKey(selected) })
                  }
                  onAction={(kind, member, scope) => {
                    setMoveGroup(null);
                    setMode({
                      kind,
                      source: selected,
                      member,
                      scope,
                      series: d.series?.[member.id],
                    });
                    setTarget(null);
                    if (kind === "cancel") openConfirmation();
                    else if (!d.monthly && p.get("roster") === "full")
                      go({ session: sessionKey(selected) });
                  }}
                />
              ) : (
                !showChoices &&
                !d.monthly &&
                rows.length > 0 && (
                  <p className="hint sc-empty-hint">
                    <Info className="ic sm" aria-hidden="true" />
                    <span>
                      칸을 누르면<span className="sch-m"> 보드 아래에</span> 그
                      회차 명단이 열려요 · 빈 칸(–)은 타임이 없는 날
                    </span>
                  </p>
                )
              )}
            </>
          )}
        </aside>
      </div>
      <Dialog
        open={!!mode && confirm}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setConfirm(false);
            if (mode?.kind === "cancel") setMode(null);
          }
        }}
      >
        <DialogContent className="schedule-sheet sch-confirm">
          <DialogHeader>
            <DialogTitle>
              {mode?.kind === "move"
                ? "예약을 옮길까요?"
                : "예약을 취소할까요?"}
            </DialogTitle>
            <DialogDescription>
              {mode &&
                mode.member.name +
                  " · " +
                  scopeLabel(mode) +
                  " " +
                  scopeCount(mode) +
                  (mode.scope === "future" ? " · 지난 회차는 그대로" : "")}
            </DialogDescription>
          </DialogHeader>
          {mode && (
            <f.Form
              method="post"
              action={
                "/api/admin/schedules/" +
                mode.member.id +
                "/" +
                (mode.kind === "move" ? "update" : "delete")
              }
            >
              <input type="hidden" name="inline" value="1" />
              <input
                type="hidden"
                name="student_id"
                value={mode.member.studentId}
              />
              {mode.kind === "move" && target && fields(target)}
              {mode.kind === "move" &&
                target &&
                d.bookingBlocks.some((b) =>
                  matchesBookingBlock(
                    b,
                    target.date,
                    target.program,
                    clock(target.start),
                  ),
                ) && (
                  <p className="booking-block-notice">
                    옮길 회차는 학생 신규 예약이 차단되어 있어요. 관리자 이동은
                    가능해요.
                  </p>
                )}
              {mode.kind === "cancel" && mode.member.lessonPassId && (
                <PassCancellationFields />
              )}
              {mode.kind === "move" &&
                target &&
                (mode.member.lessonPassId ||
                  d.candidates.find((s) => s.id === mode.member.studentId)
                    ?.passes?.length) && (
                  <label className="field">
                    사용할 수강권
                    <select
                      className="input full"
                      name="lesson_pass_id"
                      defaultValue=""
                    >
                      <option value="">
                        현재 수강권 유지 · 같은 회원과 클래스인 경우
                      </option>
                      {d.candidates
                        .find((s) => s.id === mode.member.studentId)
                        ?.passes?.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {p.remaining}회 · ~{p.expires_on}
                          </option>
                        ))}
                    </select>
                    <p className="hint">
                      다른 수강권으로 옮기면 원래 권에 1회를 돌려주고 선택한
                      권에서 1회를 사용해요.
                    </p>
                  </label>
                )}
              <input
                type="hidden"
                name={mode.kind === "move" ? "update_scope" : "delete_scope"}
                value={mode.scope}
              />
              <div className="mv-route tnum">
                <div>
                  <small>{mode.kind === "move" ? "지금" : "취소할 예약"}</small>
                  <b>{when(mode.source)}</b>
                  <span>{mode.source.title}</span>
                </div>
                {mode.kind === "move" && target && (
                  <>
                    <ChevronRight className="ic" aria-hidden="true" />
                    <div className="to">
                      <small>옮길 곳</small>
                      <b>{when(target)}</b>
                      <span>{target.title}</span>
                    </div>
                  </>
                )}
              </div>
              {f.data?.error && (
                <p className="errm" role="alert">
                  {f.data.error}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setConfirm(false);
                    if (mode.kind === "cancel") setMode(null);
                  }}
                >
                  닫기
                </Button>
                <Button
                  variant={mode.kind === "move" ? "default" : "destructive"}
                  disabled={busy || (mode.kind === "move" && !target)}
                >
                  {busy
                    ? "처리 중…"
                    : mode.kind === "move"
                      ? "옮기기"
                      : "예약 취소"}
                </Button>
              </DialogFooter>
            </f.Form>
          )}
        </DialogContent>
      </Dialog>
      {releaseBlocks && (
        <BookingBlockReleaseDialog
          blocks={releaseBlocks}
          onClose={() => setReleaseBlocks(null)}
          onSaved={showNotice}
        />
      )}
      {blockDraft && (
        <BookingBlockDialog
          draft={blockDraft}
          today={d.today}
          programs={d.programs}
          onClose={() => setBlockDraft(null)}
          onSaved={showNotice}
        />
      )}
    </div>
  );
}
