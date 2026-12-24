import type { Route } from "../screens/+types/attendance";
import type { action } from "../screens/attendance";

import {
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HistoryIcon,
  InfoIcon,
  SquareCheckIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  useBlocker,
  useFetcher,
  useRevalidator,
  useSearchParams,
} from "react-router";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";
import { useAdminNotice } from "~/features/admin/components/schedule-toast";
import { AttendancePass } from "~/features/lesson-passes/attendance-pass";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { type AttendanceStatus, attendanceLabels } from "../lib/attendance";
import {
  attendanceShortLabels,
  attendanceStripDays,
  civilAddDays,
  civilDateLabel,
  civilLongLabel,
  civilWeekday,
  kstMonthDay,
  kstMonthDayWeekday,
  kstStamp,
  kstTime,
  kstTimeRange,
  shortStatus,
} from "../lib/format";

type LoaderData = Route.ComponentProps["loaderData"];
type Lesson = LoaderData["schedules"][number];

const SEG_VALUES = ["PRESENT", "ABSENT", "PENDING"] as const;
const SEG_TONE: Record<AttendanceStatus, string> = {
  PRESENT: "on-present",
  ABSENT: "on-absent",
  PENDING: "on-pending",
};

export default function AttendanceManager({
  loaderData,
}: Route.ComponentProps) {
  const key = `${loaderData.date}:${loaderData.pendingOnly}:${loaderData.page}`;
  return <AttendanceEditor key={key} {...loaderData} />;
}

