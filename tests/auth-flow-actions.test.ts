import assert from "node:assert/strict";
import test from "node:test";
import { data, redirect } from "react-router";
import { z } from "zod";

import { requireMethod } from "../app/core/lib/guards.server.ts";
import { getSafeRedirectPath } from "../app/core/lib/request-security.ts";
import * as authFlow from "../app/features/auth/lib/auth-flow.ts";
import {
  passwordStrength,
  verificationSchema,
} from "../app/features/auth/lib/auth-flow.ts";
import { loadMockedModule } from "./helpers/mocked-module.ts";

// Execute the real handlers with only external auth/role and UI dependencies replaced.
async function actionFor(screen: string, f: ReturnType<typeof fixture>) {
  return loadMockedModule<{
    action: (args: { request: Request }) => Promise<any>;
  }>(
    new URL(`../app/features/auth/screens/${screen}.tsx`, import.meta.url),
    {
      "react/jsx-runtime": {},
      react: {},
      "react-router": { data, redirect },
      zod: { z },
      "lucide-react": {},
      "../components/concept-login.css": {},
      "../components/auth-flow.css": {},
      "~/core/components/form-button": {},
      "~/core/components/ui/input": {},
      "~/core/components/ui/label": {},
      "../../../core/components/form-error": {},
      "../components/auth-flow": {},
      "../components/auth-email": {},
      "../components/auth-login-buttons": {},
      "../components/login-brand": {},
      "../lib/remember-organization": {},
      "../lib/auth-flow": authFlow,
      "~/core/lib/guards.server": { requireMethod },
      "~/core/lib/request-security": { getSafeRedirectPath },
      "~/core/lib/supa-client.server": {
        default: () => [
          f.client,
          new Headers({ "Set-Cookie": "verified=fixture; HttpOnly; Path=/" }),
        ],
        getAuthUser: async () => {
          f.calls.push("account");
          return f.allowed === false ? null : { id: "fixture" };
        },
      },
      "../../admin/guards.server": {
        isAdmin: async () => {
          f.calls.push("role");
          return f.admin === true;
        },
      },
    },
    { URL },
  ).action;
}

function fixture(
  options: {
    admin?: boolean;
    allowed?: boolean;
    passwordError?: object;
    otpError?: object;
    resendError?: object;
  } = {},
) {
  const calls: string[] = [];
  return {
    ...options,
    calls,
    client: {
      auth: {
        signInWithOtp: async () => {
          calls.push("send-email");
          return { error: options.resendError ?? null };
        },
        resetPasswordForEmail: async () => {
          calls.push("reset-email");
          return { error: options.resendError ?? null };
        },
        signInWithPassword: async () => {
          calls.push("password");
          return { error: options.passwordError ?? null };
        },
        resend: async () => {
          calls.push("resend");
          return { error: options.resendError ?? null };
        },
        verifyOtp: async () => {
          calls.push("otp");
          return { error: options.otpError ?? null };
        },
      },
    },
  };
}
function request(
  input: Record<string, string>,
  path = "/login",
  origin = "https://lestly.test",
) {
  return {
    request: new Request("https://lestly.test" + path, {
      method: "POST",
      headers: { Origin: origin },
      body: new URLSearchParams(input),
    }),
  };
}

test("resend needs an email, not an already-filled code; verification requires eight digits", () => {
  assert(
    verificationSchema.safeParse({
      intent: "resend",
      email: "coach@example.test",
    }).success,
  );
  for (const token of ["", "123456", "abcdefgh", "123456789"])
    assert(
      !verificationSchema.safeParse({
        intent: "verify",
        email: "coach@example.test",
        token,
      }).success,
    );
  assert(
    verificationSchema.safeParse({
      intent: "verify",
      email: "coach@example.test",
      token: "12345678",
    }).success,
  );
  assert.equal(passwordStrength(""), 0);
  assert(passwordStrength("Sunset2026!") > passwordStrength("aaaaaaaa"));
});

test("login wrong password stays generic and never sends a code or inspects the account", async () => {
  const f = fixture({
    passwordError: {
      code: "invalid_credentials",
      message: "Invalid login credentials",
    },
  });
  const action = await actionFor("login", f);
  const result = await action(
    request({ email: "coach@example.test", password: "incorrect" }),
  );
  assert.equal(result.data.error, "이메일 또는 비밀번호가 맞지 않아요");
  assert.deepEqual(f.calls, ["password"]);
});

test("unconfirmed login returns the verification view without sending an unsolicited email", async () => {
  const f = fixture({
    passwordError: {
      code: "email_not_confirmed",
      message: "Email not confirmed",
    },
  });
  const action = await actionFor("login", f);
  const result = await action(
    request({ email: "coach@example.test", password: "password123" }),
  );
  assert.equal(result.data.verificationEmail, "coach@example.test");
  assert.deepEqual(f.calls, ["password"]);
});

test("login and signup resend accept an empty code and preserve response headers", async () => {
  for (const screen of ["login", "admin-signup-verify"]) {
    const f = fixture();
    const action = await actionFor(screen, f);
    const result = await action(
      request({ intent: "resend", email: "coach@example.test", token: "" }),
    );
    assert.equal(result.data.sent, true);
    assert.deepEqual(f.calls, ["resend"]);
    assert.match(result.init.headers.get("Set-Cookie"), /verified=fixture/);
  }
});

