import { useEffect, useRef } from "react";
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
} from "~/core/components/ui/dialog";
import { Input } from "~/core/components/ui/input";
import { Label } from "~/core/components/ui/label";

type CreatedInstructor = { instructor_id: number; name: string };
type InstructorResult =
  | { success: true; instructor: CreatedInstructor }
  | { error: string };

export default function InlineInstructorDialog({
  onCreated,
  onOpenChange,
  onCloseAutoFocus,
}: {
  onCreated: (instructor: CreatedInstructor) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: () => void;
}) {
  const fetcher = useFetcher<InstructorResult>();
  const busy = fetcher.state !== "idle";
  const handled = useRef<InstructorResult | undefined>(undefined);
  useEffect(() => {
    if (
      busy ||
      !fetcher.data ||
      !("success" in fetcher.data) ||
      handled.current === fetcher.data
    )
      return;
    handled.current = fetcher.data;
    onCreated(fetcher.data.instructor);
    onOpenChange(false);
  }, [busy, fetcher.data, onCreated, onOpenChange]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!busy) onOpenChange(open);
      }}
    >
      <DialogContent
        className="admin-sheet six-cls-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onCloseAutoFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>강사 추가</DialogTitle>
          <DialogDescription className="six-m">
            추가하면 담당 강사로 바로 선택돼요. 입력하던 내용은 그대로예요.
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form
          method="post"
          action="/api/admin/instructors/create"
          className="six-ins-dialog-form"
          onSubmit={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <input type="hidden" name="response_mode" value="inline" />
          {fetcher.data && "error" in fetcher.data && (
            <p role="alert" className="errm">
              {fetcher.data.error}
            </p>
          )}
          <fieldset disabled={busy} className="six-ins-dialog-fields">
            <div className="field">
              <Label htmlFor="inline-instructor-name">
                강사명 <span className="req">*</span>
              </Label>
              <Input
                id="inline-instructor-name"
                name="name"
                required
                placeholder="강사 이름"
                autoComplete="off"
              />
            </div>
          </fieldset>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={busy}>
                취소
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {busy ? "추가 중..." : "추가하고 선택"}
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
