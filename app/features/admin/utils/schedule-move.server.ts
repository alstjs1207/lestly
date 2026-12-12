import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import { fetchAllRows } from "~/core/lib/query-utils";

import type { AdminSession } from "./session-board";

/** Class cards in the move editor: capacity and teacher per program. */
export type ProgramMeta = {
  id: number;
  capacity: number;
  teacher: string;
};

export async function readProgramMeta(
  client: SupabaseClient<Database>,
  org: string,
): Promise<ProgramMeta[]> {
  const { data, error } = await client
    .from("programs")
    .select(
      "program_id,max_capacity,instructor:instructors!programs_instructor_id_instructors_instructor_id_fk(name)",
    )
    .eq("organization_id", org)
    .order("program_id");
  if (error) return [];
  return (data ?? []).map((p) => ({
    id: p.program_id,
    capacity: p.max_capacity,
    teacher: p.instructor?.name ?? "강사 미지정",
  }));
}

/**
 * How many bookings "이후 회차까지" would touch for each recurring member of
 * the session: live bookings of the same series and student from this
 * session's start onwards (the same rows the update/delete actions use).
 * Counts are display-only, so a failed read returns no counts.
 */
export async function readSeriesCounts(
  client: SupabaseClient<Database>,
  org: string,
  session: AdminSession,
): Promise<Record<number, number>> {
  const members = session.members.filter((m) => !m.cancelled && m.recurring);
  if (!members.length) return {};
  try {
    const { data: heads, error } = await client
      .from("schedules")
      .select("schedule_id,parent_schedule_id,student_id")
      .eq("organization_id", org)
      .in(
        "schedule_id",
        members.map((m) => m.id),
      );
    if (error || !heads?.length) return {};
    const roots = [
      ...new Set(heads.map((h) => h.parent_schedule_id ?? h.schedule_id)),
    ];
    const list = roots.join(",");
    const rows = await fetchAllRows((a, b) =>
      client
        .from("schedules")
        .select("schedule_id,parent_schedule_id,student_id")
        .eq("organization_id", org)
        .is("cancelled_at", null)
        .gte("start_time", session.start)
        .or(`schedule_id.in.(${list}),parent_schedule_id.in.(${list})`)
        .order("schedule_id")
        .range(a, b),
    );
    const counts: Record<number, number> = {};
    for (const h of heads) {
      const root = h.parent_schedule_id ?? h.schedule_id;
      counts[h.schedule_id] = rows.filter(
        (r) =>
          r.student_id === h.student_id &&
          (r.schedule_id === root || r.parent_schedule_id === root),
      ).length;
    }
    return counts;
  } catch {
    return {};
  }
}
