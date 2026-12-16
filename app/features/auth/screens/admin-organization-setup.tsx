import type { Route } from "./+types/admin-organization-setup";

import { useState } from "react";
import { Form, data, redirect } from "react-router";
import { z } from "zod";

import { getAuthenticatedProfile } from "~/core/lib/authenticated-profile.server";
import { requireMethod } from "~/core/lib/guards.server";
import adminClient from "~/core/lib/supa-admin-client.server";
import makeServerClient from "~/core/lib/supa-client.server";

import { AuthError, AuthShell, AuthSubmit } from "../components/auth-flow";
import { KakaoLoginMark } from "../components/logos/kakao";

/**
 * Admin Registration Screen - Step 4: Organization Setup
 *
 * This component handles the final step of admin registration:
 * - Organization name and description input
 * - Creates organization in database
 * - Creates organization_members entry with ADMIN role
 * - Redirects to admin dashboard upon completion
 */

/**
 * Meta function for the organization setup page
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `조직 설정 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Loader to check if user is authenticated and needs organization setup
 */
export async function loader({ request }: Route.LoaderArgs) {
  const [client, headers] = makeServerClient(request);
  const {
    data: { user },
  } = await client.auth.getUser();

  if (!user) {
    return redirect("/admin/signup", { headers });
  }

  const profile = await getAuthenticatedProfile(client, user.id);
  if (!profile) return redirect("/admin/signup", { headers });

  // Check if user already has admin membership in any organization
  const { data: memberships } = await client
    .from("organization_members")
    .select("organization_id")
    .eq("profile_id", profile.profile_id)
    .eq("role", "ADMIN")
    .eq("state", "NORMAL")
    .limit(1);

  // If already has admin organization, redirect to admin dashboard
  if (memberships && memberships.length > 0) {
    return redirect("/admin", { headers });
  }

  return data({ user }, { headers });
}

/**
 * Form validation schema for organization setup
 */
const organizationSchema = z.object({
  name: z.string().min(1, { message: "조직명을 입력해주세요" }),
  description: z.string().optional(),
});

/**
 * Server action for handling organization creation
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

  // Check if user already has admin membership
  const { data: existingMemberships, error: membershipError } = await client
    .from("organization_members")
    .select("organization_id")
    .eq("profile_id", profile.profile_id)
    .eq("role", "ADMIN")
    .eq("state", "NORMAL")
    .limit(1);

  if (membershipError) {
    return data(
      { error: "Failed to check organization membership" },
      { status: 500, headers },
    );
  }

  if (existingMemberships && existingMemberships.length > 0) {
    return redirect("/admin", { headers });
  }

  // Parse form data
  const formData = await request.formData();
  const {
    data: validData,
    success,
    error,
  } = organizationSchema.safeParse(Object.fromEntries(formData));

  if (!success) {
    return data(
      { fieldErrors: error.flatten().fieldErrors },
      { status: 400, headers },
    );
  }

  // Create organization using admin client (bypasses RLS)
  const { data: organization, error: orgError } = await adminClient
    .from("organizations")
    .insert({
      name: validData.name,
      description: validData.description || null,
    })
    .select()
    .single();

  if (orgError) {
    return data({ error: orgError.message }, { status: 400, headers });
  }

  // Create organization_members entry with ADMIN role
  const { error: memberError } = await adminClient
    .from("organization_members")
    .insert({
      organization_id: organization.organization_id,
      profile_id: profile.profile_id,
      role: "ADMIN",
      state: "NORMAL",
    });

  if (memberError) {
    // Rollback: delete the created organization
    await adminClient
      .from("organizations")
      .delete()
      .eq("organization_id", organization.organization_id);
    return data({ error: memberError.message }, { status: 400, headers });
  }

  // Mark signup as complete
  const { error: profileUpdateError } = await adminClient
    .from("profiles")
    .update({ is_signup_complete: true })
    .eq("profile_id", profile.profile_id);

  if (profileUpdateError) {
    // Rollback: delete membership and organization
    await adminClient
      .from("organization_members")
      .delete()
      .eq("organization_id", organization.organization_id)
      .eq("profile_id", profile.profile_id);
    await adminClient
      .from("organizations")
      .delete()
      .eq("organization_id", organization.organization_id);
    return data(
      { error: profileUpdateError.message },
      { status: 400, headers },
    );
  }

  // Redirect to admin dashboard
  return redirect("/admin", { headers });
}

/**
 * Admin Registration Component - Step 4: Organization Setup
 */
export default function AdminOrganizationSetup({
  actionData,
}: Route.ComponentProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const errors =
    actionData && "fieldErrors" in actionData
      ? actionData.fieldErrors
      : undefined;
  const preview = (
    <div className="auth-preview" aria-label="수강생 초대 화면 미리보기">
      <p>수강생 초대 화면에 이렇게 보여요</p>
      <div className="auth-preview-card">
        <span>{name.trim().slice(0, 1) || "L"}</span>
        <div>
          <b>{name.trim() || "업체 이름"}</b>
          <small>{description || "업체 소개"}</small>
        </div>
      </div>
      <div className="auth-preview-kakao">
        <KakaoLoginMark />
        카카오로 시작하기
      </div>
    </div>
  );
  return (
    <AuthShell
      step={4}
      title={
        <>
          업체를
          <br />
          알려 주세요
        </>
      }
      description="나중에 설정에서 바꿀 수 있어요."
      aside={<div className="auth-preview-desktop">{preview}</div>}
    >
      <Form method="post">
        <div className="auth-field">
          <label htmlFor="name">업체 이름</label>
          <input
            id="name"
            name="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="organization"
          />
          <AuthError>{errors?.name?.[0]}</AuthError>
        </div>
        <div className="auth-field">
          <label htmlFor="description">
            소개<small>선택</small>
          </label>
          <input
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="auth-preview-mobile">{preview}</div>
        <AuthSubmit disabled={!name.trim()}>시작하기</AuthSubmit>
        <AuthError>
          {actionData && "error" in actionData ? actionData.error : undefined}
        </AuthError>
      </Form>
    </AuthShell>
  );
}
