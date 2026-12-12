import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { md, pendingOf, presentOf } from "../utils/home-format";
import { type AdminSession, clock, sessionHref } from "../utils/session-board";
import { AttConfirm, AttSeg, AttSegOff, useAttSave } from "./home-attendance";
import { InfoIcon } from "./six-icons";

export function HomeRoster({
  session: s,
  now,
  today,
}: {
  session?: AdminSession;
  now: string;
  today: string;
}) {
  const [draft, setDraft] = useState<
    Record<number, { status: string; version: number }>
  >({});
  const [confirm, setConfirm] = useState(false);
  const { busy, error, save } = useAttSave(() => {
    setDraft({});
    setConfirm(false);
  });
  if (!s)
    return (
      <section className="card panel home-roster">
        <div className="panel-head">
          <div>
            <h3>회차 명단</h3>
            <p>표시할 회차가 없어요.</p>
          </div>
        </div>
      </section>
    );
  const active = s.start <= now,
    live = active && s.end > now,
    pending = pendingOf(s).length,
    present = presentOf(s).length,
    time =
      (s.date !== today ? md(s.date) + " " : "") +
      clock(s.start) +
      "–" +
      clock(s.end);
  const changes = s.members.filter(
    (m) => draft[m.id] && draft[m.id].status !== m.status,
  );
  const sub = live
    ? [time, s.booked + "/" + s.capacity + "명", "출석 " + present]
        .concat(pending ? ["미확인 " + pending] : [])
        .join(" · ")
    : active
      ? [time + " 종료", s.booked + "/" + s.capacity + "명", "출석 " + present]
          .concat(pending ? ["미확인 " + pending] : [])
          .join(" · ")
      : [
          time,
          s.booked + "/" + s.capacity + "명",
          s.remaining ? s.remaining + "자리 남음" : "정원 마감",
        ].join(" · ");
  return (
    <section className="card panel home-roster">
      <div className="panel-head">
        <div>
          <h3>
            {live ? (
              <span className="badge live">진행 중</span>
            ) : active ? (
              pending ? (
                <span className="badge pending">미확인 남음</span>
              ) : (
                <span className="badge done">종료</span>
              )
            ) : (
              <span className="badge next">다음 수업</span>
            )}
            {s.title}
          </h3>
          <p className="tnum">{sub}</p>
        </div>
        {active ? (
          <button
            type="button"
            className="btn sm soft"
            disabled={!s.members.some((m) => m.status === "PENDING")}
            onClick={() =>
              setDraft({
                ...draft,
                ...Object.fromEntries(
                  s.members
                    .filter((m) => m.status === "PENDING")
                    .map((m) => [
                      m.id,
                      { status: "PRESENT", version: m.version },
                    ]),
                ),
              })
            }
          >
            모두 출석
          </button>
        ) : (
          <Link className="btn sm soft" to={sessionHref(s)}>
            <Plus className="ic sm" />
            수강생 추가
          </Link>
        )}
      </div>
      {s.members.length ? (
        <div className="roster2">
          {s.members.map((m) => (
            <div className="rrow" key={m.id}>
              <span className="avatar">{m.name.slice(0, 1)}</span>
              <span className="nm">{m.name}</span>
              {active ? (
                <AttSeg
                  value={draft[m.id]?.status ?? m.status}
                  name={m.name}
                  disabled={busy}
                  onPick={(v) =>
                    setDraft({
                      ...draft,
                      [m.id]: {
                        status: v,
                        version: draft[m.id]?.version ?? m.version,
                      },
                    })
                  }
                />
              ) : (
                <AttSegOff />
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="hint">
          <InfoIcon />
          예약한 수강생이 없어요.
        </p>
      )}
      {active && (live || changes.length > 0) && (
        <div className="home-roster-foot">
          {live && (
            <p className="hint">
              <InfoIcon />
              결석으로 바꾸면 이 예약은 취소되고 자리가 비어요.
            </p>
          )}
          {changes.length > 0 && (
            <span className="save">
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => setDraft({})}
              >
                되돌리기
              </button>
              <button
                type="button"
                className="btn sm primary"
                disabled={busy}
                onClick={() => setConfirm(true)}
              >
                변경 {changes.length}건 저장
              </button>
            </span>
          )}
        </div>
      )}
      <AttConfirm
        open={confirm}
        onOpenChange={setConfirm}
        rows={changes.map((m) => ({
          id: m.id,
          name: m.name,
          status: draft[m.id].status,
        }))}
        busy={busy}
        error={error}
        onSave={() =>
          save(changes.map((m) => ({ schedule_id: m.id, ...draft[m.id] })))
        }
      />
    </section>
  );
}
