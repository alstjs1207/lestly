import type { Route } from "./+types/list";

import {
  ChevronRightIcon,
  LinkIcon,
  ListFilterIcon,
  RotateCcwIcon,
  SearchIcon,
  UserPlusIcon,
} from "lucide-react";
import { useState } from "react";
import {
  Link,
  data,
  useFetcher,
  useNavigate,
  useSearchParams,
} from "react-router";

import { Badge } from "~/core/components/ui/badge";
import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import { EmptyState } from "~/core/components/ui/empty-state";
import { Input } from "~/core/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/core/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/core/components/ui/table";
import makeServerClient from "~/core/lib/supa-client.server";

import { studentTypeLabelMap } from "../../../organizations/student-types";
import { getStudentTypes } from "../../../organizations/student-types.server";
import StudentInviteDialog from "../../components/student-invite-dialog";
import { StudentTotalHours } from "../../components/student-total-hours";
import { requireAdminRole } from "../../guards.server";
import { getStudentsPaginated, getStudentsTotalHours } from "../../queries";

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

const stateLabels: Record<
  string,
  { label: string; variant: "success" | "secondary" | "destructive" }
> = {
  NORMAL: { label: "수강 중", variant: "success" },
  GRADUATE: { label: "수강 종료", variant: "secondary" },
  DELETED: { label: "탈퇴", variant: "destructive" },
};

const mobileStateFilters = [
  { value: "all", label: "전체" },
  { value: "NORMAL", label: "수강 중" },
  { value: "GRADUATE", label: "수강 종료" },
  { value: "DELETED", label: "탈퇴" },
];

function formatPhoneNumber(value: string | null) {
  if (!value) return "연락처 없음";
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) {
    return digits.replace(/(\d{3})(\d{4})(\d{4})/, "$1-$2-$3");
  }
  if (digits.length === 10) {
    return digits.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3");
  }
  return value;
}

