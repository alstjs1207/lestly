import type { Route } from "./+types/create";

import makeServerClient from "~/core/lib/supa-client.server";

import InstructorForm from "../../components/instructor-form";
import { requireAdminRole } from "../../guards.server";
import { getInstructorAccountsWithEmail } from "../../utils/instructor-accounts.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const { organizationId } = await requireAdminRole(client);
  const pushAccounts = await getInstructorAccountsWithEmail(organizationId);
  return { pushAccounts };
}

export default function InstructorCreateScreen({
  loaderData,
}: Route.ComponentProps) {
  return (
    <InstructorForm
      backTo="/admin/instructors"
      mode="create"
      pushAccounts={loaderData.pushAccounts}
    />
  );
}
