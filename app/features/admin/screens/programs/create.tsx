import type { Route } from "./+types/create";

import makeServerClient from "~/core/lib/supa-client.server";
import { getBookingPolicy } from "~/features/app-settings/booking-policy.server";
import { getMaxConcurrentStudents } from "~/features/app-settings/queries";
import { getInstructors } from "~/features/instructors/queries";
import { programBookingDefaults } from "~/features/programs/booking-policy";

import ProgramForm from "../../components/program-form";
import { requireAdminRole } from "../../guards.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const [instructors, policy, capacity] = await Promise.all([
    getInstructors(client, { organizationId }),
    getBookingPolicy(client, { organizationId }),
    getMaxConcurrentStudents(client, { organizationId }),
  ]);
  return { instructors, defaults: programBookingDefaults(policy, capacity) };
}

export default function ProgramCreateScreen({
  loaderData,
}: Route.ComponentProps) {
  const { instructors } = loaderData;
  return (
    <ProgramForm
      backTo="/admin/programs"
      mode="create"
      instructors={instructors}
      defaultValues={loaderData.defaults}
    />
  );
}
