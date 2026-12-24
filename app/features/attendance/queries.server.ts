import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import type { LessonPassEvent } from "../lesson-passes/types.ts";

import { fetchAllRows } from "../../core/lib/query-utils.ts";
import {
  DISABLED_BOOKING_DAYS_KEY,
  parseDisabledBookingDays,
} from "../app-settings/booking-days.ts";
import { toKSTDateString } from "../schedules/utils/kst.ts";
import { type AttendanceChange, attendanceDate } from "./lib/attendance.ts";
import { attendanceStripDays } from "./lib/format.ts";

export async function getAttendanceSchedules(
  client: SupabaseClient<Database>,
  {
    organizationId,
    date,
    pendingOnly,
    page,
    session,
    now = new Date(),
  }: {
    organizationId: string;
    date: string;
    pendingOnly: boolean;
    page: number;
    session?: { program: number; start: string; end: string };
    now?: Date;
  },
) {
  const start = new Date(`${attendanceDate(date)}T00:00:00+09:00`);
  const end = new Date(start.getTime() + 86400000);
  let query = client
    .from("schedules")
    .select(
      `schedule_id, student_id, program_id, start_time, end_time,
    attendance_status, attendance_version, attendance_updated_at, cancelled_at, lesson_pass_id,
    student:profiles!schedules_student_id_profiles_profile_id_fk${pendingOnly ? "!inner" : ""}(name${pendingOnly ? ",membership:organization_members!inner(organization_id)" : ""}),
    program:programs!schedules_program_id_programs_program_id_fk(title,instructor:instructors!programs_instructor_id_instructors_instructor_id_fk(name))`,
      { count: "exact" },
    )
    .eq("organization_id", organizationId)
    .order("start_time")
    .order("schedule_id");
  // Filter membership in SQL before counting/pagination. A shared profile may
  // be enrolled elsewhere but graduated/withdrawn in this organization.
  if (pendingOnly)
    query = query
      .eq("student.membership.organization_id", organizationId)
      .eq("student.membership.role", "STUDENT")
      .eq("student.membership.state", "NORMAL")
      .eq("attendance_status", "PENDING")
      .lte("start_time", now.toISOString());
  else
    query = query
      .gte("start_time", start.toISOString())
      .lt("start_time", end.toISOString());
  if (session)
    query = query
      .eq("program_id", session.program)
      .eq("start_time", session.start)
      .eq("end_time", session.end);
  const { data, error, count } = await query.range(
    (page - 1) * 50,
    page * 50 - 1,
  );
  if (error) throw error;
  const passIds = [
    ...new Set(
      (data ?? [])
        .map((s) => s.lesson_pass_id)
        .filter((id): id is string => !!id),
    ),
  ];
  const histories = await Promise.all(
    passIds.map(async (id) => {
      const result = await client.rpc("get_lesson_pass_history", {
        p_org: organizationId,
        p_id: id,
      });
      if (result.error) throw result.error;
      return result.data as unknown as LessonPassEvent[];
    }),
  );
  return {
    schedules: (data ?? []).map((s) => ({
      ...s,
      pass_refunded:
        histories
          .flat()
          .find(
            (e) =>
              e.schedule?.schedule_id === s.schedule_id && !e.allocation_closed,
          )?.allocation_refunded ?? false,
    })),
    totalCount: count ?? 0,
  };
}

/**
 * Cheap decorations for the screen: the "지난 미확인" count (same filter as the
 * pending view), the days in the date strip that still have started PENDING
 * bookings, and the organization's closed weekdays (휴무).
 */
export async function getAttendanceMarks(
  client: SupabaseClient<Database>,
  {
    organizationId,
    date,
    now = new Date(),
  }: { organizationId: string; date: string; now?: Date },
) {
  const stripDays = attendanceStripDays(attendanceDate(date));
  const from = new Date(`${stripDays[0]}T00:00:00+09:00`);
  const to = new Date(
    Math.min(from.getTime() + stripDays.length * 86400000 - 1, now.getTime()),
  );
  const [count, pendingRows, days] = await Promise.all([
    client
      .from("schedules")
      .select(
        "schedule_id,student:profiles!schedules_student_id_profiles_profile_id_fk!inner(membership:organization_members!inner(organization_id))",
        { count: "exact", head: true },
      )
      .eq("organization_id", organizationId)
      .eq("student.membership.organization_id", organizationId)
      .eq("student.membership.role", "STUDENT")
      .eq("student.membership.state", "NORMAL")
      .eq("attendance_status", "PENDING")
      .lte("start_time", now.toISOString()),
    from <= to
      ? fetchAllRows<{ start_time: string }>((first, last) =>
          client
            .from("schedules")
            .select("start_time")
            .eq("organization_id", organizationId)
            .eq("attendance_status", "PENDING")
            .gte("start_time", from.toISOString())
            .lte("start_time", to.toISOString())
            .order("start_time")
            .order("schedule_id")
            .range(first, last),
        )
      : [],
    client
      .from("settings")
      .select("setting_value")
      .eq("organization_id", organizationId)
      .eq("setting_key", DISABLED_BOOKING_DAYS_KEY)
      .maybeSingle(),
  ]);
  if (count.error) throw count.error;
  if (days.error) throw days.error;
  const setting = days.data?.setting_value as { value?: unknown } | null;
  return {
    pendingCount: count.count ?? 0,
    pendingDays: [
      ...new Set(
        pendingRows.map((row) => toKSTDateString(new Date(row.start_time))),
      ),
    ],
    daysOff: setting ? parseDisabledBookingDays(setting.value) : [],
  };
}

export async function saveAttendance(
  client: SupabaseClient<Database>,
  organizationId: string,
  changes: AttendanceChange[],
  confirmRecharge = false,
) {
  const result = confirmRecharge
    ? await client.rpc("save_attendance_with_passes", {
        p_org: organizationId,
        p_changes: changes.map((change) => ({ ...change })),
        p_confirm_recharge: true,
      })
    : await client.rpc("save_attendance", {
        p_organization_id: organizationId,
        p_changes: changes.map((change) => ({ ...change })),
      });
  const { data, error } = result;
  if (error) throw error;
  return data;
}

export async function getAttendanceHistory(
  client: SupabaseClient<Database>,
  organizationId: string,
  scheduleId: number,
) {
  return fetchAllRows((from, to) =>
    client
      .from("attendance_events")
      .select("event_id,version,previous_status,status,actor_name,recorded_at")
      .eq("organization_id", organizationId)
      .eq("schedule_id", scheduleId)
      .order("version", { ascending: false })
      .range(from, to),
  );
}
