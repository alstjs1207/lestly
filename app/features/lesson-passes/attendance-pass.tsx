import "./lesson-passes.css";

import { useState } from "react";
import { useRevalidator } from "react-router";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { useAdminNotice } from "~/features/admin/components/schedule-toast";

import { usePassCommand } from "./use-pass-command";

export function AttendancePass({
  organizationId,
  scheduleId,
  version,
  refunded,
  started,
  disabled,
}: {
  organizationId: string;
  scheduleId: number;
  version: number;
  refunded: boolean;
  started: boolean;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState("");
  const cmd = usePassCommand(organizationId),
    revalidator = useRevalidator(),
    notice = useAdminNotice();
  return (
    <div className="lp-attendance">
      <p className="hint">
        {refunded
          ? "1회 돌려줬어요 · 출석으로 고치면 다시 1회 사용"
          : "예약할 때 1회 사용 · 출석 저장 시 추가 차감 없음"}
      </p>
      {!refunded && started && (
        <button
          type="button"
          className="link"
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          1회 돌려주기
        </button>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!cmd.busy) setOpen(value);
        }}
      >
        <DialogContent className="lp-dialog">
          <DialogTitle>1회를 돌려줄까요?</DialogTitle>
          <DialogDescription>
            출결은 그대로 두고 원래 수강권으로 돌려줘요. 만료된 수강권의 기간은
            늘어나지 않아요.
          </DialogDescription>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const result = await cmd.send(
                  {
                    operation: "refund-attendance",
                    schedule_id: scheduleId,
                    attendance_version: version,
                    reason: reason.trim(),
                  },
                  false,
                );
                if (result) {
                  notice("수강권에 1회를 돌려줬어요");
                  await revalidator.revalidate();
                  setOpen(false);
                }
              } catch {
                await revalidator.revalidate();
              }
            }}
          >
            <label className="lp-field">
              사유
              <textarea
                maxLength={500}
                required
                value={reason}
                disabled={cmd.busy}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {cmd.error && (
              <p role="alert" className="lp-alert">
                {cmd.error}
              </p>
            )}
            <div className="lp-actions">
              <button
                type="button"
                className="btn"
                disabled={cmd.busy}
                onClick={() => setOpen(false)}
              >
                닫기
              </button>
              <button
                className="btn primary"
                disabled={cmd.busy || !reason.trim()}
              >
                1회 돌려주기
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
