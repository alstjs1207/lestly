import type { Route } from "./+types/forgot-password";

import { Mail } from "lucide-react";
import { useState } from "react";
import { Form, Link, data, useFetcher } from "react-router";
import { z } from "zod";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import { EmailSendForm, type EmailSendResult } from "../components/auth-email";
import {
  AuthError,
  AuthShell,
  AuthSubmit,
  KakaoHint,
} from "../components/auth-flow";

/**
 * Password Reset Request Screen Component
 *
 * This component handles the first step of the password reset flow:
 * allowing users to request a password reset link via email.
 *
 * The component includes:
 * - Email input field with validation
 * - Form submission handling
 * - Success confirmation after sending reset link
 * - Error handling for invalid emails or server issues
 */

/**
 * Meta function for the forgot password page
 *
 * Sets the page title using the application name from environment variables
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `비밀번호 찾기 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Form validation schema for password reset request
 *
 * Uses Zod to validate the email field to ensure it's a valid email format
 * before attempting to send a reset link
 */
const forgotPasswordSchema = z.object({
  email: z.string().email({ message: "올바른 이메일 주소를 입력해주세요" }),
});

/**
 * Server action for handling password reset request form submission
 *
 * This function processes the form data and attempts to send a password reset email.
 * The flow is:
 * 1. Parse and validate the email using the schema
 * 2. Return validation errors if the email is invalid
 * 3. Request a password reset email from Supabase auth
 * 4. Return success or error response
 *
 * Note: For security reasons, this endpoint returns success even if the email
 * doesn't exist in the system, to prevent email enumeration attacks.
 *
 * @param request - The form submission request
 * @returns Validation errors, auth errors, or success confirmation
 */
export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  // Parse and validate form data
  const formData = await request.formData();
  const result = forgotPasswordSchema.safeParse(Object.fromEntries(formData));

  // Return validation errors if email is invalid
  if (!result.success) {
    return data(
      { fieldErrors: result.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  // Create Supabase client
  const [client, headers] = makeServerClient(request);

  // Request password reset email from Supabase
  const { error } = await client.auth.resetPasswordForEmail(result.data.email);

  // Return error if request fails
  if (error) {
    return data(
      { error: "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 400, headers },
    );
  }

  // Return success response
  return data(
    { success: true, sent: true, email: result.data.email },
    { headers },
  );
}

/**
 * Password Reset Request Component
 *
 * This component renders the form for requesting a password reset link.
 * It includes:
 * - Email input field with validation
 * - Submit button for requesting the reset link
 * - Error display for validation and server errors
 * - Success confirmation message after sending the reset link
 *
 * @param actionData - Data returned from the form action, including errors or success status
 */
function ResetMailSent({ email }: { email: string }) {
  const resend = useFetcher<EmailSendResult>();
  return (
    <AuthShell
      step={2}
      reset
      centered
      title="메일을 보냈어요"
      description={
        <>
          <b className="auth-address">{email}</b>
          <br />
          메일함에서 링크를 눌러 주세요. 이 탭은 닫으셔도 됩니다.
        </>
      }
      aside={
        <>
          <p className="auth-help auth-sent-help">
            메일이 안 보이면 스팸 메일함을 확인해 주세요.
          </p>
          <AuthError>{resend.data?.error}</AuthError>
          <div className="auth-done-actions">
            <resend.Form method="post">
              <input type="hidden" name="email" value={email} />
              <button
                className="auth-secondary"
                type="submit"
                disabled={resend.state !== "idle"}
              >
                {resend.state !== "idle" ? "보내고 있어요" : "메일 다시 보내기"}
              </button>
            </resend.Form>
            <Link className="auth-reset-return" to="/login">
              로그인으로 돌아가기
            </Link>
          </div>
          {resend.state === "idle" && resend.data?.sent && (
            <p className="auth-help" role="status">
              메일을 다시 보냈어요.
            </p>
          )}
        </>
      }
    >
      <span className="auth-badge">
        <Mail size={28} />
      </span>
    </AuthShell>
  );
}

export default function ForgotPassword({ actionData }: Route.ComponentProps) {
  const [sentEmail, setSentEmail] = useState(
    actionData && "success" in actionData && actionData.success
      ? actionData.email
      : "",
  );
  if (sentEmail) return <ResetMailSent email={sentEmail} />;
  return (
    <AuthShell
      step={1}
      reset
      title={
        <>
          비밀번호를
          <br />
          잊으셨나요?
        </>
      }
      description="가입한 이메일로 재설정 링크를 보내 드려요."
      aside={
        <div className="auth-kakao-desktop">
          <KakaoHint />
        </div>
      }
    >
      <EmailSendForm
        purpose="reset"
        onSent={setSentEmail}
        initialError={
          actionData && "error" in actionData
            ? actionData.error
            : actionData && "fieldErrors" in actionData
              ? actionData.fieldErrors.email?.[0]
              : undefined
        }
      />
      <div className="auth-kakao-mobile">
        <KakaoHint />
      </div>
    </AuthShell>
  );
}
