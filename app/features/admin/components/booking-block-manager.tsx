import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import {
  type BookingBlock,
  matchesBookingBlock,
} from "~/features/app-settings/booking-blocks";

const endpoint = "/api/admin/schedules/booking-blocks";
type Program = { id: number; title: string; active?: boolean };
type Result = {
  success?: boolean;
  error?: string;
  intent?: string;
  result?: { existing_bookings?: number; already_exists?: boolean };
};
export type BlockDraft = {
  date: string;
  programId?: number;
  startTime?: string;
};

export function BookingBlockDialog({
  draft,
  today,
  programs,
  onClose,
  onSaved,
}: {
  draft: BlockDraft;
  today: string;
  programs: Program[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const f = useFetcher<Result>();
  const busy = f.state !== "idle";
  const seen = useRef(f.data);
  const [preview, setPreview] = useState<number | null>(null);
  const [program, setProgram] = useState(String(draft.programId ?? ""));
  const [time, setTime] = useState(draft.startTime ?? "");
  const [sessionOnly, setSessionOnly] = useState(Boolean(draft.startTime));
  const [date, setDate] = useState(draft.date);
  useEffect(() => {
    if (busy || !f.data || f.data === seen.current) return;
    seen.current = f.data;
    if (!f.data.success) return;
    if (f.data.intent === "preview")
      setPreview(f.data.result?.existing_bookings ?? 0);
    if (f.data.intent === "create") {
      onSaved(
        (f.data.result?.already_exists
          ? "이미 같은 차단이 있어요"
          : "신규 예약을 차단했어요") +
          ` · 기존 예약 ${f.data.result?.existing_bookings ?? 0}건 유지`,
      );
      onClose();
    }
  }, [busy, f.data, onSaved, onClose]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="booking-block-dialog">
        <DialogHeader>
          <DialogTitle>특정 날짜 예약 차단</DialogTitle>
          <DialogDescription>
            학생의 새 신청만 막아요. 기존 예약은 유지하고 관리자 등록은
            가능해요.
          </DialogDescription>
        </DialogHeader>
        <f.Form
          method="post"
          action={endpoint}
          onChangeCapture={() => {
            setPreview(null);
            f.reset();
          }}
        >
          <input
            type="hidden"
            name="intent"
            value={preview === null ? "preview" : "create"}
          />
          <fieldset disabled={busy} className="space-y-4">
            <label className="field">
              날짜
              <input
                className="input full"
                type="date"
                name="date"
                min={today}
                max="2100-12-31"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label className="field">
              대상 클래스
              <select
                className="input full"
                name="program_id"
                aria-label="대상 클래스"
                value={program}
                onChange={(e) => {
                  setProgram(e.target.value);
                  if (!e.target.value) {
                    setTime("");
                    setSessionOnly(false);
                  }
                }}
              >
                <option value="">전체 클래스</option>
                {programs
                  .filter((p) => p.active !== false)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              차단 범위
              <select
                className="input full"
                aria-label="차단 범위"
                value={sessionOnly ? "session" : "day"}
                onChange={(e) => {
                  const session = e.target.value === "session";
                  setSessionOnly(session);
                  setTime(session ? time || "09:00" : "");
                }}
              >
                <option value="day">하루 전체</option>
                {program && <option value="session">특정 시작 시간</option>}
              </select>
            </label>
            {sessionOnly && (
              <label className="field">
                차단할 회차 시작 시간
                <input
                  className="input full"
                  name="start_time"
                  type="time"
                  step="60"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
                <span className="hint">
                  이 시각에 시작하는 수업은 길이와 관계없이 신규 신청이
                  차단돼요.
                </span>
              </label>
            )}
            <label className="field">
              관리자 메모 <span className="hint">학생에게 공개되지 않아요</span>
              <textarea
                className="input full"
                name="internal_note"
                maxLength={1000}
                rows={2}
              />
            </label>
            {preview !== null && (
              <div role="status" className="booking-block-notice">
                <b>
                  {date} ·{" "}
                  {programs.find((p) => String(p.id) === program)?.title ??
                    "전체 클래스"}{" "}
                  · {time || "하루 전체"}
                </b>
                <p>
                  신규 예약을 차단합니다. 기존 예약 {preview}건은 그대로
                  유지돼요.
                </p>
              </div>
            )}
            {f.data?.error && (
              <p role="alert" className="text-destructive text-sm">
                {f.data.error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                닫기
              </Button>
              <Button type="submit">
                {busy
                  ? "처리 중…"
                  : preview === null
                    ? "차단 내용 확인"
                    : "신규 예약 차단"}
              </Button>
            </div>
          </fieldset>
        </f.Form>
      </DialogContent>
    </Dialog>
  );
}

export function BookingBlockManager({
  today,
  programs,
  defaultDate = today,
}: {
  today: string;
  programs: Program[];
  defaultDate?: string;
}) {
  const [month, setMonth] = useState(defaultDate.slice(0, 7));
  const [draft, setDraft] = useState<BlockDraft | null>(null);
  const [release, setRelease] = useState<BookingBlock | null>(null);
  const [message, setMessage] = useState("");
  const list = useFetcher<{
    month?: string;
    blocks?: BookingBlock[];
    error?: string;
  }>();
  const { load } = list;
  const reload = () => load(`${endpoint}?month=${month}`);
  useEffect(() => {
    void load(`${endpoint}?month=${month}`);
  }, [month, load]);
  const current = list.data?.month === month;
  return (
    <section
      id="booking-blocks"
      className="card2 set-card booking-block-manager"
      aria-labelledby="booking-blocks-title"
    >
      <div className="hd">
        <div>
          <h3 id="booking-blocks-title">특정 날짜 예약 차단</h3>
          <p className="sub">기존 예약 유지 · 학생 신규 신청만 차단</p>
        </div>
        <button
          className="btn primary sm"
          type="button"
          onClick={() => {
            const chosen =
              month === defaultDate.slice(0, 7) ? defaultDate : month + "-01";
            setDraft({ date: chosen < today ? today : chosen });
          }}
        >
          차단 추가
        </button>
      </div>
      <div className="set-body space-y-4">
        <label className="field">
          조회 월
          <input
            className="input"
            type="month"
            min="2000-01"
            max="2100-12"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        {message && (
          <p role="status" className="hint">
            {message}
          </p>
        )}
        {list.state !== "idle" || list.data === undefined ? (
          <p role="status">차단 목록을 불러오는 중…</p>
        ) : current && list.data?.blocks ? (
          list.data.blocks.length ? (
            <ul className="booking-block-list">
              {list.data.blocks.map((block) => (
                <li key={block.block_id}>
                  <div>
                    <b>
                      {block.blocked_date} · {block.start_time || "하루 전체"}
                    </b>
                    <p>
                      {block.program_title ?? "전체 클래스"} · 기존 예약{" "}
                      {block.existing_bookings}건 유지
                    </p>
                    {block.internal_note && (
                      <p className="hint whitespace-pre-wrap">
                        {block.internal_note}
                      </p>
                    )}
                  </div>
                  <button
                    className="btn sm"
                    type="button"
                    onClick={() => {
                      setRelease(block);
                    }}
                  >
                    차단 해제
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">이 달에 설정한 날짜별 차단이 없어요.</p>
          )
        ) : (
          <div role="alert">
            <p>차단 목록을 불러오지 못했어요.</p>
            <button
              className="btn sm"
              type="button"
              onClick={() => void reload()}
            >
              다시 확인
            </button>
          </div>
        )}
        <p className="hint">
          날짜 차단을 해제해도 휴무 요일·예약 마감 등 다른 제한은 유지돼요.
        </p>
      </div>
      {draft && (
        <BookingBlockDialog
          draft={draft}
          today={today}
          programs={programs}
          onClose={() => setDraft(null)}
          onSaved={(text) => {
            setMessage(text);
            setMonth(draft.date.slice(0, 7));
            void load(`${endpoint}?month=${draft.date.slice(0, 7)}`);
          }}
        />
      )}
      {release && (
        <BookingBlockReleaseDialog
          blocks={[release]}
          onClose={() => setRelease(null)}
          onSaved={(text) => {
            setMessage(text);
            void reload();
          }}
        />
      )}
    </section>
  );
}

export function BookingBlockReleaseDialog({
  blocks,
  onClose,
  onSaved,
}: {
  blocks: BookingBlock[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [id, setId] = useState(blocks.length === 1 ? blocks[0].block_id : "");
  const release = blocks.find((b) => b.block_id === id);
  const command = useFetcher<Result>();
  const busy = command.state !== "idle";
  const seen = useRef(command.data);
  useEffect(() => {
    if (busy || !command.data || command.data === seen.current) return;
    seen.current = command.data;
    if (command.data.success) {
      onSaved("선택한 차단을 해제했어요. 다른 예약 제한은 계속 적용돼요.");
      onClose();
    }
  }, [busy, command.data, onSaved, onClose]);
  const scope = (b: BookingBlock) =>
    (b.program_title ?? "전체 클래스") + " · " + (b.start_time || "하루 전체");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {blocks.length > 1
              ? "해제할 차단을 선택해 주세요"
              : "이 차단을 해제할까요?"}
          </DialogTitle>
          <DialogDescription>
            {blocks[0].blocked_date}
            {blocks.length === 1 && " · " + scope(blocks[0])}
            <br />
            기존 예약은 유지하며 다른 예약 제한은 계속 적용돼요.
          </DialogDescription>
        </DialogHeader>
        {blocks.length > 1 && (
          <fieldset className="max-h-[45dvh] overflow-y-auto" disabled={busy}>
            <legend className="sr-only">해제할 차단</legend>
            {blocks.map((b) => (
              <label
                key={b.block_id}
                className="flex items-center gap-3 border-b py-3 text-sm"
              >
                <input
                  type="radio"
                  name="block"
                  checked={b.block_id === id}
                  onChange={() => {
                    command.reset();
                    setId(b.block_id);
                  }}
                />
                <span className="break-all">{scope(b)}</span>
              </label>
            ))}
          </fieldset>
        )}
        {release?.internal_note && (
          <p className="text-muted-foreground max-h-24 overflow-y-auto text-sm break-all whitespace-pre-wrap">
            {release.internal_note}
          </p>
        )}
        {command.data?.error && (
          <p role="alert" className="text-destructive">
            {command.data.error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            돌아가기
          </Button>
          <Button
            disabled={busy || !release}
            onClick={() => {
              if (release)
                void command.submit(
                  { intent: "release", block_id: release.block_id },
                  { method: "post", action: endpoint },
                );
            }}
          >
            {busy ? "해제 중…" : "차단 해제"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function BookingBlockWarning({
  date,
  programId,
  times,
}: {
  date: string;
  programId: number;
  times: string[];
}) {
  const f = useFetcher<{ month: string; blocks: BookingBlock[] }>();
  const { load } = f;
  const month = date.slice(0, 7);
  useEffect(() => {
    if (/^\d{4}-\d{2}$/.test(month)) void load(`${endpoint}?month=${month}`);
  }, [month, load]);
  const blocked =
    f.data?.month === month &&
    f.data.blocks?.some((b) =>
      times.length
        ? times.some((t) => matchesBookingBlock(b, date, programId, t))
        : matchesBookingBlock(b, date, programId),
    );
  return blocked ? (
    <p role="status" className="booking-block-notice">
      선택한 날짜·시간은 학생 신규 예약이 차단되어 있어요. 관리자 등록·이동은
      가능하며 기존 예약은 유지돼요.
    </p>
  ) : null;
}
