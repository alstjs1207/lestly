import "./concept-six.css";
import "./six-account.css";
import "./six-attendance.css";
import "./six-calendar-canvas.css";
import "./six-classes.css";
import "./six-home.css";
import "./six-schedules.css";
import "./six-settings.css";
import "./six-students.css";

import type { ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/admin.layout";

import { Outlet, data, useLocation, useNavigation } from "react-router";

import { useIsMobile } from "~/core/hooks/use-mobile";
import { getAuthenticatedProfile } from "~/core/lib/authenticated-profile.server";
import adminClient from "~/core/lib/supa-admin-client.server";
import makeServerClient from "~/core/lib/supa-client.server";
import { getNotificationsEnabled } from "~/features/app-settings/queries";
import { useRememberOrganization } from "~/features/auth/lib/remember-organization";
import { getOrganization } from "~/features/organizations/queries";
import { toKSTDateString } from "~/features/schedules/utils/kst";

import { AdminNavigation } from "../components/admin-navigation";
import {
  MobileScreenLoading,
  loadingScreen,
} from "../components/mobile-screen-loading";
import { AdminNoticeProvider } from "../components/schedule-toast";
import { requireAdminRole } from "../guards.server";
import { readAdminNotice } from "../lib/admin-notice.server";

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

  const { notice, headers } = await readAdminNotice(request);
  return data(
    {
      notice,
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
    },
    { headers },
  );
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
  const { pathname } = useLocation();
  useRememberOrganization(loaderData.organizationName);
  const navigation = useNavigation();
  const mobile = useIsMobile();
  const target = navigation.location?.pathname;
  const screen =
    mobile && navigation.state === "loading" && target && target !== pathname
      ? loadingScreen(target)
      : null;
  const showMenu =
    screen ||
    /^\/admin\/(students|programs|instructors|settings)(\/|$)/.test(pathname) ||
    /^\/admin\/lesson-passes(?:\/templates)?\/?$/.test(pathname);
  return (
    <div className="concept-admin" data-keep-menu={showMenu ? "" : undefined}>
      <AdminNoticeProvider notice={loaderData.notice}>
        <AdminNavigation
          organizationId={loaderData.organizationId}
          org={loaderData.organizationName}
          name={loaderData.user.name}
          email={loaderData.user.email}
          notifications={loaderData.notificationsEnabled}
          pending={loaderData.pending}
          counts={loaderData.menuCounts}
        />
        {screen && (
          <main className="six-main">
            <MobileScreenLoading screen={screen} />
          </main>
        )}
        <main className="six-main" hidden={!!screen}>
          <Outlet context={{ organization: loaderData.organizationName }} />
        </main>
      </AdminNoticeProvider>
    </div>
  );
}
