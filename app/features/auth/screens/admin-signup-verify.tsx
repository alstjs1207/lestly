import type { Route } from "./+types/admin-signup-verify";

import { Link, data, redirect } from "react-router";
import { z } from "zod";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import {
  AuthError,
  AuthShell,
  CodeVerification,
} from "../components/auth-flow";
import { verificationError, verificationSchema } from "../lib/auth-flow";

/**
 * Admin Registration Screen - Step 2: OTP Verification
 *
 * This component handles the second step of admin registration:
 * - OTP code input (6 digits)
 * - Verification via Supabase verifyOtp
 * - Session is automatically created upon successful verification
 * - Redirects to profile setup page after verification
 */

/**
 * Meta function for the OTP verification page
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `이메일 인증 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Loader to get email and incomplete flag from query params
 */
export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const email = url.searchParams.get("email");
  const incomplete = url.searchParams.get("incomplete") === "true";

  if (!email || !z.string().email().safeParse(email).success) {
    return redirect("/admin/signup");
  }

  return { email, incomplete };
}

/**
 * Form validation schema for OTP verification
 */
const verifySchema = verificationSchema;

/**
 * Server action for OTP verification and resend
 */
export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const formData = await request.formData();
  const {
    data: validData,
    success,
    error,
  } = verifySchema.safeParse(Object.fromEntries(formData));

  if (!success) {
    return data(
      { error: "이메일과 8자리 인증 코드를 확인해 주세요." },
      { status: 400 },
    );
  }

  const [client, headers] = makeServerClient(request);

  // Handle resend OTP using resend API (uses Confirm signup template)
  if (validData.intent === "resend") {
    const { error: resendError } = await client.auth.resend({
      type: "signup",
      email: validData.email,
    });

    if (resendError) {
      return data(
        { error: verificationError(resendError.code, true) },
        { status: 400, headers },
      );
    }

    return data({ sent: true }, { headers });
  }

  // Verify OTP code
  const { error: verifyError } = await client.auth.verifyOtp({
    email: validData.email,
    token: validData.token,
    type: "email",
  });

  if (verifyError) {
    return data(
      { error: verificationError(verifyError.code) },
      { status: 400, headers },
    );
  }

  // Verification successful - session is now active
  // Redirect to profile setup
  return data({ verified: true, next: "/admin/signup/profile" }, { headers });
}

/**
 * Admin Registration Component - Step 2: OTP Verification
 */
export default function AdminSignupVerify({
  loaderData,
}: Route.ComponentProps) {
  return (
    <AuthShell
      step={2}
      title={
        <>
          메일로 받은
          <br />
          코드를 입력해요
        </>
      }
      description={
        <>
          <b className="auth-address">{loaderData.email}</b> 로 보냈어요.
        </>
      }
      aside={
        <>
          스팸 메일함도 확인해 주세요.
          <br />
          이메일을 잘못 입력했나요?{" "}
          <Link to="/admin/signup">이메일 바꾸기</Link>
        </>
      }
    >
      {loaderData.incomplete && (
        <AuthError>가입을 마치려면 이메일을 인증해 주세요.</AuthError>
      )}
      <CodeVerification email={loaderData.email} />
    </AuthShell>
  );
}
