import "../components/auth-flow.css";
import "../components/concept-login.css";

/**
 * Login Screen Component
 *
 * This component handles user authentication via email/password login,
 * social authentication providers, and provides options for password reset
 * and email verification. It demonstrates form validation, error handling,
 * and Supabase authentication integration.
 */
import type { Route } from "./+types/login";

import { ChevronDownIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Form,
  Link,
  data,
  redirect,
  useLocation,
  useRouteLoaderData,
} from "react-router";
import { z } from "zod";

import FormButton from "~/core/components/form-button";
import { Input } from "~/core/components/ui/input";
import { Label } from "~/core/components/ui/label";
import { requireMethod } from "~/core/lib/guards.server";
import { getSafeRedirectPath } from "~/core/lib/request-security";
import makeServerClient, { getAuthUser } from "~/core/lib/supa-client.server";

import FormErrors from "../../../core/components/form-error";
import { isAdmin } from "../../admin/guards.server";
import { AuthError, CodeVerification } from "../components/auth-flow";
import { SignInButtons } from "../components/auth-login-buttons";
import {
  LoginBrand,
  LoginMessageHeader,
  LoginThreads,
} from "../components/login-brand";
import { verificationError, verificationSchema } from "../lib/auth-flow";
import { LAST_ORGANIZATION_KEY } from "../lib/remember-organization";

/**
 * Meta function for the login page
 *
 * Sets the page title using the application name from environment variables
 */
export const meta: Route.MetaFunction = () => {
  return [
    {
      title: `로그인 | ${import.meta.env.VITE_APP_NAME}`,
    },
  ];
};

/**
 * Form validation schema for login
 *
 * Uses Zod to validate:
 * - Email: Must be a valid email format
 * - Password: Must be at least 8 characters long
 *
 * Error messages are provided for user feedback
 */
const loginSchema = z.object({
  email: z.string().email({ message: "올바른 이메일 주소를 입력해주세요" }),
  password: z
    .string()
    .min(8, { message: "비밀번호는 최소 8자 이상이어야 합니다" }),
});

/**
 * Server action for handling login form submission
 *
 * This function processes the login form data and attempts to authenticate the user.
 * The flow is:
 * 1. Parse and validate form data using the login schema
 * 2. Return validation errors if the data is invalid
 * 3. Attempt to sign in with Supabase using email/password
 * 4. Return authentication errors if sign-in fails
 * 5. Redirect to home page with auth cookies if successful
 *
 * @param request - The form submission request
 * @returns Validation errors, auth errors, or redirect on success
 */
