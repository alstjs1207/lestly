import type { Route } from "./+types/list";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LinkIcon,
  PlusIcon,
  SearchIcon,
  UserPlusIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, data, useSearchParams } from "react-router";

import { Button } from "~/core/components/ui/button";
import { EmptyState } from "~/core/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/core/components/ui/select";
import makeServerClient from "~/core/lib/supa-client.server";

import { studentTypeLabelMap } from "../../../organizations/student-types";
import { getStudentTypes } from "../../../organizations/student-types.server";
import StudentInviteDialog from "../../components/student-invite-dialog";
import { StudentTotalHours } from "../../components/student-total-hours";
import { requireAdminRole } from "../../guards.server";
import { getStudentsPaginated, getStudentsTotalHours } from "../../queries";
import {
  formatStudentPhone,
  monthDay,
  studentStateLabels,
} from "../../utils/students-format";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") || "1");
  const search = url.searchParams.get("search") || undefined;
  const state = url.searchParams.get("state");
  const stateFilter =
    state === "NORMAL" || state === "GRADUATE" || state === "DELETED"
      ? state
      : undefined;
  const type = url.searchParams.get("type");
  const studentTypes = await getStudentTypes(client, organizationId);
  const typeFilter = studentTypes.some((option) => option.code === type)
    ? type
    : undefined;

  const result = await getStudentsPaginated(client, {
    organizationId,
    page,
    pageSize: 20,
    endingMonth: url.searchParams.get("ending") ?? undefined,
    search,
    stateFilter: state === "all" ? undefined : stateFilter || "NORMAL",
    typeFilter: typeFilter || undefined,
  });

  // Stream totals separately so the student list can render immediately.
  const studentIds = result.students.map((s) => s.profile_id);
  const totalHours = getStudentsTotalHours(client, {
    organizationId,
    studentIds,
  });
  // Other route loaders may still be pending when this promise rejects.
  // Observe early failures while preserving the rejection for <Await>.
  void totalHours.catch(() => {});

  return data(
    {
      ...result,
      today: new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Seoul",
      }).format(new Date()),
      studentTypes,
      totalHours,
    },
    { headers },
  );
}

const mobileStateFilters = [
  { value: "NORMAL", label: "수강 중" },
  { value: "GRADUATE", label: "수강 종료" },
  { value: "DELETED", label: "탈퇴" },
];

function pageWindow(current: number, total: number) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages]
    .filter((page) => page >= 1 && page <= total)
    .sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((page, index) => {
    if (index && page - sorted[index - 1] > 1) out.push("gap");
    out.push(page);
  });
  return out;
}

