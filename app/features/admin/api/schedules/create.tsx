import type { Route } from "./+types/create";

import { data, redirect } from "react-router";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";
import { parseDateString } from "~/features/schedules/utils/student-schedule-rules";

import { submittedDuration } from "../../../app-settings/booking-policy";
import { getProgramBookingPolicy } from "../../../programs/booking-policy.server";
import { md, weekdayOf } from "../../components/schedule-move-format";
import { requireAdminRole } from "../../guards.server";
import { adminNoticeHeaders } from "../../lib/admin-notice.server";

export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);

  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const formData = await request.formData();

  const studentIds = Array.from(
    new Set(formData.getAll("student_ids") as string[]),
  );
  // Fallback for edit mode (single student_id)
  if (studentIds.length === 0) {
    const singleId = formData.get("student_id") as string;
    if (singleId) studentIds.push(singleId);
  }

  if (studentIds.length === 0) {
    return data(
      { success: false, error: "수강생을 1명 이상 선택해주세요." },
      { status: 400 },
    );
  }

  const programIdStr = formData.get("program_id") as string | null;
  const programId =
    programIdStr && /^[1-9]\d*$/.test(programIdStr) ? Number(programIdStr) : 0;
  const dateStr = formData.get("date") as string;
  const times = formData.getAll("start_time").map(String);
  let bookingPolicy;
  let entitlementMode = "course_period";
  try {
    const booking = await getProgramBookingPolicy(client, {
      organizationId,
      programId,
    });
    bookingPolicy = booking.policy;
    entitlementMode =
      booking.program?.booking_entitlement_mode ?? "course_period";
  } catch (error) {
    if (
      !["schedule_program_required", "schedule_program_not_eligible"].includes(
        (error as Error).message,
      )
    )
      throw error;
    return data(
      { success: false, error: "예약할 활성 클래스를 선택해 주세요." },
      { status: 400 },
    );
  }
  const isRecurring = formData.get("is_recurring") === "true";

  let durationMinutes: number;
  try {
    if (formData.get("time_mode") === "manual" && bookingPolicy.weeklyStarts) {
      const raw = String(formData.get("duration_minutes") ?? "");
      durationMinutes = Number(raw);
      if (
        !/^[0-9]+$/.test(raw) ||
        durationMinutes < 1 ||
        durationMinutes > 1440
      )
        throw new Error("invalid_duration");
    } else durationMinutes = submittedDuration(formData, bookingPolicy);
  } catch {
    return data(
      { success: false, error: "허용된 수업 길이를 선택해 주세요." },
      { status: 400 },
    );
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateStr ?? "") ||
    !times.length ||
    times.some((time) => !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
    toKSTDateString(parseDateString(dateStr)) !== dateStr
  )
    return data(
      { success: false, error: "날짜와 시작 시각을 확인해 주세요." },
      { status: 400 },
    );
  const batch = {
    p_org: organizationId,
    p_program: programId,
    p_students: studentIds,
    p_date: dateStr,
    p_times: times,
    p_minutes: durationMinutes,
    p_weekly: isRecurring,
    p_regular: formData.get("time_mode") === "regular",
  };
  const count = formData.get("repeat_count"),
    until = formData.get("repeat_until");
  const pass = String(formData.get("lesson_pass_id") ?? ""),
    key = String(formData.get("request_key") ?? "");
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (
    (count && (!/^[1-9]\d*$/.test(String(count)) || Number(count) > 999)) ||
    (until && !/^\d{4}-\d{2}-\d{2}$/.test(String(until))) ||
    (pass && !uuid.test(pass)) ||
    (key && !uuid.test(key))
  )
    return data(
      {
        success: false,
        error: "반복 종료 조건과 수강권 정보를 확인해 주세요.",
      },
      { status: 400 },
    );
  const { error } =
    entitlementMode === "lesson_pass"
      ? await client.rpc("create_admin_pass_booking_batch", {
          ...batch,
          ...(count ? { p_count: Number(count) } : {}),
          ...(until ? { p_end_date: String(until) } : {}),
          ...(pass ? { p_pass: pass } : {}),
          ...(key ? { p_request_key: key } : {}),
        })
      : await client.rpc("create_admin_booking_batch", batch);
  if (error) {
    const reasons: Record<string, string> = {
      lesson_pass_unavailable: "사용 가능한 수강권이나 잔여 횟수가 부족합니다.",
      lesson_pass_repeat_end_required:
        "반복 종료일 또는 총 예약 건수를 지정해 주세요.",
      schedule_outside_course: "수강 기간을 벗어났습니다.",
      schedule_course_dates_required:
        "수강 시작일과 종료일을 먼저 등록해 주세요.",
      schedule_student_not_eligible: "수강 중인 수강생을 선택해 주세요.",
      schedule_student_conflict:
        "겹치는 예약이 있어요. 수강생의 예약 시간을 확인해 주세요.",
      schedule_capacity_exceeded:
        "선택한 시간의 정원이 찼어요. 다른 타임을 선택해 주세요.",
      schedule_session_closed:
        "휴강 또는 이동한 회차가 포함돼 있어요. 먼저 회차를 다시 열어 주세요.",
      schedule_time_not_allowed:
        "클래스 시간표와 수업 길이를 다시 확인해 주세요.",
      schedule_program_not_eligible: "예약 가능한 클래스를 선택해 주세요.",
      schedule_invalid_batch: "수강생, 시간 또는 반복 기간을 확인해 주세요.",
    };
    const reason = reasons[error.message];
    const detail = reason && error.details ? error.details + " · " : "";
    return data(
      {
        success: false,
        error:
          detail +
          (reason ?? "예약을 저장하지 못했습니다.") +
          " 이번 요청은 전체 취소되었습니다.",
      },
      { status: reason ? 400 : 500 },
    );
  }
  if (formData.get("inline") === "1") return data({ success: true });
  const destination = `/admin/schedules?date=${dateStr}&view=week`;
  const range = isRecurring
    ? md(dateStr) + "부터 매주 " + weekdayOf(dateStr)
    : md(dateStr) + " 한 번만";
  const message = studentIds.length + "명 추가했어요 · " + range;
  return redirect(destination, await adminNoticeHeaders(destination, message));
}
