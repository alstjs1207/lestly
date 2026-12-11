import { ChevronLeft, Search } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { useIsMobile } from "~/core/hooks/use-mobile";

import {
  type AdminSession,
  type BoardMember,
  attHref,
  clock,
} from "../utils/session-board";

type Student = {
  id: string;
  name: string;
  phone: string;
  type: string;
  reason: string;
};
export function SessionRoster({
  session: s,
  students,
  now,
  full,
  fields,
  onFull,
  onBack,
  onAction,
  moving,
}: {
  session: AdminSession;
  students: Student[];
  now: string;
  full: boolean;
  fields: ReactNode;
  moving: boolean;
  onFull: () => void;
  onBack: () => void;
  onAction: (
    kind: "move" | "cancel",
    m: BoardMember,
    scope: "single" | "future",
  ) => void;
}) {
  const mobile = useIsMobile();
  const f = useFetcher<{ success?: boolean; error?: string }>();
  const [marked, setMarked] = useState<string[]>([]),
    [search, setSearch] = useState(""),
    [member, setMember] = useState<BoardMember | null>(null);
  const [repeat, setRepeat] = useState(false),
    [scope, setScope] = useState<"single" | "future">("single");
  useEffect(() => {
    if (f.data?.success) {
      setMarked([]);
      setRepeat(false);
    }
  }, [f.data]);
  const weekday = "일월화수목금토"[new Date(s.date + "T12:00:00Z").getUTCDay()];
  const date =
    Number(s.date.slice(5, 7)) +
    "/" +
    Number(s.date.slice(8)) +
    "(" +
    weekday +
    ")";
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
  const remaining = students.filter(
    (c) => !ids.has(c.id) && matches(c.name, c.id),
  );
  const selected = marked.filter(
    (id) => !byId.get(id)?.reason && byId.has(id) && !ids.has(id),
  );
  const locked = s.start <= now || moving || f.state !== "idle";
  const pendingCount = selected.length;
  const remainingSeats = Math.max(0, s.remaining - pendingCount);
  const memberActions = member && (
    <>
      <p>
        {s.title} · {date} {clock(s.start)}
      </p>
      {member?.recurring && (
        <fieldset className="scope-options">
          <legend>적용 범위</legend>
          {(["single", "future"] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="scope"
                checked={scope === value}
                onChange={() => setScope(value)}
              />
              {value === "single" ? "이 회차만" : "이 회차와 이후 회차"}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex gap-2">
        {(["move", "cancel"] as const).map((kind) => (
          <button
            key={kind}
            className="btn"
            onClick={() => {
              if (member) onAction(kind, member, scope);
              setMember(null);
            }}
          >
            {kind === "move"
              ? mobile
                ? "회차 옮기기"
                : "예약 수정"
              : "예약 취소"}
          </button>
        ))}
      </div>
    </>
  );
  return (
    <section className="wk-roster schedule-roster" aria-label="회차 명단">
      {full && (
        <div className="m-nav mobile-schedule">
          <button
            className="ab"
            aria-label="일정으로 돌아가기"
            onClick={() => {
              setSearch("");
              onBack();
            }}
          >
            <ChevronLeft className="ic" />
          </button>
          회차 명단
        </div>
      )}
      <header className="wr-head mobile-schedule">
        <i className="dot water" />
        <div className="mid">
          <b>
            {s.title} · {date} {clock(s.start)}
          </b>
          <small>
            {s.teacher} · <b>{s.booked + pendingCount}</b>/{s.capacity} ·{" "}
            {remainingSeats ? remainingSeats + "자리 남음" : "정원 마감"}
          </small>
        </div>
        {!full && (
          <button className="btn sm soft mobile-schedule" onClick={onFull}>
            전체 보기
          </button>
        )}
      </header>
      <header className="web-schedule web-roster-head">
        <h3>{s.title}</h3>
        <p>
          {date} {clock(s.start)}–{clock(s.end)} · {s.teacher}
        </p>
        <div className="seat-total">
          <b>{s.booked + pendingCount}</b>/{s.capacity}명{" "}
          {pendingCount > 0 && <em>+{pendingCount}</em>}
          <strong>{remainingSeats}자리 남음</strong>
        </div>
        <div className="seat-track" aria-hidden="true">
          {Array.from({ length: s.capacity }, (_, i) => (
            <i
              key={i}
              className={
                i < s.capacity - s.remaining
                  ? "occupied"
                  : i < s.capacity - remainingSeats
                    ? "pending"
                    : ""
              }
            />
          ))}
        </div>
      </header>
      <label className={"roster-search " + (full ? "" : "web-schedule")}>
        <Search className="ic sm" />
        <input
          type="search"
          aria-label="이름 또는 전화번호"
          placeholder="이름 또는 전화번호"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="stu-group">예약됨 {s.booked}명</div>
      <div className="ngrid">
        {booked
          .filter((m) => matches(m.name, m.studentId))
          .map((m) => (
            <button
              key={m.id}
              aria-pressed={member?.id === m.id}
              disabled={locked}
              onClick={() => {
                setMarked([]);
                setScope("single");
                setMember(m);
              }}
            >
              {m.name}
              <small>{m.recurring ? "매주 " + weekday : "이번만"}</small>
            </button>
          ))}
      </div>
      <div className="stu-group">수강 중 · 예약 안 됨</div>
      <div className="ngrid">
        {remaining.map((c) => (
          <button
            key={c.id}
            className={
              "free " + (c.reason ? "dis" : selected.includes(c.id) ? "on" : "")
            }
            aria-pressed={selected.includes(c.id)}
            disabled={
              locked ||
              !!c.reason ||
              (!selected.includes(c.id) && selected.length >= s.remaining)
            }
            onClick={() => {
              setMember(null);
              setMarked(
                selected.includes(c.id)
                  ? selected.filter((id) => id !== c.id)
                  : [...selected, c.id],
              );
            }}
          >
            {c.name}
            <small>
              {!mobile && selected.includes(c.id)
                ? "추가 예정"
                : c.reason || c.type}
            </small>
          </button>
        ))}
      </div>
      {!remaining.length && (
        <p className="hint">
          {search ? "검색 결과가 없습니다." : "미예약 수강생이 없습니다."}
        </p>
      )}
      {s.start <= now && (
        <Link className="btn" to={attHref(s)}>
          출결 처리
        </Link>
      )}
      {selected.length > 0 && (
        <f.Form
          className="roster-dock"
          method="post"
          action="/api/admin/schedules/create"
        >
          {fields}
          <input type="hidden" name="inline" value="1" />
          {selected.map((id) => (
            <input key={id} type="hidden" name="student_ids" value={id} />
          ))}
          <div>
            <b>반복</b>
            <span className="seg">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={repeat === value}
                  onClick={() => setRepeat(value)}
                >
                  {value ? "매주 " + weekday + "요일" : "한 번만"}
                </button>
              ))}
            </span>
          </div>
          <input type="hidden" name="is_recurring" value={String(repeat)} />
          <div>
            <button type="button" onClick={() => setMarked([])}>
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
      {f.data?.error && <p role="alert">{f.data.error}</p>}
      {f.data?.success && <p role="status">저장했습니다.</p>}
      {member && !mobile && (
        <section className="web-member-actions">
          <div>
            <b>
              {member.name} · {member.recurring ? "반복 예약" : "단건 예약"}
            </b>
            <button onClick={() => setMember(null)}>선택 해제</button>
          </div>
          {memberActions}
        </section>
      )}
      <Dialog
        open={mobile && !!member}
        onOpenChange={(open) => {
          if (!open) setMember(null);
        }}
      >
        <DialogContent className="schedule-sheet">
          <DialogHeader>
            <DialogTitle>{member?.name} · 예약 변경</DialogTitle>
          </DialogHeader>
          {memberActions}
        </DialogContent>
      </Dialog>
    </section>
  );
}
