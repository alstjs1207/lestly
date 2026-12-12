import "./concept-six.css";
import "./six-home.css";
import "./six-schedules.css";
import "./six-attendance.css";
import "./six-students.css";
import "./six-classes.css";
import "./six-settings.css";

import type { ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/admin.layout";

import { Outlet, redirect } from "react-router";

import { getAuthenticatedProfile } from "~/core/lib/authenticated-profile.server";
import adminClient from "~/core/lib/supa-admin-client.server";
import makeServerClient from "~/core/lib/supa-client.server";
import { getNotificationsEnabled } from "~/features/app-settings/queries";
import { getOrganization } from "~/features/organizations/queries";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { AdminNavigation } from "../components/admin-navigation";
import { requireAdminRole } from "../guards.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);

  // Check admin role
  const adminUser = await requireAdminRole(client);

  // Get profile, organization, and notifications setting in parallel
  const now = new Date();
  const [profile, organization, notificationsEnabled, pending, classes, staff] =
    await Promise.all([
      getAuthenticatedProfile(client, adminUser.user.id),
      getOrganization(client, { organizationId: adminUser.organizationId }),
      getNotificationsEnabled(adminClient, {
        organizationId: adminUser.organizationId,
      }),
      client
        .from("schedules")
        .select("schedule_id", { count: "exact", head: true })
        .eq("organization_id", adminUser.organizationId)
        .eq("attendance_status", "PENDING")
        .gte("start_time", toKSTDateString(now) + "T00:00:00+09:00")
        .lte("start_time", now.toISOString()),
      // ··· menu counts (canvas m-more-pop: "활성 N", "N명").
      client
        .from("programs")
        .select("program_id", { count: "exact", head: true })
        .eq("organization_id", adminUser.organizationId)
        .eq("status", "ACTIVE"),
      client
        .from("instructors")
        .select("instructor_id", { count: "exact", head: true })
        .eq("organization_id", adminUser.organizationId),
    ]);

  return {
    user: {
      name: profile?.name ?? adminUser.user.user_metadata?.name ?? "",
      email: adminUser.user.email,
      avatarUrl:
        profile?.avatar_url ?? adminUser.user.user_metadata?.avatar_url ?? "",
    },
    pushIdentity: `${adminUser.organizationId}:${adminUser.profileId}`,
    organizationId: adminUser.organizationId,
    organizationName: organization?.name ?? "조직",
    notificationsEnabled,
    pending: pending.count ?? 0,
    menuCounts: {
      programs: classes.error ? null : classes.count,
      instructors: staff.error ? null : staff.count,
    },
  };
}

export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const isAdminNavigation =
    currentUrl.pathname.startsWith("/admin") &&
    nextUrl.pathname.startsWith("/admin");

  if (
    isAdminNavigation &&
    currentUrl.href !== nextUrl.href &&
    (!formMethod || formMethod === "GET")
  ) {
    return false;
  }

  return defaultShouldRevalidate;
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  return (
    <div className="concept-admin">
      <AdminNavigation
        organizationId={loaderData.organizationId}
        org={loaderData.organizationName}
        name={loaderData.user.name}
        notifications={loaderData.notificationsEnabled}
        pending={loaderData.pending}
        counts={loaderData.menuCounts}
      />
      <main className="six-main">
        <Outlet context={{ organization: loaderData.organizationName }} />
      </main>
    </div>
  );
}
