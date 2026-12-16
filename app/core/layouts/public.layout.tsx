import type { Route } from "./+types/public.layout";

import { Outlet, type ShouldRevalidateFunction, redirect } from "react-router";

import { isAdmin } from "~/features/admin/guards.server";

import makeServerClient from "../lib/supa-client.server";

// Let the code form display the server-confirmed success state before it navigates.
// The next navigation still runs this loader and all destination access guards.
export const shouldRevalidate: ShouldRevalidateFunction = ({
  actionResult,
  formAction,
  defaultShouldRevalidate,
}) => {
  if (
    actionResult?.verified === true &&
    formAction &&
    ["/login", "/admin/signup/verify"].includes(
      new URL(formAction, "https://lestly.test").pathname,
    )
  )
    return false;
  return defaultShouldRevalidate;
};

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  const {
    data: { user },
  } = await client.auth.getUser();

  if (user) {
    // Check if signup is complete for admin users
    const { data: profile } = await client
      .from("profiles")
      .select("is_signup_complete")
      .eq("auth_user_id", user.id)
      .single();

    if (profile && !profile.is_signup_complete) {
      // Signup not complete, redirect to profile setup
      throw redirect("/admin/signup/profile");
    }

    // Redirect based on user role
    const adminUser = await isAdmin(client);
    const redirectTo = adminUser ? "/admin" : "/dashboard";
    throw redirect(redirectTo);
  }

  // Return an empty object to avoid the "Cannot read properties of undefined" error
  return {};
}

export default function PublicLayout() {
  return <Outlet />;
}
