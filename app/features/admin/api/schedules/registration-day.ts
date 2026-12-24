import type { Route } from "./+types/registration-day";

import { data } from "react-router";

import { fetchAllRows } from "~/core/lib/query-utils";
import makeServerClient from "~/core/lib/supa-client.server";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { requireAdminRole } from "../../guards.server";
import { addDays } from "../../utils/session-board";

export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const date = new URL(request.url).searchParams.get("date") ?? "";
  const start = new Date(date + "T00:00:00+09:00");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(+start) ||
    toKSTDateString(start) !== date
  )
    throw data("날짜를 확인해 주세요.", { status: 400 });

  // A manual session can run for 24 hours and end on the following day.
  const [rows, passResult] = await Promise.all([
    fetchAllRows((from, to) =>
      client
        .from("schedules")
        .select(
          "program_id,student_id,start_time,end_time,rrule,parent_schedule_id,student:profiles!schedules_student_id_profiles_profile_id_fk(name)",
        )
        .eq("organization_id", organizationId)
        .is("cancelled_at", null)
        .gt("end_time", start.toISOString())
        .lt("start_time", addDays(date, 2) + "T00:00:00+09:00")
        .order("schedule_id")
        .range(from, to),
    ),
    client.rpc("get_lesson_passes", { p_org: organizationId }),
  ]);
  if (passResult.error) throw passResult.error;
  headers.set("Cache-Control", "private, no-store");
  return data(
    {
      date,
      passes: passResult.data,
      bookings: rows.map((r) => ({
        program: r.program_id,
        id: r.student_id,
        name: r.student?.name ?? "수강생",
        start: r.start_time,
        end: r.end_time,
        recurring: !!(r.rrule || r.parent_schedule_id),
      })),
    },
    { headers },
  );
}
