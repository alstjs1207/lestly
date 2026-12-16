import type { Route } from "./+types/new-password";

import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { Form, data, redirect } from "react-router";
import { z } from "zod";

import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import {
  AuthError,
  AuthShell,
  AuthSubmit,
  PasswordField,
} from "../components/auth-flow";

/**
 * New Password Screen Component
 *
 * This component handles the second step of the password reset flow:
 * allowing users to create a new password after clicking a reset link.
 *
 * The component includes:
 * - Password and confirmation input fields with validation
 * - Form submission handling
 * - Success confirmation after updating password
 * - Error handling for validation issues or server errors
 */

/**
 * Meta function for the new password page
 *
 * Sets the page title using the application name from environment variables
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `비밀번호 변경 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Form validation schema for password update
 *
 * Uses Zod to validate:
 * - Password: Must be at least 8 characters long
 * - Confirm Password: Must match the password field
 *
 * The schema includes a custom refinement to ensure passwords match
 */
const updatePasswordSchema = z
  .object({
    password: z.string().min(8),
    confirmPassword: z.string().min(8),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "비밀번호가 일치하지 않습니다",
    path: ["confirmPassword"],
  });

/**
 * Server action for handling password update form submission
 *
 * This function processes the form data and attempts to update the user's password.
 * The flow is:
 * 1. Verify the user is authenticated (has clicked the reset link)
 * 2. Parse and validate the new password using the schema
 * 3. Return validation errors if the data is invalid
 * 4. Update the user's password with Supabase auth
 * 5. Return success or error response
 *
 * @param request - The form submission request
 * @returns Validation errors, auth errors, or success confirmation
 */
export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  // Create Supabase client and get the current user
  const [client, headers] = makeServerClient(request);
  const {
    data: { user },
  } = await client.auth.getUser();

  // Redirect to forgot password page if user is not authenticated
  // This prevents direct access to this page without a valid reset link
  if (!user) {
    return redirect("/auth/forgot-password/reset", { headers });
  }

  // Parse and validate form data
  const formData = await request.formData();
  const {
    success,
    data: validData,
    error,
  } = updatePasswordSchema.safeParse(Object.fromEntries(formData));

  // Return validation errors if passwords are invalid
  if (!success) {
    return data(
      { fieldErrors: error.flatten().fieldErrors },
      { status: 400, headers },
    );
  }

  // Update the user's password with Supabase
  const { error: updateError } = await client.auth.updateUser({
    password: validData.password,
  });

  // Return error if password update fails
  if (updateError) {
    return data({ error: updateError.message }, { status: 400, headers });
  }

  // Return success response
  return data({ success: true }, { headers });
}

/**
 * Password Update Component
 *
 * This component renders the form for creating a new password after a reset.
 * It includes:
 * - Password input field with validation
 * - Password confirmation field with matching validation
 * - Submit button for updating the password
 * - Error display for validation and server errors
 * - Success confirmation message after updating the password
 *
 * @param actionData - Data returned from the form action, including errors or success status
 */
export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return redirect("/auth/forgot-password/reset", { headers });
  return data({ email: user.email }, { headers });
}

export default function ChangePassword({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const errors =
    actionData && "fieldErrors" in actionData
      ? actionData.fieldErrors
      : undefined;
  if (actionData && "success" in actionData && actionData.success)
    return (
      <AuthShell
        step={3}
        reset
        centered
        title="비밀번호를 바꿨어요"
        description="새 비밀번호로 로그인해 주세요."
        aside={
          <div className="auth-done-actions">
            <Form method="post" action="/logout">
              <AuthSubmit>로그인하러 가기</AuthSubmit>
            </Form>
          </div>
        }
      >
        <span className="auth-badge">
          <CheckCheck size={28} />
        </span>
      </AuthShell>
    );
  return (
    <AuthShell
      step={3}
      reset
      title={
        <>
          새 비밀번호를
          <br />
          정해요
        </>
      }
      description={
        <>
          <b className="auth-address">{loaderData.email}</b> 계정이에요.
        </>
      }
    >
      <Form method="post">
        <PasswordField
          name="password"
          label="새 비밀번호"
          value={password}
          onChange={setPassword}
          error={errors?.password?.[0]}
        />
        <PasswordField
          name="confirmPassword"
          label="새 비밀번호 확인"
          value={confirmation}
          onChange={setConfirmation}
          compare={password}
          error={errors?.confirmPassword?.[0]}
        />
        <AuthSubmit disabled={password.length < 8 || password !== confirmation}>
          비밀번호 변경
        </AuthSubmit>
        <AuthError>
          {actionData && "error" in actionData ? actionData.error : undefined}
        </AuthError>
      </Form>
    </AuthShell>
  );
}
