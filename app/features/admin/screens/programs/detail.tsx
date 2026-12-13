import type { Route } from "./+types/detail";

import {
  InfoIcon,
  PencilIcon,
  TrashIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useFetcher } from "react-router";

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
import makeServerClient from "~/core/lib/supa-client.server";
import { getProgram, hasSchedules } from "~/features/programs/queries";

import { MobileNav } from "../../components/mobile-nav";
import { requireAdminRole } from "../../guards.server";
import {
  DAY_NAMES,
  LEVEL_LABELS,
  PROGRAM_STATUS,
  WEEK_ORDER,
  dayRangeLabel,
  dayRangeNote,
  durationLabel,
  endTime,
  groupWeeklyStarts,
  initial,
  perDayLabel,
  rowsByTime,
  shortAddress,
  won,
  ymd,
} from "../../utils/classes-format";
import { classTone, teacherLabel } from "../../utils/session-board";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  await requireAdminRole(client);

  const programId = parseInt(params.programId);
  const program = await getProgram(client, { programId });

  if (!program) {
    throw new Response("Not Found", { status: 404 });
  }

  const programHasSchedules = await hasSchedules(client, { programId });

  return { program, hasSchedules: programHasSchedules };
}

const locationTypeLabels: Record<string, string> = {
  online: "온라인",
  offline: "오프라인",
};

interface CurriculumItem {
  session: number;
  title: string;
  description?: string;
}

const BLOCKED_REASON = "스케줄이 존재하는 클래스는 삭제할 수 없습니다.";

