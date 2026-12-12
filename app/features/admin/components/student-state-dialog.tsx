import type { StudentChangeImpact } from "../lib/student-lifecycle.server";

import {
  CircleAlertIcon,
  InfoIcon,
  SquareCheckIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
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

import { kstMonthDay } from "../utils/students-format";

type Props = {
  studentId: string;
  studentName: string;
  kind: "graduate" | "delete";
  /** Current status label shown in the subtitle ("수강 중 → 수강 종료"). */
  stateLabel?: string;
  /** Mobile nav trigger: 28px colour button "종료" / "탈퇴". */
  compact?: boolean;
};
type Result = {
  impact?: StudentChangeImpact;
  confirmation?: StudentChangeImpact;
  error?: string;
};

export default function StudentStateDialog(props: Props) {
  const [open, setOpen] = useState(false);
  const deleting = props.kind === "delete";
  const label = deleting ? "탈퇴 처리" : "수강 종료 처리";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {props.compact ? (
          <button
            type="button"
            aria-label={label}
            className={"btn sm " + (deleting ? "act-leave" : "act-end")}
          >
            {deleting ? (
              <XIcon className="ic sm" aria-hidden="true" />
            ) : (
              <SquareCheckIcon className="ic sm" aria-hidden="true" />
            )}
            {deleting ? "탈퇴" : "종료"}
          </button>
        ) : (
          <button type="button" className="btn">
            {label}
          </button>
        )}
      </DialogTrigger>
      {open && <StudentStateConfirmation {...props} />}
    </Dialog>
  );
}

// Mount a fresh form on every open so old confirmation tokens are never reused.
function StudentStateConfirmation({
  studentId,
  studentName,
  kind,
  stateLabel = "수강 중",
}: Props) {
  const lookup = useFetcher<Result>();
  const mutation = useFetcher<Result>();
  const endpoint = `/api/admin/students/${studentId}/${kind}`;
  const { load } = lookup;
  useEffect(() => {
    void load(endpoint);
  }, [load, endpoint]);
  const label = kind === "delete" ? "탈퇴" : "수강 종료";
  const impact = mutation.data?.confirmation ?? lookup.data?.impact;
  const busy = lookup.state !== "idle" || mutation.state !== "idle";
  const error = mutation.data?.error ?? lookup.data?.error;
  const dates = impact?.dates ?? [];
  const more = impact ? impact.cancel_count - dates.length : 0;
  return (
    <DialogContent className="admin-sheet stu-state">
      <DialogHeader>
        <DialogTitle>
          수강생 {kind === "delete" ? "탈퇴" : "종료"} 처리
        </DialogTitle>
        <DialogDescription>
          {studentName} · {stateLabel} → {label}
        </DialogDescription>
      </DialogHeader>
      {!impact && !error && (
        <p role="status" className="hint">
          취소할 예약 확인 중…
        </p>
      )}
      {impact &&
        (impact.cancel_count > 0 ? (
          <div className="badbox" role="status">
            <TriangleAlertIcon aria-hidden="true" />
            <span className="tnum">
              예정 예약 {impact.cancel_count}건이 자동 취소돼요
              <span className="stu-w-inline">.</span>
              {dates.length > 0 &&
                ` (${dates.map((d) => kstMonthDay(d)).join(", ")}${more > 0 ? ` 외 ${more}건` : ""})`}
            </span>
          </div>
        ) : (
          <div className="infobox" role="status">
            <InfoIcon aria-hidden="true" />
            취소될 예정 예약이 없어요.
          </div>
        ))}
      {impact && (
        <div className="infobox">
          <InfoIcon aria-hidden="true" />
          {kind === "delete"
            ? "탈퇴 후에는 로그인할 수 없어요. 취소된 예약은 수강 재개해도 돌아오지 않아요."
            : "모든 클래스 수강이 종료돼요. 취소된 예약은 수강 재개해도 돌아오지 않아요."}
        </div>
      )}
      {error && (
        <div className="badbox" role="alert">
          <CircleAlertIcon aria-hidden="true" />
          {error}
        </div>
      )}
      {impact?.in_progress && (
        <div className="badbox" role="alert">
          <CircleAlertIcon aria-hidden="true" />
          진행 중인 수업이 있어요. 수업이 끝난 뒤 다시 처리해 주세요.
        </div>
      )}
      <DialogFooter>
        {!impact && error ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void load(endpoint)}
          >
            다시 조회
          </Button>
        ) : (
          <DialogClose asChild>
            <Button type="button" variant="outline">
              취소
            </Button>
          </DialogClose>
        )}
        <mutation.Form method="post" action={endpoint}>
          <input
            type="hidden"
            name="lifecycle_confirmation"
            value={impact?.token ?? ""}
          />
          <Button
            type="submit"
            variant="destructive"
            disabled={busy || !impact || impact.in_progress}
          >
            {mutation.state !== "idle" ? "처리 중…" : `${label} 처리`}
          </Button>
        </mutation.Form>
      </DialogFooter>
    </DialogContent>
  );
}