export async function action({ request }: Route.ActionArgs) {
  requireMethod("POST")(request);
  // Parse form data from the request
  const formData = await request.formData();
  const input = Object.fromEntries(formData);
  const verificationIntent =
    input.intent === "verify" || input.intent === "resend";
  if (verificationIntent) {
    const result = verificationSchema.safeParse(input);
    if (!result.success)
      return data(
        { error: "이메일과 8자리 인증 코드를 확인해 주세요." },
        { status: 400 },
      );
    const [client, headers] = makeServerClient(request);
    if (result.data.intent === "resend") {
      const { error } = await client.auth.resend({
        type: "signup",
        email: result.data.email,
      });
      return error
        ? data(
            { error: verificationError(error.code, true) },
            { status: 400, headers },
          )
        : data({ sent: true }, { headers });
    }
    const { error } = await client.auth.verifyOtp({
      email: result.data.email,
      token: result.data.token,
      type: "email",
    });
    if (error)
      return data(
        { error: verificationError(error.code) },
        { status: 400, headers },
      );
    if (!(await getAuthUser(client)))
      return data(
        {
          errorKind: "blocked" as const,
          error: "탈퇴 처리된 계정입니다. 수업 운영자에게 문의해 주세요.",
        },
        { status: 403, headers },
      );
    const adminUser = await isAdmin(client);
    const redirectParam = getSafeRedirectPath(
      new URL(request.url).searchParams.get("redirect"),
    );
    const next =
      redirectParam &&
      adminUser &&
      /^\/(?:admin|super-admin)(?:\/|\?|#|$)/.test(redirectParam)
        ? redirectParam
        : adminUser
          ? "/admin"
          : "/dashboard";
    return data({ verified: true, next }, { headers });
  }
  const { data: validData, success, error } = loginSchema.safeParse(input);
  if (!success)
    return data({ fieldErrors: error.flatten().fieldErrors }, { status: 400 });
  const [client, headers] = makeServerClient(request);
  const { error: signInError } =
    await client.auth.signInWithPassword(validData);
  if (signInError) {
    // An incorrect password must not send OTPs or query additional account state.
    if (
      signInError.code === "email_not_confirmed" ||
      signInError.message === "Email not confirmed"
    ) {
      return data(
        { verificationEmail: validData.email },
        { status: 400, headers },
      );
    }
    return data(
      {
        errorKind:
          signInError.code === "invalid_credentials" ||
          signInError.message === "Invalid login credentials"
            ? ("credentials" as const)
            : ("other" as const),
        error:
          signInError.code === "invalid_credentials" ||
          signInError.message === "Invalid login credentials"
            ? "이메일 또는 비밀번호가 맞지 않아요"
            : "로그인하지 못했어요. 잠시 후 다시 시도해 주세요.",
      },
      { status: 400, headers },
    );
  }

  if (!(await getAuthUser(client))) {
    return data(
      {
        errorKind: "blocked" as const,
        error: "탈퇴 처리된 계정입니다. 수업 운영자에게 문의해 주세요.",
      },
      { status: 403, headers },
    );
  }

  // Check if user is admin and redirect accordingly
  const adminUser = await isAdmin(client);

  // redirect 파라미터 확인
  const url = new URL(request.url);
  const redirectParam = getSafeRedirectPath(url.searchParams.get("redirect"));

  // 관리자이고 redirect 파라미터가 /admin 또는 /super-admin으로 시작하면 해당 경로로
  if (
    redirectParam &&
    adminUser &&
    /^\/(?:admin|super-admin)(?:\/|\?|#|$)/.test(redirectParam)
  ) {
    return redirect(redirectParam, { headers });
  }

  // 기존 로직
  const redirectTo = adminUser ? "/admin" : "/dashboard";
  return redirect(redirectTo, { headers });
}

/**
 * Login Component
 *
 * This component renders the login form and handles user interactions.
 * It includes:
 * - Email and password input fields with validation
 * - Error display for form validation and authentication errors
 * - Password reset link
 * - Email verification resend functionality
 * - Social login options
 * - Sign up link for new users
 *
 * @param actionData - Data returned from the form action, including any errors
 */
export default function Login({ actionData }: Route.ComponentProps) {
  const [emailOpen, setEmailOpen] = useState(Boolean(actionData));
  const [recentOrganization, setRecentOrganization] = useState<string | null>(
    null,
  );
  useEffect(() => {
    try {
      setRecentOrganization(
        localStorage.getItem(LAST_ORGANIZATION_KEY)?.slice(0, 200) || null,
      );
    } catch {
      /* Storage may be disabled. */
    }
  }, []);
  useEffect(() => {
    if (actionData) setEmailOpen(true);
  }, [actionData]);
  const forgetOrganization = () => {
    try {
      localStorage.removeItem(LAST_ORGANIZATION_KEY);
    } catch {
      /* Login still works. */
    }
    setRecentOrganization(null);
  };
  // Reference to the form element for accessing form data
  const formRef = useRef<HTMLFormElement>(null);
  const rootData = useRouteLoaderData<{ env: { SHOW_ADMIN_SIGNUP: boolean } }>(
    "root",
  );
  const showAdminSignup = rootData?.env?.SHOW_ADMIN_SIGNUP ?? true;

  const location = useLocation();
  const verificationEmail =
    actionData && "verificationEmail" in actionData
      ? actionData.verificationEmail
      : undefined;
  if (verificationEmail)
    return (
      <main className="concept-login login-page">
        <LoginBrand />
        <section className="auth-failure-panel">
          <div className="login-verification-panel">
            <Link
              className="login-verification-back"
              to={location.pathname + location.search}
              reloadDocument
            >
              ‹ 다른 계정으로 로그인
            </Link>
            <CodeVerification
              key={verificationEmail}
              email={verificationEmail}
              initiallySent={false}
              action={location.pathname + location.search}
            />
          </div>
        </section>
      </main>
    );

  return (
    <main
      className="concept-login login-page"
      data-returning={Boolean(recentOrganization)}
    >
      <LoginBrand />
      <section className="login-panel" aria-label="로그인">
        <div className="login-inner">
          <div className="login-mobile-intro">
            {recentOrganization ? (
              <>
                <LoginMessageHeader
                  organization={recentOrganization}
                  onForget={forgetOrganization}
                />
                <LoginThreads returning />
              </>
            ) : (
              <div className="login-hero">
                <div className="login-word">
                  <img src="/favicon.svg" alt="" />
                  Lestly
                </div>
                <h1>
                  클래스를 위한
                  <br />
                  예약 · 출결 관리
                </h1>
                <p>화실 · 공방 · 스튜디오의 수업 일정을 한 곳에서</p>
              </div>
            )}
          </div>
          <div className="login-desktop-heading">
            <h1>로그인</h1>
            <p>이메일 없이 카카오 계정으로 시작하세요</p>
          </div>
          <div className="login-stack">
            <SignInButtons returning={Boolean(recentOrganization)} />
            <p
              className={`login-note ${recentOrganization ? "login-note-desktop" : ""}`}
            >
              처음 이용하는 수강생은 관리자에게 받은 <b>초대 링크</b>로 접속해
              주세요.
            </p>
            <div
              className="login-alternative"
              data-open={emailOpen}
              aria-hidden="true"
            >
              <div>
                <span className="login-or">또는</span>
              </div>
            </div>
            <button
              type="button"
              className="login-email-toggle"
              aria-expanded={emailOpen}
              aria-controls="login-email"
              onClick={() => setEmailOpen(!emailOpen)}
            >
              <span className="login-email-label-mobile">
                이메일 계정으로 로그인
              </span>
              <span className="login-email-label-web">
                관리자 · 기존 이메일 계정으로 로그인
              </span>
              <span className="login-email-toggle-end">
                <span className="login-collapse-label">
                  {emailOpen ? "접기" : ""}
                </span>
                <ChevronDownIcon size={16} />
              </span>
            </button>
            <div
              id="login-email"
              className="login-email"
              data-open={emailOpen}
              inert={!emailOpen}
              aria-hidden={!emailOpen}
            >
              <div className="login-email-inner">
                <Form
                  className="login-email-form"
                  method="post"
                  ref={formRef}
                  noValidate
                >
                  <div className="flex flex-col items-start space-y-2">
                    <Label
                      htmlFor="email"
                      className="flex flex-col items-start gap-1"
                    >
                      이메일
                    </Label>
                    <Input
                      id="email"
                      name="email"
                      aria-invalid={Boolean(
                        actionData &&
                          "fieldErrors" in actionData &&
                          actionData.fieldErrors.email,
                      )}
                      autoComplete="username"
                      required
                      type="email"
                      placeholder="example@lestly.io"
                    />
                    {actionData &&
                    "fieldErrors" in actionData &&
                    actionData.fieldErrors.email ? (
                      <FormErrors errors={actionData.fieldErrors.email} />
                    ) : null}
                  </div>
                  <div className="login-password flex flex-col items-start space-y-2">
                    <div className="login-password-heading flex w-full items-center justify-between">
                      <Label
                        htmlFor="password"
                        className="flex flex-col items-start gap-1"
                      >
                        비밀번호
                      </Label>
                      <Link
                        to="/auth/forgot-password/reset"
                        className="login-forgot login-forgot-mobile"
                        viewTransition
                      >
                        비밀번호 찾기
                      </Link>
                    </div>
                    <Input
                      id="password"
                      name="password"
                      aria-invalid={Boolean(
                        (actionData &&
                          "fieldErrors" in actionData &&
                          actionData.fieldErrors.password) ||
                          (actionData &&
                            "errorKind" in actionData &&
                            actionData.errorKind === "credentials"),
                      )}
                      autoComplete="current-password"
                      required
                      type="password"
                      placeholder="비밀번호를 입력하세요"
                    />

                    {actionData &&
                    "fieldErrors" in actionData &&
                    actionData.fieldErrors.password ? (
                      <FormErrors errors={actionData.fieldErrors.password} />
                    ) : null}
                  </div>
                  <div className="login-email-actions">
                    <Link
                      to="/auth/forgot-password/reset"
                      className="login-forgot login-forgot-web"
                      viewTransition
                    >
                      비밀번호 찾기
                    </Link>
                    <FormButton label="로그인" className="login-submit" />
                  </div>
                  {actionData && "error" in actionData ? (
                    <AuthError>
                      <div className="login-inline-error">
                        {"errorKind" in actionData &&
                        actionData.errorKind === "blocked" ? (
                          <>
                            <b>로그인할 수 없어요</b>
                            <span>{actionData.error}</span>
                          </>
                        ) : (
                          <>
                            <b>{actionData.error}</b>
                            {"errorKind" in actionData &&
                              actionData.errorKind === "credentials" && (
                                <span>
                                  다시 확인하거나{" "}
                                  <Link to="/auth/forgot-password/reset">
                                    비밀번호 찾기
                                  </Link>
                                  로 재설정해 주세요.
                                </span>
                              )}
                          </>
                        )}
                      </div>
                    </AuthError>
                  ) : null}
                </Form>
              </div>
            </div>
          </div>
          {showAdminSignup && (
            <p className="login-foot">
              <span className="login-foot-mobile">
                클래스를 운영하시나요?{" "}
                <Link to="/admin/signup">관리자 회원가입</Link>
              </span>
              <span className="login-foot-web">
                지금 바로 Lestly 사용해보기 →{" "}
                <Link to="/admin/signup">관리자 회원가입하기</Link>
              </span>
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
