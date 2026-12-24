import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import type {
  AdminLessonPassSummary,
  LessonPassTemplate,
  PassPerson,
} from "./types";

import { fetchAllRows } from "~/core/lib/query-utils";

export async function getPassAdminData(
  client: SupabaseClient<Database>,
  organizationId: string,
) {
  const [passes, templates, members, programs] = await Promise.all([
    client.rpc("get_lesson_passes", { p_org: organizationId }),
    client.rpc("get_lesson_pass_templates", { p_org: organizationId }),
    fetchAllRows((from, to) =>
      client
        .from("organization_members")
        .select("profile_id, state, role, profiles!inner(name, phone)")
        .eq("organization_id", organizationId)
        .order("profile_id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      client
        .from("programs")
        .select("program_id, title, status")
        .eq("organization_id", organizationId)
        .order("program_id")
        .range(from, to),
    ),
  ]);
  if (passes.error) throw passes.error;
  if (templates.error) throw templates.error;
  const people: PassPerson[] = members.map((m) => ({
    id: m.profile_id,
    name: m.profiles.name,
    phone: m.profiles.phone,
    state: m.state,
    role: m.role,
  }));
  return {
    passes: passes.data as unknown as AdminLessonPassSummary[],
    templates: templates.data as unknown as LessonPassTemplate[],
    people,
    programs,
  };
}
