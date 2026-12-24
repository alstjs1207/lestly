import type { Route } from "./+types/delete";

import { data, redirect } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";
import {
  deleteFutureSchedules,
  deleteSchedule,
  getScheduleById,
} from "~/features/schedules/queries";

import { requireAdminRole } from "../../guards.server";
import { adminNoticeHeaders } from "../../lib/admin-notice.server";

export async function action({ request, params }: Route.ActionArgs) {
  requireMethod("POST")(request);

  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const { scheduleId } = params;
  const formData = await request.formData();
  const deleteScope = formData.get("delete_scope") as "single" | "future";

  // Get current schedule
  try {
    const currentSchedule = await getScheduleById(client, {
      scheduleId: parseInt(scheduleId),
    });

    // Check if schedule is in the past
    if (new Date(currentSchedule.start_time) < new Date()) {
      return data(
        { success: false, error: "과거 날짜의 일정은 삭제할 수 없습니다." },
        { status: 400 },
      );
    }

    if (currentSchedule.lesson_pass_id) {
      const reason = String(formData.get("cancellation_reason") ?? "member");
      const restore = formData.get("restore_credit");
      if (
        !["member", "company"].includes(reason) ||
        (restore !== null && !["true", "false"].includes(String(restore)))
      )
        return data(
          {
            success: false,
            error: "취소 사유와 횟수 복원 여부를 확인해 주세요.",
          },
          { status: 400 },
        );
      const { error } = await client.rpc("cancel_lesson_schedule", {
        p_org: organizationId,
        p_schedule: currentSchedule.schedule_id,
        p_scope: deleteScope === "future" ? "future" : "single",
        p_reason: reason,
        ...(restore !== null ? { p_restore: restore === "true" } : {}),
        p_note: String(formData.get("cancellation_note") ?? ""),
      });
      if (error)
        return data(
          {
            success: false,
            error: "취소 사유와 횟수 복원 조건을 확인해 주세요.",
            code: error.message,
          },
          { status: 400 },
        );
    } else if (deleteScope === "future") {
      // Delete all future schedules in the series
      await deleteFutureSchedules(client, {
        parentScheduleId:
          currentSchedule.parent_schedule_id ?? currentSchedule.schedule_id,
        fromDate: new Date(currentSchedule.start_time),
        studentId: currentSchedule.student_id,
        organizationId,
      });
    } else {
      // Delete single schedule
      await deleteSchedule(client, { scheduleId: parseInt(scheduleId) });
    }
  } catch (error) {
    console.error("Failed to delete schedule", error);
    return data(
      {
        success: false,
        error: "일정을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 500 },
    );
  }

  if (formData.get("inline") === "1") return data({ success: true });
  const destination = "/admin/schedules";
  return redirect(
    destination,
    await adminNoticeHeaders(destination, "일정을 삭제했어요"),
  );
}
