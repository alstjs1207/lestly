/**
 * Instructor Delete API
 */
import type { Route } from "./+types/delete";

import { adminNoticeHeaders } from "../../lib/admin-notice.server";
import { sql } from "drizzle-orm";
import { data, redirect } from "react-router";

import db from "~/core/db/drizzle-client.server";
import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import { requireAdminRole } from "../../guards.server";

export async function action({ request, params }: Route.ActionArgs) {
  requireMethod("POST")(request);

  const [client] = makeServerClient(request);
  const { organizationId, profileId } = await requireAdminRole(client);

  const instructorId = Number(params.instructorId);
  if (!Number.isSafeInteger(instructorId) || instructorId <= 0)
    throw new Response(null, { status: 404 });

  try {
    const result = await db.transaction(async (tx) => {
      // Keep membership and program assignments stable until the delete completes.
      const member = await tx.execute(
        sql`select 1 from public.organization_members where organization_id=${organizationId} and profile_id=${profileId} and role='ADMIN' and state='NORMAL' for share`,
      );
      if (!member.length) return 403;
      const instructor = await tx.execute(
        sql`select 1 from public.instructors where organization_id=${organizationId} and instructor_id=${instructorId} for update`,
      );
      if (!instructor.length) return 404;
      await tx.execute(
        sql`select program_id from public.programs where organization_id=${organizationId} and instructor_id=${instructorId} order by program_id for update`,
      );
      const booked = await tx.execute(
        sql`select 1 from public.schedules s join public.programs p using (organization_id,program_id) where p.organization_id=${organizationId} and p.instructor_id=${instructorId} limit 1`,
      );
      if (booked.length) return 409;
      await tx.execute(
        sql`delete from public.instructors where organization_id=${organizationId} and instructor_id=${instructorId}`,
      );
      return 200;
    });
    if (result !== 200)
      return data(
        {
          success: false,
          error:
            result === 409
              ? "연결된 일정이 있는 강사는 삭제할 수 없습니다."
              : "강사 정보를 확인할 수 없습니다.",
        },
        { status: result },
      );
  } catch (error) {
    console.error("Failed to delete instructor", error);
    return data(
      {
        success: false,
        error:
          "강사를 삭제하지 못했습니다. 연결된 일정이 있는지 확인한 뒤 다시 시도해 주세요.",
      },
      { status: 500 },
    );
  }

  const destination = "/admin/instructors";
  return redirect(destination, await adminNoticeHeaders(destination, "강사를 삭제했어요"));
}
