import type { Route } from "./+types/admin-signup";

import { data } from "react-router";
import { z } from "zod";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import { EmailSendForm } from "../components/auth-email";
import { AuthShell } from "../components/auth-flow";

/**
 * Admin Registration Screen - Step 1: Email Input
 *
 * This component handles the first step of admin registration:
 * - Email input
 * - OTP code sending via Supabase signInWithOtp
 * - Redirects to verification page after OTP is sent
 */

/**
 * Meta function for the admin registration page
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `관리자 회원가입 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Form validation schema for email input
 */
const emailSchema = z.object({
  email: z.string().email({ message: "올바른 이메일 주소를 입력해주세요" }),
});

/**
 * Server action for sending OTP code
 */
export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const formData = await request.formData();
  const {
    data: validData,
    success,
    error,
  } = emailSchema.safeParse(Object.fromEntries(formData));

  if (!success) {
    return data({ fieldErrors: error.flatten().fieldErrors }, { status: 400 });
  }

  const [client, headers] = makeServerClient(request);

  // Send OTP code via email
  const { error: otpError } = await client.auth.signInWithOtp({
    email: validData.email,
    options: {
      shouldCreateUser: true,
      data: {
        is_admin_signup: true,
      },
    },
  });

  if (otpError) {
    return data(
      { error: "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 400, headers },
    );
  }

  return data(
    {
      sent: true,
      email: validData.email,
      next: `/admin/signup/verify?email=${encodeURIComponent(validData.email)}`,
    },
    { headers },
  );
}

/**
 * Admin Registration Component - Step 1
 */
export default function AdminSignup({ actionData }: Route.ComponentProps) {
  const error =
    actionData && "fieldErrors" in actionData
      ? actionData.fieldErrors.email?.[0]
      : undefined;
  return (
    <AuthShell
      step={1}
      title={
        <>
          클래스를 운영할
          <br />
          관리자 계정을 만들어요
        </>
      }
      description="이메일로 8자리 인증 코드를 보내 드려요."
      aside={
        <>
          관리자 회원가입은 이메일로만 할 수 있어요.
          <br />
          수강생은 관리자에게 받은 초대 링크로 접속해 주세요.
        </>
      }
    >
      <EmailSendForm
        purpose="signup"
        initialError={
          error ||
          (actionData && "error" in actionData ? actionData.error : undefined)
        }
      />
    </AuthShell>
  );
}
