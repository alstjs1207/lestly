import type { Route } from "./+types/admin-signup-profile";

import { useState } from "react";
import { Form, Link, data, redirect } from "react-router";
import { z } from "zod";

import { getAuthenticatedProfile } from "~/core/lib/authenticated-profile.server";
import { requireMethod } from "~/core/lib/guards.server";
import makeServerClient from "~/core/lib/supa-client.server";

import {
  AuthError,
  AuthShell,
  AuthSubmit,
  PasswordField,
} from "../components/auth-flow";

/**
 * Admin Registration Screen - Step 3: Profile Setup
 *
 * This component handles the third step of admin registration:
 * - Name input
 * - Password creation
 * - Terms of service agreement
 * - Updates user auth data and profile table
 * - Redirects to organization setup after completion
 */

/**
 * Meta function for the profile setup page
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `프로필 설정 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Loader to check if user is authenticated
 */
export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const {
    data: { user },
  } = await client.auth.getUser();

  // User must be authenticated (from OTP verification)
  if (!user) {
    return redirect("/admin/signup", { headers });
  }

  const profile = await getAuthenticatedProfile(client, user.id);
  if (!profile) return redirect("/admin/signup", { headers });

  // Check if user already has a password set (has completed profile setup)
  // and has an organization
  const { data: memberships } = await client
    .from("organization_members")
    .select("organization_id")
    .eq("profile_id", profile.profile_id)
    .eq("role", "ADMIN")
    .eq("state", "NORMAL")
    .limit(1);

  if (memberships && memberships.length > 0) {
    return redirect("/admin", { headers });
  }

  return data({ email: user.email }, { headers });
}

/**
 * Form validation schema for profile setup
 */
const profileSchema = z
  .object({
    name: z.string().min(1, { message: "이름을 입력해주세요" }),
    password: z
      .string()
      .min(8, { message: "비밀번호는 8자 이상이어야 합니다" }),
    passwordConfirm: z.string(),
    terms: z.literal("on", { message: "이용약관에 동의해주세요" }),
    marketing: z.string().optional(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "비밀번호가 일치하지 않습니다",
    path: ["passwordConfirm"],
  });

/**
 * Server action for profile setup
 */
export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  const [client, headers] = makeServerClient(request);
  const {
    data: { user },
  } = await client.auth.getUser();

  if (!user) {
    return redirect("/admin/signup", { headers });
  }

  const profile = await getAuthenticatedProfile(client, user.id);
  if (!profile) return redirect("/admin/signup", { headers });

  const formData = await request.formData();
  const {
    data: validData,
    success,
    error,
  } = profileSchema.safeParse(Object.fromEntries(formData));

  if (!success) {
    return data(
      { fieldErrors: error.flatten().fieldErrors },
      { status: 400, headers },
    );
  }

  // Update user password and metadata
  const { error: updateError } = await client.auth.updateUser({
    password: validData.password,
    data: {
      name: validData.name,
      display_name: validData.name,
      is_admin_signup: true,
    },
  });

  if (updateError) {
    return data({ error: updateError.message }, { status: 400, headers });
  }

  // Update profile table
  const { error: profileError } = await client
    .from("profiles")
    .update({
      name: validData.name,
      marketing_consent: validData.marketing === "on",
    })
    .eq("profile_id", profile.profile_id);

  if (profileError) {
    return data({ error: profileError.message }, { status: 400, headers });
  }

  // Redirect to organization setup
  return redirect("/admin/signup/organization", { headers });
}

/**
 * Admin Registration Component - Step 3: Profile Setup
 */
export default function AdminSignupProfile({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [terms, setTerms] = useState(true);
  const errors =
    actionData && "fieldErrors" in actionData
      ? actionData.fieldErrors
      : undefined;
  return (
    <AuthShell
      step={3}
      title={
        <>
          관리자 프로필을
          <br />
          설정해요
        </>
      }
      description="수강생과 강사에게 이 이름으로 보여요."
    >
      <Form method="post">
        <div className="auth-field">
          <label htmlFor="name">이름</label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <AuthError>{errors?.name?.[0]}</AuthError>
        </div>
        <PasswordField
          name="password"
          label="비밀번호"
          value={password}
          onChange={setPassword}
          error={errors?.password?.[0]}
        />
        <PasswordField
          name="passwordConfirm"
          label="비밀번호 확인"
          value={confirmation}
          onChange={setConfirmation}
          compare={password}
          error={errors?.passwordConfirm?.[0]}
        />
        <div className="auth-agreements">
          <div className="auth-agreement">
            <input
              id="terms"
              name="terms"
              type="checkbox"
              required
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
            />
            <label htmlFor="terms">
              <b>필수</b>
              <Link to="/legal/terms" target="_blank" rel="noreferrer">
                서비스 이용약관
              </Link>{" "}
              및{" "}
              <Link to="/legal/privacy" target="_blank" rel="noreferrer">
                개인정보 처리방침
              </Link>{" "}
              동의
            </label>
          </div>
          <div className="auth-agreement">
            <input id="marketing" name="marketing" type="checkbox" />
            <label htmlFor="marketing">
              <b>선택</b>새 기능·이벤트 소식 받기
            </label>
          </div>
        </div>
        <AuthError>{errors?.terms?.[0]}</AuthError>
        <AuthSubmit
          disabled={
            !name.trim() ||
            password.length < 8 ||
            password !== confirmation ||
            !terms
          }
        >
          다음
        </AuthSubmit>
        <AuthError>
          {actionData && "error" in actionData ? actionData.error : undefined}
        </AuthError>
      </Form>
    </AuthShell>
  );
}
