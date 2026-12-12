import type { BoardMember } from "../utils/session-board";

import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";

export const ATT_OPTIONS = [
  ["PRESENT", "출석", "on-present"],
  ["ABSENT", "결석", "on-absent"],
  ["PENDING", "미확인", "on-pending"],
] as const;
export const attLabel = (status: string) =>
  ATT_OPTIONS.find(([v]) => v === status)?.[1] ?? status;

/** 출석/결석/미확인 segmented control (canvas `.seg` + `on-*`). */
export function AttSeg({
  value,
  name,
  onPick,
  disabled,
}: {
  value: string;
  name: string;
  onPick: (status: string) => void;
  disabled?: boolean;
}) {
  return (
    <span className="seg" role="group" aria-label={name + " 출결"}>
      {ATT_OPTIONS.map(([v, l, on]) => (
        <button
          type="button"
          key={v}
          className={value === v ? on : undefined}
          aria-pressed={value === v}
          disabled={disabled}
          onClick={() => value !== v && onPick(v)}
        >
          {l}
        </button>
      ))}
    </span>
  );
}

/** Disabled look for sessions that have not started (canvas `.seg.off`). */
export function AttSegOff() {
  return (
    <span className="seg off" aria-hidden="true">
      {ATT_OPTIONS.map(([v, l]) => (
        <span key={v}>{l}</span>
      ))}
    </span>
  );
}

/** Confirm dialog listing attendance changes before saving (kept from the existing flow). */
export function AttConfirm({
  open,
  onOpenChange,
  rows,
  busy,
  error,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  rows: { id: number; name: string; status: string }[];
  busy: boolean;
  error?: string | null;
  onSave: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent className="home-att-confirm">
        <DialogHeader>
          <DialogTitle>출결 변경 확인</DialogTitle>
          <DialogDescription>
            {rows.some((r) => r.status === "ABSENT")
              ? "결석으로 저장하면 이 예약은 취소되고 자리가 비어요."
              : "아래 출결로 저장할까요?"}
          </DialogDescription>
        </DialogHeader>
        <ul className="home-att-list">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="nm">{r.name}</span>
              <span
                className={
                  "st " +
                  (r.status === "PRESENT"
                    ? "ok"
                    : r.status === "ABSENT"
                      ? "bad"
                      : "warn")
                }
              >
                {attLabel(r.status)}
              </span>
            </li>
          ))}
        </ul>
        {error && (
          <p className="errm" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            닫기
          </Button>
          <Button disabled={busy || !rows.length} onClick={onSave}>
            {busy ? "저장 중…" : "저장"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type SaveResult = { success: boolean; error?: string | null };

/** Saves attendance changes through the attendance action (same payload as the roster). */
export function useAttSave(onDone?: () => void) {
  const fetcher = useFetcher<SaveResult>();
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.success) done.current?.();
  }, [fetcher.data, fetcher.state]);
  return {
    busy: fetcher.state !== "idle",
    error: fetcher.data && !fetcher.data.success ? fetcher.data.error : null,
    save: (
      changes: { schedule_id: number; status: string; version: number }[],
    ) =>
      fetcher.submit(changes, {
        method: "post",
        action: "/admin/attendance",
        encType: "application/json",
      }),
  };
}

/** Inline 출석/결석/미확인 for one pending student in the "확인할 일" list. */
export function TodoAttendance({ member }: { member: BoardMember }) {
  const [pick, setPick] = useState<string | null>(null);
  const { busy, error, save } = useAttSave(() => setPick(null));
  return (
    <>
      <AttSeg
        value={pick ?? member.status}
        name={member.name}
        disabled={busy}
        onPick={(v) => setPick(v === member.status ? null : v)}
      />
      <AttConfirm
        open={pick !== null}
        onOpenChange={(v) => !v && setPick(null)}
        rows={pick ? [{ id: member.id, name: member.name, status: pick }] : []}
        busy={busy}
        error={error}
        onSave={() =>
          pick &&
          save([
            { schedule_id: member.id, status: pick, version: member.version },
          ])
        }
      />
    </>
  );
}
