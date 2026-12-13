import type { Route } from "./+types/detail";

import { PencilIcon, TrashIcon, TriangleAlertIcon } from "lucide-react";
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

import { MobileNav } from "../../components/mobile-nav";
import { requireAdminRole } from "../../guards.server";
import { PROGRAM_STATUS, initial, ymd } from "../../utils/classes-format";
import { getInstructorAccountsWithEmail } from "../../utils/instructor-accounts.server";
import { classTone } from "../../utils/session-board";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId: org } = await requireAdminRole(client);
  const id = Number(params.instructorId);
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new Response(null, { status: 404 });
  const [person, classes, accounts] = await Promise.all([
    client
      .from("instructors")
      .select("*")
      .eq("organization_id", org)
      .eq("instructor_id", id)
      .maybeSingle(),
    client
      .from("programs")
      .select(
        "program_id,title,status,schedules!schedules_program_id_programs_program_id_fk(count)",
      )
      .eq("organization_id", org)
      .eq("instructor_id", id)
      .order("program_id"),
    getInstructorAccountsWithEmail(org),
  ]);
  if (person.error || classes.error) throw person.error ?? classes.error;
  if (!person.data) throw new Response(null, { status: 404 });
  return {
    person: person.data,
    classes: classes.data,
    account: (() => {
      const found = accounts.find(
        (a) => a.profile_id === person.data?.push_profile_id,
      );
      return found ? (found.email ?? found.name) : undefined;
    })(),
  };
}
const BLOCKED_REASON = "연결된 일정이 있는 강사는 삭제할 수 없습니다";

