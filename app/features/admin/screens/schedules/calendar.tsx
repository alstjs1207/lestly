import type { Route } from "./+types/calendar";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useState } from "react";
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
import makeServerClient from "~/core/lib/supa-client.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { DaySessions, MonthBoard } from "../../components/month-board";
import { SessionRoster } from "../../components/session-roster";
import { WeekBoard } from "../../components/week-board";
import { requireAdminRole } from "../../guards.server";
import {
  type AdminSession,
  type BoardMember,
  addDays,
  clock,
  monday,
  sessionKey,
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
  const selected = board.sessions.find(
    (s) => sessionKey(s) === params.get("session"),
  );
  const candidates = selected
    ? await readSessionStudents(
        client,
        organizationId,
        selected,
        now.toISOString(),
        board.programs.some((p) => p.id === selected.program && p.active),
      )
    : [];
  headers.set("Cache-Control", "private, no-store");
  return data(
    {
      ...board,
      selected,
      candidates,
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
  scope: "single" | "future";
  source: AdminSession;
  member: BoardMember;
};
export default function Calendar({ loaderData: d }: Route.ComponentProps) {
  const [p, set] = useSearchParams(),
    [mode, setMode] = useState<Mode | null>(null),
    [target, setTarget] = useState<AdminSession | null>(null);
  const [message, setMessage] = useState("");
  const f = useFetcher<{ success: boolean; error?: string }>(),
    busy = f.state !== "idle";
  const [done, setDone] = useState(f.data);
  useEffect(() => {
    if (f.state === "idle" && f.data && f.data !== done) {
      setDone(f.data);
      if (f.data.success) {
        if (target && mode?.kind === "move") {
          go({
            view: d.monthly ? "month" : "week",
            date: target.date,
            session: sessionKey(target),
            roster: d.monthly ? "full" : null,
          });
        }
        setMessage(
          mode?.kind === "move" ? "회차를 옮겼습니다." : "예약을 취소했습니다.",
        );
        setMode(null);
        setTarget(null);
      }
    }
  }, [f.state, f.data, done]);
  function go(values: Record<string, string | null>) {
    const next = new URLSearchParams(p);
    next.delete("roster");
    next.delete("year");
    next.delete("month");
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    set(next, { preventScrollReset: values.roster !== "full" });
    setMessage("");
  }
  const program = p.get("class") ?? "",
    rows = d.sessions.filter((s) => !program || s.program === Number(program));
  const sel = d.selected,
    selected =
      sel && rows.some((s) => sessionKey(s) === sessionKey(sel))
        ? sel
        : undefined;
  const possible = (s: AdminSession) =>
    !mode ||
    mode.kind !== "move" ||
    (s.start > d.now &&
      s.remaining > 0 &&
      d.programs.some((p) => p.id === s.program && p.active) &&
      sessionKey(mode.source) !== sessionKey(s));
  function choose(s: AdminSession) {
    if (!possible(s)) return;
    setMessage("");
    if (mode?.kind === "move") {
      setTarget(s);
      return;
    }
    go({ date: s.date, session: sessionKey(s) });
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
  const range =
    Number(d.first.slice(5, 7)) +
    "/" +
    Number(d.first.slice(8)) +
    "–" +
    (d.last.slice(0, 7) === d.first.slice(0, 7)
      ? ""
      : Number(d.last.slice(5, 7)) + "/") +
    Number(d.last.slice(8));
  const dayRows = rows.filter((s) => s.date === d.day);
  function openDay(day: string, sessions: AdminSession[], mobile: boolean) {
    if (mobile && sessions.length === 1 && !mode)
      go({ date: day, session: sessionKey(sessions[0]), roster: "full" });
    else go({ date: day, session: null });
  }
  return (
    <div
      className={
        "six-ui pg six-calendar" +
        (full ? " full-roster" : "") +
        (d.monthly ? " month-view" : "")
      }
    >
      <header className="pg-head">
        <h1>
          일정<span className="web-schedule"> 관리</span>
        </h1>
        <div className="actions">
          <Link
            className="btn schedule-register"
            to={"/admin/schedules/new?date=" + d.day}
          >
            <Plus className="ic sm" />
            일정 등록
          </Link>
          <span className="seg2">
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
        </div>
      </header>
      <div className="sc-bar">
        <button
          className="ab"
          aria-label="이전 기간"
          onClick={() => go({ date: from(-1), session: null })}
        >
          <ChevronLeft className="ic" />
        </button>
        <b>
          {d.monthly
            ? Number(d.day.slice(0, 4)) + "년 " + monthNumber + "월"
            : weekMonth + "월 " + weekNumber + "주 · " + range}
        </b>
        <button
          className="ab"
          aria-label="다음 기간"
          onClick={() => go({ date: from(1), session: null })}
        >
          <ChevronRight className="ic" />
        </button>
        <button
          className="btn today-filter"
          onClick={() => go({ date: d.today, session: null })}
        >
          오늘
        </button>
        <select
          className={
            "schedule-class " + (mode?.kind === "move" ? "" : "web-schedule")
          }
          aria-label="클래스 필터"
          value={program}
          onChange={(e) => go({ class: e.target.value || null, session: null })}
        >
          <option value="">전체 클래스</option>
          {d.programs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        {program && !mode && (
          <button
            className="btn sm mobile-schedule"
            onClick={() => go({ class: null, session: null })}
          >
            필터 해제
          </button>
        )}
      </div>
      {mode?.kind === "move" && (
        <div className="six-notice">
          {mode.member.name} · 옮길 회차를 선택하세요.
          <button className="btn" onClick={() => setMode(null)}>
            취소
          </button>
        </div>
      )}
      <div className="sc-wrap">
        <div className="six-board">
          {d.monthly ? (
            <MonthBoard
              dates={dates}
              sessions={rows}
              day={d.day}
              today={d.today}
              daysOff={d.daysOff}
              onDay={openDay}
            />
          ) : (
            <WeekBoard
              first={d.first}
              today={d.today}
              sessions={rows}
              now={d.now}
              daysOff={d.daysOff}
              selected={selected && sessionKey(selected)}
              onSelect={choose}
              canSelect={possible}
            />
          )}
        </div>
        <aside
          className={
            "schedule-panel" + (!selected && !d.monthly ? " no-selection" : "")
          }
        >
          {d.monthly && !selected && (
            <DaySessions
              date={d.day}
              rows={dayRows}
              possible={possible}
              select={(s) => {
                if (mode?.kind === "move") {
                  choose(s);
                  return;
                }
                const mobile = window.matchMedia("(max-width:767px)").matches;
                go({
                  date: s.date,
                  session: sessionKey(s),
                  view: mobile ? "month" : "week",
                  roster: mobile ? "full" : null,
                });
              }}
            />
          )}
          {selected ? (
            <SessionRoster
              key={sessionKey(selected)}
              session={selected}
              students={d.candidates}
              full={full}
              now={d.now}
              fields={fields(selected)}
              moving={!!mode}
              onFull={() => go({ roster: "full" })}
              onBack={() =>
                go({ session: d.monthly ? null : sessionKey(selected) })
              }
              onAction={(kind, member, scope) => {
                setMode({ kind, source: selected, member, scope });
                setTarget(null);
                if (kind === "move") {
                  go({
                    view: d.monthly ? "month" : "week",
                    date: selected.date,
                    session: d.monthly ? null : sessionKey(selected),
                    class: d.monthly ? String(selected.program) : program,
                  });
                }
              }}
            />
          ) : (
            !d.monthly && (
              <p className="hint">
                칸을 누르면 그 회차 명단이 열려요 · 빈 칸(–)은 타임이 없는 날
              </p>
            )
          )}
        </aside>
      </div>
      <p role="status">{message}</p>
      {f.data?.error && !mode && <p role="alert">{f.data.error}</p>}
      <Dialog
        open={!!mode && (mode.kind === "cancel" || !!target)}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setMode(null);
            setTarget(null);
          }
        }}
      >
        <DialogContent className="schedule-sheet">
          <DialogHeader>
            <DialogTitle>
              {mode?.kind === "move" ? "예약 이동" : "예약 취소"} 확인
            </DialogTitle>
            <DialogDescription>
              {mode?.member.name} · {mode?.source.title} · {mode?.source.date}{" "}
              {mode && clock(mode.source.start)}
              {target && " → " + target.date + " " + clock(target.start)}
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
              {target && fields(target)}
              <input
                type="hidden"
                name={mode.kind === "move" ? "update_scope" : "delete_scope"}
                value={mode.scope}
              />
              <p>
                {mode.scope === "future" ? "이 회차와 이후 회차" : "이 회차만"}
              </p>
              {f.data?.error && <p role="alert">{f.data.error}</p>}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setMode(null);
                    setTarget(null);
                  }}
                >
                  닫기
                </Button>
                <Button disabled={busy}>
                  {mode.kind === "move" ? "이동 확정" : "예약 취소 확정"}
                </Button>
              </DialogFooter>
            </f.Form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
