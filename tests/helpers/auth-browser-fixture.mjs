import { createRequestHandler } from "@react-router/express";
import express from "express";
import { EventEmitter, once } from "node:events";
import { data, redirect } from "react-router";

// Every external loader/action boundary is replaced. The built UI, router,
// styles, hydration and timing still run unchanged in the browser.
export async function startAuthFixture() {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://local:local@127.0.0.1:1/test",
    SUPABASE_URL: "http://127.0.0.1:1",
    SUPABASE_ANON_KEY: "fixture",
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
    RESEND_API_KEY: "re_fixture",
    SESSION_SECRET: "fixture",
  });
  const build = await import("../../build/server/index.js");
  const events = [];
  const emitter = new EventEmitter();
  const holds = new Map();
  const failures = new Map();
  let verifiedSession = false;
  const email = "coach@example.test";
  const prefix = "features/auth/screens/";
  const routes = Object.fromEntries(
    Object.entries(build.routes).map(([id, route]) => [
      id,
      {
        ...route,
        module: {
          ...route.module,
          ...(route.module.loader
            ? {
                loader: async (args) => {
                  const url = new URL(args.request.url);
                  if (id === "root") return route.module.loader(args);
                  if (
                    [
                      "core/layouts/public.layout",
                      "public-fullscreen",
                    ].includes(id) &&
                    verifiedSession
                  )
                    return redirect("/admin/signup/profile");
                  if (id === prefix + "admin-signup-verify")
                    return { email: url.searchParams.get("email") || email };
                  if (
                    [
                      prefix + "admin-signup-profile",
                      prefix + "new-password",
                    ].includes(id)
                  )
                    return { email };
                  if (id === prefix + "student-invite")
                    return args.params.token === "invalid"
                      ? { valid: false }
                      : {
                          valid: true,
                          studentName: "오다은",
                          organizationName: "오후의 작업실",
                          expiresAt: "2026-12-15T15:30:00Z",
                          token: "fixture",
                        };
                  if (id === prefix + "social/complete")
                    return {
                      error:
                        url.searchParams.get("kind") === "invite"
                          ? "초대 링크가 만료되었거나 이미 연결된 계정입니다."
                          : url.searchParams.get("kind") === "blocked"
                            ? "이 계정은 이용할 수 없습니다."
                            : "access_denied",
                    };
                  return {};
                },
              }
            : {}),
          ...(route.module.action && id.startsWith(prefix)
            ? {
                action: async (args) => {
                  const url = new URL(args.request.url);
                  const input = Object.fromEntries(
                    await args.request.formData(),
                  );
                  const kind =
                    input.intent ||
                    (id === prefix + "admin-signup"
                      ? "signup-email"
                      : id === prefix + "forgot-password"
                        ? "reset-email"
                        : id.slice(prefix.length));
                  const event = { id, kind, ...input, receivedAt: Date.now() };
                  events.push(event);
                  emitter.emit("action", event);
                  await new Promise((resolve) => setTimeout(resolve, 80));
                  const hold = holds.get(kind);
                  if (hold) {
                    holds.delete(kind);
                    await hold.promise;
                  }
                  event.repliedAt = Date.now();
                  if (failures.has(kind)) {
                    const message = failures.get(kind);
                    failures.delete(kind);
                    return data({ error: message }, { status: 400 });
                  }
                  if (input.intent === "resend")
                    return url.searchParams.has("resendFail")
                      ? data(
                          {
                            error:
                              "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
                          },
                          { status: 400 },
                        )
                      : { sent: true };
                  if (input.intent === "verify") {
                    if (input.token === "12345678") {
                      verifiedSession = true;
                      return { verified: true, next: "/admin/signup/profile" };
                    }
                    return data(
                      {
                        error:
                          "코드가 맞지 않거나 만료됐어요. 다시 입력하거나 새 코드를 받아 주세요.",
                      },
                      { status: 400 },
                    );
                  }
                  if (kind === "signup-email")
                    return {
                      sent: true,
                      email: input.email,
                      next:
                        "/admin/signup/verify?email=" +
                        encodeURIComponent(input.email),
                    };
                  if (id === prefix + "admin-signup-profile")
                    return redirect("/admin/signup/organization");
                  if (kind === "reset-email")
                    return { success: true, sent: true, email: input.email };
                  if (id === prefix + "new-password") return { success: true };
                  if (id === prefix + "login")
                    return url.searchParams.has("unconfirmed")
                      ? data(
                          { verificationEmail: input.email },
                          { status: 400 },
                        )
                      : url.searchParams.has("blocked")
                        ? data(
                            {
                              errorKind: "blocked",
                              error:
                                "탈퇴 처리된 계정입니다. 수업 운영자에게 문의해 주세요.",
                            },
                            { status: 403 },
                          )
                        : data(
                            {
                              errorKind: "credentials",
                              error: "이메일 또는 비밀번호가 맞지 않아요",
                            },
                            { status: 400 },
                          );
                  throw Error("Unexpected auth fixture action " + id);
                },
              }
            : {}),
        },
      },
    ]),
  );
  const app = express();
  app.use(express.static("build/client"));
  app.post("/api/notifications/push-session", (_request, response) =>
    response.json({ success: true }),
  );
  app.use(createRequestHandler({ build: { ...build, routes } }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    events,
    email,
    async waitForAction(kind) {
      const signal = AbortSignal.timeout(8000);
      for (;;) {
        const event = events.find((e) => e.kind === kind);
        if (event) return event;
        await once(emitter, "action", { signal });
      }
    },
    resetSession() {
      verifiedSession = false;
    },
    holdNext(kind) {
      let release;
      const promise = new Promise((resolve) => {
        release = resolve;
      });
      holds.set(kind, { promise });
      return release;
    },
    failNext(
      kind,
      message = "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
    ) {
      failures.set(kind, message);
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

// Push-session reconciliation belongs to a different feature. Resolving this
// background request locally also avoids WebKit reporting a document-unload
// cancellation as an unrelated access-control page error during fast navigation.
export async function isolateBackgroundPush(page) {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const url = new URL(
        input instanceof Request ? input.url : String(input),
        location.href,
      );
      if (url.pathname === "/api/notifications/push-session")
        return Promise.resolve(
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      return originalFetch(input, options);
    };
  });
}
