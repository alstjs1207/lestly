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

import { Meter, WeekBoard } from "../../components/week-board";
import { requireAdminRole } from "../../guards.server";
import {
  type AdminSession,
  type BoardMember,
  addDays,
  attHref,
  clock,
  monday,
  sessionKey,
  validDay,
} from "../../utils/session-board";
import { readSessionBoard } from "../../utils/session-board.server";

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
  let candidates: { id: string; name: string }[] = [];
  if (selected && selected.start > now.toISOString() && selected.remaining) {
    const r = await client.rpc("admin_class_sessions", {
      p_org: organizationId,
      p_date: selected.date,
      p_program: selected.program,
      p_start: selected.start,
      p_end: selected.end,
    });
    if (r.error) throw r.error;
    candidates = (r.data?.[0]?.candidates ?? []) as typeof candidates;
  }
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
  source: AdminSession;
  member: BoardMember;
};
export default function Calendar({ loaderData: d }: Route.ComponentProps) {
  const [p, set] = useSearchParams(),
    [mode, setMode] = useState<Mode | null>(null),
    [target, setTarget] = useState<AdminSession | null>(null),
    [marked, setMarked] = useState<string[]>([]),
    [adding, setAdding] = useState(false);
  const [message, setMessage] = useState("");
  const f = useFetcher<{ success: boolean; error?: string }>(),
    busy = f.state !== "idle";
  const [done, setDone] = useState(f.data);
  useEffect(() => {
    if (f.state === "idle" && f.data && f.data !== done) {
      setDone(f.data);
      if (f.data.success) {
        setMessage("저장했습니다.");
        setMode(null);
        setTarget(null);
        setAdding(false);
        setMarked([]);
      }
    }
  }, [f.state, f.data, done]);
  function go(values: Record<string, string | null>) {
    const next = new URLSearchParams(p);
    next.delete("year");
    next.delete("month");
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    set(next, { preventScrollReset: true });
    setAdding(false);
    setMarked([]);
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
      mode.source.program === s.program &&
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
  return (
    <div className="six-ui pg six-calendar">
      <div className="pg-head">
        <h1>일정 관리</h1>
        <div className="actions">
          <span className="seg2">
            {[false, true].map((m) => (
              <button
                key={String(m)}
                className={m === d.monthly ? "on" : ""}
                onClick={() =>
                  go({ view: m ? "month" : "week", session: null })
                }
              >
                {m ? "월" : "주"}
              </button>
            ))}
          </span>
          <Link
            className="btn primary"
            to={"/admin/schedules/new?date=" + d.day}
          >
            <Plus className="ic" />
            일정 등록
          </Link>
        </div>
      </div>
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
            ? d.day.slice(0, 7)
            : d.first.slice(5) + " – " + d.last.slice(5)}
        </b>
        <button
          className="ab"
          aria-label="다음 기간"
          onClick={() => go({ date: from(1), session: null })}
        >
          <ChevronRight className="ic" />
        </button>
        <button
          className="btn"
          onClick={() => go({ date: d.today, session: null })}
        >
          오늘
        </button>
        <Link className="link ml-auto" to="/admin/schedules/list">
          목록 보기
        </Link>
      </div>
      <div
        className={
          "six-chips six-class-filter " + (program ? "has-filter" : "")
        }
        aria-label="클래스 필터"
      >
        {[{ id: 0, title: "전체" }, ...d.programs].map((c) => (
          <button
            key={c.id}
            aria-pressed={Number(program) === c.id}
            onClick={() =>
              go({ class: c.id ? String(c.id) : null, session: null })
            }
          >
            {c.title}
          </button>
        ))}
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
            <>
              <div className="mo">
                {Array.from("월화수목금토일", (x) => (
                  <div className="h" key={x}>
                    {x}
                  </div>
                ))}
                {dates.map((day) => {
                  const sessions = rows.filter((s) => s.date === day);
                  return (
                    <div
                      key={day}
                      className={
                        (day === d.today ? "today " : "") +
                        (day === d.day ? "sel" : "") +
                        (day >= d.today &&
                        sessions.length > 0 &&
                        sessions.every((s) => s.remaining === 0)
                          ? "all-full"
                          : "") +
                        (day.slice(0, 7) !== d.day.slice(0, 7) ? "out" : "")
                      }
                    >
                      <button
                        className="d"
                        aria-label={day + " 회차"}
                        onClick={() =>
                          go({
                            date: day,
                            session:
                              sessions.length === 1 && !mode
                                ? sessionKey(sessions[0])
                                : null,
                          })
                        }
                      >
                        {+day.slice(-2)}
                      </button>
                      {sessions.slice(0, 3).map((s) => (
                        <button
                          className="ln"
                          disabled={!possible(s)}
                          key={sessionKey(s)}
                          onClick={() => choose(s)}
                        >
                          <i className="dot water" />
                          {clock(s.start)} {s.title}
                        </button>
                      ))}
                      {!!sessions.length && (
                        <small className="month-count">
                          {sessions.length}회
                        </small>
                      )}
                      {sessions.length > 3 && (
                        <button
                          className="link month-more"
                          onClick={() => go({ date: day, session: null })}
                        >
                          +{sessions.length - 3}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="six-day-list">
                {rows
                  .filter((s) => s.date === d.day)
                  .map((s) => (
                    <button
                      className="rrow"
                      key={sessionKey(s)}
                      disabled={!possible(s)}
                      onClick={() => choose(s)}
                    >
                      <b>{clock(s.start)}</b>
                      <span className="nm">{s.title}</span>
                      {s.booked}/{s.capacity}명 ›
                    </button>
                  ))}
              </div>
            </>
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
        <aside className="card panel six-roster">
          <div className="panel-head">
            <div>
              <h3>{selected?.title ?? "회차 명단"}</h3>
              <p>
                {selected
                  ? selected.date +
                    " · " +
                    clock(selected.start) +
                    "–" +
                    clock(selected.end) +
                    " · " +
                    selected.teacher
                  : "보드에서 회차를 선택하세요."}
              </p>
            </div>
          </div>
          {selected && (
            <>
              <div className="six-cap">
                <Meter session={selected} />
                <b>
                  {selected.booked}/{selected.capacity}명
                </b>
              </div>
              <div className="six-names">
                {selected.members.map((m) => (
                  <div className="rrow" key={m.id}>
                    <span className="avatar">{m.name.slice(0, 1)}</span>
                    <span className="nm">{m.name}</span>
                    {selected.start > d.now ? (
                      <>
                        <button
                          className="link"
                          onClick={() =>
                            setMode({
                              kind: "move",
                              source: selected,
                              member: m,
                            })
                          }
                        >
                          이동
                        </button>
                        <button
                          className="link"
                          onClick={() =>
                            setMode({
                              kind: "cancel",
                              source: selected,
                              member: m,
                            })
                          }
                        >
                          취소
                        </button>
                      </>
                    ) : (
                      <small>
                        {m.status === "ABSENT"
                          ? "결석"
                          : m.status === "PRESENT"
                            ? "출석"
                            : "미확인"}
                      </small>
                    )}
                  </div>
                ))}
              </div>
              {!selected.members.length && (
                <p className="six-empty">예약한 수강생이 없습니다.</p>
              )}
              {selected.start > d.now && !mode ? (
                <button
                  className="btn primary"
                  disabled={!selected.remaining}
                  onClick={() => setAdding(!adding)}
                >
                  {adding
                    ? "닫기"
                    : selected.remaining
                      ? "수강생 추가"
                      : "마감"}
                </button>
              ) : (
                selected.start <= d.now && (
                  <Link className="btn" to={attHref(selected)}>
                    출결 처리
                  </Link>
                )
              )}
              {adding && (
                <f.Form
                  key={sessionKey(selected)}
                  method="post"
                  action="/api/admin/schedules/create"
                  className="six-form"
                  onSubmit={() => setMessage("")}
                >
                  {fields(selected)}
                  <input type="hidden" name="inline" value="1" />
                  <h4>추가 가능한 수강생</h4>
                  <div className="six-chips">
                    {d.candidates.map((c) => (
                      <label key={c.id}>
                        <input
                          type="checkbox"
                          name="student_ids"
                          value={c.id}
                          checked={marked.includes(c.id)}
                          disabled={
                            !marked.includes(c.id) &&
                            marked.length >= selected.remaining
                          }
                          onChange={(e) =>
                            setMarked(
                              e.target.checked
                                ? [...marked, c.id]
                                : marked.filter((id) => id !== c.id),
                            )
                          }
                        />
                        {c.name}
                      </label>
                    ))}
                  </div>
                  {!d.candidates.length && (
                    <p>추가 가능한 수강생이 없습니다.</p>
                  )}
                  <label>
                    <input type="checkbox" name="is_recurring" value="true" />{" "}
                    매주 반복
                  </label>
                  <button
                    className="btn primary"
                    disabled={!marked.length || busy}
                  >
                    {marked.length}명 예약 저장
                  </button>
                </f.Form>
              )}
            </>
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
        <DialogContent>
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
              <label>
                적용 범위{" "}
                <select
                  name={mode.kind === "move" ? "update_scope" : "delete_scope"}
                >
                  <option value="single">이 회차만</option>
                  {mode.member.recurring && (
                    <option value="future">이 회차와 이후 반복 일정</option>
                  )}
                </select>
              </label>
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
