import type { Route } from "./+types/list";

import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { Link } from "react-router";

import makeServerClient from "~/core/lib/supa-client.server";
import { getInstructors } from "~/features/instructors/queries";

import { MobileNav } from "../../components/mobile-nav";
import { requireAdminRole } from "../../guards.server";
import { initial, ymd } from "../../utils/classes-format";
import { getInstructorAccountsWithEmail } from "../../utils/instructor-accounts.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const [instructors, programs, accounts] = await Promise.all([
    getInstructors(client, { organizationId }),
    client
      .from("programs")
      .select("instructor_id,title")
      .eq("organization_id", organizationId)
      .order("program_id"),
    getInstructorAccountsWithEmail(organizationId),
  ]);
  if (programs.error) throw programs.error;

  return {
    instructors: instructors.map((i) => {
      const account = accounts.find((a) => a.profile_id === i.push_profile_id);
      return {
        ...i,
        classes: programs.data
          .filter((p) => p.instructor_id === i.instructor_id)
          .map((p) => p.title),
        account: account ? (account.email ?? account.name) : undefined,
      };
    }),
  };
}

function classSummary(classes: string[]) {
  if (!classes.length) return "";
  return classes[0] + (classes.length > 1 ? ` 외 ${classes.length - 1}개` : "");
}

export default function InstructorListScreen({
  loaderData,
}: Route.ComponentProps) {
  const { instructors } = loaderData;

  return (
    <div className="six-ui pg six-cls six-ins-list">
      <MobileNav
        title="강사 관리"
        back="/admin"
        right={
          <Link className="m-plus" to="/admin/instructors/new">
            <PlusIcon className="ic" aria-hidden="true" />
            등록
          </Link>
        }
      />
      <header className="pg-head six-w">
        <div>
          <h1>강사 관리</h1>
          <p>총 {instructors.length}명의 강사가 등록되어 있어요.</p>
        </div>
        <div className="actions">
          <Link className="btn primary" to="/admin/instructors/new">
            <PlusIcon className="ic" aria-hidden="true" />
            강사 등록
          </Link>
        </div>
      </header>

      <div className="six-cls-cards six-m">
        {instructors.map((i) => (
          <Link
            key={i.instructor_id}
            className="m-card"
            to={"/admin/instructors/" + i.instructor_id}
          >
            <span className="avatar">
              {i.photo_url ? (
                <img src={i.photo_url} alt={`${i.name} 프로필 사진`} />
              ) : (
                initial(i.name)
              )}
            </span>
            <span className="mid">
              <b>{i.name}</b>
              <small>
                {classSummary(i.classes) || "담당 클래스 없음"} ·{" "}
                {i.account ? "알림 " + i.account : "알림 연결 안 함"}
              </small>
            </span>
            <ChevronRightIcon className="ic sm" aria-hidden="true" />
          </Link>
        ))}
        {!instructors.length && (
          <p className="six-cls-empty">등록된 강사가 없습니다.</p>
        )}
      </div>

      <div
        className="tbl six-w"
        style={
          { "--cols": "1fr 1.4fr 1.2fr 110px 40px" } as React.CSSProperties
        }
      >
        <div className="tr th">
          <span>강사명</span>
          <span>예약·취소 알림 계정</span>
          <span>담당 클래스</span>
          <span>등록일</span>
          <span />
        </div>
        {instructors.length === 0 ? (
          <div className="tr six-cls-empty">등록된 강사가 없습니다.</div>
        ) : (
          instructors.map((instructor) => (
            <Link
              key={instructor.instructor_id}
              className="tr"
              to={"/admin/instructors/" + instructor.instructor_id}
            >
              <span>
                <span className="nm">
                  {instructor.photo_url && (
                    <img
                      src={instructor.photo_url}
                      alt=""
                      className="six-ins-photo"
                    />
                  )}
                  {instructor.name}
                </span>
              </span>
              <span className="six-ellipsis">
                {instructor.account || <span className="mut">연결 안 함</span>}
              </span>
              <span className="six-ellipsis">
                {classSummary(instructor.classes) || (
                  <span className="mut">없음</span>
                )}
              </span>
              <span className="tnum mut">{ymd(instructor.created_at)}</span>
              <span className="chev">
                <ChevronRightIcon className="ic sm" aria-hidden="true" />
              </span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
