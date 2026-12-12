import { CircleAlertIcon, InfoIcon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/core/components/ui/dialog";

type Props = {
  studentId: string;
  studentName: string;
  withdrawn: boolean;
  /** Mobile nav trigger: 28px "재개" button. */
  compact?: boolean;
};

export default function StudentRestoreDialog(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {props.compact ? (
          <button
            type="button"
            className="btn sm act-edit"
            aria-label="수강 재개"
          >
            <RotateCcwIcon className="ic sm" aria-hidden="true" />
            재개
          </button>
        ) : (
          <button type="button" className="btn">
            <RotateCcwIcon className="ic" aria-hidden="true" />
            수강 재개
          </button>
        )}
      </DialogTrigger>
      {open && <RestoreConfirmation {...props} />}
    </Dialog>
  );
}

function RestoreConfirmation({ studentId, studentName, withdrawn }: Props) {
  const fetcher = useFetcher<{ error?: string }>();
  const busy = fetcher.state !== "idle";
  return (
    <DialogContent className="admin-sheet stu-state">
      <DialogHeader>
        <DialogTitle>수강 재개</DialogTitle>
        <DialogDescription>
          {studentName} · {withdrawn ? "탈퇴" : "수강 종료"} → 수강 중
        </DialogDescription>
      </DialogHeader>
      <div className="infobox">
        <InfoIcon aria-hidden="true" />
        <span>
          {withdrawn && "다시 로그인할 수 있어요. "}취소된 예약은 돌아오지
          않아요. 수강 기간은 그대로라서 필요하면 수정 화면에서 바꿔 주세요.
        </span>
      </div>
      {fetcher.data?.error && (
        <div className="badbox" role="alert">
          <CircleAlertIcon aria-hidden="true" />
          {fetcher.data.error}
        </div>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            취소
          </Button>
        </DialogClose>
        <fetcher.Form
          method="post"
          action={`/api/admin/students/${studentId}/restore`}
        >
          <Button type="submit" disabled={busy}>
            {busy ? "처리 중…" : "수강 재개"}
          </Button>
        </fetcher.Form>
      </DialogFooter>
    </DialogContent>
  );
}
