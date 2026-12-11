import { useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";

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
  type AdminSession,
  attHref,
  clock,
  phase,
  sessionHref,
} from "../utils/session-board";

export function HomeRoster({
  session: s,
  now,
}: {
  session?: AdminSession;
  now: string;
}) {
  const [draft, setDraft] = useState<
    Record<number, { status: string; version: number }>
  >({});
  const [confirm, setConfirm] = useState(false);
  const fetcher = useFetcher<{ success: boolean; error?: string }>();
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.success) {
      setDraft({});
      setConfirm(false);
    }
  }, [fetcher.data, fetcher.state]);
  const busy = fetcher.state !== "idle";
  if (!s)
    return (
      <section className="card panel">
        <h3>회차 명단</h3>
        <p className="six-empty">표시할 회차가 없습니다.</p>
      </section>
    );
  const active = s.start <= now;
  const changes = s.members.filter(
    (m) => draft[m.id] && draft[m.id].status !== m.status,
  );
  return (
    <section className="card panel">
      <div className="panel-head">
        <div>
          <h3>
            {phase(s, now)} · {s.title}
          </h3>
          <p>
            {clock(s.start)}–{clock(s.end)} · {s.teacher} · {s.booked}/
            {s.capacity}명
          </p>
        </div>
        <Link className="link" to={active ? attHref(s) : sessionHref(s)}>
          {active ? "출결 관리" : "수강생 추가"} ›
        </Link>
      </div>
      <div className="roster2">
        {s.members.map((m) => (
          <div className="rrow" key={m.id}>
            <span className="avatar">{m.name.slice(0, 1)}</span>
            <span className="nm">{m.name}</span>
            {active ? (
              <div className="seg">
                {[
                  ["PRESENT", "출석"],
                  ["ABSENT", "결석"],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    aria-pressed={(draft[m.id]?.status ?? m.status) === v}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        [m.id]: {
                          status: v,
                          version: draft[m.id]?.version ?? m.version,
                        },
                      })
                    }
                  >
                    {l}
                  </button>
                ))}
              </div>
            ) : (
              <span>예약</span>
            )}
          </div>
        ))}
      </div>
      {!s.members.length && (
        <p className="six-empty">예약한 수강생이 없습니다.</p>
      )}
      {active && !!s.members.length && (
        <div className="six-actions">
          <button
            className="btn"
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
            미확인 모두 출석
          </button>
          <button
            className="btn primary"
            disabled={!changes.length}
            onClick={() => setConfirm(true)}
          >
            저장{changes.length ? " " + changes.length + "건" : ""}
          </button>
        </div>
      )}
      <Dialog
        open={confirm}
        onOpenChange={(v) => {
          if (!busy) setConfirm(v);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>출결 변경 확인</DialogTitle>
            <DialogDescription>
              결석으로 저장하면 해당 예약이 취소됩니다.
            </DialogDescription>
          </DialogHeader>
          {changes.map((m) => (
            <p key={m.id}>
              {m.name} · {draft[m.id].status === "PRESENT" ? "출석" : "결석"}
            </p>
          ))}
          {fetcher.data?.error && <p role="alert">{fetcher.data.error}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              닫기
            </Button>
            <Button
              disabled={busy || !changes.length}
              onClick={() =>
                fetcher.submit(
                  changes.map((m) => ({ schedule_id: m.id, ...draft[m.id] })),
                  {
                    method: "post",
                    action: "/admin/attendance",
                    encType: "application/json",
                  },
                )
              }
            >
              {busy
                ? "저장 중…"
                : !changes.length && fetcher.data?.success
                  ? "저장 완료"
                  : "확인 후 저장"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