export default function StudentListScreen({
  loaderData,
}: Route.ComponentProps) {
  const typeLabels = studentTypeLabelMap(loaderData.studentTypes);
  const mobileTypeFilters = loaderData.studentTypes.map((type) => ({
    value: type.code,
    label: type.label + (type.is_active ? "" : " (사용 중지)"),
  }));
  const { students, totalCount, totalPages, currentPage, totalHours } =
    loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const [inviteStudent, setInviteStudent] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const navigate = useNavigate();
  const activeFilterCount = [
    searchParams.get("state"),
    searchParams.get("type"),
  ].filter(Boolean).length;
  const hasSearchOrFilters = Boolean(
    searchParams.get("search") || activeFilterCount,
  );

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const search = formData.get("search") as string;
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
    if (value && value !== "all") {
      newParams.set("state", value);
    } else {
      newParams.set("state", "all");
    }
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

  const clearSearchAndFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold md:text-2xl">수강생 관리</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            총 {totalCount}명의 수강생이 등록되어 있습니다.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="hidden min-h-11 shrink-0 rounded-full px-4 md:inline-flex"
            asChild
          >
            <Link to="/admin/students/bulk">일괄 등록</Link>
          </Button>
          <Button
            className="min-h-11 shrink-0 rounded-full px-4 shadow-sm"
            asChild
          >
            <Link to="/admin/students/new">
              <UserPlusIcon className="mr-1.5 h-4 w-4" />
              <span>수강생 등록</span>
            </Link>
          </Button>
        </div>
      </div>

      <div className="bg-background/95 sticky top-0 z-20 -mx-4 space-y-3 border-y px-4 py-3 backdrop-blur md:static md:mx-0 md:flex md:items-center md:gap-3 md:space-y-0 md:border-0 md:bg-transparent md:p-0">
        <form onSubmit={handleSearch} className="flex gap-2 md:flex-1">
          <div className="relative min-w-0 flex-1 md:max-w-72">
            <SearchIcon className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
            <Input
              key={searchParams.get("search") || "empty-search"}
              name="search"
              placeholder="이름 또는 전화번호 검색"
              defaultValue={searchParams.get("search") || ""}
              className="h-11 w-full pl-9 md:h-9"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="min-h-11 md:min-h-9"
          >
            검색
          </Button>
        </form>

        <div className="hidden gap-2 md:flex">
          <Select
            value={searchParams.get("state") || "NORMAL"}
            onValueChange={handleStateFilter}
          >
            <SelectTrigger className="h-11 w-full md:h-9 md:w-32">
              <SelectValue placeholder="상태" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 상태</SelectItem>
              <SelectItem value="NORMAL">수강 중</SelectItem>
              <SelectItem value="GRADUATE">수강 종료</SelectItem>
              <SelectItem value="DELETED">탈퇴</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={searchParams.get("type") || "all"}
            onValueChange={handleTypeFilter}
          >
            <SelectTrigger className="h-11 w-full md:h-9 md:w-32">
              <SelectValue placeholder="유형" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 유형</SelectItem>
              {mobileTypeFilters.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2 md:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-sm font-medium">
              <ListFilterIcon className="size-4" aria-hidden="true" />
              필터
              {activeFilterCount > 0 && (
                <Badge variant="secondary" className="rounded-full px-1.5">
                  {activeFilterCount}
                </Badge>
              )}
            </div>
            {hasSearchOrFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground min-h-9"
                onClick={clearSearchAndFilters}
              >
                <RotateCcwIcon className="size-3.5" aria-hidden="true" />
                초기화
              </Button>
            )}
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {mobileStateFilters.map((filter) => {
              const active =
                (searchParams.get("state") || "NORMAL") === filter.value;
              return (
                <Button
                  key={filter.value}
                  type="button"
                  variant={active ? "default" : "outline"}
                  size="sm"
                  className="min-h-10 shrink-0 rounded-full"
                  onClick={() => handleStateFilter(filter.value)}
                >
                  {filter.label}
                </Button>
              );
            })}
            <span className="bg-border my-1 w-px shrink-0" aria-hidden="true" />
            {mobileTypeFilters.map((filter) => {
              const active = searchParams.get("type") === filter.value;
              return (
                <Button
                  key={filter.value}
                  type="button"
                  variant={active ? "secondary" : "outline"}
                  size="sm"
                  className="min-h-10 shrink-0 rounded-full"
                  onClick={() =>
                    handleTypeFilter(active ? "all" : filter.value)
                  }
                >
                  {filter.label}
                </Button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-3 md:hidden">
        {students.length === 0 ? (
          <div className="bg-card rounded-xl border">
            <EmptyState
              icon={hasSearchOrFilters ? SearchIcon : UserPlusIcon}
              title={
                hasSearchOrFilters
                  ? "조건에 맞는 수강생이 없습니다."
                  : "아직 등록된 수강생이 없습니다."
              }
              description={
                hasSearchOrFilters
                  ? "검색어나 필터를 바꾸거나 초기화해 보세요."
                  : "이름·전화번호·지역·유형을 입력하면 등록할 수 있습니다."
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
            />
          </div>
        ) : (
          students.map((student) => (
            <article className="six-student-row" key={student.profile_id}>
              <Link to={"/admin/students/" + student.profile_id}>
                <span className="six-student-avatar">
                  {student.name.slice(0, 1)}
                </span>
                <span>
                  <b>{student.name}</b>
                  {student.state === "NORMAL" &&
                    student.class_end_date &&
                    student.class_end_date >= loaderData.today &&
                    Date.parse(student.class_end_date) -
                      Date.parse(loaderData.today) <=
                      30 * 86400000 && <em>곧 종료</em>}
                  <small>
                    {student.type
                      ? typeLabels[student.type] || student.type
                      : "유형 미지정"}{" "}
                    ·{" "}
                    {student.class_start_date &&
                    student.class_start_date > loaderData.today
                      ? student.class_start_date.slice(5) + " 시작"
                      : student.class_end_date
                        ? "수강 ~" + student.class_end_date.slice(5)
                        : stateLabels[student.state]?.label}
                  </small>
                </span>
              </Link>
              {student.state === "NORMAL" && !student.auth_user_id ? (
                <button
                  type="button"
                  className="btn"
                  aria-label={student.name + " 초대 링크"}
                  onClick={() =>
                    setInviteStudent({
                      id: student.profile_id,
                      name: student.name,
                    })
                  }
                >
                  <LinkIcon size={14} />
                  초대
                </button>
              ) : (
                <ChevronRightIcon aria-hidden="true" size={15} />
              )}
            </article>
          ))
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              {[
                "이름",
                "상태",
                "유형",
                "전화번호",
                "등록일",
                "총 수강시간",
              ].map((t) => (
                <TableHead key={t}>{t}</TableHead>
              ))}
              <TableHead className="w-20"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="p-0">
                  <EmptyState
                    icon={hasSearchOrFilters ? SearchIcon : UserPlusIcon}
                    title={
                      hasSearchOrFilters
                        ? "조건에 맞는 수강생이 없습니다."
                        : "아직 등록된 수강생이 없습니다."
                    }
                    description={
                      hasSearchOrFilters
                        ? "검색어나 필터를 바꾸거나 초기화해 보세요."
                        : "수강생을 등록하면 이곳에서 관리할 수 있습니다."
                    }
                    compact
                  />
                </TableCell>
              </TableRow>
            ) : (
              students.map((student) => (
                <TableRow
                  key={student.profile_id}
                  className="hover:bg-muted/50 cursor-pointer"
                  onClick={() =>
                    navigate(`/admin/students/${student.profile_id}`)
                  }
                >
                  <TableCell className="font-medium">
                    <Link to={"/admin/students/" + student.profile_id}>
                      {student.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={stateLabels[student.state]?.variant || "default"}
                    >
                      {stateLabels[student.state]?.label || student.state}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {student.type
                      ? typeLabels[student.type] || student.type
                      : "-"}
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">
                    {student.phone ? (
                      <a
                        href={`tel:${student.phone.replace(/\D/g, "")}`}
                        className="font-medium hover:underline"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {formatPhoneNumber(student.phone)}
                      </a>
                    ) : (
                      "-"
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {new Date(student.created_at).toLocaleDateString("ko-KR")}
                  </TableCell>{" "}
                  <TableCell className="hidden md:table-cell">
                    <StudentTotalHours
                      totals={totalHours}
                      studentId={student.profile_id}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {student.state === "NORMAL" && !student.auth_user_id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11 min-w-11"
                          aria-label={`${student.name} 초대 링크 생성`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setInviteStudent({
                              id: student.profile_id,
                              name: student.name,
                            });
                          }}
                        >
                          <LinkIcon className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-11"
                        asChild
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link to={`/admin/students/${student.profile_id}`}>
                          상세
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === 1}
            onClick={() => {
              const newParams = new URLSearchParams(searchParams);
              newParams.set("page", String(currentPage - 1));
              setSearchParams(newParams);
            }}
          >
            이전
          </Button>
          <span className="text-muted-foreground text-sm">
            {currentPage} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === totalPages}
            onClick={() => {
              const newParams = new URLSearchParams(searchParams);
              newParams.set("page", String(currentPage + 1));
              setSearchParams(newParams);
            }}
          >
            다음
          </Button>
        </div>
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
