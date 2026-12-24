import type { Route } from "./+types/detail";

import { CheckIcon, CopyIcon, LinkIcon, PencilIcon } from "lucide-react";
import { Fragment, useState } from "react";
import { Link, data } from "react-router";

import makeServerClient from "~/core/lib/supa-client.server";
import { StudentPassSection } from "~/features/lesson-passes/student-section";
import type { LessonPassSummary } from "~/features/lesson-passes/types";

import { studentTypeLabelMap } from "../../../organizations/student-types";
import { getStudentTypes } from "../../../organizations/student-types.server";
import { MobileNav } from "../../components/mobile-nav";
import StudentInviteDialog from "../../components/student-invite-dialog";
import StudentRestoreDialog from "../../components/student-restore-dialog";
import StudentStateDialog from "../../components/student-state-dialog";
import { StudentTotalHours } from "../../components/student-total-hours";
import { requireAdminRole } from "../../guards.server";
import { studentAge } from "../../lib/student-display";
import { getStudentById, getStudentsTotalHours } from "../../queries";
import { getStudentScheduleOverview } from "../../utils/student-schedule-overview";
import {
  formatStudentPhone,
  kstIsoDay,
  kstMonthDay,
  kstTimeRange,
  kstToday,
  kstWeekday,
  studentStatus,
} from "../../utils/students-format";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const totalHours = getStudentsTotalHours(client, {
    organizationId,
    studentIds: [params.studentId],
  });
  // Keep early rejection handled until React Router attaches its stream reader.
  void totalHours.catch(() => {});

  const [student, overview, studentTypes, passResult] = await Promise.all([
    getStudentById(client, { organizationId, studentId: params.studentId }),
    getStudentScheduleOverview(client, {
      studentId: params.studentId,
      organizationId,
    }),
    getStudentTypes(client, organizationId),
    client.rpc("get_lesson_passes", {
      p_org: organizationId,
      p_student: params.studentId,
    }),
  ]);
  if (passResult.error) throw passResult.error;

  return data(
    {
      student,
      studentTypes,
      passes: passResult.data as unknown as LessonPassSummary[],
      ...overview,
      totalHours,
    },
    { headers },
  );
}

type ScheduleRow = {
  schedule_id: number;
  start_time: string;
  end_time: string;
  program?: { title?: string | null } | null;
};

function Muted({ children }: { children: React.ReactNode }) {
  return <span className="stu-none">{children}</span>;
}

