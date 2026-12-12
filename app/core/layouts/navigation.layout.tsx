import type { Route } from "./+types/navigation.layout";

import { Outlet } from "react-router";

import Footer from "../components/footer";
import { NavigationBar } from "../components/navigation-bar";
import makeServerClient from "../lib/supa-client.server";

export async function loader({ request }: Route.LoaderArgs) {
  const [client] = makeServerClient(request);
  // Finish any token rotation before the document headers are sent.
  const {
    data: { user },
  } = await client.auth.getUser();
  return {
    navigationUser: user
      ? {
          name: user.user_metadata.name || "Anonymous",
          email: user.email,
          avatarUrl: user.user_metadata.avatar_url,
        }
      : null,
  };
}

export default function NavigationLayout({ loaderData }: Route.ComponentProps) {
  const { navigationUser } = loaderData;
  return (
    <div className="flex min-h-screen flex-col justify-between">
      <NavigationBar {...navigationUser} loading={false} />
      <div className="mx-auto my-16 w-full max-w-screen-2xl px-5 md:my-32">
        <Outlet />
      </div>
      <Footer />
    </div>
  );
}
