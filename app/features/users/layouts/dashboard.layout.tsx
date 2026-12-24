import type { Route } from "./+types/dashboard.layout";

import makeServerClient, {
  getSessionUser,
} from "~/core/lib/supa-client.server";
import { useRememberOrganization } from "~/features/auth/lib/remember-organization";
import { getUserOrganizations } from "~/features/organizations/queries";
import { getActivePrograms } from "~/features/programs/queries";
import { getUserProfile } from "~/features/users/queries";

import { StudentDashboardShell } from "../components/student-dashboard-shell";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const user = await getSessionUser(client);

  // 사용자의 조직 정보 조회
  let organizationName = null;
  let profileName = "";
  let hasLessonPasses = false;
  if (user) {
    const profile = await getUserProfile(client, { userId: user.id });
    profileName = profile?.name ?? "";
    const orgs = await getUserOrganizations(client, {
      profileId: profile?.profile_id || user.id,
    });
    const passStates = await Promise.all(
      orgs
        .filter(
          (m) =>
            m.role === "STUDENT" && ["NORMAL", "GRADUATE"].includes(m.state),
        )
        .map(async (m) => {
          const [passes, programs] = await Promise.all([
            client.rpc("get_lesson_passes", { p_org: m.organization_id }),
            getActivePrograms(client, { organizationId: m.organization_id }),
          ]);
          if (passes.error) throw passes.error;
          return (
            (Array.isArray(passes.data) && passes.data.length > 0) ||
            programs.some((p) => p.booking_entitlement_mode === "lesson_pass")
          );
        }),
    );
    hasLessonPasses = passStates.some(Boolean);
    if (orgs.length > 0 && orgs[0].organizations) {
      organizationName = orgs[0].organizations.name;
    }
  }

  return {
    user,
    organizationName,
    profileName,
    hasLessonPasses,
  };
}

export default function DashboardLayout({ loaderData }: Route.ComponentProps) {
  const { user, organizationName, profileName } = loaderData;
  useRememberOrganization(organizationName);
  return (
    <StudentDashboardShell
      organizationName={organizationName}
      hasLessonPasses={loaderData.hasLessonPasses}
      user={{
        name: profileName || user?.user_metadata.name || "수강생",
        avatarUrl: user?.user_metadata.avatar_url || "",
        email: user?.email,
      }}
    />
  );
}