export default function StudentDetailScreen({
  loaderData,
}: Route.ComponentProps) {
  const {
    student,
    monthlySchedules,
    nextMonthSchedules,
    currentMonth,
    nextMonth,
    totalHours,
  } = loaderData;
  const typeLabels = studentTypeLabelMap(loaderData.studentTypes);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  // Upcoming only: lessons that have not started yet.
  const [now] = useState(() => Date.now());
  const today = kstToday(new Date(now));

  const upcomingThisMonth = (monthlySchedules as ScheduleRow[]).filter(
    (s) => Date.parse(s.start_time) > now,
  );
  const useNextMonth =
    upcomingThisMonth.length === 0 && nextMonthSchedules.length > 0;
  const schedules = useNextMonth
    ? (nextMonthSchedules as ScheduleRow[])
    : upcomingThisMonth;
  const scheduleTitle = useNextMonth ? "다음 달 일정" : "이번 달 일정";
  const scheduleMonth = useNextMonth ? nextMonth : currentMonth;

  const status = studentStatus(student.state, student.class_start_date, today);
  const typeLabel = student.type
    ? typeLabels[student.type] || student.type
    : null;
  const years = student.birth_date ? studentAge(student.birth_date) : null;
  const age = years === null ? null : `${years}세`;
  const phone = formatStudentPhone(student.phone);
  const canInvite = student.state === "NORMAL" && !student.auth_user_id;
  const parent =
    student.parent_name || student.parent_phone
      ? [student.parent_name, formatStudentPhone(student.parent_phone)]
          .filter(Boolean)
          .join(" · ")
      : null;

  const copySchedules = () => {
    const lines = schedules.map((schedule) => {
      const start = new Date(schedule.start_time);
      return `${kstMonthDay(start)}(${kstWeekday(start)}) ${kstTimeRange(schedule.start_time, schedule.end_time)} ${schedule.program?.title || "-"}`;
    });
    const text = `[${student.name}] ${scheduleMonth}월 일정\n${lines.join("\n")}`;
    setCopyError(false);
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => setCopyError(true));
  };

  const inviteButton = canInvite && (
    <button
      type="button"
      className={"lnk" + (inviteOpen ? " on" : "")}
      aria-label="초대 링크 만들기"
      onClick={() => setInviteOpen(true)}
    >
      <LinkIcon className="ic sm" aria-hidden="true" />
      초대
    </button>
  );

  const copyIcon = copied ? (
    <CheckIcon className="ic sm" aria-hidden="true" />
  ) : (
    <CopyIcon className="ic sm" aria-hidden="true" />
  );

  const emptySchedules = (
    <p className="hint stu-sched-empty">
      {student.state === "NORMAL"
        ? "남은 이번 달 일정이 없어요."
        : "예정된 일정이 없어요."}
    </p>
  );

  const actions = (compact: boolean) => (
    <>
      <Link
        to={`/admin/students/${student.profile_id}/edit`}
        className={compact ? "btn sm act-edit" : "btn"}
      >
        <PencilIcon className={compact ? "ic sm" : "ic"} aria-hidden="true" />
        수정
      </Link>
      {student.state === "NORMAL" && (
        <StudentStateDialog
          studentId={student.profile_id}
          studentName={student.name}
          stateLabel={status.label}
          kind="graduate"
          compact={compact}
        />
      )}
      {(student.state === "NORMAL" || student.state === "GRADUATE") && (
        <StudentStateDialog
          studentId={student.profile_id}
          studentName={student.name}
          stateLabel={status.label}
          kind="delete"
          compact={compact}
        />
      )}
      {(student.state === "GRADUATE" || student.state === "DELETED") && (
        <StudentRestoreDialog
          studentId={student.profile_id}
          studentName={student.name}
          withdrawn={student.state === "DELETED"}
          compact={compact}
        />
      )}
    </>
  );

  return (
    <div className="six-ui pg six-stu stu-detail">
      <MobileNav
        back="/admin/students"
        backLabel="수강생 목록"
        title={<span className="sr-only">수강생 상세</span>}
        right={<span className="stu-nav-acts">{actions(true)}</span>}
      />

      <div className="pg-head stu-w">
        <div>
          <h1>{student.name}</h1>
        </div>
        <div className="actions">{actions(false)}</div>
      </div>

      <div className="m-title stu-m">
        <h1>
          {student.name}{" "}
          <span className={"st " + status.tone}>{status.label}</span>
        </h1>
      </div>

      {copyError && (
        <p role="alert" className="badbox">
          일정을 복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.
        </p>
      )}

      {/* Web: two equal cards */}
      <div className="split stu-split stu-w">
        <section className="card2">
          <div className="hd">
            <h3>기본 정보</h3>
          </div>
          <dl className="kv">
            <dt>이름</dt>
            <dd>{student.name}</dd>
            <dt>상태</dt>
            <dd>
              <span className={"st " + status.tone}>{status.label}</span>
            </dd>
            <dt>전화번호</dt>
            <dd className="tnum">{phone || <Muted>없음</Muted>}</dd>
            <dt>이메일</dt>
            <dd>{student.contact_email || <Muted>없음</Muted>}</dd>
            <dt>로그인 연결</dt>
            <dd>
              {student.auth_user_id ? (
                <span className="st info">연결됨</span>
              ) : (
                <>
                  <span className="st off">연결 전</span>
                  {inviteButton}
                </>
              )}
            </dd>
            <dt>유형</dt>
            <dd>{typeLabel || <Muted>없음</Muted>}</dd>
            <dt>지역</dt>
            <dd>{student.region || <Muted>없음</Muted>}</dd>
            <dt>나이</dt>
            <dd className="tnum">{age || <Muted>없음</Muted>}</dd>
            <dt>캘린더 색상</dt>
            <dd>
              <i
                className="dot stu-color"
                style={{ background: student.color || "#3B82F6" }}
                aria-label={student.color || "#3B82F6"}
                role="img"
              />
            </dd>
            <dt>설명</dt>
            <dd className="stu-desc">
              {student.description || <Muted>없음</Muted>}
            </dd>
          </dl>
        </section>

        <section className="card2">
          <div className="hd">
            <h3>수업 정보</h3>
          </div>
          <dl className="kv">
            <dt>수업 시작일</dt>
            <dd className="tnum">
              {student.class_start_date || <Muted>없음</Muted>}
            </dd>
            <dt>수업 종료일</dt>
            <dd className="tnum">
              {student.class_end_date || <Muted>없음</Muted>}
            </dd>
            <dt>총 수강시간</dt>
            <dd className="tnum">
              <StudentTotalHours
                totals={totalHours}
                studentId={student.profile_id}
              />
            </dd>
            <dt>보호자</dt>
            <dd className="tnum">{parent || <Muted>없음</Muted>}</dd>
          </dl>
          <div className="hd stu-sched-hd">
            <h3>{scheduleTitle}</h3>
            <button
              type="button"
              className="btn sm"
              disabled={schedules.length === 0}
              onClick={copySchedules}
            >
              {copyIcon}
              {copied ? "복사됨" : "복사"}
            </button>
          </div>
          {schedules.length === 0 ? (
            emptySchedules
          ) : (
            <div
              className="tbl stu-sched"
              role="table"
              aria-label={scheduleTitle}
            >
              <div className="tr th" role="row">
                <span role="columnheader">날짜</span>
                <span role="columnheader">요일</span>
                <span role="columnheader">클래스</span>
                <span role="columnheader">시간</span>
              </div>
              {schedules.map((schedule) => {
                const start = new Date(schedule.start_time);
                return (
                  <div className="tr" role="row" key={schedule.schedule_id}>
                    <span role="cell" className="tnum">
                      {kstMonthDay(start)}
                    </span>
                    <span role="cell">{kstWeekday(start)}</span>
                    <span role="cell">{schedule.program?.title || "-"}</span>
                    <span role="cell" className="tnum">
                      {kstTimeRange(schedule.start_time, schedule.end_time)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Mobile: stacked sections */}
      <section className="m-sect stu-m">
        <h4>수업 정보</h4>
        <dl className="kv tnum">
          <dt>수업 기간</dt>
          <dd>
            {student.class_start_date || student.class_end_date ? (
              <>
                <span className="stu-nw">
                  {student.class_start_date || "미정"}
                </span>
                {" ~ "}
                <span className="stu-nw">
                  {student.class_end_date || "미정"}
                </span>
              </>
            ) : (
              <Muted>없음</Muted>
            )}
          </dd>
          <dt>총 수강시간</dt>
          <dd>
            <StudentTotalHours
              totals={totalHours}
              studentId={student.profile_id}
            />
          </dd>
          <dt>보호자</dt>
          <dd>{parent || <Muted>없음</Muted>}</dd>
        </dl>
      </section>

      <section className="m-sect stu-m">
        <h4>기본 정보</h4>
        <dl className="kv">
          <dt>전화번호</dt>
          <dd className="tnum">
            {phone ? (
              <a href={`tel:${phone.replace(/\D/g, "")}`}>{phone}</a>
            ) : (
              <Muted>없음</Muted>
            )}
          </dd>
          <dt>이메일</dt>
          <dd>{student.contact_email || <Muted>없음</Muted>}</dd>
          <dt>계정</dt>
          <dd>
            {student.auth_user_id ? (
              "로그인 연결됨"
            ) : (
              <>
                <Muted>로그인 연결 전</Muted>
                {inviteButton}
              </>
            )}
          </dd>
          <dt>구분 · 나이</dt>
          <dd>
            {typeLabel || age ? (
              [typeLabel, age].filter(Boolean).join(" · ")
            ) : (
              <Muted>없음</Muted>
            )}
          </dd>
          <dt>지역</dt>
          <dd>{student.region || <Muted>없음</Muted>}</dd>
          <dt>캘린더 색상</dt>
          <dd>
            <i
              className="dot stu-color"
              style={{ background: student.color || "#3B82F6" }}
              aria-label={student.color || "#3B82F6"}
              role="img"
            />
          </dd>
          <dt>설명</dt>
          <dd className="stu-desc">
            {student.description || <Muted>없음</Muted>}
          </dd>
        </dl>
      </section>

      <section className="m-sect stu-m">
        <h4>
          {scheduleTitle}
          {schedules.length > 0 && (
            <button type="button" className="link" onClick={copySchedules}>
              {copyIcon}
              {copied ? "복사됨" : "복사"}
            </button>
          )}
        </h4>
        {schedules.length === 0 ? (
          emptySchedules
        ) : (
          <dl className="kv tnum">
            {schedules.map((schedule) => {
              const start = new Date(schedule.start_time);
              return (
                <Fragment key={schedule.schedule_id}>
                  <dt>
                    {kstIsoDay(start)}({kstWeekday(start)})
                  </dt>
                  <dd>
                    {schedule.program?.title || "-"}{" "}
                    <span className="stu-nw">
                      {kstTimeRange(schedule.start_time, schedule.end_time)}
                    </span>
                  </dd>
                </Fragment>
              );
            })}
          </dl>
        )}
      </section>

      <StudentPassSection
        passes={loaderData.passes ?? []}
        studentId={student.profile_id}
        today={today}
        canIssue={student.state === "NORMAL"}
      />
      {inviteOpen && (
        <StudentInviteDialog
          student={{ id: student.profile_id, name: student.name }}
          onClose={() => setInviteOpen(false)}
        />
      )}
    </div>
  );
}
