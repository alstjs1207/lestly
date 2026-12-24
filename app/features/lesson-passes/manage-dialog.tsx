import type { AdminLessonPassSummary, LessonPassImpact } from "./types";

import { useEffect, useState } from "react";
import { useRevalidator } from "react-router";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { useAdminNotice } from "~/features/admin/components/schedule-toast";

import { addPassMonths } from "./presentation";
import {
  PassRequestError,
  passRequest,
  usePassCommand,
} from "./use-pass-command";

export default function ManageDialog({
  organizationId,
  pass,
  operation,
  onClose,
}: {
  organizationId: string;
  pass: AdminLessonPassSummary;
  operation: "adjust" | "period" | "revoke";
  onClose: () => void;
}) {
  const [delta, setDelta] = useState(1),
    [end, setEnd] = useState(pass.expires_on),
    [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [impact, setImpact] = useState<LessonPassImpact | null>(null),
    [loading, setLoading] = useState(false),
    [conflict, setConflict] = useState(false);
  const cmd = usePassCommand(organizationId),
    revalidator = useRevalidator(),
    notice = useAdminNotice();
  const destructive =
    operation === "revoke" || (operation === "period" && end < pass.expires_on);
  useEffect(() => {
    if (!destructive || !end) {
      setImpact(null);
      return;
    }
    let active = true;
    setLoading(true);
    setImpact(null);
    cmd.setError("");
    passRequest<LessonPassImpact>(
      organizationId,
      `view=impact&pass_id=${pass.pass_id}${operation === "period" ? `&expires_on=${end}` : ""}`,
    )
      .then((result) => {
        if (active) setImpact(result);
      })
      .catch(() => {
        if (active)
          cmd.setError("예약 영향을 불러오지 못했어요. 다시 열어 주세요");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    organizationId,
    pass.pass_id,
    pass.version,
    end,
    operation,
    destructive,
    conflict,
  ]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (destructive && !impact) return;
    const values =
      operation === "adjust"
        ? { operation: "adjust", delta, reason: reason.trim() }
        : operation === "revoke"
          ? {
              operation: "revoke",
              confirmation: impact!.token,
              reason: reason.trim(),
            }
          : {
              operation: destructive ? "shorten" : "extend",
              expires_on: end,
              reason: reason.trim(),
              ...(destructive ? { confirmation: impact!.token } : {}),
            };
    try {
      const result = await cmd.send({
        operation: "manage",
        pass_id: pass.pass_id,
        version: pass.version,
        values,
      });
      if (result) {
        notice("수강권을 변경했어요");
        await revalidator.revalidate();
        onClose();
      }
    } catch (e) {
      if (e instanceof PassRequestError && e.status === 409) {
        setReview(true);
        setImpact(null);
        setConflict((c) => !c);
        await revalidator.revalidate();
      }
    }
  }
  const title =
    operation === "adjust"
      ? "횟수 조정"
      : operation === "period"
        ? "기간 변경"
        : "수강권 발급을 취소할까요?";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !cmd.busy) onClose();
      }}
    >
      <DialogContent
        className="lp-dialog"
        onInteractOutside={(e) => {
          if (cmd.busy) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (cmd.busy) e.preventDefault();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {pass.name} · 지금 종료일 {pass.expires_on}
        </DialogDescription>
        {review && (
          <p className="lp-alert" role="alert">
            확인하는 동안 수강권이나 예약이 바뀌었어요. 아직 저장하지 않았어요.
            최신 내용을 다시 확인해 주세요.
          </p>
        )}
        <form onSubmit={submit}>
          <fieldset disabled={cmd.busy}>
            {operation === "adjust" && (
              <>
                <label className="lp-field">
                  조정할 횟수
                  <input
                    required
                    type="number"
                    min={-Math.min(999, pass.remaining)}
                    max={Math.min(999, 999 - pass.total_credits)}
                    value={delta}
                    onChange={(e) => setDelta(Number(e.target.value))}
                  />
                  <small>줄이기는 예약 가능한 {pass.remaining}회까지</small>
                </label>
                <div className="lp-info">
                  예약 가능 {pass.remaining}회 → {pass.remaining + delta}회
                  <br />
                  전체 {pass.total_credits}회 → {pass.total_credits + delta}회
                </div>
              </>
            )}
            {operation === "period" && (
              <>
                <label className="lp-field">
                  새 종료일
                  <input
                    required
                    type="date"
                    min={pass.starts_on}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
                <div className="lp-chips">
                  {[7, 14].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() =>
                        setEnd(
                          new Date(Date.parse(pass.expires_on) + n * 86400000)
                            .toISOString()
                            .slice(0, 10),
                        )
                      }
                    >
                      {n / 7}주
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEnd(addPassMonths(pass.expires_on, 1))}
                  >
                    1개월
                  </button>
                </div>
              </>
            )}
            {loading && <p role="status">예약 영향을 확인하고 있어요…</p>}
            {impact && (
              <div className={impact.cancel_count > 0 ? "lp-alert" : "lp-info"}>
                <b>예약 {impact.cancel_count}건이 취소돼요</b>
                <ul>
                  {impact.schedules.map((s) => (
                    <li key={s.id}>
                      {new Intl.DateTimeFormat("ko-KR", {
                        timeZone: "Asia/Seoul",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(s.start_time))}
                    </li>
                  ))}
                </ul>
                <p>{impact.cancel_count}회를 원래 수강권에 돌려줘요.</p>
              </div>
            )}
            {impact?.in_progress && operation === "revoke" && (
              <p className="lp-alert">
                수업이 진행 중이에요. 수업이 끝난 뒤 다시 시도해 주세요.
              </p>
            )}
            <p className="lp-info">
              {operation === "revoke"
                ? "사용 기록은 남아요. 취소한 수강권은 다시 살릴 수 없고, 필요하면 새로 발급해야 해요."
                : "이미 취소된 예약은 돌아오지 않아요. 시작일은 바뀌지 않아요."}
            </p>
            <label className="lp-field">
              사유 <span className="lp-required">*</span>
              <textarea
                required
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="사유를 적어 주세요"
              />
            </label>
          </fieldset>
          {cmd.error && (
            <p className="lp-alert" role="alert">
              {cmd.error}
              {cmd.error.includes("변경") &&
                " 최신 정보를 확인한 뒤 다시 저장해 주세요."}
            </p>
          )}
          <div className="lp-actions">
            <button
              type="button"
              className="btn"
              disabled={cmd.busy}
              onClick={onClose}
            >
              닫기
            </button>
            <button
              className={"btn " + (destructive ? "danger" : "primary")}
              disabled={
                cmd.busy ||
                !reason.trim() ||
                (operation === "adjust" && delta === 0) ||
                (operation === "period" && end === pass.expires_on) ||
                (destructive && (!impact || loading)) ||
                (operation === "revoke" && !!impact?.in_progress)
              }
            >
              {cmd.busy
                ? "저장 중…"
                : destructive
                  ? `예약 ${impact?.cancel_count ?? 0}건 취소하고 ${operation === "revoke" ? "발급 취소" : "줄이기"}`
                  : operation === "adjust"
                    ? `${Math.abs(delta)}회 ${delta > 0 ? "늘리기" : "줄이기"}`
                    : "종료일 늘리기"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
