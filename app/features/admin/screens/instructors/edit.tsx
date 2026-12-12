import type { Route } from "./+types/edit";

import makeServerClient from "~/core/lib/supa-client.server";
import { getInstructor } from "~/features/instructors/queries";

import InstructorForm from "../../components/instructor-form";
import { requireAdminRole } from "../../guards.server";
import { getInstructorAccountsWithEmail } from "../../utils/instructor-accounts.server";

export async function loader({ request, params }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const pushAccounts = await getInstructorAccountsWithEmail(organizationId);

  const instructorId = parseInt(params.instructorId);
  const instructor = await getInstructor(client, { instructorId });

  if (!instructor) {
    throw new Response("Not Found", { status: 404 });
  }

  return { instructor, pushAccounts };
}

export default function InstructorEditScreen({
  loaderData,
}: Route.ComponentProps) {
  const { instructor } = loaderData;

  return (
    <InstructorForm
      backTo={"/admin/instructors/" + instructor.instructor_id}
      mode="edit"
      pushAccounts={loaderData.pushAccounts}
      defaultValues={{
        instructor_id: instructor.instructor_id,
        name: instructor.name,
        push_profile_id: instructor.push_profile_id ?? undefined,
        info: instructor.info || undefined,
        photo_url: instructor.photo_url || undefined,
        career: (instructor.career as string[]) || undefined,
        sns:
          (instructor.sns as { instagram?: string; youtube?: string }) ||
          undefined,
      }}
    />
  );
}
