import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import { fetchAllRows } from "~/core/lib/query-utils";
import { getDisabledBookingDays } from "~/features/app-settings/queries";
import { eligiblePasses } from "~/features/lesson-passes/presentation";
import type { LessonPassSummary } from "~/features/lesson-passes/types";
import { toKSTDateString } from "~/features/schedules/utils/kst";
import { buildPeakOccupancy } from "~/features/schedules/utils/schedule-validation";

import { type AdminSession, addDays } from "./session-board";

export function readBoardCatalog(
  client: SupabaseClient<Database>,
  org: string,
) {
  return Promise.all([
    fetchAllRows((a, b) =>
      client
        .from("programs")
        .select(
          "program_id,title,status,weekly_starts,duration_minutes,max_capacity,instructor:instructors!programs_instructor_id_instructors_instructor_id_fk(name)",
        )
        .eq("organization_id", org)
        .order("program_id")
        .range(a, b),
    ),
    getDisabledBookingDays(client, { organizationId: org }),
  ]);
}

export async function readSessionBoard(
  client: SupabaseClient<Database>,
  org: string,
  first: string,
  last: string,
  today: string,
  catalog = readBoardCatalog(client, org),
) {
  const [[programs, daysOff], bookings, closures] = await Promise.all([
    catalog,
    fetchAllRows((a, b) =>
      client
        .from("schedules")
        .select(
          "schedule_id,program_id,student_id,start_time,end_time,lesson_pass_id,cancelled_at,attendance_status,attendance_version,rrule,parent_schedule_id,student:profiles!schedules_student_id_profiles_profile_id_fk(name)",
        )
        .eq("organization_id", org)
        .gt("end_time", first + "T00:00:00+09:00")
        .lt("start_time", addDays(last, 2) + "T00:00:00+09:00")
        .order("start_time")
        .order("schedule_id")
        .range(a, b),
    ),
    client.rpc("get_session_closures", {
      p_org: org,
      p_from: first,
      p_to: last,
    }),
  ]);
  if (closures.error) throw closures.error;
  const sessions = new Map<string, AdminSession>();
  const byId = new Map(programs.map((p) => [p.program_id, p]));
  const intervals = new Map<number, { startTime: Date; endTime: Date }[]>();
  function session(
    p: (typeof programs)[number],
    start: string,
    end: string,
    regular: boolean,
  ) {
    const key = [p.program_id, start, end].join("|");
    let s = sessions.get(key);
    if (!s) {
      s = {
        program: p.program_id,
        title: p.title,
        teacher: p.instructor?.name ?? "강사 미지정",
        start,
        end,
        date: toKSTDateString(new Date(start)),
        regular,
        capacity: p.max_capacity,
        remaining: p.max_capacity,
        booked: 0,
        members: [],
      };
      sessions.set(key, s);
    }
    return s;
  }
  // A regular slot can run up to 24 hours and still be live the next morning.
  const yesterday = addDays(today, -1);
  const now = Date.now();
  for (let day = first; day <= last; day = addDays(day, 1)) {
    if (day < yesterday) continue;
    const dow = new Date(day + "T12:00:00Z").getUTCDay();
    for (const p of programs) {
      if (p.status !== "ACTIVE") continue;
      for (const entry of p.weekly_starts ?? []) {
        if (Number(entry[0]) !== dow) continue;
        const start = new Date(day + "T" + entry.slice(2) + ":00+09:00");
        const end = new Date(+start + p.duration_minutes * 60000);
        if (day < today && +end <= now) continue;
        session(p, start.toISOString(), end.toISOString(), true);
      }
    }
  }
  for (const b of bookings) {
    const p = byId.get(b.program_id);
    if (!p) continue;
    const start = new Date(b.start_time),
      end = new Date(b.end_time),
      day = toKSTDateString(start);
    if (!b.cancelled_at) {
      let rows = intervals.get(b.program_id);
      if (!rows) {
        rows = [];
        intervals.set(b.program_id, rows);
      }
      rows.push({ startTime: start, endTime: end });
    }
    if (day < first || day > last) continue;
    const s = session(p, start.toISOString(), end.toISOString(), false);
    if (!b.cancelled_at) s.booked++;
    s.members.push({
      id: b.schedule_id,
      studentId: b.student_id,
      name: b.student?.name ?? "수강생",
      status: b.attendance_status,
      version: b.attendance_version,
      cancelled: Boolean(b.cancelled_at),
      recurring: !!(b.rrule || b.parent_schedule_id),
      lessonPassId: b.lesson_pass_id,
    });
  }
  for (const row of (closures.data ?? []) as unknown as (Pick<
    AdminSession,
    "program" | "start" | "end"
  > &
    NonNullable<AdminSession["closure"]>)[]) {
    const p = byId.get(row.program);
    if (!p) continue;
    session(
      p,
      new Date(row.start).toISOString(),
      new Date(row.end).toISOString(),
      false,
    ).closure = {
      action: row.action,
      destination: row.destination
        ? new Date(row.destination).toISOString()
        : null,
    };
  }
  const occupancy = new Map(
    [...intervals].map(([program, rows]) => [
      program,
      buildPeakOccupancy(rows),
    ]),
  );
  for (const session of sessions.values()) {
    const used =
      occupancy.get(session.program)?.(
        Date.parse(session.start),
        Date.parse(session.end),
      ) ?? 0;
    session.remaining = session.closure
      ? 0
      : Math.max(0, session.capacity - used);
  }
  return {
    sessions: [...sessions.values()].sort(
      (a, b) =>
        a.start.localeCompare(b.start) ||
        a.program - b.program ||
        a.end.localeCompare(b.end),
    ),
    daysOff,
    programs: programs.map((p) => ({
      id: p.program_id,
      title: p.title,
      active: p.status === "ACTIVE",
      capacity: p.max_capacity,
      teacher: p.instructor?.name ?? "강사 미지정",
      weeklyStarts: p.weekly_starts,
      durationMinutes: p.duration_minutes,
    })),
  };
}

