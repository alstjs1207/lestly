import "./lesson-passes.css";

import type { Route } from "./+types/admin-screen";
import type { LessonPassEvent } from "./types";

import { ChevronRight, Plus, Ticket } from "lucide-react";
import { useState } from "react";
import { Link, data, useSearchParams } from "react-router";

import makeServerClient from "~/core/lib/supa-client.server";
import { MobileNav } from "~/features/admin/components/mobile-nav";
import { requireAdminRole } from "~/features/admin/guards.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { PassBadge, PassCredits, PassEmpty, PassTimeline } from "./components";
import { passId } from "./contracts";
import IssueForm from "./issue-form";
import ManageDialog from "./manage-dialog";
import { passState } from "./presentation";
import { getPassAdminData } from "./queries.server";
import TemplateForm from "./template-form";

export const meta: Route.MetaFunction = () => [
  { title: "수강권 관리 | Lestly" },
];
export async function loader({ request, params }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  headers.set("Cache-Control", "private, no-store");
  const view = params.passView;
  if (
    view &&
    !["new", "templates"].includes(view) &&
    !passId.safeParse(view).success
  )
    throw new Response("Not Found", { status: 404, headers });
  const results = await getPassAdminData(client, organizationId);
  let events: LessonPassEvent[] = [];
  if (view && !["new", "templates"].includes(view)) {
    if (!results.passes.some((p) => p.pass_id === view))
      throw new Response("Not Found", { status: 404, headers });
    const history = await client.rpc("get_lesson_pass_history", {
      p_org: organizationId,
      p_id: view,
    });
    if (history.error) throw history.error;
    events = history.data as unknown as LessonPassEvent[];
  }
  return data(
    {
      ...results,
      organizationId,
      today: toKSTDateString(new Date()),
      view: view ?? "list",
      events,
    },
    { headers },
  );
}

