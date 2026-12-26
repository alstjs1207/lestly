import { Check, Repeat, Search, Trash2 } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, useFetcher } from "react-router";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { useIsMobile } from "~/core/hooks/use-mobile";
import { reserveMobileDockSpace } from "~/features/admin/components/mobile-dock-space";

import {
  type AdminSession,
  type BoardMember,
  attHref,
  classTone,
  clock,
  teacherLabel,
} from "../utils/session-board";
import { MobileNav } from "./mobile-nav";
import { md, mdw, seriesText } from "./schedule-move-format";

type Student = {
  id: string;
  name: string;
  phone: string;
  type: string;
  reason: string;
  passRemaining?: number;
  lessonPassId?: string;
  passes?: {
    id: string;
    name: string;
    remaining: number;
    expires_on: string;
  }[];
};
export type Scope = "single" | "future";

export function SessionRoster({
  session: s,
  actions,
  students,
  now,
  full,
  month = false,
  fields,
  onFull,
  onBack,
  onAction,
  moving,
  series,
  onToast,
}: {
  session: AdminSession;
  actions: ReactNode;
  students: Student[];
  now: string;
  full: boolean;
  month?: boolean;
  fields: ReactNode;
  moving: boolean;
  onFull: () => void;
  onBack: () => void;
  onAction: (kind: "move" | "cancel", m: BoardMember, scope: Scope) => void;
  /** Future bookings in each member's recurring series (from this session). */
  series?: Record<number, number>;
  onToast?: (message: string) => void;
}) {
  const mobile = useIsMobile();
  const f = useFetcher<{ success?: boolean; error?: string }>();
  const [marked, setMarked] = useState<string[]>([]),
    [search, setSearch] = useState(""),
    [member, setMember] = useState<BoardMember | null>(null);
  const [repeat, setRepeat] = useState(false),
    [scope, setScope] = useState<Scope>("single");
  const [repeatCount, setRepeatCount] = useState("4");
  const [chosenPass, setChosenPass] = useState("");
  const requestKey = useRef<{ signature: string; key: string } | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const sent = useRef<{ ids: string[]; repeat: boolean } | null>(null);
  const weekday = "일월화수목금토"[new Date(s.date + "T12:00:00Z").getUTCDay()];
  const date = mdw(s.date);
  const timeRange = clock(s.start) + "–" + clock(s.end);
  useEffect(() => {
    if (f.state !== "idle" || !f.data?.success || !sent.current) return;
    const { ids, repeat: weekly } = sent.current;
    sent.current = null;
    setMarked([]);
    setRepeat(false);
    setFresh(ids);
    onToast?.(
      ids.length +
        "명 추가했어요 · " +
        md(s.date) +
        (weekly ? "부터 매주 " + weekday : " 한 번만"),
    );
  }, [f.state, f.data]);
  useEffect(() => {
    if (!fresh.length) return;
    const t = setTimeout(() => setFresh([]), 4000);
    return () => clearTimeout(t);
  }, [fresh]);
  const booked = s.members.filter((m) => !m.cancelled),
    ids = new Set(booked.map((m) => m.studentId));
  const byId = new Map(students.map((student) => [student.id, student]));
  function matches(name: string, id: string) {
    const q = search.trim(),
      digits = q.replace(/\D/g, "");
    return (
      name.includes(q) ||
      (!!digits && !!byId.get(id)?.phone.replace(/\D/g, "").includes(digits))
    );
  }
  const remaining = students
    .filter((c) => !ids.has(c.id) && matches(c.name, c.id))
    .sort((a, b) => Number(!!a.reason) - Number(!!b.reason));
  const selected = marked.filter(
    (id) => !byId.get(id)?.reason && byId.has(id) && !ids.has(id),
  );
  const locked = s.start <= now || moving || f.state !== "idle";
  const pendingCount = selected.length;
  const remainingSeats = Math.max(0, s.remaining - pendingCount);
  const passMode = students.some(
    (student) => student.passRemaining !== undefined,
  );
  const seatsLeft = (n: number) => (n ? n + "자리 남음" : "정원 마감");
  const visibleBooked = booked.filter((m) => matches(m.name, m.studentId));
  const kind = (m: BoardMember) =>
    m.recurring ? "매주 " + weekday + " 반복 예약" : "이번만 예약";
  const count = member ? series?.[member.id] : undefined;
  function pickMember(m: BoardMember) {
    setMarked([]);
    setScope("single");
    setMember(member?.id === m.id ? null : m);
  }
  function toggle(id: string) {
    setMember(null);
    setMarked(
      selected.includes(id)
        ? selected.filter((v) => v !== id)
        : [...selected, id],
    );
  }
  function act(kindOf: "move" | "cancel") {
    if (member) onAction(kindOf, member, member.recurring ? scope : "single");
    setMember(null);
  }
  const scopeOptions = (variant: "web" | "sheet") =>
    member?.recurring && (
      <div
        className={variant === "web" ? "opts" : "sheet-opts"}
        role="radiogroup"
        aria-label="적용 범위"
      >
        {(["single", "future"] as const).map((value) => (
          <label key={value} className={"opt" + (scope === value ? " on" : "")}>
            <input
              type="radio"
              className="sr-only"
              name={"scope-" + variant}
              checked={scope === value}
              onChange={() => setScope(value)}
            />
            <span className="rd" aria-hidden="true" />
            <div>
              <b>{value === "single" ? "이 회차만" : "이후 회차까지"}</b>
              <small>
                {value === "single"
                  ? md(s.date) + " 1건"
                  : variant === "web"
                    ? count != null
                      ? count + "건"
                      : md(s.date) + "부터"
                    : seriesText(s.date, count) + " · 지난 회차는 그대로"}
              </small>
            </div>
          </label>
        ))}
      </div>
    );
  const addHidden = (
    <>
      {fields}
      <input type="hidden" name="inline" value="1" />
      {selected.map((id) => (
        <input key={id} type="hidden" name="student_ids" value={id} />
      ))}
      <input type="hidden" name="is_recurring" value={String(repeat)} />
      {passMode && repeat && (
        <label className="field">
          한 명당 총 예약 건수
          <input
            name="repeat_count"
            type="number"
            min={1}
            max={999}
            required
            value={repeatCount}
            onChange={(e) => setRepeatCount(e.target.value)}
          />
          <small>
            모든 타임을 합친 실제 예약 건수예요. 전원 성공하거나 모두 저장하지
            않아요.
          </small>
        </label>
      )}
      {passMode &&
        selected.length === 1 &&
        byId.get(selected[0])?.lessonPassId && (
          <>
            <label className="field">
              사용할 수강권
              <select
                name="lesson_pass_id"
                value={
                  byId
                    .get(selected[0])
                    ?.passes?.some((p) => p.id === chosenPass)
                    ? chosenPass
                    : byId.get(selected[0])!.lessonPassId
                }
                onChange={(e) => setChosenPass(e.target.value)}
              >
                {byId.get(selected[0])?.passes?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.remaining}회 · ~{p.expires_on}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint">
              {repeat ? repeatCount : 1}회 사용 · 예약 가능{" "}
              {byId.get(selected[0])!.passRemaining}회
            </p>
          </>
        )}
      {passMode && (
        <input
          type="hidden"
          name="request_key"
          value={requestKey.current?.key ?? ""}
        />
      )}
    </>
  );
  const onAddSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    if (passMode) {
      const signature = JSON.stringify({
        date: s.date,
        start: s.start,
        program: s.program,
        selected,
        repeat,
        repeatCount,
        chosenPass,
      });
      if (requestKey.current?.signature !== signature)
        requestKey.current = { signature, key: crypto.randomUUID() };
      const input = event.currentTarget.elements.namedItem(
        "request_key",
      ) as HTMLInputElement | null;
      if (input) input.value = requestKey.current.key;
    }
    sent.current = { ids: selected, repeat };
  };
  const repeatLabel = (value: boolean) =>
    value ? "매주 " + weekday + "요일" : "한 번만";
  const pct = (n: number) =>
    Math.min(100, (100 * n) / Math.max(1, s.capacity)) + "%";

  /* ---------------- Web panel (canvas .rpanel) ---------------- */
  const web = (
    <div className="sch-web rp-roster">
      <header className="rp-head">
        <h3>{s.title}</h3>
        <div className="meta tnum">
          <span className="session-time">{timeRange}</span> ·{" "}
          {teacherLabel(s.teacher)}
        </div>
      </header>
      <div className="cap tnum">
        <div className="top">
          <b>{s.capacity - remainingSeats}</b>
          <small>/{s.capacity}명</small>
          {pendingCount > 0 && <span className="delta">+{pendingCount}</span>}
          <span className="left">{seatsLeft(remainingSeats)}</span>
        </div>
        <div
          className="seats"
          aria-hidden="true"
          style={{ "--n": Math.min(s.capacity, 10) } as CSSProperties}
        >
          {Array.from({ length: s.capacity }, (_, i) => (
            <i
              key={i}
              className={
                i < s.capacity - s.remaining
                  ? "in"
                  : i < s.capacity - remainingSeats
                    ? "add"
                    : ""
              }
            />
          ))}
        </div>
      </div>
      <label className="input full rp-search">
        <Search className="ic sm" aria-hidden="true" />
        <input
          type="search"
          aria-label="이름 또는 전화번호"
          placeholder="이름 또는 전화번호"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="ppl-sec">
        <div className="ppl-h">
          {!mobile &&
            (actions ?? (
              <>
                예약됨<span>{s.booked}명</span>
              </>
            ))}
        </div>
        <div className="ppl">
          {visibleBooked.map((m) => (
            <button
              type="button"
              key={m.id}
              className={
                "pp in" +
                (member?.id === m.id ? " focus" : "") +
                (fresh.includes(m.studentId) ? " new" : "")
              }
              aria-pressed={member?.id === m.id}
              disabled={locked}
              onClick={() => pickMember(m)}
            >
              <b>{m.name}</b>
              <small>{m.recurring ? "매주 " + weekday : "이번만"}</small>
            </button>
          ))}
        </div>
      </div>
      {member ? (
        <div className="ppl-h ppl-cut">수강 중 · 예약 안 됨</div>
      ) : (
        <div className="ppl-sec">
          <div className="ppl-h">수강 중 · 예약 안 됨</div>
          <div className="ppl">
            {remaining.map((c) => {
              const on = selected.includes(c.id);
              return (
                <button
                  type="button"
                  key={c.id}
                  className={"pp " + (c.reason ? "dis" : on ? "add" : "out")}
                  aria-pressed={on}
                  disabled={
                    locked ||
                    !!c.reason ||
                    (!on && selected.length >= s.remaining)
                  }
                  onClick={() => toggle(c.id)}
                >
                  <span className="mk" aria-hidden="true">
                    {on && <Check className="ic" />}
                  </span>
                  <b>{c.name}</b>
                  <small>
                    {on
                      ? "추가 예정"
                      : c.reason ||
                        (c.passRemaining !== undefined
                          ? `${c.passRemaining}회 가능`
                          : c.type)}
                  </small>
                </button>
              );
            })}
          </div>
          {!remaining.length && (
            <p className="hint">
              {search ? "검색 결과가 없어요" : "예약 안 된 수강생이 없어요"}
            </p>
          )}
        </div>
      )}
      {s.start <= now && (
        <Link className="btn rp-att" to={attHref(s)}>
          출결 처리
        </Link>
      )}
      {selected.length > 0 && !mobile && (
        <f.Form
          className="rp-add"
          method="post"
          action="/api/admin/schedules/create"
          onSubmit={onAddSubmit}
        >
          {addHidden}
          <div className="fbar">
            <span className="hint">반복</span>
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                className={"chipf" + (repeat === value ? " on" : "")}
                aria-pressed={repeat === value}
                onClick={() => setRepeat(value)}
              >
                {repeatLabel(value)}
              </button>
            ))}
          </div>
          <div className="diffbar tnum">
            <span>{selected.length}명 선택</span>
            <span className="sp" />
            <button
              type="button"
              className="btn sm"
              onClick={() => setMarked([])}
            >
              선택 해제
            </button>
            <button
              className="btn primary sm"
              disabled={locked || selected.length > s.remaining}
            >
              {selected.length}명 추가
            </button>
          </div>
        </f.Form>
      )}
      {member && !mobile && (
        <section className="actbox" aria-label={member.name + " 예약 변경"}>
          <div className="row-between">
            <span className="who">
              <b>{member.name}</b> <span className="mut">· {kind(member)}</span>
            </span>
            <button
              type="button"
              className="hint"
              onClick={() => setMember(null)}
            >
              선택 해제
            </button>
          </div>
          {scopeOptions("web")}
          <div className="btns">
            <button type="button" className="btn" onClick={() => act("move")}>
              예약 수정
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => act("cancel")}
            >
              예약 취소
            </button>
          </div>
        </section>
      )}
      {f.data?.error && <p role="alert">{f.data.error}</p>}
    </div>
  );

  /* ---------------- Mobile roster (canvas wk-roster / m-sch-roster) ---- */
  const nameTile = (m: BoardMember) => (
    <button
      type="button"
      key={m.id}
      className={
        (member?.id === m.id ? "on " : "") +
        (fresh.includes(m.studentId) ? "new" : "")
      }
      aria-pressed={member?.id === m.id}
      disabled={locked}
      onClick={() => pickMember(m)}
    >
      {m.name}
      <small>{m.recurring ? "매주 " + weekday : "이번만"}</small>
    </button>
  );
  const shown = s.capacity - s.remaining;
  const mob = (
    <div className="sch-m m-roster">
      {full ? (
        <>
          <MobileNav
            title="회차 명단"
            backLabel="일정으로 돌아가기"
            onBack={() => {
              setSearch("");
              onBack();
            }}
          />
          <div className="m-title rs-title">
            <h1>
              <i className={"dot " + classTone(s.program)} />
              {s.title}
            </h1>
            <p className="tnum">
              {date} <span className="session-time">{timeRange}</span> ·{" "}
              {teacherLabel(s.teacher)}
            </p>
            <div className="meter tnum">
              <span
                className={"bar" + (remainingSeats === 0 ? " full" : "")}
                style={
                  {
                    "--p": pct(s.capacity - remainingSeats),
                  } as CSSProperties
                }
              />
              <span className="cnt">
                <b>{s.capacity - remainingSeats}</b>/{s.capacity}
                {pendingCount > 0 && (
                  <span className="plus"> +{pendingCount}</span>
                )}{" "}
                · {seatsLeft(remainingSeats)}
              </span>
            </div>
          </div>
          <label className="input rs-search">
            <Search className="ic sm" aria-hidden="true" />
            <input
              type="search"
              aria-label="이름 또는 전화번호"
              placeholder="이름 또는 전화번호"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </>
      ) : (
        <header className="wr-head">
          <i className={"dot " + classTone(s.program)} />
          <div className="mid">
            <b>
              {s.title} {month && <>{date} </>}
              <span className="session-time">{timeRange}</span>
            </b>
            <small className="tnum">
              {teacherLabel(s.teacher)} · <b>{shown}</b>/{s.capacity} ·{" "}
              {seatsLeft(s.remaining)}
            </small>
          </div>
          <button type="button" className="btn sm soft" onClick={onFull}>
            전체 보기
          </button>
        </header>
      )}
      <div className="m-roster-list">
        {mobile &&
          (actions ?? <div className="stu-group">예약됨 {s.booked}명</div>)}
        <div className="ngrid">{visibleBooked.map(nameTile)}</div>
        <div className="stu-group">수강 중 · 예약 안 됨</div>
        <div className="ngrid">
          {remaining.map((c) => {
            const on = selected.includes(c.id);
            return (
              <button
                type="button"
                key={c.id}
                className={"free " + (c.reason ? "dis" : on ? "on" : "")}
                aria-pressed={on}
                disabled={
                  locked ||
                  !!c.reason ||
                  (!on && selected.length >= s.remaining)
                }
                onClick={() => toggle(c.id)}
              >
                {c.name}
                <small>
                  {c.reason ||
                    (c.passRemaining !== undefined
                      ? `${c.passRemaining}회 가능`
                      : c.type)}
                </small>
              </button>
            );
          })}
        </div>
        {!remaining.length && (
          <p className="hint">
            {search ? "검색 결과가 없어요" : "예약 안 된 수강생이 없어요"}
          </p>
        )}
        {s.start <= now && (
          <Link className="btn rs-att" to={attHref(s)}>
            출결 처리
          </Link>
        )}
      </div>
      {selected.length > 0 && mobile && (
        <f.Form
          ref={reserveMobileDockSpace}
          className="roster-dock"
          method="post"
          action="/api/admin/schedules/create"
          onSubmit={onAddSubmit}
        >
          {addHidden}
          <div>
            <span className="stu-group">반복</span>
            <span className="seg">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={repeat === value}
                  onClick={() => setRepeat(value)}
                >
                  {repeatLabel(value)}
                </button>
              ))}
            </span>
          </div>
          <div>
            <button
              type="button"
              className="link"
              onClick={() => setMarked([])}
            >
              {selected.length}명 선택 · 선택 해제
            </button>
            <button
              className="btn primary"
              disabled={locked || selected.length > s.remaining}
            >
              {selected.length}명 추가
            </button>
          </div>
        </f.Form>
      )}
      {f.data?.error && mobile && <p role="alert">{f.data.error}</p>}
    </div>
  );

  if (s.closure)
    return (
      <section className="wk-roster schedule-roster" aria-label="회차 명단">
        <div className="closed-session">
          <strong>{s.title}</strong>
          <p>
            {date} · {timeRange}
          </p>
          {actions ?? (
            <p>
              {s.closure.action === "suspend" ? "휴강" : "이동"}한 회차예요.
            </p>
          )}
          <p className="hint">이 시간에는 새 예약을 받지 않아요.</p>
        </div>
      </section>
    );
  return (
    <section className="wk-roster schedule-roster" aria-label="회차 명단">
      {web}
      {mob}
      <Dialog
        open={mobile && !!member}
        onOpenChange={(open) => {
          if (!open) setMember(null);
        }}
      >
        <DialogContent className="schedule-sheet scope-sheet">
          <DialogHeader>
            <DialogTitle>{member?.name}</DialogTitle>
            <DialogDescription className="tnum">
              {date} {timeRange} · {member && kind(member)}
            </DialogDescription>
          </DialogHeader>
          {scopeOptions("sheet")}
          <div className="acts">
            <button type="button" className="btn" onClick={() => act("move")}>
              <Repeat className="ic" aria-hidden="true" />
              옮기기
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => act("cancel")}
            >
              <Trash2 className="ic" aria-hidden="true" />
              예약 취소
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