/** The reservation RPC decides eligibility even when a conflict is in another organization. */
export async function readSessionStudents(
  client: SupabaseClient<Database>,
  org: string,
  session: AdminSession,
  now: string,
  active: boolean,
) {
  const [members, eligibility, program, passResult] = await Promise.all([
    fetchAllRows((a, b) =>
      client
        .from("organization_members")
        .select(
          "profile_id,student_phone,profiles!inner(name,phone,class_start_date,class_end_date),category:organization_student_types!organization_members_student_type_fk(label)",
        )
        .eq("organization_id", org)
        .eq("role", "STUDENT")
        .eq("state", "NORMAL")
        .order("profile_id")
        .range(a, b),
    ),
    client.rpc("admin_class_sessions", {
      p_org: org,
      p_date: session.date,
      p_program: session.program,
      p_start: session.start,
      p_end: session.end,
    }),
    client
      .from("programs")
      .select("booking_entitlement_mode")
      .eq("organization_id", org)
      .eq("program_id", session.program)
      .single(),
    client.rpc("get_lesson_passes", { p_org: org }),
  ]);
  if (eligibility.error) throw eligibility.error;
  if (program.error) throw program.error;
  if (passResult.error) throw passResult.error;
  const passMode = program.data.booking_entitlement_mode === "lesson_pass";
  const passes = passResult.data as unknown as LessonPassSummary[];
  const available = (id: string) =>
    eligiblePasses(
      passes.filter((p) => p.student_id === id),
      session.program,
      session.date,
    );
  const passReason = (id: string) => {
    const owned = passes.filter(
      (p) =>
        p.student_id === id &&
        p.program_ids.includes(session.program) &&
        !p.cancelled_at,
    );
    if (!owned.length) return "수강권 없음";
    if (
      !owned.some(
        (p) => p.starts_on <= session.date && p.expires_on >= session.date,
      )
    )
      return "수강권 기간 밖";
    return available(id).length ? "시간 겹침" : "수강권 횟수 부족";
  };
  const eligible = new Set(
    ((eligibility.data?.[0]?.candidates ?? []) as { id: string }[]).map(
      (s) => s.id,
    ),
  );
  const booked = new Set(
    session.members.filter((m) => !m.cancelled).map((m) => m.studentId),
  );
  return members
    .filter(
      ({ profile_id, profiles: p }) =>
        passMode ||
        booked.has(profile_id) ||
        eligible.has(profile_id) ||
        (p.class_start_date &&
          p.class_end_date &&
          p.class_start_date <= session.date &&
          p.class_end_date >= session.date),
    )
    .map((m) => ({
      id: m.profile_id,
      name: m.profiles.name,
      phone: m.student_phone ?? m.profiles.phone ?? "",
      type: m.category?.label ?? "수강생",
      passRemaining: passMode
        ? available(m.profile_id).reduce((sum, p) => sum + p.remaining, 0)
        : undefined,
      lessonPassId: passMode ? available(m.profile_id)[0]?.pass_id : undefined,
      passes: passMode
        ? available(m.profile_id).map((p) => ({
            id: p.pass_id,
            name: p.name,
            remaining: p.remaining,
            expires_on: p.expires_on,
          }))
        : [],
      reason: eligible.has(m.profile_id)
        ? ""
        : !active
          ? "보관 클래스"
          : session.start <= now
            ? "접수 종료"
            : !session.remaining
              ? "정원 마감"
              : passMode
                ? passReason(m.profile_id)
                : "시간 겹침",
    }))
    .sort(
      (a, b) => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id),
    );
}
