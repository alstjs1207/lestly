import { CheckIcon, CopyIcon, InfoIcon, LinkIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

import { STUDENT_INVITE_TTL_DAYS } from "../lib/student-invite";
import { useAdminNotice } from "./schedule-toast";
import { shortInviteUrl } from "../utils/students-format";

export default function StudentInviteDialog({
  student,
  onClose,
}: {
  student: { id: string; name: string };
  onClose: () => void;
}) {
  const fetcher = useFetcher<{
    success: boolean;
    error?: string;
    inviteUrl?: string;
    expiresAt?: string;
  }>();
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const [copyError, setCopyError] = useState(false);
  // Short form while idle (design); the full URL once focused so it can be selected and copied.
  const [urlFocused, setUrlFocused] = useState(false);
  const urlRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (urlFocused) urlRef.current?.select();
  }, [urlFocused]);
  const showNotice = useAdminNotice();
  const handled = useRef(fetcher.data);
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.success && fetcher.data !== handled.current) {
      handled.current = fetcher.data;
      showNotice(student.name + " 초대 링크를 발급했어요");
    }
  }, [fetcher.state, fetcher.data, student.name, showNotice]);
  const inviteUrl = fetcher.data?.success ? fetcher.data.inviteUrl : undefined;
  const busy = fetcher.state !== "idle";
  const action = `/api/admin/students/${student.id}/invite`;
  const message = `${student.name}님, Lestly 수강생 초대 링크입니다.\n아래 링크에서 이메일 없이 카카오 로그인으로 수강 정보를 연결해 주세요.\n${inviteUrl}\n본인만 사용해 주세요. ${STUDENT_INVITE_TTL_DAYS}일 동안 유효하며 한 번만 사용할 수 있습니다.`;

  async function copy(kind: "link" | "message") {
    if (!inviteUrl) return;
    setCopied(null);
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(
        kind === "link" ? inviteUrl : message,
      );
      setCopied(kind);
    } catch {
      setCopyError(true);
    }
  }

  const resetCopy = () => {
    setCopied(null);
    setCopyError(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="admin-sheet stu-invite">
        <DialogHeader>
          <DialogTitle>수강생 초대 링크</DialogTitle>
          <DialogDescription>{student.name} · 로그인 연결 전</DialogDescription>
        </DialogHeader>
        {fetcher.data?.success === false && (
          <div className="badbox" role="alert">
            <InfoIcon aria-hidden="true" />
            {fetcher.data.error}
          </div>
        )}
        {inviteUrl ? (
          <>
            <input
              ref={urlRef}
              className="input full val tnum stu-invite-url"
              aria-label="수강생 초대 링크"
              title={inviteUrl}
              readOnly
              value={urlFocused ? inviteUrl : shortInviteUrl(inviteUrl)}
              onFocus={() => setUrlFocused(true)}
              onBlur={() => setUrlFocused(false)}
            />
            <div className="infobox">
              <InfoIcon aria-hidden="true" />
              {STUDENT_INVITE_TTL_DAYS}일 동안 한 번 쓸 수 있어요. 새로 만들면
              이전 링크는 못 써요.
            </div>
            {copied && (
              <p role="status" className="hint stu-invite-status">
                <CheckIcon aria-hidden="true" />
                복사했어요. 카카오톡 대화에 붙여넣어 주세요.
              </p>
            )}
            {copyError && (
              <p role="alert" className="errm">
                복사하지 못했어요. 위 링크를 선택해 직접 복사해 주세요.
              </p>
            )}
            <fetcher.Form
              method="post"
              action={action}
              onSubmit={resetCopy}
              className="acts stu-invite-acts"
            >
              <Button
                type="submit"
                variant="outline"
                className="stu-invite-renew"
                disabled={busy}
              >
                {busy ? "만드는 중…" : "새 링크 만들기"}
              </Button>
              <span className="stu-invite-copy">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => copy("message")}
                >
                  {copied === "message" ? (
                    <CheckIcon className="ic sm" aria-hidden="true" />
                  ) : (
                    <CopyIcon className="ic sm" aria-hidden="true" />
                  )}
                  카톡<span className="stu-w-inline"> 안내</span> 문구 복사
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => copy("link")}
                >
                  {copied === "link" ? (
                    <CheckIcon className="ic sm" aria-hidden="true" />
                  ) : (
                    <LinkIcon className="ic sm" aria-hidden="true" />
                  )}
                  링크 복사
                </Button>
              </span>
            </fetcher.Form>
          </>
        ) : (
          <>
            <div className="infobox">
              <InfoIcon aria-hidden="true" />
              링크를 만들면 {STUDENT_INVITE_TTL_DAYS}일 동안 한 번 쓸 수 있어요.
              링크나 안내 문구를 카카오톡으로 직접 전달해 주세요.
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  닫기
                </Button>
              </DialogClose>
              <fetcher.Form method="post" action={action} onSubmit={resetCopy}>
                <Button type="submit" disabled={busy}>
                  <LinkIcon className="ic sm" aria-hidden="true" />
                  {busy ? "만드는 중…" : "링크 만들기"}
                </Button>
              </fetcher.Form>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