function AttendanceEditor({
  organizationId,
  schedules,
  date,
  pendingOnly,
  page,
  totalCount,
  now,
  // Decorations may be missing (older loader payloads / tests).
  pendingCount = null,
  pendingDays = [],
  daysOff = [],
}: LoaderData) {
  const fetcher = useFetcher<typeof action>();
  const showNotice = useAdminNotice();
  const pendingNotice = useRef<string | null>(null);
  const historyFetcher = useFetcher<{
    events: {
      event_id: number;
      version: number;
      previous_status: string;
      status: string;
      actor_name: string;
      recorded_at: string;
    }[];
    error?: string;
  }>();
  const revalidator = useRevalidator();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<
    Record<number, { status: AttendanceStatus; version: number }>
  >({});
  const [confirm, setConfirm] = useState(false);
  const [historyLesson, setHistoryLesson] = useState<Lesson | null>(null);
  const busy = fetcher.state !== "idle";
  const status = (s: Lesson) =>
    draft[s.schedule_id]?.status ?? (s.attendance_status as AttendanceStatus);
  const changes = schedules.filter(
    (s) =>
      draft[s.schedule_id] !== undefined &&
      draft[s.schedule_id]?.status !== s.attendance_status,
  );
  const recharge = changes.filter(
    (s) =>
      s.pass_refunded &&
      s.attendance_status === "ABSENT" &&
      status(s) !== "ABSENT",
  );
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      changes.length > 0 &&
      !busy &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  useEffect(() => {
    if (!changes.length) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [changes.length]);
  useEffect(() => {
    if (
      fetcher.state === "idle" &&
      fetcher.data?.success &&
      "changed" in fetcher.data &&
      pendingNotice.current !== null
    ) {
      setDraft({});
      setConfirm(false);
      showNotice(
        `출결 ${fetcher.data.changed}건을 저장했어요` + pendingNotice.current,
      );
      pendingNotice.current = null;
    }
  }, [fetcher.state, fetcher.data, showNotice]);
  const started = (s: Lesson) =>
    Date.parse(s.start_time) <= Math.max(Date.parse(now), Date.now());
  const pending = schedules.filter(
    (s) => status(s) === "PENDING" && started(s),
  );
  const counts = { PENDING: 0, PRESENT: 0, ABSENT: 0 };
  schedules.forEach((s) => counts[status(s)]++);
  const markPresent = (lessons: Lesson[]) =>
    setDraft((current) => ({
      ...current,
      ...Object.fromEntries(
        lessons.map((s) => [
          s.schedule_id,
          {
            status: "PRESENT" as const,
            version: current[s.schedule_id]?.version ?? s.attendance_version,
          },
        ]),
      ),
    }));
  const setStatus = (s: Lesson, value: AttendanceStatus) =>
    setDraft((current) => ({
      ...current,
      [s.schedule_id]: {
        status: value,
        version: current[s.schedule_id]?.version ?? s.attendance_version,
      },
    }));
  function changeParams(values: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    if ("date" in values || "view" in values) next.delete("session");
    Object.entries(values).forEach(([k, v]) =>
      v === null ? next.delete(k) : next.set(k, v),
    );
    setParams(next);
  }
  const goDate = (value: string) =>
    changeParams({ date: value, page: null, view: null });
  const moveDate = (offset: number) => goDate(civilAddDays(date, offset));
  const today = toKSTDateString(new Date(now));
  const dateStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = dateStrip.current;
    const selected = row?.querySelector<HTMLButtonElement>(
      '[aria-pressed="true"]',
    );
    if (!row || !selected) return;
    const centerSelected = () => {
      row.scrollLeft =
        selected.offsetLeft - (row.clientWidth - selected.offsetWidth) / 2;
    };
    centerSelected();
    const observer = new ResizeObserver(centerSelected);
    observer.observe(row);
    return () => observer.disconnect();
  }, [date, pendingOnly]);
  const groups = new Map<string, Lesson[]>();
  schedules.forEach((s) => {
    const group = `${s.program_id}|${s.start_time}|${s.end_time}`;
    groups.set(group, [...(groups.get(group) ?? []), s]);
  });
  const summary = changes.reduce(
    (acc, s) => ({ ...acc, [status(s)]: acc[status(s)] + 1 }),
    { PENDING: 0, PRESENT: 0, ABSENT: 0 },
  );
  const summaryText = [
    `${changes.length}건 변경`,
    summary.PRESENT ? `출석 ${summary.PRESENT}` : "",
    summary.ABSENT ? `결석 취소 ${summary.ABSENT}` : "",
    summary.PENDING ? `미확인 ${summary.PENDING}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const totalPages = Math.max(1, Math.ceil(totalCount / 50));
  const pastPending =
    pendingOnly && !params.has("session") ? totalCount : pendingCount;
  const historyEvents = [...(historyFetcher.data?.events ?? [])].sort(
    (a, b) => a.version - b.version,
  );
  const historyTitle = historyLesson
    ? `${historyLesson.student?.name ?? "수강생"} · ${kstMonthDayWeekday(historyLesson.start_time)} ${kstTimeRange(historyLesson.start_time, historyLesson.end_time)} ${historyLesson.program?.title ?? "클래스 미지정"}`
    : "";

  return (
    <div className="att6" data-view={pendingOnly ? "pending" : "day"}>
      <div className="att-head">
        <h1>
          <span className="att-m">출결</span>
          <span className="att-w">출결 관리</span>
        </h1>
        <button
          type="button"
          className="btn soft att-bulk"
          disabled={busy || pending.length === 0}
          onClick={() => markPresent(pending)}
        >
          미확인 {pending.length}건 모두 출석
        </button>
      </div>

      {/* Web filter bar */}
      <div className="fbar att-w">
        {pendingOnly ? (
          <>
            <button
              type="button"
              className="btn sm att-chev"
              aria-label="이전 날짜"
              disabled
            >
              <ChevronLeftIcon />
            </button>
            <PickDate
              date={date}
              disabled={busy}
              onPick={goDate}
              className="input att-pick att-pick-off"
              label="날짜로 보기"
            >
              <CalendarIcon />
              날짜로 보기
            </PickDate>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn sm att-chev"
              aria-label="이전 날짜"
              disabled={busy || date <= "2000-01-01"}
              onClick={() => moveDate(-1)}
            >
              <ChevronLeftIcon />
            </button>
            <PickDate
              date={date}
              disabled={busy}
              onPick={goDate}
              className="input val att-pick tnum"
              label={`수업 날짜 ${civilDateLabel(date)}, 날짜 선택`}
            >
              <CalendarIcon />
              {civilDateLabel(date)}
            </PickDate>
            <button
              type="button"
              className="btn sm att-chev"
              aria-label="다음 날짜"
              disabled={busy || date >= "2100-12-31"}
              onClick={() => moveDate(1)}
            >
              <ChevronRightIcon />
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() => goDate(today)}
            >
              오늘
            </button>
          </>
        )}
        <span className="att-sp" />
        {params.has("session") && (
          <button
            type="button"
            className="chipf"
            disabled={busy}
            onClick={() => changeParams({ session: null, page: null })}
          >
            이 날짜의 전체 회차
          </button>
        )}
        <button
          type="button"
          className={`chipf ${pendingOnly ? "on" : ""}`}
          aria-pressed={pendingOnly}
          disabled={busy}
          onClick={() =>
            changeParams({ view: pendingOnly ? null : "pending", page: null })
          }
        >
          {pendingOnly && <CheckIcon />}
          지난 미확인 모아보기
        </button>
      </div>

      {/* Mobile date block */}
      {!pendingOnly && (
        <div className="att-date att-m tnum">
          <div className="att-date-row">
            <div className="att-date-t">
              <b>{civilLongLabel(date)}</b>
              {date === today ? (
                <span className="badge-today">오늘</span>
              ) : (
                <button
                  type="button"
                  className="badge-today att-to-today"
                  disabled={busy}
                  onClick={() => goDate(today)}
                >
                  오늘로
                </button>
              )}
            </div>
            <div className="att-ab">
              <button
                type="button"
                className="ab"
                aria-label="이전 날짜"
                disabled={busy || date <= "2000-01-01"}
                onClick={() => moveDate(-1)}
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                className="ab"
                aria-label="다음 날짜"
                disabled={busy || date >= "2100-12-31"}
                onClick={() => moveDate(1)}
              >
                <ChevronRightIcon />
              </button>
              <PickDate
                date={date}
                disabled={busy}
                onPick={goDate}
                className="ab"
                label="날짜 선택"
              >
                <CalendarIcon />
              </PickDate>
            </div>
          </div>
          <div
            ref={dateStrip}
            className="att-week"
            role="group"
            aria-label="출결 날짜 선택"
          >
            {attendanceStripDays(date).map((d) => {
              const off = daysOff.includes(civilWeekday(d));
              const pend = pendingDays.includes(d);
              const cls = [
                d < today && "past",
                d === today && "today",
                d === date && "sel",
                off && "off",
                pend && "pend",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <button
                  key={d}
                  type="button"
                  className={cls}
                  aria-label={`${civilLongLabel(d)}${off ? " · 휴무" : ""}${pend ? " · 미확인 있음" : ""}`}
                  aria-pressed={d === date}
                  disabled={busy}
                  onClick={() => goDate(d)}
                >
                  <small>{"일월화수목금토"[civilWeekday(d)]}</small>
                  <b>{+d.slice(-2)}</b>
                  <i />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile view chips */}
      <div className="m-chips att-m">
        <button
          type="button"
          className={`chipf ${!pendingOnly ? "on" : ""}`}
          aria-pressed={!pendingOnly}
          disabled={busy}
          onClick={() => changeParams({ view: null, page: null })}
        >
          날짜별
        </button>
        <button
          type="button"
          className={`chipf ${pendingOnly ? "on" : ""}`}
          aria-pressed={pendingOnly}
          disabled={busy}
          onClick={() => changeParams({ view: "pending", page: null })}
        >
          지난 미확인
          {pastPending !== null && <b>{pastPending}</b>}
        </button>
        {params.has("session") && (
          <button
            type="button"
            className="chipf"
            disabled={busy}
            onClick={() => changeParams({ session: null, page: null })}
          >
            전체 회차
          </button>
        )}
      </div>

      {pendingOnly ? (
        <>
          <div className="a-strip tnum att-w" aria-live="polite">
            <span>
              미확인 예약 <b>{totalCount}</b>건
            </span>
            <div className="end">
              <span className="hint">오래된 순</span>
            </div>
          </div>
          <p className="hint att-m">수강 중 · 시작된 수업 · 오래된 순</p>
        </>
      ) : (
        <div className="a-strip tnum" aria-live="polite">
          <span>
            예약<span className="att-w"> 총</span> <b>{totalCount}</b>
            <span className="att-w">건</span>
          </span>
          <span>
            출석 <b>{counts.PRESENT}</b>
          </span>
          <span>
            결석 <b>{counts.ABSENT}</b>
          </span>
          <span className="warn">
            미확인 <b>{counts.PENDING}</b>
          </span>
        </div>
      )}
      {totalCount > 50 && (
        <p className="hint">
          <InfoIcon />
          출결 상태와 일괄 처리는 현재 페이지 최대 50건 기준이에요.
        </p>
      )}

      {schedules.length === 0 ? (
        <div className="att-empty">
          <p>
            {pendingOnly
              ? "수강 중인 수강생의 미확인 수업이 없습니다."
              : "이 날짜에 등록된 예약이 없습니다."}
          </p>
          {page > 1 && (
            <button
              type="button"
              className="link"
              onClick={() => changeParams({ page: "1" })}
            >
              첫 페이지로 이동
            </button>
          )}
        </div>
      ) : (
        [...groups].map(([group, lessons]) => {
          const first = lessons[0];
          const title = first.program?.title ?? "클래스 미지정";
          const day = pendingOnly
            ? `${kstMonthDayWeekday(first.start_time)} `
            : "";
          const groupPending = lessons.filter(
            (s) => started(s) && status(s) === "PENDING",
          );
          return (
            <section
              key={group}
              className="att-group"
              aria-label={`${day}${kstTimeRange(first.start_time, first.end_time)} ${title} 출결`}
            >
              <div className="att-group-h">
                <h2>
                  <span className="att-w">
                    {day}
                    {kstTimeRange(first.start_time, first.end_time)} · {title}
                  </span>
                  <span className="att-m">
                    {day}
                    {kstTimeRange(first.start_time, first.end_time)} {title}
                  </span>{" "}
                  <span className="mut">· {lessons.length}건</span>
                </h2>
                {lessons.some(started) && (
                  <button
                    type="button"
                    className="btn sm att-all"
                    disabled={busy}
                    // Shown for every started session (design); nothing to do
                    // when no started booking is still 미확인.
                    aria-disabled={groupPending.length === 0}
                    onClick={() =>
                      groupPending.length && markPresent(groupPending)
                    }
                  >
                    <SquareCheckIcon />
                    {totalPages > 1
                      ? "이 페이지의 회차 모두 출석"
                      : "이 회차 모두 출석"}
                  </button>
                )}
              </div>
              <div className="att-grid">
                {lessons.map((s) => {
                  const current = status(s),
                    editable = started(s),
                    changed =
                      draft[s.schedule_id] !== undefined &&
                      current !== s.attendance_status;
                  const name = s.student?.name ?? "수강생";
                  return (
                    <div
                      key={s.schedule_id}
                      className={`att-card ${changed ? "sel" : ""} ${!editable ? "dim" : ""}`}
                    >
                      <div className="ac-h">
                        <Link
                          to={`/admin/students/${s.student_id}`}
                          className="att-name"
                        >
                          {name}
                        </Link>
                        {changed && current === "ABSENT" ? (
                          <span className="st warn att-tag-cancel">
                            저장하면 예약 취소
                          </span>
                        ) : !editable ? (
                          <span className="att-tag">시작 전</span>
                        ) : s.attendance_updated_at ? (
                          <button
                            type="button"
                            className="link att-hist"
                            aria-label={`${name} 출결 변경 이력`}
                            disabled={busy}
                            onClick={() => {
                              setHistoryLesson(s);
                              historyFetcher.load(
                                `/api/admin/attendance/${s.schedule_id}/history`,
                              );
                            }}
                          >
                            <HistoryIcon />
                            이력
                          </button>
                        ) : null}
                      </div>
                      <div
                        role="group"
                        aria-label={`${name} ${s.schedule_id} 출결`}
                        className={`seg ${!editable ? "off" : ""}`}
                      >
                        {SEG_VALUES.map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={current === value ? SEG_TONE[value] : ""}
                            aria-pressed={current === value}
                            disabled={busy || !editable}
                            onClick={() => setStatus(s, value)}
                          >
                            {attendanceShortLabels[value]}
                          </button>
                        ))}
                      </div>
                      {s.lesson_pass_id && (
                        <AttendancePass
                          organizationId={organizationId}
                          scheduleId={s.schedule_id}
                          version={s.attendance_version}
                          refunded={s.pass_refunded}
                          started={editable}
                          disabled={busy || changed}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
      {pendingOnly && schedules.length > 0 && (
        <p className="hint att-m att-foot">
          <InfoIcon />
          미확인은 자동 결석되지 않아요
        </p>
      )}
      {totalPages > 1 && (
        <div className="att-pager">
          <button
            type="button"
            className="btn sm"
            disabled={busy || page <= 1}
            onClick={() => changeParams({ page: String(page - 1) })}
          >
            이전
          </button>
          <span className="tnum">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            className="btn sm"
            disabled={busy || page >= totalPages}
            onClick={() => changeParams({ page: String(page + 1) })}
          >
            다음
          </button>
        </div>
      )}
      {fetcher.data && !fetcher.data.success && (
        <div className="badbox att-error" role="alert">
          <p>{fetcher.data.error}</p>
          <button
            type="button"
            className="btn sm"
            disabled={busy || revalidator.state !== "idle"}
            onClick={() => {
              setDraft({});
              setConfirm(false);
              revalidator.revalidate();
            }}
          >
            최신 명단 불러오기
          </button>
        </div>
      )}
      {changes.length > 0 && (
        <>
          <div className="bulkbar att-w">
            <span>{summaryText}</span>
            <span className="sp" />
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setDraft({})}
            >
              변경 취소
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              {busy ? "저장 중…" : "저장 내용 확인"}
            </button>
          </div>
          <div ref={reserveMobileDockSpace} className="m-dock att-m">
            <div className="sum">
              <b className="tnum">{summaryText}</b>
              <span>다른 날짜의 반복 예약은 유지돼요</span>
            </div>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              {busy ? "저장 중…" : "저장 내용 확인"}
            </button>
          </div>
        </>
      )}
      <Dialog
        open={confirm}
        onOpenChange={(open) => {
          if (!busy) setConfirm(open);
        }}
      >
        <DialogContent className="admin-sheet att-dialog">
          <DialogHeader>
            <DialogTitle>출결과 예약 취소를 저장할까요?</DialogTitle>
            <DialogDescription>{changes.length}건이 바뀌어요</DialogDescription>
          </DialogHeader>
          <div
            className="tbl att-w att-confirm-tbl"
            style={{ "--cols": "1fr 1.2fr 1fr" } as React.CSSProperties}
          >
            <div className="tr th">
              <span>수강생</span>
              <span>회차</span>
              <span>변경</span>
            </div>
            {changes.map((s) => (
              <div key={s.schedule_id} className="tr">
                <span>{s.student?.name ?? "수강생"}</span>
                <span className="tnum">
                  {kstMonthDay(s.start_time)} {kstTime(s.start_time)}{" "}
                  {s.program?.title ?? "클래스 미지정"}
                </span>
                <span>
                  <ChangeLabel from={s.attendance_status} to={status(s)} />
                </span>
              </div>
            ))}
          </div>
          <div className="att-m att-confirm-list">
            {changes.map((s) => (
              <div key={s.schedule_id} className="rec-info">
                <span>
                  {s.student?.name ?? "수강생"} · {kstMonthDay(s.start_time)}{" "}
                  {kstTime(s.start_time)} {s.program?.title ?? "클래스 미지정"}{" "}
                  · <ChangeLabel from={s.attendance_status} to={status(s)} />
                </span>
              </div>
            ))}
          </div>
          <div className="infobox att-w">
            <InfoIcon />
            결석을 출석·미확인으로 정정하면 예약이 복구돼요.
          </div>
          <p className="hint att-m">
            <InfoIcon />
            결석을 출석·미확인으로 정정하면 예약이 복구돼요
          </p>
          {fetcher.data && !fetcher.data.success && (
            <p className="errm" role="alert">
              {fetcher.data.error}
            </p>
          )}
          {recharge.length > 0 && (
            <div className="infobox">
              돌려준 {recharge.length}회를 다시 차감해요. 출결과 횟수가 함께
              저장되거나 함께 실패해요.
            </div>
          )}
          <DialogFooter>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              다시 확인
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => {
                const absent = changes.filter((s) => status(s) === "ABSENT");
                const who =
                  absent.length === 1 ? (absent[0].student?.name ?? "") : "";
                pendingNotice.current = absent.length
                  ? ` · ${who ? who + " " : ""}예약 ${absent.length}건 취소`
                  : "";
                fetcher.submit(
                  {
                    changes: changes.map((s) => ({
                      schedule_id: s.schedule_id,
                      version: draft[s.schedule_id].version,
                      status: status(s),
                    })),
                    confirmRecharge: recharge.length > 0,
                  },
                  { method: "post", encType: "application/json" },
                );
              }}
            >
              {busy ? "저장 중…" : "확인 후 저장"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!historyLesson}
        onOpenChange={(open) => {
          if (!open) setHistoryLesson(null);
        }}
      >
        <DialogContent className="admin-sheet att-dialog att-history">
          <div className="att-dialog-head">
            <DialogHeader>
              <DialogTitle>출결 변경 이력</DialogTitle>
              <DialogDescription className="tnum">
                {historyTitle}
              </DialogDescription>
            </DialogHeader>
            <button
              type="button"
              className="att-x att-w"
              aria-label="닫기"
              onClick={() => setHistoryLesson(null)}
            >
              <XIcon />
            </button>
          </div>
          {historyFetcher.state !== "idle" ? (
            <p className="hint" role="status">
              이력을 불러오는 중…
            </p>
          ) : historyFetcher.data?.error ? (
            <p className="errm" role="alert">
              {historyFetcher.data.error}
            </p>
          ) : historyEvents.length ? (
            <>
              <div
                className="tbl att-w"
                style={{ "--cols": "1fr 1fr 0.8fr 1fr" } as React.CSSProperties}
              >
                <div className="tr th">
                  <span>이전</span>
                  <span>이후</span>
                  <span>처리자</span>
                  <span>시각</span>
                </div>
                {historyEvents.map((event) => (
                  <div key={event.event_id} className="tr">
                    <span>{shortStatus(event.previous_status)}</span>
                    <span>{shortStatus(event.status)}</span>
                    <span>{event.actor_name || "관리자"}</span>
                    <span className="tnum">{kstStamp(event.recorded_at)}</span>
                  </div>
                ))}
              </div>
              <div className="att-m att-confirm-list">
                {historyEvents.map((event) => (
                  <div key={event.event_id} className="rec-info tnum">
                    <HistoryIcon />
                    {shortStatus(event.previous_status)} →{" "}
                    {shortStatus(event.status)} · {event.actor_name || "관리자"}{" "}
                    · {kstStamp(event.recorded_at)}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="hint">기록된 변경 이력이 없습니다.</p>
          )}
          <DialogFooter>
            <button
              type="button"
              className="btn"
              onClick={() => setHistoryLesson(null)}
            >
              닫기
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
      >
        <DialogContent className="admin-sheet att-dialog">
          <DialogHeader>
            <DialogTitle>저장하지 않은 출결이 있습니다</DialogTitle>
            <DialogDescription>
              이동하면 체크한 변경 사항이 사라져요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              className="btn"
              onClick={() => blocker.state === "blocked" && blocker.reset()}
            >
              계속 체크
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => blocker.state === "blocked" && blocker.proceed()}
            >
              변경 취소 후 이동
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A button that opens the native date picker of a visually hidden input. */
function PickDate({
  date,
  disabled,
  onPick,
  className,
  label,
  children,
}: {
  date: string;
  disabled: boolean;
  onPick: (date: string) => void;
  className: string;
  label: string;
  children: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="att-pickwrap">
      <button
        type="button"
        className={className}
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          const el = input.current;
          if (!el) return;
          try {
            el.showPicker();
          } catch {
            el.focus();
            el.click();
          }
        }}
      >
        {children}
      </button>
      <input
        ref={input}
        type="date"
        className="att-native"
        aria-hidden="true"
        tabIndex={-1}
        value={date}
        min="2000-01-01"
        max="2100-12-31"
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value && e.target.value !== date) onPick(e.target.value);
        }}
      />
    </span>
  );
}

function ChangeLabel({ from, to }: { from: string; to: AttendanceStatus }) {
  return (
    <>
      {shortStatus(from)} →{" "}
      {to === "ABSENT" ? (
        <b className="att-cancel">{attendanceLabels.ABSENT}</b>
      ) : (
        attendanceShortLabels[to]
      )}
    </>
  );
}