export default function AdminLessonPasses({
  loaderData: d,
}: Route.ComponentProps) {
  const [search, setSearch] = useState(""),
    [program, setProgram] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(1);
  const [archived, setArchived] = useState(false),
    [editing, setEditing] = useState<string | null>(null);
  const [operation, setOperation] = useState<
    "adjust" | "period" | "revoke" | null
  >(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const pass = d.passes.find((p) => p.pass_id === d.view);
  const detail = !!pass,
    issuing = d.view === "new",
    templates = d.view === "templates";
  const title = issuing ? "수강권 발급" : detail ? pass.name : "수강권 관리";
  const personName = (id: string) =>
    d.people.find((p) => p.id === id)?.name ?? "수강생";
  const endStates = ["expired", "cancelled", "spent"];
  const matches = (p: (typeof d.passes)[number], key: string) => {
    const state = passState(p, d.today);
    return (
      key === "all" ||
      (key === "ending" &&
        state.key === "available" &&
        state.tone === "warn") ||
      (key === "ended" && endStates.includes(state.key)) ||
      state.key === key
    );
  };
  const base = d.passes.filter(
    (p) =>
      personName(p.student_id).includes(search.trim()) &&
      (!program || p.program_ids.includes(Number(program))),
  );
  const filtered = base
    .filter((p) => matches(p, filter))
    .sort(
      (a, b) =>
        Number(endStates.includes(passState(a, d.today).key)) -
          Number(endStates.includes(passState(b, d.today).key)) ||
        a.expires_on.localeCompare(b.expires_on) ||
        a.created_at.localeCompare(b.created_at),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 20)),
    current = Math.min(page, pages);
  const template = d.templates.find((t) => t.template_id === editing);
  const openNew = searchParams.get("new") === "1";
  return (
    <div className="lp-page">
      <MobileNav
        title={title}
        back={issuing || detail ? "/admin/lesson-passes" : undefined}
        hideTabBar={issuing || detail}
        right={
          issuing ? (
            <Link to="/admin/lesson-passes">취소</Link>
          ) : (
            !detail && (
              <Link to={templates ? "?new=1" : "/admin/lesson-passes/new"}>
                {templates ? "양식 만들기" : "발급"}
              </Link>
            )
          )
        }
      />
      <header className="pg-head lp-head">
        <div>
          <h1>
            {title} {pass && <PassBadge pass={pass} today={d.today} />}
          </h1>
          <p>
            {pass
              ? `${personName(pass.student_id)} · ${pass.starts_on} ~ ${pass.expires_on}`
              : issuing
                ? "클래스와 횟수를 정해 수강생에게 발급해 주세요"
                : templates
                  ? "자주 발급하는 수강권을 양식으로 저장해 두세요"
                  : `발급한 수강권 ${d.passes.length}장 · 지금 예약할 수 있는 수강권 ${d.passes.filter((p) => p.usable).length}장`}
          </p>
        </div>
        <div className="actions">
          {detail ? (
            <>
              <Link className="btn" to="/admin/lesson-passes">
                목록
              </Link>
              {!pass.cancelled_at && (
                <>
                  <button
                    className="btn"
                    onClick={() => setOperation("period")}
                  >
                    기간 변경
                  </button>
                  <button
                    className="btn"
                    onClick={() => setOperation("adjust")}
                  >
                    횟수 조정
                  </button>
                  <button
                    className="btn lp-danger-ghost"
                    onClick={() => setOperation("revoke")}
                  >
                    발급 취소
                  </button>
                </>
              )}
            </>
          ) : issuing ? (
            <Link to="/admin/lesson-passes" className="btn">
              취소
            </Link>
          ) : (
            <>
              <div className="lp-tabs">
                <Link
                  className={!templates ? "on" : ""}
                  to="/admin/lesson-passes"
                >
                  발급 내역
                </Link>
                <Link
                  className={templates ? "on" : ""}
                  to="/admin/lesson-passes/templates"
                >
                  양식
                </Link>
              </div>
              <Link
                className="btn primary"
                to={templates ? "?new=1" : "/admin/lesson-passes/new"}
              >
                <Plus className="ic sm" />
                {templates ? "양식 만들기" : "수강권 발급"}
              </Link>
            </>
          )}
        </div>
      </header>
      {!detail && !issuing && (
        <div className="lp-mobile-tabs lp-tabs">
          <Link className={!templates ? "on" : ""} to="/admin/lesson-passes">
            발급 내역
          </Link>
          <Link
            className={templates ? "on" : ""}
            to="/admin/lesson-passes/templates"
          >
            양식
          </Link>
        </div>
      )}
      {/* Keep the issue draft mounted when visiting template management. */}
      <div hidden={!issuing}>
        <IssueForm
          organizationId={d.organizationId}
          templates={d.templates}
          people={d.people}
          programs={d.programs}
          passes={d.passes}
          today={d.today}
          preselect={searchParams.get("student_id")}
        />
      </div>
      {pass && (
        <>
          <div className="lp-mobile-manage">
            {!pass.cancelled_at && (
              <>
                <button className="btn" onClick={() => setOperation("period")}>
                  기간 변경
                </button>
                <button className="btn" onClick={() => setOperation("adjust")}>
                  횟수 조정
                </button>
                <button
                  className="btn lp-danger-ghost"
                  onClick={() => setOperation("revoke")}
                >
                  발급 취소
                </button>
              </>
            )}
          </div>
          <div className="lp-detail-grid">
            <div>
              <section className="lp-card">
                <div className="lp-big">
                  <b>{pass.remaining}</b>회{" "}
                  {passState(pass, d.today).key === "expired"
                    ? "만료 잔여"
                    : pass.cancelled_at
                      ? "사용 불가"
                      : pass.starts_on > d.today
                        ? "시작 전 잔여"
                        : "예약 가능"}
                  <small>전체 {pass.total_credits}회</small>
                </div>
                <PassCredits pass={pass} />
              </section>
              <section className="lp-card">
                <h2>발급 내용</h2>
                <dl className="lp-kv">
                  <dt>수강생</dt>
                  <dd>
                    {personName(pass.student_id)}{" "}
                    <Link
                      className="lp-link"
                      to={`/admin/students/${pass.student_id}`}
                    >
                      수강생 상세 ›
                    </Link>
                  </dd>
                  <dt>클래스</dt>
                  <dd>
                    {pass.program_ids
                      .map(
                        (id) =>
                          d.programs.find((p) => p.program_id === id)?.title ??
                          "클래스",
                      )
                      .join(", ")}
                  </dd>
                  <dt>기간</dt>
                  <dd>
                    {pass.starts_on} ~ {pass.expires_on}
                  </dd>
                  <dt>처음 횟수</dt>
                  <dd>
                    {pass.initial_credits}회 · 현재 {pass.total_credits}회
                  </dd>
                  <dt>발급 사유</dt>
                  <dd>{pass.issue_reason}</dd>
                  <dt>운영 메모</dt>
                  <dd>
                    {pass.internal_note || "없음"}
                    <small>관리자만 보임</small>
                  </dd>
                </dl>
              </section>
            </div>
            <PassTimeline
              events={d.events}
              people={d.people}
              programs={d.programs}
            />
          </div>
          {operation && (
            <ManageDialog
              key={pass.pass_id + operation}
              organizationId={d.organizationId}
              pass={pass}
              operation={operation}
              onClose={() => setOperation(null)}
            />
          )}
        </>
      )}
      {d.view === "list" && (
        <>
          {d.passes.length === 0 ? (
            <PassEmpty />
          ) : (
            <>
              <div className="lp-filters">
                <input
                  aria-label="수강생 이름 검색"
                  placeholder="수강생 이름"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
                <select
                  aria-label="클래스 필터"
                  value={program}
                  onChange={(e) => {
                    setProgram(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">전체 클래스</option>
                  {d.programs.map((p) => (
                    <option key={p.program_id} value={p.program_id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <div className="lp-chips">
                  {[
                    ["all", "전체"],
                    ["available", "사용 가능"],
                    ["ending", "곧 만료"],
                    ["reserved", "전량 예약 중"],
                    ["ended", "끝난 수강권"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      aria-pressed={filter === key}
                      onClick={() => {
                        setFilter(key);
                        setPage(1);
                      }}
                    >
                      {label} {base.filter((p) => matches(p, key)).length}
                    </button>
                  ))}
                </div>
              </div>
              <div className="lp-pass-list">
                <div className="lp-list-head">
                  <span>수강생</span>
                  <span>수강권</span>
                  <span>예약 가능</span>
                  <span>횟수</span>
                  <span>기간 · 상태</span>
                </div>
                {filtered.slice((current - 1) * 20, current * 20).map((p) => (
                  <Link
                    className="lp-pass-row"
                    key={p.pass_id}
                    to={`/admin/lesson-passes/${p.pass_id}`}
                  >
                    <b className="lp-person">{personName(p.student_id)}</b>
                    <div className="lp-pass-title">
                      <b>{p.name}</b>
                      <small>전체 {p.total_credits}회</small>
                    </div>
                    <div className="lp-available">
                      <b>{p.remaining}</b>회{" "}
                      <small>
                        {p.cancelled_at
                          ? "사용 불가"
                          : p.expires_on < d.today
                            ? "만료 잔여"
                            : p.starts_on > d.today
                              ? "사용 전"
                              : "가능"}
                      </small>
                    </div>
                    <PassCredits pass={p} />
                    <div className="lp-pass-end">
                      <small>
                        {p.starts_on} ~ {p.expires_on}
                      </small>
                      <PassBadge pass={p} today={d.today} />
                    </div>
                    <ChevronRight className="ic sm lp-chevron" />
                  </Link>
                ))}
              </div>
              {filtered.length === 0 && (
                <p className="lp-empty">조건에 맞는 수강권이 없어요</p>
              )}
              <div className="lp-pager">
                <small>
                  {filtered.length ? (current - 1) * 20 + 1 : 0}–
                  {Math.min(current * 20, filtered.length)} / {filtered.length}
                  장 · 종료일이 빠른 순
                </small>
                <div>
                  <button
                    className="btn sm"
                    disabled={current === 1}
                    onClick={() => setPage(current - 1)}
                  >
                    이전
                  </button>
                  <span>
                    {current} / {pages}
                  </span>
                  <button
                    className="btn sm"
                    disabled={current === pages}
                    onClick={() => setPage(current + 1)}
                  >
                    다음
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
      {templates && (
        <>
          <div className="lp-chips">
            <button aria-pressed={!archived} onClick={() => setArchived(false)}>
              사용 중 {d.templates.filter((t) => !t.archived).length}
            </button>
            <button aria-pressed={archived} onClick={() => setArchived(true)}>
              보관됨 {d.templates.filter((t) => t.archived).length}
            </button>
          </div>
          <div className="lp-template-grid">
            <div className="lp-template-list">
              {d.templates
                .filter((t) => t.archived === archived)
                .map((t) => (
                  <button
                    key={t.template_id}
                    className={
                      "lp-card" + (editing === t.template_id ? " on" : "")
                    }
                    onClick={() => {
                      setEditing(t.template_id);
                      setSearchParams({});
                    }}
                  >
                    <b>{t.name}</b>
                    <div className="lp-big">
                      <b>{t.credits}</b>회<small>{t.valid_months}개월</small>
                    </div>
                  </button>
                ))}
              {d.templates.filter((t) => t.archived === archived).length ===
                0 && <PassEmpty templates />}
            </div>
            {(openNew || template) && (
              <TemplateForm
                key={openNew ? "new" : template!.template_id}
                organizationId={d.organizationId}
                programs={d.programs}
                template={openNew ? undefined : template}
                onClose={() => {
                  setEditing(null);
                  setSearchParams({});
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