export default function ProgramDetailScreen({
  loaderData,
}: Route.ComponentProps) {
  const { program, hasSchedules: programHasSchedules } = loaderData;
  const deleteFetcher = useFetcher<{ success: false; error?: string }>();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const status = PROGRAM_STATUS[program.status] ?? {
    label: program.status,
    tone: "off" as const,
  };
  const level = program.level
    ? LEVEL_LABELS[program.level] || program.level
    : "";
  const curriculum = (program.curriculum as unknown as CurriculumItem[]) ?? [];
  const weekly = program.weekly_starts;
  const groups = weekly ? groupWeeklyStarts(weekly) : [];
  const created = ymd(program.created_at);
  const updated = ymd(program.updated_at);
  const teacher = program.instructor?.name
    ? teacherLabel(program.instructor.name)
    : "";
  const allowedDurations = (
    weekly ? [program.duration_minutes] : program.booking_duration_minutes
  )
    .map((n) => `${n}분`)
    .join(", ");
  const editHref = `/admin/programs/${program.program_id}/edit`;
  const imageUrl = program.thumbnail_url || program.cover_image_url;

  const deleteButton = (mobile: boolean) =>
    programHasSchedules ? (
      <button
        type="button"
        className={"btn six-cls-blocked" + (mobile ? " sm" : "")}
        aria-disabled="true"
        title={BLOCKED_REASON}
        data-six="delete-class"
      >
        <TrashIcon className="ic sm" aria-hidden="true" />
        삭제
      </button>
    ) : (
      <button
        type="button"
        className={"btn" + (mobile ? " sm" : "")}
        data-six="delete-class"
        onClick={() => setDeleteOpen(true)}
      >
        <TrashIcon
          className={"ic" + (mobile ? " sm" : "")}
          aria-hidden="true"
        />
        삭제
      </button>
    );

  return (
    <div className="six-ui pg six-cls six-cls-detail">
      <MobileNav
        title={<span className="sr-only">클래스 상세</span>}
        back="/admin/programs"
        right={
          <>
            <Link className="btn sm act-edit" to={editHref}>
              <PencilIcon className="ic sm" aria-hidden="true" />
              수정
            </Link>
            {deleteButton(true)}
          </>
        }
      />

      {/* ---- Web ---- */}
      <header className="pg-head six-w">
        <div>
          <h1>{program.title}</h1>
          <p className="tnum">
            등록 {created}
            {updated && updated !== created && ` · 최종 수정 ${updated}`}
          </p>
        </div>
        <div className="actions">
          {deleteButton(false)}
          <Link className="btn primary" to={editHref}>
            <PencilIcon className="ic" aria-hidden="true" />
            수정
          </Link>
        </div>
      </header>
      <div className="six-split six-w" data-cols="detail">
        <div className="six-col">
          <section className="card2">
            <div className="hd">
              <h3>기본 정보</h3>
            </div>
            <dl className="kv">
              <dt>상태</dt>
              <dd>
                <span className={"st " + status.tone}>{status.label}</span>
              </dd>
              <dt>부제목</dt>
              <dd>{program.subtitle || <span className="mut">없음</span>}</dd>
              <dt>난이도</dt>
              <dd>{level || "-"}</dd>
              <dt>가격</dt>
              <dd className="tnum">
                {program.price != null ? won(program.price) : "-"}
              </dd>
              <dt>클래스 설명</dt>
              <dd className="mut six-pre" style={{ fontWeight: 500 }}>
                {program.description || "없음"}
              </dd>
            </dl>
          </section>
          <section className="card2">
            <div className="hd">
              <h3>클래스 운영 정보</h3>
            </div>
            <dl className="kv">
              <dt>진행 방식</dt>
              <dd>
                {program.location_type
                  ? locationTypeLabels[program.location_type] ||
                    program.location_type
                  : "-"}
              </dd>
              <dt>수업 정원</dt>
              <dd className="tnum">
                {program.max_capacity ? `${program.max_capacity}명` : "-"}
              </dd>
              <dt>수업 시간</dt>
              <dd className="tnum">
                {program.duration_minutes
                  ? `${program.duration_minutes}분`
                  : "-"}
              </dd>
              <dt>총 회차</dt>
              <dd className="tnum">
                {program.total_sessions ? `${program.total_sessions}회 ` : "- "}
                <span className="mut" style={{ fontWeight: 500 }}>
                  (소개용)
                </span>
              </dd>
              <dt>장소</dt>
              <dd>
                {program.location_type === "offline" && program.location_address
                  ? program.location_address
                  : "-"}
              </dd>
            </dl>
          </section>
        </div>
        <div className="six-col">
          <section className="card2">
            <div className="hd">
              <h3>타임</h3>
              {weekly && <span className="hint">주 {weekly.length}타임</span>}
            </div>
            {weekly == null ? (
              <p className="six-cls-note">
                조직 공통 예약 시간을 사용해요 · 허용 수업 길이{" "}
                {allowedDurations}
              </p>
            ) : groups.length ? (
              groups.map((g) => (
                <div className="tbox-grp" key={g.days.join()}>
                  <span className="dl">
                    {dayRangeLabel(g.days)}
                    <small>{dayRangeNote(g.days)}</small>
                  </span>
                  <div className="tboxes tnum">
                    {g.times.map((t, i) => (
                      <div className="tbox" key={t}>
                        <span className="n">{i + 1}회차</span>
                        <b>
                          {t}–{endTime(t, program.duration_minutes)}
                        </b>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="six-cls-note">정규 타임이 없어요.</p>
            )}
          </section>
          <section className="card2">
            <div className="hd">
              <h3>강사 정보</h3>
            </div>
            <div className="fbar">
              {teacher ? (
                <>
                  <span className="avatar">
                    {initial(program.instructor?.name)}
                  </span>
                  <div>
                    <b>{teacher}</b>
                    {program.instructor?.info && (
                      <div className="sub mut six-ins-info">
                        {program.instructor.info}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <b className="mut">미지정</b>
              )}
            </div>
          </section>
          <section className="card2">
            <div className="hd">
              <h3>이미지</h3>
            </div>
            <div className="upl">
              {imageUrl ? (
                <img className="thumb" src={imageUrl} alt="" />
              ) : (
                <span className="thumb" />
              )}
              {imageUrl ? "썸네일 · 커버 이미지" : "등록된 이미지가 없어요"}
            </div>
          </section>
          <section className="card2">
            <div className="hd">
              <h3>커리큘럼</h3>
              {curriculum.length > 0 && (
                <span className="hint">총 {curriculum.length}개 세션</span>
              )}
            </div>
            <div className="six-cur">
              {curriculum.length ? (
                <>
                  {curriculum.map((item, index) => (
                    <div key={index}>
                      <b>{item.session}회차</b> {item.title}
                      {item.description && (
                        <p className="mut six-pre">{item.description}</p>
                      )}
                    </div>
                  ))}
                </>
              ) : (
                <span className="mut">등록된 커리큘럼이 없어요</span>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* ---- Mobile ---- */}
      <div className="m-title six-m">
        <h1>
          <i
            className={
              "dot " +
              (program.status === "ARCHIVED"
                ? "ended"
                : classTone(program.program_id))
            }
            aria-hidden="true"
          />
          {program.title}
          <span className={"st " + status.tone}>{status.label}</span>
        </h1>
        <p className="tnum">
          {[
            program.subtitle,
            level,
            program.price != null ? won(program.price) : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <section className="m-sect six-m">
        <h4>운영 정보</h4>
        <dl className="kv tnum">
          <dt>담당 강사</dt>
          <dd>{teacher || <span className="mut">미지정</span>}</dd>
          <dt>수업 시간</dt>
          <dd>
            {durationLabel(program.duration_minutes) || "-"}{" "}
            <span className="mut" style={{ fontWeight: 500 }}>
              · 1회 수업 길이
            </span>
          </dd>
          <dt>정원</dt>
          <dd>{program.max_capacity ? `${program.max_capacity}명` : "-"}</dd>
          <dt>장소</dt>
          <dd>
            {[
              program.location_type
                ? locationTypeLabels[program.location_type]
                : "",
              program.location_type === "offline" && program.location_address
                ? shortAddress(program.location_address)
                : "",
            ]
              .filter(Boolean)
              .join(" · ") || "-"}
          </dd>
          <dt>총 회차</dt>
          <dd>
            {program.total_sessions ? `${program.total_sessions}회 ` : "- "}
            <span className="mut" style={{ fontWeight: 500 }}>
              소개용
            </span>
          </dd>
        </dl>
      </section>
      <section className="m-sect six-m">
        <h4>
          타임
          {weekly && weekly.length > 0 && (
            <span className="six-h4-note">
              주 {weekly.length}타임 · {perDayLabel(weekly)}
            </span>
          )}
        </h4>
        {weekly == null ? (
          <p className="six-cls-note">
            조직 공통 예약 시간을 사용해요 · 허용 수업 길이 {allowedDurations}
          </p>
        ) : weekly.length ? (
          <div className="slot-list">
            {rowsByTime(weekly).map((row) => (
              <div className="slot-row" key={row.time}>
                <b className="tnum">
                  {row.time} – {endTime(row.time, program.duration_minutes)}
                  <small>{durationLabel(program.duration_minutes)}</small>
                </b>
                <div className="slot-days">
                  {WEEK_ORDER.map((d) => (
                    <span
                      key={d}
                      className={row.days.has(d) ? undefined : "no"}
                      aria-label={
                        DAY_NAMES[d] +
                        "요일 " +
                        (row.days.has(d) ? "있음" : "없음")
                      }
                    >
                      {DAY_NAMES[d]}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="six-cls-note">정규 타임이 없어요.</p>
        )}
      </section>
      <section className="m-sect six-m">
        <h4>
          커리큘럼
          {curriculum.length > 0 && (
            <span className="six-h4-note">{curriculum.length}개</span>
          )}
        </h4>
        <div className="six-cur six-cur-full">
          {curriculum.length ? (
            curriculum.map((item, index) => (
              <div key={index}>
                <b>{item.session}회차</b> {item.title}
                {item.description && (
                  <p className="mut six-pre">{item.description}</p>
                )}
              </div>
            ))
          ) : (
            <span className="mut">등록된 커리큘럼이 없어요</span>
          )}
        </div>
      </section>
      <section className="m-sect six-m">
        <h4>클래스 설명</h4>
        <p className="six-pre">
          {program.description || <span className="mut">없음</span>}
        </p>
      </section>
      <section className="m-sect six-m">
        <h4>커버 이미지</h4>
        {imageUrl ? (
          <img
            className="six-detail-cover"
            src={imageUrl}
            alt={`${program.title} 커버 이미지`}
          />
        ) : (
          <p className="mut">등록된 이미지가 없어요</p>
        )}
      </section>
      {programHasSchedules && (
        <div className="hint six-m">
          <InfoIcon aria-hidden="true" />
          스케줄이 있어 삭제할 수 없어요 · 수정에서 &quot;보관됨&quot;으로 바꿀
          수 있어요
        </div>
      )}

      {!programHasSchedules && (
        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogContent className="admin-sheet six-cls-dialog">
            <DialogHeader>
              <DialogTitle>
                <span className="six-w">클래스 삭제</span>
                <span className="six-m">{program.title} 삭제</span>
              </DialogTitle>
              <DialogDescription>
                <span className="six-w">{program.title}</span>
                <span className="six-m">{status.label} · 스케줄 0개</span>
              </DialogDescription>
            </DialogHeader>
            <div className="badbox">
              <TriangleAlertIcon aria-hidden="true" />
              삭제하면 되돌릴 수 없어요.
            </div>
            {deleteFetcher.data?.error && (
              <p className="errm" role="alert">
                {deleteFetcher.data.error}
              </p>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  취소
                </Button>
              </DialogClose>
              <deleteFetcher.Form
                method="post"
                action={`/api/admin/programs/${program.program_id}/delete`}
              >
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={deleteFetcher.state !== "idle"}
                >
                  {deleteFetcher.state !== "idle" ? "삭제 중..." : "삭제"}
                </Button>
              </deleteFetcher.Form>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
