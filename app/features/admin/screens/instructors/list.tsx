import type { Route } from "./+types/list";

import { TrashIcon, UserPlusIcon } from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/core/components/ui/table";
import makeServerClient from "~/core/lib/supa-client.server";
import { getInstructors } from "~/features/instructors/queries";
import { getInstructorPushAccounts } from "~/features/notifications/push/store.server";

import { requireAdminRole } from "../../guards.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const [instructors, programs, accounts] = await Promise.all([
    getInstructors(client, { organizationId }),
    client
      .from("programs")
      .select(
        "instructor_id,title,schedules!schedules_program_id_programs_program_id_fk(count)",
      )
      .eq("organization_id", organizationId)
      .order("title"),
    getInstructorPushAccounts(organizationId),
  ]);
  if (programs.error) throw programs.error;

  return {
    instructors: instructors.map((i) => ({
      ...i,
      hasSchedules: programs.data.some(
        (p) => p.instructor_id === i.instructor_id && p.schedules[0]?.count > 0,
      ),
      classes: programs.data
        .filter((p) => p.instructor_id === i.instructor_id)
        .map((p) => p.title),
      account: accounts.find((a) => a.profile_id === i.push_profile_id)?.name,
    })),
  };
}

export default function InstructorListScreen({
  loaderData,
}: Route.ComponentProps) {
  const { instructors } = loaderData;
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const deleteFetcher = useFetcher<{ success: false; error?: string }>();

  return (
    <div className="catalog-index space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold md:text-2xl">강사 관리</h1>
          <p className="text-muted-foreground hidden md:block">
            총 {instructors.length}명의 강사가 등록되어 있습니다.
          </p>
        </div>
        <Button className="min-h-11" asChild>
          <Link to="/admin/instructors/new">
            <UserPlusIcon className="mr-2 h-4 w-4" />
            <span>
              <span className="hidden md:inline">강사 </span>등록
            </span>
          </Link>
        </Button>
      </div>

      <div className="six-mobile-list">
        {instructors.map((i) => (
          <Link
            key={i.instructor_id}
            to={"/admin/instructors/" + i.instructor_id}
          >
            <span className="six-student-avatar">{i.name.slice(0, 1)}</span>
            <span>
              <b>{i.name}</b>
              <small>
                {i.classes[0] ?? "담당 클래스 없음"}
                {i.classes.length > 1 &&
                  " 외 " + (i.classes.length - 1) + "개"}{" "}
                · {i.account ? "알림 " + i.account : "알림 연결 안 함"}
              </small>
            </span>
            <b>›</b>
          </Link>
        ))}
        {!instructors.length && <p>등록된 강사가 없습니다.</p>}
      </div>
      <div className="hidden overflow-x-auto rounded-md border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>강사명</TableHead>
              <TableHead>예약·취소 알림 계정</TableHead>
              <TableHead>담당 클래스</TableHead>
              <TableHead className="hidden w-32 md:table-cell">
                등록일
              </TableHead>
              <TableHead className="w-20"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {instructors.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center">
                  등록된 강사가 없습니다.
                </TableCell>
              </TableRow>
            ) : (
              instructors.map((instructor) => (
                <TableRow key={instructor.instructor_id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {instructor.photo_url && (
                        <img
                          src={instructor.photo_url}
                          alt={instructor.name}
                          className="h-10 w-10 rounded-full object-cover"
                        />
                      )}
                      <Link
                        className="font-medium"
                        to={"/admin/instructors/" + instructor.instructor_id}
                      >
                        {instructor.name}
                      </Link>
                    </div>
                  </TableCell>
                  <TableCell className="hidden max-w-md truncate md:table-cell">
                    {instructor.account || "미지정"}
                  </TableCell>
                  <TableCell>
                    {instructor.classes.join(", ") || "없음"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {new Date(instructor.created_at).toLocaleDateString(
                      "ko-KR",
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" asChild>
                        <Link
                          to={`/admin/instructors/${instructor.instructor_id}/edit`}
                        >
                          수정
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={instructor.hasSchedules}
                        aria-label={instructor.name + " 삭제"}
                        onClick={() =>
                          setDeleteTarget({
                            id: instructor.instructor_id,
                            name: instructor.name,
                          })
                        }
                      >
                        <TrashIcon className="text-destructive h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="admin-sheet">
          <DialogHeader>
            <DialogTitle>강사 삭제</DialogTitle>
            <DialogDescription>
              {deleteTarget?.name} 강사를 삭제하시겠습니까? 이 작업은 되돌릴 수
              없습니다.
            </DialogDescription>
          </DialogHeader>
          {deleteFetcher.data?.error && (
            <p className="text-destructive text-sm" role="alert">
              {deleteFetcher.data.error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              취소
            </Button>
            <deleteFetcher.Form
              method="post"
              action={`/api/admin/instructors/${deleteTarget?.id}/delete`}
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
    </div>
  );
}