test("failed and expired code never reaches account/role or a destination", async () => {
  const f = fixture({
    otpError: { code: "otp_expired", message: "Token has expired" },
  });
  const action = await actionFor("login", f);
  const result = await action(
    request({
      intent: "verify",
      email: "coach@example.test",
      token: "11111111",
    }),
  );
  assert.match(result.data.error, /만료/);
  assert.equal(result.data.next, undefined);
  assert.deepEqual(f.calls, ["otp"]);
});

test("verified login rechecks account access and restricts destinations by role", async () => {
  for (const [options, path, expected] of [
    [{ admin: true }, "/login?redirect=%2Fadmin%2Fsettings", "/admin/settings"],
    [{ admin: true }, "/login?redirect=https%3A%2F%2Fevil.test", "/admin"],
    [{ admin: false }, "/login?redirect=%2Fadmin%2Fsettings", "/dashboard"],
    [{ admin: true, allowed: false }, "/login", undefined],
  ] as const) {
    const f = fixture(options);
    const action = await actionFor("login", f);
    const result = await action(
      request(
        { intent: "verify", email: "coach@example.test", token: "12345678" },
        path,
      ),
    );
    assert.equal(result.data.next, expected);
    assert.deepEqual(
      f.calls,
      options.allowed === false
        ? ["otp", "account"]
        : ["otp", "account", "role"],
    );
    if (options.allowed === false) assert.equal(result.init.status, 403);
  }
});

test("verification actions keep same-origin and method guards before auth", async () => {
  for (const screen of ["login", "admin-signup-verify"]) {
    const f = fixture();
    const action = await actionFor(screen, f);
    await assert.rejects(
      action(
        request(
          { intent: "resend", email: "coach@example.test" },
          "/login",
          "https://evil.test",
        ),
      ),
      (e: any) => e.init.status === 403,
    );
    await assert.rejects(
      action({ request: new Request("https://lestly.test/login") }),
      (e: any) => e.init.status === 405,
    );
    assert.deepEqual(f.calls, []);
  }
});

test("signup verification returns a cookie-bearing confirmed destination only after a valid OTP", async () => {
  const f = fixture();
  const action = await actionFor("admin-signup-verify", f);
  const invalid = await action(
    request({
      intent: "verify",
      email: "coach@example.test",
      token: "abcdefgh",
    }),
  );
  assert.equal(invalid.init.status, 400);
  assert.deepEqual(f.calls, []);
  const valid = await action(
    request({
      intent: "verify",
      email: "coach@example.test",
      token: "12345678",
    }),
  );
  assert.equal(valid.data.verified, true);
  assert.equal(valid.data.next, "/admin/signup/profile");
  assert.match(valid.init.headers.get("Set-Cookie"), /verified=fixture/);
  assert.deepEqual(f.calls, ["otp"]);
});

test("resend failure is retryable and never returns a verified state", async () => {
  for (const code of ["over_email_send_rate_limit", "unexpected_failure"]) {
    const f = fixture({ resendError: { code, message: "provider detail" } });
    const action = await actionFor("login", f);
    const result = await action(
      request({ intent: "resend", email: "coach@example.test" }),
    );
    assert.equal(result.init.status, 400);
    assert.equal(result.data.verified, undefined);
    assert.equal(result.data.sent, undefined);
    assert.match(
      result.data.error,
      code === "over_email_send_rate_limit"
        ? /요청이 너무 많아요/
        : /보내지 못했어요/,
    );
    assert.deepEqual(f.calls, ["resend"]);
  }
});

test("email success returns its confirmed next state with cookies; failure cannot trigger success", async () => {
  for (const screen of ["admin-signup", "forgot-password"]) {
    const f = fixture();
    const action = await actionFor(screen, f);
    const invalid = await action(request({ email: "invalid" }));
    assert.equal(invalid.init.status, 400);
    assert.deepEqual(f.calls, []);
    const result = await action(request({ email: "coach@example.test" }));
    assert.equal(result.data.sent, true);
    assert.equal(result.data.email, "coach@example.test");
    assert.match(result.init.headers.get("Set-Cookie"), /verified=fixture/);
    if (screen === "admin-signup")
      assert.equal(
        result.data.next,
        "/admin/signup/verify?email=coach%40example.test",
      );
    const failing = fixture({ resendError: { code: "unexpected_failure" } });
    const fail = await actionFor(screen, failing);
    const failed = await fail(request({ email: "coach@example.test" }));
    assert.equal(failed.data.sent, undefined);
    assert.equal(failed.init.status, 400);
  }
});

test("blocked password login gives the blocked state without a reset-password suggestion", async () => {
  const f = fixture({ allowed: false });
  const action = await actionFor("login", f);
  const result = await action(
    request({ email: "coach@example.test", password: "password123" }),
  );
  assert.equal(result.data.errorKind, "blocked");
  assert.equal(result.init.status, 403);
  assert.deepEqual(f.calls, ["password", "account"]);
});