export default function StudentListScreen({
  loaderData,
}: Route.ComponentProps) {
  const typeLabels = studentTypeLabelMap(loaderData.studentTypes);
  const typeFilters = loaderData.studentTypes.map((type) => ({
    value: type.code,
    label: type.label + (type.is_active ? "" : " (사용 중지)"),
  }));
  const { students, totalCount, totalPages, currentPage, totalHours, today } =
    loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const [inviteStudent, setInviteStudent] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // The mobile design uses a shorter placeholder.
  useEffect(() => {
    if (searchRef.current && window.matchMedia("(max-width: 767px)").matches)
      searchRef.current.placeholder = "이름 또는 전화번호";
  });
  const stateValue = searchParams.get("state") || "NORMAL";
  const typeValue = searchParams.get("type") || "all";
  const hasSearchOrFilters = Boolean(
    searchParams.get("search") ||
      searchParams.get("state") ||
      searchParams.get("type"),
  );

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const search = String(formData.get("search") ?? "").trim();
    const newParams = new URLSearchParams(searchParams);
    if (search) {
      newParams.set("search", search);
    } else {
      newParams.delete("search");
    }
    newParams.set("page", "1");
    setSearchParams(newParams);
  };

  const handleStateFilter = (value: string) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set("state", value && value !== "all" ? value : "all");
    newParams.set("page", "1");
    setSearchParams(newParams);
  };

  const handleTypeFilter = (value: string) => {
    const newParams = new URLSearchParams(searchParams);
    if (value && value !== "all") {
      newParams.set("type", value);
    } else {
      newParams.delete("type");
    }
    newParams.set("page", "1");
    setSearchParams(newParams);
  };

  const goToPage = (page: number) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set("page", String(page));
    setSearchParams(newParams);
  };

  const clearSearchAndFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  const openInvite = (student: { profile_id: string; name: string }) =>
    setInviteStudent({ id: student.profile_id, name: student.name });

  const empty = (
    <EmptyState
      icon={hasSearchOrFilters ? SearchIcon : UserPlusIcon}
      title={
        hasSearchOrFilters
          ? "조건에 맞는 수강생이 없어요."
          : "아직 등록된 수강생이 없어요."
      }
      description={
        hasSearchOrFilters
          ? "검색어나 필터를 바꾸거나 초기화해 보세요."
          : "이름·전화번호·유형을 입력하면 등록할 수 있어요."
      }
      action={
        hasSearchOrFilters ? (
          <Button variant="outline" onClick={clearSearchAndFilters}>
            필터 초기화
          </Button>
        ) : (
          <Button asChild>
            <Link to="/admin/students/new">수강생 등록</Link>
          </Button>
        )
      }
      compact
    />
  );

  const firstIndex = totalCount ? (currentPage - 1) * 20 + 1 : 0;
  const lastIndex = Math.min(currentPage * 20, totalCount);

  return (
    <div className="six-ui pg six-stu stu-list">
      <div className="pg-head stu-w">
        <div>
          <h1>수강생 관리</h1>
          <p>총 {totalCount}명의 수강생이 등록되어 있어요.</p>
        </div>
        <div className="actions">
          <Link className="btn" to="/admin/students/bulk">
            일괄 등록
          </Link>
          <Link className="btn primary" to="/admin/students/new">
            <PlusIcon className="ic" aria-hidden="true" />
            수강생 등록
          </Link>
        </div>
      </div>

      <div className="row-between stu-m stu-mhead">
        <div className="m-title">
          <h1>수강생</h1>
          <p>
            {mobileStateFilters.find((f) => f.value === stateValue)?.label ??
              "전체"}{" "}
            {totalCount}명
          </p>
        </div>
        <Link className="m-plus" to="/admin/students/new">
          <PlusIcon className="ic" aria-hidden="true" />
          등록
        </Link>
      </div>

      <div className="fbar stu-filters">
        <form role="search" onSubmit={handleSearch} className="stu-search">
          <label className="input wide">
            <SearchIcon className="ic sm" aria-hidden="true" />
            <input
              key={searchParams.get("search") || "empty-search"}
              ref={searchRef}
              name="search"
              type="search"
              enterKeyHint="search"
              aria-label="이름 또는 전화번호 검색"
              placeholder="이름 또는 전화번호 검색"
              defaultValue={searchParams.get("search") || ""}
            />
          </label>
        </form>

        <Select value={stateValue} onValueChange={handleStateFilter}>
          <SelectTrigger
            className="input select stu-w"
            aria-label="상태"
            data-val={stateValue !== "all" ? "" : undefined}
          >
            <SelectValue placeholder="상태" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">전체 상태</SelectItem>
            <SelectItem value="NORMAL">수강 중</SelectItem>
            <SelectItem value="GRADUATE">수강 종료</SelectItem>
            <SelectItem value="DELETED">탈퇴</SelectItem>
          </SelectContent>
        </Select>

        <Select value={typeValue} onValueChange={handleTypeFilter}>
          <SelectTrigger
            className="input select stu-w"
            aria-label="유형"
            data-val={typeValue !== "all" ? "" : undefined}
          >
            <SelectValue placeholder="유형" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">전체 유형</SelectItem>
            {typeFilters.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="m-chips stu-m" role="group" aria-label="수강생 필터">
          {mobileStateFilters.map((f) => (
            <button
              type="button"
              className="chipf"
              key={f.value}
              aria-pressed={stateValue === f.value}
              onClick={() =>
                handleStateFilter(stateValue === f.value ? "all" : f.value)
              }
            >
              {f.label}
            </button>
          ))}
          <select
            className="chipf stu-type-chip"
            aria-label="수강생 유형"
            data-on={typeValue !== "all" ? "" : undefined}
            value={typeValue}
            onChange={(e) => handleTypeFilter(e.target.value)}
          >
            <option value="all">유형</option>
            {typeFilters.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="stu-cards stu-m">
        {students.length === 0 ? (
          <div className="m-sect">{empty}</div>
        ) : (
          students.map((student) => {
            const endingSoon =
              student.state === "NORMAL" &&
              student.class_end_date &&
              student.class_end_date >= today &&
              Date.parse(student.class_end_date) - Date.parse(today) <=
                30 * 86400000;
            const canInvite =
              student.state === "NORMAL" && !student.auth_user_id;
            return (
              <article className="m-card stu-card" key={student.profile_id}>
                <span className="avatar" aria-hidden="true">
                  {student.name.slice(0, 1)}
                </span>
                <div className="mid">
                  <b>
                    <Link
                      className="stu-stretch"
                      to={"/admin/students/" + student.profile_id}
                    >
                      {student.name}
                    </Link>
                    {endingSoon && <span className="st warn">곧 종료</span>}
                  </b>
                  <small className="tnum">
                    {student.type
                      ? typeLabels[student.type] || student.type
                      : "유형 미지정"}
                    {" · "}
                    {student.state === "NORMAL" &&
                    student.class_start_date &&
                    student.class_start_date > today
                      ? monthDay(student.class_start_date) + " 시작"
                      : student.state === "NORMAL" && student.class_end_date
                        ? "수강 ~" + monthDay(student.class_end_date)
                        : studentStateLabels[student.state]}
                  </small>
                </div>
                {canInvite && (
                  <button
                    type="button"
                    className={
                      "lnk" +
                      (inviteStudent?.id === student.profile_id ? " on" : "")
                    }
                    aria-label={student.name + " 초대 링크"}
                    onClick={() => openInvite(student)}
                  >
                    <LinkIcon className="ic sm" aria-hidden="true" />
                    초대
                  </button>
                )}
              </article>
            );
          })
        )}
      </div>

      <div
        className="tbl stu-w stu-table"
        role="table"
        aria-label="수강생 목록"
      >
        <div className="tr th" role="row">
          {["이름", "상태", "유형", "전화번호", "등록일", "총 수강시간"].map(
            (t) => (
              <span role="columnheader" key={t}>
                {t}
              </span>
            ),
          )}
          <span role="columnheader">
            <span className="sr-only">이동</span>
          </span>
        </div>
        {students.length === 0 ? (
          <div className="tr stu-empty" role="row">
            <span role="cell">{empty}</span>
          </div>
        ) : (
          students.map((student) => {
            const canInvite =
              student.state === "NORMAL" && !student.auth_user_id;
            const inviting = inviteStudent?.id === student.profile_id;
            return (
              <div
                className={"tr" + (inviting ? " sel" : "")}
                role="row"
                key={student.profile_id}
              >
                <span role="cell">
                  <Link
                    className="nm stu-stretch"
                    to={"/admin/students/" + student.profile_id}
                  >
                    {student.name}
                  </Link>
                </span>
                <span role="cell">
                  <span
                    className={
                      "st " +
                      (student.state === "NORMAL"
                        ? "ok"
                        : student.state === "DELETED"
                          ? "bad"
                          : "off")
                    }
                  >
                    {studentStateLabels[student.state] || student.state}
                  </span>
                </span>
                <span role="cell">
                  {student.type
                    ? typeLabels[student.type] || student.type
                    : "-"}
                </span>
                <span role="cell" className="tnum">
                  {formatStudentPhone(student.phone) || "-"}
                </span>
                <span role="cell" className="tnum mut">
                  {student.created_at?.slice(0, 10) || "-"}
                </span>
                <span role="cell" className="tnum">
                  <StudentTotalHours
                    totals={totalHours}
                    studentId={student.profile_id}
                  />
                </span>
                <span role="cell" className="r stu-row-end">
                  {canInvite && (
                    <button
                      type="button"
                      className={"stu-inv" + (inviting ? " inv-trigger" : "")}
                      aria-label={`${student.name} 초대 링크 만들기`}
                      onClick={() => openInvite(student)}
                    >
                      <LinkIcon className="ic sm" aria-hidden="true" />
                    </button>
                  )}
                  <ChevronRightIcon className="ic sm" aria-hidden="true" />
                </span>
              </div>
            );
          })
        )}
      </div>

      {totalCount > 0 && (
        <nav className="pager stu-pager" aria-label="페이지">
          <span className="tnum">
            {firstIndex}–{lastIndex} / {totalCount}명
          </span>
          {totalPages > 1 && (
            <span className="pgn">
              <button
                type="button"
                aria-label="이전 페이지"
                disabled={currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
              >
                <ChevronLeftIcon className="ic sm" aria-hidden="true" />
              </button>
              {pageWindow(currentPage, totalPages).map((page, index) =>
                page === "gap" ? (
                  <span key={"gap" + index} aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    type="button"
                    key={page}
                    className="tnum"
                    aria-current={page === currentPage ? "page" : undefined}
                    onClick={() => goToPage(page)}
                  >
                    {page}
                  </button>
                ),
              )}
              <button
                type="button"
                aria-label="다음 페이지"
                disabled={currentPage >= totalPages}
                onClick={() => goToPage(currentPage + 1)}
              >
                <ChevronRightIcon className="ic sm" aria-hidden="true" />
              </button>
            </span>
          )}
        </nav>
      )}

      {inviteStudent && (
        <StudentInviteDialog
          key={inviteStudent.id}
          student={inviteStudent}
          onClose={() => setInviteStudent(null)}
        />
      )}
    </div>
  );
}
