/**
 * Social Authentication Complete Screen
 *
 * This component handles the callback from third-party OAuth providers after authentication.
 * It processes the authentication code returned by the provider and exchanges it for a session.
 *
 * The social authentication flow consists of two steps:
 * 1. Start screen: Initiates the OAuth flow and redirects to the provider
 * 2. This screen: Handles the callback from the provider and completes the authentication
 *
 * This implementation uses Supabase's OAuth authentication system to exchange the OAuth code
 * for a valid session, creating or updating the user in the Supabase database.
 */
import type { Route } from "./+types/complete";

import { data, redirect } from "react-router";
import { z } from "zod";

import makeServerClient, { getAuthUser } from "~/core/lib/supa-client.server";
import { isAdmin } from "~/features/admin/guards.server";
import { hashStudentInviteToken } from "~/features/admin/lib/student-invite.server";

import { AuthFailure } from "../../components/auth-flow";

/**
 * Meta function for the social authentication complete page
 *
 * Sets the page title using the application name from environment variables
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `Confirm | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Schema for validating successful OAuth callback parameters
 *
 * When the OAuth flow is successful, the provider redirects back with a code
 * that can be exchanged for a session
 */
const searchParamsSchema = z.object({
  code: z.string(),
});

/**
 * Schema for validating error parameters from OAuth providers
 *
 * When the OAuth flow fails (e.g., user denies permission), the provider
 * redirects back with error information in standard OAuth error format
 */
const errorSchema = z.object({
  error: z.string(),
  error_code: z.string(),
  error_description: z.string(),
});

/**
 * Loader function for the social authentication complete page
 *
 * This function handles the OAuth callback and completes the authentication process:
 * 1. Extracts and validates the code or error from URL query parameters
 * 2. For successful flows, exchanges the code for a session with Supabase
 * 3. For error flows, extracts and displays the error message
 * 4. Redirects authenticated users to the home page with session cookies
 *
 * @param request - The incoming request with OAuth callback parameters
 * @returns Redirect to home page with auth cookies or error response
 */
export async function loader({ request }: Route.LoaderArgs) {
  // Extract query parameters from the URL
  const { searchParams } = new URL(request.url);

  // Try to validate the parameters as a successful OAuth callback
  const { success, data: validData } = searchParamsSchema.safeParse(
    Object.fromEntries(searchParams),
  );

  // If not a successful callback, check if it's an error callback
  if (!success) {
    const { data: errorData, success: errorSuccess } = errorSchema.safeParse(
      Object.fromEntries(searchParams),
    );

    // If neither a successful nor error callback, return generic error
    if (!errorSuccess) {
      return data({ error: "Invalid code" }, { status: 400 });
    }

    // Return the error description from the provider
    return data({ error: errorData.error_description }, { status: 400 });
  }

  // Create Supabase client and get response headers for auth cookies
  const [client, headers] = makeServerClient(request);

  // Exchange the OAuth code for a session
  const { error } = await client.auth.exchangeCodeForSession(validData.code);

  // Return error if session exchange fails
  if (error) {
    return data({ error: error.message }, { status: 400, headers });
  }

  const invite = searchParams.get("invite");
  if (invite) {
    const { error: claimError } = await client.rpc(
      "claim_student_invite_with_contact_email",
      {
        p_token_hash: hashStudentInviteToken(invite),
      },
    );

    if (claimError) {
      console.error("Student invite claim failed", claimError);
      return data(
        { error: "초대 링크가 만료되었거나 이미 연결된 계정입니다." },
        { status: 400, headers },
      );
    }

    if (!(await getAuthUser(client)))
      return data(
        { error: "이 계정은 이용할 수 없습니다." },
        { status: 403, headers },
      );
    return redirect("/dashboard", { headers });
  }

  if (!(await getAuthUser(client))) {
    return data(
      { error: "탈퇴 처리된 계정입니다. 수업 운영자에게 문의해 주세요." },
      { status: 403, headers },
    );
  }

  // Redirect based on user role
  const adminUser = await isAdmin(client);
  const redirectTo = adminUser ? "/admin" : "/dashboard";
  return redirect(redirectTo, { headers });
}

/**
 * Social Authentication Complete Component
 *
 * This component is only rendered if there's an error during the OAuth callback processing.
 * Under normal circumstances, the loader function will redirect the user directly to
 * the home page after successful authentication before this component is rendered.
 *
 * If there's an error (e.g., invalid code, authentication denied by user, network issues),
 * this component displays the error message to inform the user about the failure.
 *
 * @param loaderData - Data from the loader containing any error messages
 */
export default function Confirm({ loaderData, params }: Route.ComponentProps) {
  const provider =
    params.provider === "kakao"
      ? "카카오"
      : params.provider === "github"
        ? "GitHub"
        : "소셜";
  const message = loaderData.error;
  const blocked =
    message === "이 계정은 이용할 수 없습니다." ||
    message === "탈퇴 처리된 계정입니다. 수업 운영자에게 문의해 주세요.";
  const invite =
    message === "초대 링크가 만료되었거나 이미 연결된 계정입니다." ||
    message === "이 계정은 이용할 수 없습니다.";
  return (
    <AuthFailure
      invite={invite}
      blocked={blocked}
      retryKakao={!blocked && !invite && params.provider === "kakao"}
      retry={!invite}
      title={
        blocked
          ? "로그인할 수 없어요"
          : invite
            ? "연결하지 못했어요"
            : `${provider} 로그인을 마치지 못했어요`
      }
      message={
        blocked || invite ? message : `${provider} 로그인 중에 문제가 생겼어요.`
      }
      hint={
        blocked
          ? "수강이 끝났거나 탈퇴 처리된 계정일 수 있어요. 수업 운영자에게 문의해 주세요."
          : invite
            ? "관리자에게 새 링크를 요청해 주세요. 이미 연결했다면 아래 로그인으로 들어오면 돼요."
            : "동의를 취소했거나 연결이 끊겼을 수 있어요. 다시 시도해 주세요."
      }
    />
  );
}
