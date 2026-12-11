import type { Route } from "./+types/detail";

import { useState } from "react";
import { Link, useFetcher } from "react-router";

import { Button } from "~/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/core/components/ui/dialog";
import makeServerClient from "~/core/lib/supa-client.server";
import { getInstructorPushAccounts } from "~/features/notifications/push/store.server";

import { requireAdminRole } from "../../guards.server";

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
      .order("title"),
    getInstructorPushAccounts(org),
  ]);
  if (person.error || classes.error) throw person.error ?? classes.error;
  if (!person.data) throw new Response(null, { status: 404 });
  return {
    person: person.data,
    classes: classes.data,
    account: accounts.find((a) => a.profile_id === person.data?.push_profile_id)
      ?.name,
  };
}
export default function InstructorDetail({
  loaderData: { person, classes, account },
}: Route.ComponentProps) {
  const [open, setOpen] = useState(false),
    f = useFetcher<{ error?: string }>();
  const sns = person.sns as { instagram?: string; youtube?: string } | null;
  return (
    <div className="six-ui pg">
      <Link className="link" to="/admin/instructors">
        ‹ 강사 관리
      </Link>
      <header className="pg-head">
        <div>
          <h1>{person.name}</h1>
          <p>등록 {person.created_at.slice(0, 10)}</p>
        </div>
        <div className="actions">
          <button
            className="btn"
            title="연결된 일정이 있는 강사는 삭제할 수 없습니다"
            disabled={classes.some((c) => c.schedules?.[0]?.count > 0)}
            onClick={() => setOpen(true)}
          >
            삭제
          </button>
          <Link
            className="btn primary"
            to={"/admin/instructors/" + person.instructor_id + "/edit"}
          >
            수정
          </Link>
        </div>
      </header>
      <div className="six-detail-grid">
        <section className="card panel">
          <h3>기본 정보</h3>
          <dl className="six-kv">
            {[
              ["강사명", person.name],
              ["알림 계정", account],
              ["Instagram", sns?.instagram],
              ["YouTube", sns?.youtube],
              ["소개", person.info],
            ].map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{v || "없음"}</dd>
              </div>
            ))}
          </dl>
          <h3>경력</h3>
          {Array.isArray(person.career) && person.career.length ? (
            person.career.map((v, i) => <p key={i}>{String(v)}</p>)
          ) : (
            <p>등록된 경력이 없습니다.</p>
          )}
        </section>
        <div className="six-form">
          <section className="card panel">
            <h3>프로필 사진</h3>
            {person.photo_url ? (
              <img
                src={person.photo_url}
                alt={person.name}
                className="size-20 rounded-xl object-cover"
              />
            ) : (
              <p>등록된 사진이 없습니다.</p>
            )}
          </section>
          <section className="card panel">
            <h3>담당 클래스</h3>
            {classes.length ? (
              classes.map((c) => (
                <Link
                  className="rrow"
                  key={c.program_id}
                  to={"/admin/programs/" + c.program_id}
                >
                  {c.title} ›
                </Link>
              ))
            ) : (
              <p>담당 클래스가 없습니다.</p>
            )}
          </section>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="admin-sheet">
          <DialogHeader>
            <DialogTitle>강사 삭제</DialogTitle>
            <DialogDescription>
              {person.name} 강사를 삭제하시겠습니까?
            </DialogDescription>
          </DialogHeader>
          {f.data?.error && <p role="alert">{f.data.error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              취소
            </Button>
            <f.Form
              method="post"
              action={
                "/api/admin/instructors/" + person.instructor_id + "/delete"
              }
            >
              <Button variant="destructive" disabled={f.state !== "idle"}>
                삭제
              </Button>
            </f.Form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