export default function InstructorDetail({
  loaderData: { person, classes, account },
}: Route.ComponentProps) {
  const [open, setOpen] = useState(false),
    f = useFetcher<{ error?: string }>();
  const sns = person.sns as { instagram?: string; youtube?: string } | null;
  const career = Array.isArray(person.career)
    ? person.career.map((v) => String(v)).filter(Boolean)
    : [];
  const blocked = classes.some((c) => c.schedules?.[0]?.count > 0);
  const editHref = "/admin/instructors/" + person.instructor_id + "/edit";
  const muted = (value: string | null | undefined, empty = "없음") => (
    <dd className="mut" style={{ fontWeight: 500 }}>
      {value || empty}
    </dd>
  );
  const deleteButton = (mobile: boolean) => (
    <button
      type="button"
      className={
        "btn" +
        (mobile ? " sm act-leave" : "") +
        (blocked ? " six-cls-blocked" : "")
      }
      title={blocked ? BLOCKED_REASON : undefined}
      aria-disabled={blocked || undefined}
      data-six="delete-instructor"
      onClick={() => !blocked && setOpen(true)}
    >
      <TrashIcon className="ic sm" aria-hidden="true" />
      삭제
    </button>
  );

  return (
    <div className="six-ui pg six-cls six-ins-detail">
      <MobileNav
        title={<span className="sr-only">강사 상세</span>}
        back="/admin/instructors"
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
          <h1>{person.name}</h1>
          <p className="tnum">등록 {ymd(person.created_at)}</p>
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
              <dt>강사명</dt>
              <dd>{person.name}</dd>
              <dt>알림 계정</dt>
              {account ? <dd>{account}</dd> : muted(null, "연결 안 함")}
              <dt>Instagram</dt>
              {muted(sns?.instagram)}
              <dt>YouTube</dt>
              {muted(sns?.youtube)}
              <dt>소개</dt>
              {muted(person.info)}
            </dl>
          </section>
          <section className="card2">
            <div className="hd">
              <h3>경력</h3>
            </div>
            <div className="six-cur">
              {career.length ? (
                career.map((v, i) => <span key={i}>{v}</span>)
              ) : (
                <span className="mut">등록된 경력이 없어요</span>
              )}
            </div>
          </section>
        </div>
        <div className="six-col">
          <section className="card2">
            <div className="hd">
              <h3>프로필 사진</h3>
            </div>
            <div className="upl">
              {person.photo_url ? (
                <img
                  className="thumb six-thumb-round"
                  src={person.photo_url}
                  alt=""
                />
              ) : (
                <span className="thumb six-thumb-round" />
              )}
              {person.photo_url ? "등록됨" : "등록된 사진이 없어요"}
            </div>
          </section>
          <section className="card2">
            <div className="hd">
              <h3>담당 클래스</h3>
              <span className="hint">{classes.length}개</span>
            </div>
            {classes.length ? (
              <div
                className="tbl"
                style={{ "--cols": "1fr 80px" } as React.CSSProperties}
              >
                <div className="tr th">
                  <span>클래스</span>
                  <span>상태</span>
                </div>
                {classes.map((c) => {
                  const st = PROGRAM_STATUS[c.status];
                  const active = c.status === "ACTIVE";
                  return (
                    <Link
                      key={c.program_id}
                      className={"tr" + (active ? "" : " dim")}
                      to={"/admin/programs/" + c.program_id}
                    >
                      <span>
                        <span className="nm">
                          {active && (
                            <i
                              className={"dot " + classTone(c.program_id)}
                              aria-hidden="true"
                            />
                          )}
                          {c.title}
                        </span>
                      </span>
                      <span>
                        <span className={"st " + (st?.tone ?? "off")}>
                          {st?.label ?? c.status}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="six-cls-note">담당 클래스가 없어요.</p>
            )}
          </section>
        </div>
      </div>

      {/* ---- Mobile ---- */}
      <div className="six-ins-id six-m">
        <span className="avatar">
          {person.photo_url ? (
            <img src={person.photo_url} alt={`${person.name} 프로필 사진`} />
          ) : (
            initial(person.name)
          )}
        </span>
        <div className="m-title">
          <h1>{person.name}</h1>
          <p className="tnum">등록 {ymd(person.created_at)}</p>
        </div>
      </div>
      <section className="m-sect six-m">
        <h4>기본 정보</h4>
        <dl className="kv">
          <dt>알림 계정</dt>
          {account ? <dd>{account}</dd> : muted(null, "연결 안 함")}
          <dt>Instagram</dt>
          {sns?.instagram ? <dd>{sns.instagram}</dd> : muted(null)}
          {sns?.youtube && (
            <>
              <dt>YouTube</dt>
              <dd>{sns.youtube}</dd>
            </>
          )}
          <dt>소개</dt>
          {person.info ? <dd>{person.info}</dd> : muted(null)}
          <dt>경력</dt>
          {career.length ? (
            <dd>
              {career.map((v, i) => (
                <span key={i} className="six-line">
                  {v}
                </span>
              ))}
            </dd>
          ) : (
            muted(null)
          )}
        </dl>
      </section>
      <section className="m-sect six-m">
        <h4>
          담당 클래스<span className="six-h4-note">{classes.length}개</span>
        </h4>
        {classes.length ? (
          <dl className="kv">
            {classes.map((c) => (
              <div className="six-kv-row" key={c.program_id}>
                <dt>
                  <Link to={"/admin/programs/" + c.program_id}>{c.title}</Link>
                </dt>
                <dd>
                  <span
                    className={
                      "st " + (PROGRAM_STATUS[c.status]?.tone ?? "off")
                    }
                  >
                    {PROGRAM_STATUS[c.status]?.label ?? c.status}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="six-cls-note">담당 클래스가 없어요.</p>
        )}
      </section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="admin-sheet six-cls-dialog">
          <DialogHeader>
            <DialogTitle>
              <span className="six-w">강사 삭제</span>
              <span className="six-m">{person.name} 삭제</span>
            </DialogTitle>
            <DialogDescription>
              <span className="six-w">{person.name}</span>
              <span className="six-m">담당 클래스 {classes.length}개</span>
            </DialogDescription>
          </DialogHeader>
          <div className="badbox">
            <TriangleAlertIcon aria-hidden="true" />
            삭제하면 되돌릴 수 없어요.
          </div>
          {f.data?.error && (
            <p className="errm" role="alert">
              {f.data.error}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                취소
              </Button>
            </DialogClose>
            <f.Form
              method="post"
              action={
                "/api/admin/instructors/" + person.instructor_id + "/delete"
              }
            >
              <Button variant="destructive" disabled={f.state !== "idle"}>
                {f.state !== "idle" ? "삭제 중..." : "삭제"}
              </Button>
            </f.Form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
