import type {
  LessonPassEvent,
  LessonPassSummary,
  PassPerson,
  PassProgram,
} from "./types";

import { Link } from "react-router";

import { eventLabels, groupedPassHistory, passState } from "./presentation";

export function PassBadge({
  pass,
  today,
}: {
  pass: LessonPassSummary;
  today: string;
}) {
  const state = passState(pass, today);
  return <span className={`lp-badge ${state.tone}`}>{state.label}</span>;
}

export function PassCredits({ pass }: { pass: LessonPassSummary }) {
  const parts = [
    { key: "used", value: pass.used },
    { key: "reserved", value: pass.reserved },
    { key: "remaining", value: pass.remaining },
  ];
  return (
    <div className="lp-credits">
      <div
        className={"lp-meter" + (pass.total_credits <= 20 ? " ticks" : "")}
        role="img"
        aria-label={`예약 가능 ${pass.remaining}회, 예약 중 ${pass.reserved}회, 사용 완료 ${pass.used}회`}
      >
        {pass.total_credits <= 20
          ? parts.flatMap((p) =>
              Array.from({ length: Math.max(0, p.value) }, (_, i) => (
                <i key={p.key + i} className={p.key} />
              )),
            )
          : parts.map(
              (p) =>
                p.value > 0 && (
                  <i key={p.key} className={p.key} style={{ flex: p.value }} />
                ),
            )}
      </div>
      <div className="lp-legend">
        {parts
          .slice()
          .reverse()
          .map((p) => (
            <span key={p.key}>
              <i className={p.key} />
              {p.key === "remaining"
                ? "예약 가능"
                : p.key === "reserved"
                  ? "예약 중"
                  : "사용 완료"}{" "}
              <b>{p.value}</b>
            </span>
          ))}
      </div>
    </div>
  );
}

export function PassTimeline({
  events,
  people = [],
  programs,
}: {
  events: LessonPassEvent[];
  people?: PassPerson[];
  programs: PassProgram[];
}) {
  const history = groupedPassHistory(events);
  return (
    <section className="lp-card lp-history">
      <div className="lp-card-head">
        <h2>횟수 내역</h2>
        <small>지우거나 고칠 수 없는 기록</small>
      </div>
      {history.length === 0 ? (
        <p className="lp-muted">아직 내역이 없어요</p>
      ) : (
        <ol>
          {history.map((e) => (
            <li
              key={e.event_id}
              id={`pass-event-${e.event_id}`}
              className={e.delta > 0 ? "back" : ""}
            >
              <time dateTime={e.recorded_at}>
                {new Intl.DateTimeFormat("ko-KR", {
                  timeZone: "Asia/Seoul",
                  month: "2-digit",
                  day: "2-digit",
                }).format(new Date(e.recorded_at))}
              </time>
              <div className="lp-event">
                <b>
                  {eventLabels[e.kind] ?? e.kind}
                  {e.entries.length > 1 ? ` ${e.entries.length}건` : ""}
                </b>
                {e.entries.length > 1 && (
                  <div className="lp-event-group">
                    {e.entries
                      .slice()
                      .reverse()
                      .map((entry) => (
                        <div
                          key={entry.event_id}
                          className={entry.cancelled ? "cancelled" : ""}
                        >
                          <span
                            className={entry.cancelled ? "lp-cancelled" : ""}
                          >
                            {entry.schedule?.start_time
                              ? new Intl.DateTimeFormat("ko-KR", {
                                  timeZone: "Asia/Seoul",
                                  month: "numeric",
                                  day: "numeric",
                                  weekday: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  hour12: false,
                                }).format(new Date(entry.schedule.start_time))
                              : "수업"}
                          </span>
                          <small>
                            {entry.cancelled
                              ? entry.allocation_refunded
                                ? "취소 · 1회 돌려줌"
                                : "취소 · 돌려주지 않음"
                              : "1회 사용"}
                          </small>
                        </div>
                      ))}
                  </div>
                )}
                {e.entries.length === 1 && e.schedule?.start_time && (
                  <span className={e.cancelled ? "lp-cancelled" : ""}>
                    {programs.find(
                      (p) => p.program_id === e.schedule!.program_id,
                    )?.title ?? "클래스"}{" "}
                    ·{" "}
                    {new Intl.DateTimeFormat("ko-KR", {
                      timeZone: "Asia/Seoul",
                      month: "numeric",
                      day: "numeric",
                      weekday: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    }).format(new Date(e.schedule.start_time))}{" "}
                    수업
                  </span>
                )}
                {["CANCEL", "REFUND"].includes(e.kind) &&
                  history.some(
                    (group) =>
                      group.kind === "DEBIT" &&
                      group.entries.length > 1 &&
                      group.entries.some(
                        (entry) => entry.allocation_id === e.allocation_id,
                      ),
                  ) &&
                  (() => {
                    const group = history.find(
                      (group) =>
                        group.kind === "DEBIT" &&
                        group.entries.some(
                          (entry) => entry.allocation_id === e.allocation_id,
                        ),
                    )!;
                    return (
                      <a
                        className="lp-link"
                        href={`#pass-event-${group.event_id}`}
                      >
                        함께 예약한 {group.entries.length}건 중 1건
                      </a>
                    );
                  })()}
                {e.reason && (
                  <small>
                    {e.reason === "booking"
                      ? "예약 시 1회 차감"
                      : e.reason === "member"
                        ? "수강생 사정"
                        : e.reason === "company"
                          ? "업체 사정"
                          : e.reason}
                  </small>
                )}
                {e.kind === "EXTEND" || e.kind === "SHORTEN" ? (
                  <small>
                    {typeof e.snapshot?.before === "string"
                      ? `${e.snapshot.before} → ${e.snapshot.after}`
                      : "기간이 바뀌었어요"}
                  </small>
                ) : null}
                <small>
                  {new Intl.DateTimeFormat("ko-KR", {
                    timeZone: "Asia/Seoul",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  }).format(new Date(e.recorded_at))}
                  {e.actor_id &&
                    ` · ${people.find((p) => p.id === e.actor_id)?.name ?? "담당자"}`}
                </small>
              </div>
              <div className="lp-event-amount">
                <b>
                  {e.delta > 0 ? "+" : e.delta < 0 ? "−" : ""}
                  {Math.abs(e.delta)}
                </b>
                <small>{e.balance}회 남음</small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function PassEmpty({ templates = false }: { templates?: boolean }) {
  return (
    <div className="lp-card lp-empty">
      <h2>
        {templates ? "아직 만든 양식이 없어요" : "아직 발급한 수강권이 없어요"}
      </h2>
      <p>
        {templates
          ? "자주 발급하는 수강권을 양식으로 저장해 두세요"
          : "클래스와 횟수를 정해 수강생에게 발급해 주세요"}
      </p>
      <Link
        className="btn primary"
        to={templates ? "?new=1" : "/admin/lesson-passes/new"}
      >
        {templates ? "첫 양식 만들기" : "수강권 발급"}
      </Link>
    </div>
  );
}
