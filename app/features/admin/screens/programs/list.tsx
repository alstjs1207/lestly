import type { Route } from "./+types/list";

import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/core/components/ui/select";
import makeServerClient from "~/core/lib/supa-client.server";
import { getPrograms } from "~/features/programs/queries";

import { MobileNav } from "../../components/mobile-nav";
import { requireAdminRole } from "../../guards.server";
import {
  LEVEL_LABELS,
  PROGRAM_STATUS,
  won,
  ymd,
} from "../../utils/classes-format";
import { classTone, teacherLabel } from "../../utils/session-board";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status") as
    | "DRAFT"
    | "ACTIVE"
    | "ARCHIVED"
    | undefined;

  const programs = await getPrograms(client, {
    organizationId,
    statusFilter: statusFilter || undefined,
  });
  const scheduleCounts = Object.fromEntries(
    programs.map((p) => [p.program_id, p.bookings[0]?.count ?? 0]),
  );

  return {
    programs,
    scheduleCounts,
    totalCount: programs.length,
  };
}

const LIST_COLS = "minmax(0, 1.4fr) 90px 110px 70px 100px 80px 110px 40px";
const FILTERS = ["all", "ACTIVE", "DRAFT", "ARCHIVED"] as const;

export default function ProgramListScreen({
  loaderData,
}: Route.ComponentProps) {
  const { programs, scheduleCounts, totalCount } = loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const current = searchParams.get("status") || "all";

  const handleStatusFilter = (value: string) => {
    const newParams = new URLSearchParams(searchParams);
    if (value && value !== "all") {
      newParams.set("status", value);
    } else {
      newParams.delete("status");
    }
    setSearchParams(newParams);
  };

  return (
    <div className="six-ui pg six-cls six-cls-list">
      <MobileNav
        title="클래스 관리"
        back="/admin"
        right={
          <Link className="m-plus" to="/admin/programs/new">
            <PlusIcon className="ic" aria-hidden="true" />
            등록
          </Link>
        }
      />
      <header className="pg-head six-w">
        <div>
          <h1>클래스 관리</h1>
          <p>총 {totalCount}개의 클래스가 등록되어 있어요.</p>
        </div>
        <div className="actions">
          <Link className="btn primary" to="/admin/programs/new">
            <PlusIcon className="ic" aria-hidden="true" />
            클래스 등록
          </Link>
        </div>
      </header>

      <div className="fbar six-w">
        <Select value={current} onValueChange={handleStatusFilter}>
          <SelectTrigger className="six-cls-filter" aria-label="상태">
            <SelectValue placeholder="상태" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">전체 상태</SelectItem>
            <SelectItem value="DRAFT">초안</SelectItem>
            <SelectItem value="ACTIVE">활성</SelectItem>
            <SelectItem value="ARCHIVED">보관됨</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="m-chips six-m" role="group" aria-label="클래스 상태">
        {FILTERS.map((status) => (
          <button
            type="button"
            key={status}
            className="chipf"
            aria-pressed={current === status}
            onClick={() => handleStatusFilter(status)}
          >
            {PROGRAM_STATUS[status]?.label ?? "전체"}
          </button>
        ))}
      </div>
      <div className="six-cls-cards six-m">
        {programs.map((c) => {
          const active = c.status === "ACTIVE";
          const meta = [
            c.instructor?.name
              ? teacherLabel(c.instructor.name)
              : "강사 미지정",
            ...(c.status === "ARCHIVED"
              ? ["스케줄 " + (scheduleCounts[c.program_id] || 0)]
              : [
                  c.weekly_starts
                    ? "주 " + c.weekly_starts.length + "타임"
                    : "수업 " + c.duration_minutes + "분",
                  "정원 " + c.max_capacity,
                  ...(active && c.price != null ? [won(c.price)] : []),
                ]),
          ];
          return (
            <Link
              key={c.program_id}
              className={"m-card" + (active ? "" : " dim")}
              to={"/admin/programs/" + c.program_id}
            >
              <i
                className={
                  "dot " +
                  (c.status === "ARCHIVED" ? "ended" : classTone(c.program_id))
                }
                aria-hidden="true"
              />
              <span className="mid">
                <b>
                  {c.title}
                  <span className={"st " + PROGRAM_STATUS[c.status]?.tone}>
                    {PROGRAM_STATUS[c.status]?.label ?? c.status}
                  </span>
                </b>
                <small className="tnum">{meta.join(" · ")}</small>
              </span>
              <ChevronRightIcon className="ic sm" aria-hidden="true" />
            </Link>
          );
        })}
        {!programs.length && (
          <p className="six-cls-empty">등록된 클래스가 없습니다.</p>
        )}
      </div>

      <div
        className="tbl six-w"
        style={{ "--cols": LIST_COLS } as React.CSSProperties}
      >
        <div className="tr th">
          <span>클래스명</span>
          <span>상태</span>
          <span>강사</span>
          <span>난이도</span>
          <span>가격</span>
          <span>스케줄</span>
          <span>등록일</span>
          <span />
        </div>
        {programs.length === 0 ? (
          <div className="tr six-cls-empty">등록된 클래스가 없습니다.</div>
        ) : (
          programs.map((program) => {
            const active = program.status === "ACTIVE";
            return (
              <Link
                key={program.program_id}
                className={"tr" + (active ? "" : " dim")}
                to={"/admin/programs/" + program.program_id}
              >
                <span>
                  <span className="nm">
                    {active && (
                      <i
                        className={"dot " + classTone(program.program_id)}
                        aria-hidden="true"
                      />
                    )}
                    {program.title}
                  </span>
                </span>
                <span>
                  <span
                    className={"st " + PROGRAM_STATUS[program.status]?.tone}
                  >
                    {PROGRAM_STATUS[program.status]?.label || program.status}
                  </span>
                </span>
                <span>
                  {program.instructor?.name ? (
                    teacherLabel(program.instructor.name)
                  ) : (
                    <span className="mut">미지정</span>
                  )}
                </span>
                <span>
                  {program.level
                    ? LEVEL_LABELS[program.level] || program.level
                    : "-"}
                </span>
                <span className="tnum">
                  {program.price != null ? won(program.price) : "-"}
                </span>
                <span className="tnum">
                  {scheduleCounts[program.program_id] || 0}
                </span>
                <span className="tnum mut">{ymd(program.created_at)}</span>
                <span className="chev">
                  <ChevronRightIcon className="ic sm" aria-hidden="true" />
                </span>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
