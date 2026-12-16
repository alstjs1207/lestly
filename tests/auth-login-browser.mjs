// Built-route verification with synthetic data; no live authentication or database.
import { chromium, webkit } from "@playwright/test";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createCookieSessionStorage } from "react-router";

Object.assign(process.env, {
  DATABASE_URL: "postgres://local:local@127.0.0.1:1/test",
  SUPABASE_URL: "http://127.0.0.1:1",
  SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  RESEND_API_KEY: "re_fixture",
  SESSION_SECRET: "fixture",
});
const build = await import("../build/server/index.js");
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
                if (id === "root") {
                  const result = await route.module.loader(args);
                  return {
                    ...result,
                    env: {
                      ...result.env,
                      SHOW_ADMIN_SIGNUP: !url.searchParams.has("noSignup"),
                    },
                  };
                }
                if (id === "features/auth/screens/student-invite")
                  return args.params.token === "invalid"
                    ? { valid: false }
                    : {
                        valid: true,
                        studentName: "오다은",
                        organizationName: "오후의 작업실",
                        token: args.params.token,
                        expiresAt: "2026-12-15T15:30:00Z",
                      };
                if (id === "features/users/layouts/dashboard.layout")
                  return {
                    user: { id: "fixture", user_metadata: {} },
                    organizationName: "오후의 작업실",
                    profileName: "오다은",
                  };
                if (id === "features/admin/layouts/admin.layout")
                  return {
                    user: { name: "관리자" },
                    organizationName: "관리자 작업실",
                    organizationId: "fixture",
                    notificationsEnabled: false,
                    pending: 0,
                    menuCounts: {},
                  };
                if (id === "features/payments/screens/payments")
                  return { payments: [] };
                return {};
              },
            }
          : {}),
        ...(id === "features/auth/screens/login"
          ? {
              action: async (args) => {
                if (new URL(args.request.url).searchParams.has("unconfirmed"))
                  return { verificationEmail: "coach@example.test" };
                return route.module.action(args); // Invalid input exercises the real validation action without a DB.
              },
            }
          : {}),
      },
    },
  ]),
);
const app = express();
app.use(express.static("build/client"));
app.use(createRequestHandler({ build: { ...build, routes } }));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser =
    process.env.PLAYWRIGHT_BROWSER === "webkit"
      ? await webkit.launch()
      : await chromium.launch({
          channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
        });
  const page = await browser.newPage();
  const errors = [];
  const themeWrites = [];
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/api/settings/theme" &&
      request.method() === "POST"
    )
      themeWrites.push(request.url());
  });
  const themeStorage = createCookieSessionStorage({
    cookie: { name: "theme", path: "/" },
  });
  async function saveOppositeTheme(theme) {
    const session = await themeStorage.getSession();
    session.set("theme", theme === "light" ? "dark" : "light");
    const cookie = (await themeStorage.commitSession(session)).split(";")[0];
    await page.context().addCookies([
      {
        name: "theme",
        value: cookie.slice(cookie.indexOf("=") + 1),
        url: base,
      },
    ]);
  }
  page.on("pageerror", (error) => errors.push(error.message));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function open(path) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.locator("main").waitFor();
    // Wait for the app router to hydrate before sending keyboard events.
    await page.waitForFunction(
      () => window.__reactRouterDataRouter?.state.initialized,
    );
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  async function contained() {
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "horizontal page overflow",
    );
    const out = await page
      .locator("main a:visible, main button:visible, main input:visible")
      .evaluateAll(
        (nodes) =>
          nodes
            .filter((el) => !el.closest("[inert]"))
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.left < -1 || r.right > innerWidth + 1).length,
      );
    assert.equal(out, 0, "controls fit the viewport");
  }
  // A first visit has no app preference at all.
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await open("/login");
      await page.waitForFunction(
        (expected) => document.documentElement.classList.contains(expected),
        theme,
      );
      assert.equal(
        await page
          .locator(".concept-login")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
        theme === "light" ? "rgb(245, 244, 239)" : "rgb(23, 20, 19)",
        "first auth visit follows the system without a cookie",
      );
    }
  }
  for (const width of process.env.CAPTURE_ONLY
    ? [390, 1280]
    : [320, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const theme of ["light", "dark"]) {
      console.log(`Checking login ${width}px ${theme}`);
      await page.emulateMedia({ colorScheme: theme });
      await saveOppositeTheme(theme);
      await open(`/login?theme=${theme}`);
      await page.waitForFunction(
        (expected) => document.documentElement.classList.contains(expected),
        theme,
      );
      assert.equal(
        await page
          .locator(".concept-login")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
        theme === "light" ? "rgb(245, 244, 239)" : "rgb(23, 20, 19)",
        "auth uses real system colors even with the opposite saved app theme",
      );
      await contained();
      if (width < 1024) {
        const glow = await page.locator(".login-panel").evaluate((el) => {
          const circle = getComputedStyle(el, "::before");
          return {
            right: circle.right,
            width: circle.width,
            height: circle.height,
            top: circle.top,
            radius: circle.borderRadius,
            filter: circle.filter,
            overflowX: getComputedStyle(el).overflowX,
          };
        });
        assert.deepEqual(
          glow,
          {
            right: "-90px",
            width: "360px",
            height: "360px",
            top: "70px",
            radius: "50%",
            filter: "blur(8px)",
            overflowX: "clip",
          },
          "mobile glow matches the canvas and extends across the right edge without page overflow",
        );
      }
      if (process.env.CAPTURE && [390, 1280].includes(width))
        await page.screenshot({
          path: `/private/tmp/lestly-login-${width}-${theme}.png`,
          fullPage: true,
        });
      assert.equal(
        await page.locator(".login-brand").isVisible(),
        width >= 1024,
      );
      assert.equal(
        await page
          .locator(".login-stack > a svg")
          .evaluate((el) => el.getBoundingClientRect().width),
        18,
      );
      await page
        .getByRole("link", {
          name: width >= 1024 ? "관리자 회원가입하기" : "관리자 회원가입",
          exact: true,
        })
        .waitFor();
      assert.equal(
        await page.locator("#login-email").getAttribute("inert"),
        "",
      );
      if (width < 1024)
        assert(
          await page
            .locator(".login-alternative")
            .evaluate((el) => el.getBoundingClientRect().height > 0),
          "mobile shows the or divider before expansion",
        );
      assert.equal(
        await page
          .locator(".login-email-inner")
          .evaluate((el) => getComputedStyle(el).transform),
        "matrix(1, 0, 0, 1, 0, -8)",
      );
      await page
        .getByRole("button", { name: /이메일 계정으로 로그인/ })
        .focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => {
        const panel = document.querySelector(".login-email");
        return (
          getComputedStyle(panel).opacity === "1" &&
          getComputedStyle(panel.firstElementChild).transform === "none"
        );
      });
      assert.equal(
        await page
          .locator(".login-email")
          .evaluate((el) => getComputedStyle(el).opacity),
        "1",
      );
      assert.equal(
        await page
          .locator(".login-email-inner")
          .evaluate((el) => getComputedStyle(el).transform),
        "none",
      );
      assert.equal(
        await page
          .locator(".login-email")
          .evaluate((el) => getComputedStyle(el).transitionDelay),
        "0s, 0.08s",
      );
      if (width >= 1024) {
        const input = await page.locator("#email").boundingBox();
        const submit = await page.locator(".login-submit").boundingBox();
        const reset = await page
          .getByRole("link", { name: "비밀번호 찾기" })
          .boundingBox();
        assert.equal(input.height, 40);
        assert.equal(submit.height, 38);
        const password = await page.locator("#password").boundingBox();
        assert.equal(
          password.y - input.y - input.height,
          8,
          "web field spacing matches the canvas",
        );
        assert.equal(
          await page
            .locator(".login-submit")
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          theme === "light" ? "rgb(251, 250, 247)" : "rgb(33, 29, 28)",
          "web submit uses canvas card background",
        );
        assert(submit.width < input.width / 2, "compact web submit");
        assert(
          Math.abs(reset.y + reset.height / 2 - submit.y - submit.height / 2) <
            1,
          "reset and submit share a row",
        );
      } else
        assert.equal(
          await page
            .locator(".login-alternative")
            .evaluate((el) => el.getBoundingClientRect().height),
          0,
        );
      await page
        .getByLabel("이메일", { exact: true })
        .fill("coach@example.test");
      await page.getByLabel("비밀번호", { exact: true }).fill("short");
      await contained();
      if (process.env.CAPTURE && width === 390)
        await page.screenshot({
          path: `/private/tmp/lestly-email-${theme}.png`,
          fullPage: true,
        });
      await page.getByRole("button", { name: "로그인", exact: true }).click();
      await page.getByText("비밀번호는 최소 8자 이상이어야 합니다").waitFor();
      const errorBox = await page
        .getByText("비밀번호는 최소 8자 이상이어야 합니다")
        .locator("..")
        .boundingBox();
      assert(errorBox.height > 0, "validation error reserves layout space");
      assert(
        (await page.locator(".login-submit").boundingBox()).y >=
          errorBox.y + errorBox.height,
        "submit stays below the error",
      );
      assert.equal(
        await page
          .getByRole("button", { name: /이메일 계정으로 로그인/ })
          .getAttribute("aria-expanded"),
        "true",
      );
      assert.equal(
        await page.getByLabel("이메일", { exact: true }).inputValue(),
        "coach@example.test",
      );
      assert.equal(
        await page
          .getByRole("link", { name: "비밀번호 찾기" })
          .getAttribute("tabindex"),
        null,
      );
      await page
        .getByRole("button", { name: /이메일 계정으로 로그인/ })
        .click();
      assert.equal(
        await page.locator("#login-email").getAttribute("inert"),
        "",
      );
    }
  }
  // System changes must update the current auth page without persisting an app preference.
  for (const theme of ["light", "dark", "light"]) {
    await page.emulateMedia({ colorScheme: theme });
    await page.waitForFunction(
      (expected) => document.documentElement.classList.contains(expected),
      theme,
    );
    assert.equal(
      await page
        .locator(".concept-login")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      theme === "light" ? "rgb(245, 244, 239)" : "rgb(23, 20, 19)",
    );
  }
  assert.equal(
    themeWrites.length,
    0,
    "auth does not overwrite saved app settings",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await open("/login?unconfirmed");
  await page.getByRole("button", { name: /이메일 계정으로 로그인/ }).click();
  await page.getByLabel("이메일", { exact: true }).fill("coach@example.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.getByRole("button", { name: "인증 코드 받기" }).waitFor();
  assert.equal(
    await page.locator(".login-email").count(),
    0,
    "unconfirmed account replaces the password form",
  );
  await open("/login?noSignup");
  assert.equal(
    await page.getByRole("link", { name: "관리자 회원가입" }).count(),
    0,
  );
  await page.emulateMedia({ colorScheme: "dark" });
  await open("/invite/fixture?theme=dark");
  assert.equal(
    await page
      .locator(".concept-login")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(23, 20, 19)",
  );
  await page.getByText("오다은님, 안녕하세요!").waitFor();
  assert.match(
    await page.locator(".login-invite-cta").innerText(),
    /12\. 16\./,
  ); // Seoul, not UTC 15th.
  assert.equal(
    await page
      .getByRole("link", { name: "카카오로 연결하기" })
      .getAttribute("href"),
    "/auth/social/start/kakao?invite=fixture",
  );
  await contained();
  await open("/invite/invalid");
  await page.getByText("사용할 수 없는 초대 링크입니다").waitFor();
  await open("/dashboard/payments");
  assert(
    await page.locator("html").evaluate((el) => el.classList.contains("light")),
    "authenticated pages keep the saved light theme",
  );
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("lestly:last-organization-name"),
    ),
    "오후의 작업실",
  );
  await page.evaluate(() => window.__reactRouterDataRouter.navigate("/login"));
  await page.getByText("최근 이용한 곳").waitFor();
  assert(
    await page.locator("html").evaluate((el) => el.classList.contains("dark")),
    "returning to login resumes the system theme",
  );
  assert.equal(
    await page
      .locator(".login-panel")
      .evaluate((el) => getComputedStyle(el, "::before").display),
    "none",
    "returning screen has no glow",
  );
  await page.getByRole("button", { name: "다른 곳이에요?" }).click();
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("lestly:last-organization-name"),
    ),
    null,
  );
  await page.getByText("클래스를 위한").waitFor();
  assert.notEqual(
    await page
      .locator(".login-panel")
      .evaluate((el) => getComputedStyle(el, "::before").display),
    "none",
    "default login retains its glow",
  );
  const blocked = await browser.newPage({
    viewport: { width: 320, height: 650 },
  });
  await blocked.addInitScript(() => {
    Object.defineProperty(Storage.prototype, "getItem", {
      value() {
        throw Error("disabled");
      },
    });
    Object.defineProperty(Storage.prototype, "setItem", {
      value() {
        throw Error("disabled");
      },
    });
  });
  await blocked.goto(base + "/login");
  await blocked.getByRole("button", { name: /이메일 계정으로 로그인/ }).click();
  await blocked
    .getByLabel("이메일", { exact: true })
    .fill("still@example.test");
  await blocked.close();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open("/login");
  assert.equal(
    await page
      .locator(".login-track")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  assert.equal(
    await page
      .locator(".login-email")
      .evaluate((el) => getComputedStyle(el).transitionDuration),
    "0s",
  );
  assert.equal(
    await page
      .locator(".login-email-inner")
      .evaluate((el) => getComputedStyle(el).transitionDuration),
    "0s",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal(
    await page
      .locator(".login-track")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    "login-cards-up",
  );
  assert.match(
    await page.locator('link[rel="icon"]').getAttribute("href"),
    /favicon.svg/,
  );
  assert.equal((await page.request.get(base + "/favicon.svg")).status(), 200);
  assert.deepEqual(errors, []);
  console.log(
    "PASS login layouts (320–1440), themes, validation, focus, signup flag, invite expiry, remembered organization, disabled storage and reduced motion",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
