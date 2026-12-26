import {
  ArrowRightLeft,
  Ban,
  CalendarX,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { useIsMobile } from "~/core/hooks/use-mobile";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { type AdminSession, clock, closureLabel } from "../utils/session-board";
import { mdw } from "./schedule-move-format";

type Action = "move_all" | "move" | "suspend" | "cancel" | "reopen";
type Step = Action | "menu" | "select";
type Option = { time: string; seats: number; count: number; conflicts: number };
type Report = {
  token: string;
  count: number;
  restored: number;
  retained: number;
  seats: number;
  capacity: number;
  conflicts: number;
  warning: boolean;
  allowed: boolean;
  closed: boolean;
  people: {
    id: number;
    name: string;
    issue: string | null;
    restore: boolean | null;
    pass: boolean;
  }[];
};
const titles: Record<Step, string> = {
  menu: "회차 관리",
  select: "예약자 선택",
  cancel: "선택 취소",
  move: "선택 이동",
  move_all: "회차 전체 이동",
  suspend: "회차 휴강",
  reopen: "회차 다시 열기",
};
const endpoint = "/api/admin/schedules/session-actions";
async function send<T>(body: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal,
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("로그인 상태를 확인해 주세요.");
  const data = await response.json();
  if (!response.ok || !data.result)
    throw new Error(data.error || "처리하지 못했어요. 다시 시도해 주세요.");
  return data.result;
}

// Never enable confirmation with a preview for different inputs.
function usePreview<T>(body: string | null) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{
    body: string;
    retry: number;
    result?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!body) {
      setState(undefined);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      send<T>(body, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setState({ body, result, retry });
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setState({
              body,
              retry,
              error:
                error instanceof TypeError
                  ? "연결을 확인하고 다시 시도해 주세요."
                  : error.message,
            });
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [body, retry]);
  const current =
    state?.body === body && state.retry === retry ? state : undefined;
  return {
    ...current,
    loading: !!body && !current,
    refresh: () => setRetry((n) => n + 1),
  };
}

export function destinationSession(s: AdminSession, start: string) {
  return {
    ...s,
    start,
    date: toKSTDateString(new Date(start)),
    end: new Date(
      Date.parse(start) + Date.parse(s.end) - Date.parse(s.start),
    ).toISOString(),
  };
}

type Props = {
  session: AdminSession;
  today: string;
  siblings: AdminSession[];
  onBlock?: () => void;
  onDone: (
    message: string,
    target: AdminSession | undefined,
    closed: boolean,
  ) => void;
  onVisit: (target: AdminSession) => void;
};
export function SessionActions(props: Props) {
  const mobile = useIsMobile();
  const s = props.session;
  const destination = s.closure?.destination;
  const [step, setStep] = useState<Step | null>(null);
  return (
    <>
      <div className="session-tools">
        {s.closure ? (
          <>
            <strong>{closureLabel(s)}</strong>
            {destination && (
              <button
                type="button"
                className="btn sm"
                onClick={() =>
                  props.onVisit(destinationSession(s, destination))
                }
              >
                → {mdw(toKSTDateString(new Date(destination)))}{" "}
                {clock(destination)}
              </button>
            )}
            <button
              type="button"
              className="btn sm"
              onClick={() => setStep("reopen")}
            >
              다시 열기
            </button>
          </>
        ) : (
          <>
            <span>예약됨 {s.booked}명</span>
            {s.booked > 0 && (
              <button
                type="button"
                className="btn sm"
                onClick={() => setStep("select")}
              >
                선택
              </button>
            )}
            <button
              type="button"
              className="btn sm soft"
              onClick={() => setStep("menu")}
            >
              회차 관리{" "}
              <ChevronDown className="sch-m" size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {step && (
        <Manager {...props} mobile={mobile} step={step} setStep={setStep} />
      )}
    </>
  );
}

function Manager({
  session: s,
  mobile,
  today,
  siblings,
  step,
  setStep,
  onBlock,
  onDone,
}: Props & {
  mobile: boolean;
  step: Step;
  setStep: (value: Step | null) => void;
}) {
  const sheet = mobile && step === "menu";
  const booked = s.members.filter((m) => !m.cancelled);
  const [search, setSearch] = useState("");
  const [ids, setIds] = useState<number[]>([]);
  const [date, setDate] = useState(s.date);
  const [time, setTime] = useState("");
  const [close, setClose] = useState(true);
  const [reason, setReason] = useState("member");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const moving = step === "move" || step === "move_all",
    selected = step === "move" || step === "cancel";
  const source = { program: s.program, start: s.start, end: s.end };
  const dest = new Date(date + "T" + time + ":00+09:00");
  const destination = Number.isFinite(+dest) ? dest.toISOString() : null;
  const input = {
    ...source,
    action: step,
    note,
    ...(selected ? { ids } : {}),
    ...(moving ? { destination } : {}),
    ...(step === "move_all" ? { close } : {}),
    ...(step === "cancel" ? { reason } : {}),
  };
  const options = usePreview<Option[]>(
    moving && date
      ? JSON.stringify({
          optionsFor: date,
          input: {
            ...source,
            action: step,
            destination: s.start,
            ...(selected ? { ids } : { close: true }),
          },
        })
      : null,
  );
  const preview = usePreview<Report>(
    step === "menu" || step === "select" || (moving && !destination)
      ? null
      : JSON.stringify({ input }),
  );
  const report = preview.result;
  const visible = booked.filter((m) => m.name.includes(search.trim()));
  const shown = visible.filter((m) => ids.includes(m.id)).length;
  const other = siblings.filter(
    (x) =>
      x.program === s.program &&
      x.start === s.start &&
      x.end !== s.end &&
      x.booked,
  );
  const target =
    moving && destination ? destinationSession(s, destination) : undefined;
  const count = report?.count ?? (selected ? ids.length : s.booked);
  const submit =
    step === "reopen"
      ? "다시 열기"
      : step === "suspend"
        ? count
          ? count + "명 취소하고 휴강"
          : "휴강 확정"
        : count + (moving ? "명 이동 확정" : "명 예약 취소");
  function changeStep(next: Step | null) {
    setFailure("");
    setNote("");
    setClose(true);
    setTime("");
    setKey(crypto.randomUUID());
    setStep(next);
  }
  async function confirm() {
    if (saving || !report?.allowed) return;
    setSaving(true);
    setFailure("");
    try {
      await send<Report>(
        JSON.stringify({ input, confirmation: { token: report.token, key } }),
      );
      setStep(null);
      onDone(
        step === "reopen"
          ? "회차를 다시 열었어요"
          : step === "suspend"
            ? "이번 회차를 휴강했어요"
            : count + (moving ? "명 이동 완료" : "명 취소 완료"),
        target,
        report.closed,
      );
    } catch (error) {
      setFailure(
        error instanceof TypeError
          ? "연결이 끊겼어요. 처리 결과를 다시 확인해 주세요."
          : (error as Error).message,
      );
      preview.refresh();
    } finally {
      setSaving(false);
    }
  }
  const block = () => {
    setStep(null);
    onBlock?.();
  };
  const back = () =>
    changeStep(
      selected
        ? "select"
        : step === "move_all" || step === "suspend"
          ? "menu"
          : null,
    );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !saving) setStep(null);
      }}
    >
      <DialogContent
        className={
          sheet ? "session-manager session-action-sheet" : "session-manager"
        }
      >
        <DialogHeader>
          <DialogTitle>{titles[step]}</DialogTitle>
          <DialogDescription>
            {sheet ? <strong>{s.title}</strong> : s.title + " · "}
            {mdw(s.date)} {clock(s.start)}–{clock(s.end)}
            {sheet && " · 예약 " + s.booked + "명"}
          </DialogDescription>
        </DialogHeader>
        {sheet ? (
          <div className="session-menu">
            <button type="button" disabled={!onBlock} onClick={block}>
              <Ban aria-hidden="true" />
              <span>
                신규 예약 차단<small>기존 예약 유지</small>
              </span>
              <ChevronRight aria-hidden="true" />
            </button>
            {s.booked > 0 && (
              <button type="button" onClick={() => changeStep("move_all")}>
                <ArrowRightLeft aria-hidden="true" />
                <span>
                  회차 전체 이동<small>예약자 {s.booked}명 함께 이동</small>
                </span>
                <ChevronRight aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="session-warn"
              onClick={() => changeStep("suspend")}
            >
              <CalendarX aria-hidden="true" />
              <span>
                회차 휴강
                <small>
                  {s.booked
                    ? "예약 " + s.booked + "건 취소"
                    : "예약자 없이 회차 닫기"}
                </small>
              </span>
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        ) : step === "menu" ? (
          <div className="session-menu">
            {s.booked > 0 && (
              <Button variant="outline" onClick={() => changeStep("move_all")}>
                회차 전체 이동 · {s.booked}명
              </Button>
            )}
            <Button variant="outline" disabled={!onBlock} onClick={block}>
              신규 예약 차단 · 기존 예약 유지
            </Button>
            <Button variant="destructive" onClick={() => changeStep("suspend")}>
              회차 휴강{s.booked > 0 ? " · 전원 취소" : ""}
            </Button>
          </div>
        ) : step === "select" ? (
          <>
            <div className="session-body">
              <input
                type="search"
                placeholder="예약자 이름 검색"
                aria-label="예약자 이름 검색"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="session-row">
                <button
                  disabled={!visible.length}
                  onClick={() =>
                    setIds([...new Set([...ids, ...visible.map((m) => m.id)])])
                  }
                >
                  {search
                    ? "검색 결과 " + visible.length + "명 선택"
                    : "전체 선택"}
                </button>
                <button onClick={() => setIds([])}>선택 해제</button>
              </div>
              {visible.map((m) => (
                <label key={m.id} className="session-check">
                  <input
                    type="checkbox"
                    checked={ids.includes(m.id)}
                    onChange={(e) =>
                      setIds(
                        e.target.checked
                          ? [...ids, m.id]
                          : ids.filter((id) => id !== m.id),
                      )
                    }
                  />
                  {m.name}
                  <small>{m.recurring ? "매주" : "이번만"}</small>
                </label>
              ))}
              {!visible.length && <p>검색 결과가 없어요.</p>}
            </div>
            <footer>
              <p>
                {ids.length}명 선택
                {ids.length > shown
                  ? " · 검색 밖 " + (ids.length - shown) + "명 포함"
                  : ""}
              </p>
              <div className="session-buttons">
                <Button
                  variant="outline"
                  disabled={!ids.length}
                  onClick={() => changeStep("move")}
                >
                  선택 이동
                </Button>
                <Button
                  variant="destructive"
                  disabled={!ids.length}
                  onClick={() => changeStep("cancel")}
                >
                  선택 취소
                </Button>
              </div>
            </footer>
          </>
        ) : (
          <>
            <fieldset
              disabled={saving}
              className="session-body"
              onChange={() => {
                setFailure("");
                setKey(crypto.randomUUID());
              }}
            >
              {moving && (
                <>
                  <div className="session-fields">
                    <label>
                      이동 날짜
                      <input
                        type="date"
                        min={today}
                        max="2100-12-31"
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value);
                          setTime("");
                        }}
                      />
                    </label>
                    <label>
                      시작 시간
                      <input
                        type="time"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                      />
                    </label>
                  </div>
                  {step === "move_all" && (
                    <label className="session-check session-original">
                      <input
                        type="checkbox"
                        checked={close}
                        onChange={(e) => setClose(e.target.checked)}
                      />
                      기존 회차 신규 예약 차단
                    </label>
                  )}
                  {options.loading && <small>이동할 시간을 찾고 있어요…</small>}
                  {options.error && <small>{options.error}</small>}
                  {options.result?.length === 0 && (
                    <small>시작 시간을 직접 입력해 주세요.</small>
                  )}
                  {options.result?.map((o) => (
                    <button
                      type="button"
                      className="session-option"
                      key={o.time}
                      aria-pressed={time === o.time}
                      onClick={() => {
                        setFailure("");
                        setKey(crypto.randomUUID());
                        setTime(o.time);
                      }}
                    >
                      <b>{o.time}</b>
                      <span>
                        {o.seats < o.count
                          ? o.count - o.seats + "자리 부족"
                          : o.conflicts
                            ? o.conflicts + "명 확인 필요"
                            : o.count + "명 모두 가능"}
                      </span>
                    </button>
                  ))}
                </>
              )}
              {step === "cancel" && (
                <label>
                  취소 사유
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    <option value="member">
                      수강생 사유 · 예약별 취소 기한 적용
                    </option>
                    <option value="company">업체 사유 · 수강권 복원</option>
                  </select>
                </label>
              )}
              {step === "suspend" && (
                <p>
                  업체 사유로 이번 예약을 모두 취소하고 수강권은 원래 권에 1회씩
                  돌려드려요.
                </p>
              )}
              {step === "reopen" ? (
                <p>
                  이 회차의 닫힘만 해제해요. 이전 명단은 복구되지 않으며 휴무와
                  별도 예약 차단은 유지돼요.
                </p>
              ) : (
                <>
                  <p className="session-impact">
                    {step === "suspend" || (step === "move_all" && close)
                      ? "원래 회차는 다시 열기 전까지 학생·관리자 모두 예약할 수 없어요."
                      : "원래 시간은 유지돼요. 기존 휴무와 예약 차단도 그대로예요."}{" "}
                    다른 날짜의 반복 예약은 바뀌지 않아요.
                  </p>
                  {other.map((x) => (
                    <small key={x.end}>
                      {clock(x.end)} 종료 회차 {x.booked}명은 유지돼요.
                    </small>
                  ))}
                  <label>
                    내부 메모 (선택)
                    <input
                      maxLength={1000}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                </>
              )}
              {report && step !== "reopen" && (
                <>
                  {report.warning && (
                    <p className="session-warn">
                      학생 예약이 제한된 시간이에요. 관리자 이동은 가능해요.
                    </p>
                  )}
                  {report.count > 0 && (
                    <details
                      open={
                        !!failure ||
                        selected ||
                        !report.allowed ||
                        report.count !== (selected ? ids.length : s.booked)
                      }
                    >
                      <summary>대상 {report.count}명 · 명단 보기</summary>
                      {report.people.map((m) => (
                        <div key={m.id} className="session-row">
                          <span>{m.name}</span>
                          <span className={m.issue ? "session-warn" : ""}>
                            {m.issue ??
                              (!m.pass
                                ? "기간제"
                                : moving
                                  ? "기존 수강권 유지"
                                  : m.restore
                                    ? "1회 복원"
                                    : "차감 유지")}
                          </span>
                        </div>
                      ))}
                    </details>
                  )}
                </>
              )}
            </fieldset>
            <footer>
              {failure && <p role="alert">{failure}</p>}
              {preview.error && (
                <p role="alert">
                  {preview.error}{" "}
                  <button className="underline" onClick={preview.refresh}>
                    다시 확인
                  </button>
                </p>
              )}
              <div aria-live="polite">
                {preview.loading && "처리 내용을 확인하고 있어요…"}
                {report && moving && target && (
                  <p>
                    {mdw(target.date)} {clock(target.start)}–{clock(target.end)}{" "}
                    ·{" "}
                    {report.allowed
                      ? "이동 후 " +
                        (report.capacity - report.seats + count) +
                        "/" +
                        report.capacity +
                        "명"
                      : report.seats + "자리 남음"}
                  </p>
                )}
                {report && moving && !report.allowed && (
                  <p className="session-warn">
                    {report.seats < count
                      ? count - report.seats + "자리 부족 "
                      : ""}
                    {report.conflicts > 0 && report.conflicts + "명 이동 불가"}{" "}
                    · 다른 시간을 선택해 주세요.
                  </p>
                )}
                {report && !moving && step !== "reopen" && (
                  <p>
                    예약 {count}건 취소 · 수강권 {report.restored}회 복원
                    {report.retained > 0 &&
                      " · " + report.retained + "회 차감 유지"}
                  </p>
                )}
              </div>
              {step === "move_all" && report && !report.allowed && (
                <button
                  className="underline"
                  onClick={() => changeStep("select")}
                >
                  선택 이동으로 전환
                </button>
              )}
              <div className="session-buttons">
                <Button disabled={saving} variant="outline" onClick={back}>
                  돌아가기
                </Button>
                <Button
                  disabled={saving || !report?.allowed}
                  variant={
                    moving || step === "reopen" ? "default" : "destructive"
                  }
                  onClick={confirm}
                >
                  {saving ? "처리 중…" : submit}
                </Button>
              </div>
            </footer>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
