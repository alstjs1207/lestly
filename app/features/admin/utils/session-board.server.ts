import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import { fetchAllRows } from "~/core/lib/query-utils";
import { getDisabledBookingDays } from "~/features/app-settings/queries";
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
  const [[programs, daysOff], bookings] = await Promise.all([
    catalog,
    fetchAllRows((a, b) =>
      client
        .from("schedules")
        .select(
          "schedule_id,program_id,student_id,start_time,end_time,cancelled_at,attendance_status,attendance_version,rrule,parent_schedule_id,student:profiles!schedules_student_id_profiles_profile_id_fk(name)",
        )
        .eq("organization_id", org)
        .gt("end_time", first + "T00:00:00+09:00")
        .lt("start_time", addDays(last, 2) + "T00:00:00+09:00")
        .order("start_time")
        .order("schedule_id")
        .range(a, b),
    ),
  ]);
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
    });
  }
  const occupancy = new Map(
    [...intervals].map(([program, rows]) => [program, buildPeakOccupancy(rows)]),
  );
  for (const session of sessions.values()) {
    const used = occupancy.get(session.program)?.(
      Date.parse(session.start),
      Date.parse(session.end),
    ) ?? 0;
    session.remaining = Math.max(0, session.capacity - used);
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
  const [members, eligibility] = await Promise.all([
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
  ]);
  if (eligibility.error) throw eligibility.error;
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
        booked.has(profile_id) ||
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
      reason: eligible.has(m.profile_id)
        ? ""
        : !active
          ? "보관 클래스"
          : session.start <= now
            ? "접수 종료"
            : !session.remaining
              ? "정원 마감"
              : "시간 겹침",
    }))
    .sort(
      (a, b) => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id),
    );
}
