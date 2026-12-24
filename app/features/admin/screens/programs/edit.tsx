import type { Route } from "./+types/edit";

import makeServerClient from "~/core/lib/supa-client.server";
import { getInstructors } from "~/features/instructors/queries";
import { getProgram } from "~/features/programs/queries";

import ProgramForm from "../../components/program-form";
import { requireAdminRole } from "../../guards.server";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);

  const programId = parseInt(params.programId);
  const [program, instructors] = await Promise.all([
    getProgram(client, { programId }),
    getInstructors(client, { organizationId }),
  ]);

  if (!program) {
    throw new Response("Not Found", { status: 404 });
  }

  return { program, instructors };
}

export default function ProgramEditScreen({
  loaderData,
}: Route.ComponentProps) {
  const { program, instructors } = loaderData;

  return (
    <ProgramForm
      backTo={`/admin/programs/${program.program_id}`}
      mode="edit"
      instructors={instructors}
      defaultValues={{
        program_id: program.program_id,
        booking_entitlement_mode: program.booking_entitlement_mode,
        instructor_id: program.instructor_id || undefined,
        title: program.title,
        subtitle: program.subtitle || undefined,
        description: program.description || undefined,
        status: program.status,
        level: program.level || undefined,
        price: program.price ?? undefined,
        slug: program.slug || undefined,
        cover_image_url: program.cover_image_url || undefined,
        location_type: program.location_type || undefined,
        location_address: program.location_address || undefined,
        duration_minutes: program.duration_minutes,
        booking_duration_minutes: program.booking_duration_minutes,
        weekly_starts: program.weekly_starts,
        total_sessions: program.total_sessions,
        curriculum: (program.curriculum as any[]) || undefined,
        max_capacity: program.max_capacity || undefined,
        is_public: program.is_public || undefined,
      }}
    />
  );
}
