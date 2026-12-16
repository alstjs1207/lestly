// Built authentication UI with isolated external boundaries.
import { chromium, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { createCookieSessionStorage } from "react-router";

import {
  isolateBackgroundPush,
  startAuthFixture,
} from "./helpers/auth-browser-fixture.mjs";

const fixture = await startAuthFixture();
const { base, events, email } = fixture;
let browser;
try {
  browser =
    process.env.PLAYWRIGHT_BROWSER === "webkit"
      ? await webkit.launch()
      : await chromium.launch({
          channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
        });
  const page = await browser.newPage();
  await isolateBackgroundPush(page);
  page.setDefaultTimeout(8000);
  const errors = [];
  const themeWrites = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (
      new URL(r.url()).pathname === "/api/settings/theme" &&
      r.method() === "POST"
    )
      themeWrites.push(r.url());
  });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  async function open(path) {
    fixture.resetSession();
    // Complete deferred route discovery before replacing the document. WebKit
    // otherwise reports aborted modulepreload requests as page errors.
    if (process.env.PLAYWRIGHT_BROWSER === "webkit")
      await page.waitForLoadState("networkidle");
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.locator("main").waitFor();
    await page.waitForFunction(
      () => window.__reactRouterDataRouter?.state.initialized,
    );
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  async function contained() {
    const result = await page.evaluate(() => {
      const faults = [];
      if (document.documentElement.scrollWidth > innerWidth)
        faults.push("page overflow");
      for (const el of document.querySelectorAll(
        'input:not([type="hidden"]), textarea, main button, main a',
      )) {
        const r = el.getBoundingClientRect();
        if (
          r.width &&
          r.height &&
          !el.closest("[inert]") &&
          (r.left < -1 || r.right > innerWidth + 1)
        )
          faults.push(el.id || el.textContent);
      }
      return faults;
    });
    assert.deepEqual(result, [], page.url());
  }
  const storage = createCookieSessionStorage({
    cookie: { name: "theme", path: "/" },
  });
  const screens = [
    "/admin/signup",
    "/admin/signup/verify?email=" + email,
    "/admin/signup/profile",
    "/admin/signup/organization",
    "/auth/forgot-password/reset",
    "/auth/forgot-password/create",
    "/invite/fixture",
    "/invite/invalid",
    "/auth/social/complete/kakao",
    "/auth/social/complete/kakao?kind=invite",
    "/auth/social/complete/kakao?kind=blocked",
  ];
  for (const width of process.env.SKIP_LAYOUT
    ? []
    : [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      const session = await storage.getSession();
      session.set("theme", theme === "light" ? "dark" : "light");
      const cookie = (await storage.commitSession(session)).split(";")[0];
      await page.context().addCookies([
        {
          name: "theme",
          value: cookie.slice(cookie.indexOf("=") + 1),
          url: base,
        },
      ]);
      await page.emulateMedia({ colorScheme: theme });
      for (const path of screens) {
        console.log("Checking", width, theme, path);
        await open(path);
        await page.waitForFunction(
          (t) => document.documentElement.classList.contains(t),
          theme,
        );
        assert.equal(
          await page
            .locator(".concept-login")
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          theme === "light" ? "rgb(245, 244, 239)" : "rgb(23, 20, 19)",
        );
        await contained();
        assert.equal(
          await page.locator('nav[aria-label="메인 메뉴"]').count(),
          0,
        );
        if (path === "/admin/signup/profile") {
          assert.equal(
            await page
              .locator("#terms")
              .evaluate((el) => el.getBoundingClientRect().height),
            20,
            "checkbox keeps canvas size",
          );
          assert.equal(
            await page
              .locator(".auth-password-box input")
              .first()
              .evaluate((el) => getComputedStyle(el).backgroundColor),
            "rgba(0, 0, 0, 0)",
            "password uses its enclosing canvas field",
          );
          await page.getByLabel("이름", { exact: true }).fill("김하린");
          await page.getByLabel("비밀번호", { exact: true }).fill("Sunset2026");
          await page
            .getByLabel("비밀번호 확인", { exact: true })
            .fill("Sunset2026");
          assert(
            await page
              .getByRole("button", { name: "다음", exact: true })
              .isEnabled(),
          );
        }
        if (
          process.env.CAPTURE &&
          [390, 1440].includes(width) &&
          [
            "/admin/signup/profile",
            "/admin/signup/organization",
            "/auth/social/complete/kakao?kind=invite",
          ].includes(path)
        )
          await page.waitForTimeout(450),
            await page.screenshot({
              path: `/private/tmp/lestly-auth-${width}-${theme}-${path.includes("profile") ? "profile" : path.includes("organization") ? "organization" : "invite-error"}.png`,
              fullPage: true,
            });
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await open("/admin/signup");
  assert(
    await page.getByRole("button", { name: "인증 코드 받기" }).isDisabled(),
  );
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("이메일", { exact: true }).press("Enter");
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).waitFor();
  const before = events.filter((e) => e.intent === "verify").length;
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).fill("00000000");
  await page
    .getByRole("alert")
    .getByText(/코드가 맞지/)
    .waitFor();
  assert.equal(
    await page.getByRole("textbox", { name: "8자리 인증 코드" }).inputValue(),
    "",
  );
  assert.equal(
    await page
      .getByRole("textbox", { name: "8자리 인증 코드" })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(
    events.filter((e) => e.intent === "verify").length,
    before + 1,
    "one automatic verification per complete code",
  );
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).fill("12345678");
  await page.getByText("확인됐어요", { exact: true }).waitFor();
  await page.getByLabel("이름", { exact: true }).waitFor();
  const next = page.getByRole("button", { name: "다음", exact: true });
  assert(await next.isDisabled());
  await page.getByLabel("이름", { exact: true }).fill("김하린");
  await page.getByLabel("비밀번호", { exact: true }).fill("aaaaaaaa");
  await page.getByLabel("비밀번호 확인", { exact: true }).fill("different");
  assert(await next.isDisabled());
  await page.getByLabel("비밀번호 확인", { exact: true }).fill("aaaaaaaa");
  assert(
    await next.isEnabled(),
    "password strength is only a hint; eight characters remain valid",
  );
  await page.setViewportSize({ width: 1440, height: 844 });
  await page
    .getByRole("button", { name: "비밀번호 보기", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("비밀번호", { exact: true }).getAttribute("type"),
    "text",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(
    () => document.getElementById("password").type === "password",
  );
  await page.locator("#terms").uncheck();
  assert(await next.isDisabled());
  await page.locator("#terms").check();
  await next.click();
  await page.getByLabel("업체 이름", { exact: true }).fill("새 작업실");
  await page.getByLabel("소개", { exact: false }).fill("마포의 작은 화실");
  await page
    .locator(".auth-preview-card:visible")
    .getByText("새 작업실", { exact: true })
    .waitFor();
  assert(
    await page
      .getByRole("button", { name: "시작하기", exact: true })
      .isEnabled(),
  );
  await contained();
  await open("/auth/forgot-password/reset");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByRole("button", { name: "재설정 링크 보내기" }).click();
  await page.getByRole("heading", { name: "메일을 보냈어요" }).waitFor();
  await page.getByText(email, { exact: true }).waitFor();
  await page.getByRole("button", { name: "메일 다시 보내기" }).click();
  await page.getByRole("heading", { name: "메일을 보냈어요" }).waitFor();
  await open("/auth/forgot-password/create");
  await page.getByLabel("새 비밀번호", { exact: true }).fill("password123");
  await page
    .getByLabel("새 비밀번호 확인", { exact: true })
    .fill("password123");
  await page
    .getByRole("button", { name: "비밀번호 변경", exact: true })
    .click();
  await page.getByRole("heading", { name: "비밀번호를 바꿨어요" }).waitFor();
  await page.getByRole("button", { name: "로그인하러 가기" }).waitFor();
  await open("/login?unconfirmed");
  await page.getByRole("button", { name: /이메일 계정으로 로그인/ }).click();
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.getByRole("button", { name: "인증 코드 받기" }).click();
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).waitFor();
  assert(
    await page
      .getByRole("button", { name: /인증 코드 재발송|코드 다시 받기/ })
      .isDisabled(),
  );
  await page.evaluate(() => {
    const wallTime = Date.now;
    Date.now = () => wallTime() + 61000;
  });
  assert(
    await page
      .getByRole("button", { name: /^(인증 코드 재발송|코드 다시 받기)$/ })
      .isEnabled(),
  );
  await page
    .getByRole("button", { name: /^(인증 코드 재발송|코드 다시 받기)$/ })
    .click();
  await page.getByText(/새 코드를 보냈어요/).waitFor();
  await page
    .getByRole("button", {
      name: /(인증 코드 재발송|코드 다시 받기) (1:00|0:59)/,
    })
    .waitFor();
  assert(
    await page
      .getByRole("button", { name: /인증 코드 재발송|코드 다시 받기/ })
      .isDisabled(),
  );
  await open("/login?unconfirmed&resendFail");
  await page.getByRole("button", { name: /이메일 계정으로 로그인/ }).click();
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.getByRole("button", { name: "인증 코드 받기" }).click();
  await page.getByRole("alert").waitFor();
  assert(
    await page.getByRole("button", { name: "인증 코드 받기" }).isEnabled(),
    "failed send permits retry",
  );
  for (const theme of ["light", "dark", "light"]) {
    await page.emulateMedia({ colorScheme: theme });
    await page.waitForFunction(
      (t) => document.documentElement.classList.contains(t),
      theme,
    );
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open("/admin/signup/profile");
  assert.equal(
    await page
      .locator(".auth-eye .pupil")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
    "0s",
  );
  assert.equal(themeWrites.length, 0);
  assert.deepEqual(errors, []);
  console.log(
    `PASS auth flows: ${process.env.SKIP_LAYOUT ? 0 : 110} layout/theme cases, signup/reset, OTP success/failure/resend, password hints, preview, system changes and reduced motion`,
  );
} finally {
  await browser?.close();
  await fixture.close();
}
