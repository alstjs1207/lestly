import { chromium, webkit } from "@playwright/test";
import assert from "node:assert/strict";

import {
  isolateBackgroundPush,
  startAuthFixture,
} from "./helpers/auth-browser-fixture.mjs";

const fixture = await startAuthFixture();
let browser;
try {
  const safari = process.env.PLAYWRIGHT_BROWSER === "webkit";
  browser = safari
    ? await webkit.launch()
    : await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await isolateBackgroundPush(page);
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === fixture.base
      ? route.continue()
      : route.abort(),
  );
  async function open(path) {
    fixture.resetSession();
    if (safari) await page.waitForLoadState("networkidle");
    await page.goto(fixture.base + path, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => window.__reactRouterDataRouter?.state.initialized,
    );
    await page.evaluate(() => {
      window.__motionEvents = [];
      const previous = {};
      const record = () => {
        for (const [kind, selector] of [
          ["email", ".auth-email"],
          ["code", ".auth-verification"],
        ]) {
          const element = document.querySelector(selector);
          const state = element?.getAttribute("data-state");
          if (state && previous[kind] !== state) {
            previous[kind] = state;
            window.__motionEvents.push({
              kind,
              state,
              time: performance.now(),
              absolute: performance.timeOrigin + performance.now(),
            });
          }
        }
      };
      new MutationObserver(record).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-state"],
      });
      record();
      window.__reactRouterDataRouter.subscribe((state) =>
        window.__motionEvents.push({
          kind: "route",
          path: state.location.pathname,
          time: performance.now(),
        }),
      );
    });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
  }
  async function sample(selector, animationId, time) {
    return page
      .locator(selector)
      .first()
      .evaluate(
        (element, { animationId, time }) => {
          const animation = element
            .getAnimations()
            .find((a) => a.id === animationId);
          if (!animation) return null;
          animation.pause();
          animation.currentTime = time;
          const css = getComputedStyle(element);
          const matrix = new DOMMatrixReadOnly(
            css.transform === "none" ? undefined : css.transform,
          );
          return {
            x: matrix.m41,
            y: matrix.m42,
            scale: matrix.m11,
            opacity: Number(css.opacity),
            duration: animation.effect.getTiming().duration,
            delay: animation.effect.getTiming().delay,
          };
        },
        { animationId, time },
      );
  }
  async function finishAnimations() {
    await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.id)
        .forEach((a) => a.finish()),
    );
  }
  async function capture(name) {
    if (process.env.CAPTURE)
      await page.screenshot({
        path: `/private/tmp/lestly-motion-${safari ? "webkit" : "chrome"}-${name}.png`,
        fullPage: true,
      });
  }
  async function motionEvents() {
    return page.evaluate(() => window.__motionEvents);
  }

  await open("/admin/signup");
  const input = page.getByRole("textbox", { name: "이메일", exact: true });
  const labelBefore = await page.locator(".auth-email-label").boundingBox();
  await input.focus();
  const labelFrame = await sample(".auth-email-label", "email-label", 100);
  assert(labelFrame && labelFrame.scale > 0.65 && labelFrame.scale < 1);
  await finishAnimations();
  const labelAfter = await page.locator(".auth-email-label").boundingBox();
  assert(
    Math.abs(labelAfter.height / labelBefore.height - 0.7) < 0.03,
    "floating label scales to 70%",
  );
  assert(
    Math.abs(
      labelAfter.y +
        labelAfter.height / 2 -
        labelBefore.y -
        labelBefore.height / 2 +
        13,
    ) < 1,
    "floating label moves up 13px",
  );
  await input.fill("kim");
  const glyphs = page.locator(".auth-email-glyph");
  const entry = await glyphs.nth(0).evaluate((el) => {
    const a = el.getAnimations()[0];
    a.pause();
    a.currentTime = 100;
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return {
      y: m.m42,
      duration: a.effect.getTiming().duration,
      delay: a.effect.getTiming().delay,
    };
  });
  assert.equal(entry.duration, 500);
  assert(entry.y > 0 && entry.y < 14);
  const stagger = await glyphs
    .nth(1)
    .evaluate((el) => el.getAnimations()[0].effect.getTiming().delay);
  assert.equal(stagger, 18, "pasted letters enter 18ms apart");
  await finishAnimations();
  await input.fill("kim@ohu.studio");
  await input.evaluate((el) => el.setSelectionRange(3, 3));
  await page.keyboard.insertText("a");
  assert.equal(
    await input.inputValue(),
    "kima@ohu.studio",
    "native middle editing survives the decorative letters",
  );
  await input.press("ArrowLeft");
  assert.equal(await input.evaluate((el) => el.selectionStart), 3);
  await input.evaluate((el) => el.setSelectionRange(0, 4));
  await page.waitForFunction(
    () =>
      document.querySelector(".auth-email").getAttribute("data-overlay") ===
      "false",
  );
  await page.keyboard.insertText("coach");
  assert.equal(await input.inputValue(), "coach@ohu.studio");
  await input.dispatchEvent("compositionstart");
  await page.waitForFunction(
    () =>
      document.querySelector(".auth-email").getAttribute("data-overlay") ===
      "false",
  );
  await input.dispatchEvent("compositionend", { data: "" });
  await input.fill("long.address.".repeat(6) + "@example.test");
  assert.equal(
    await input.inputValue(),
    "long.address.".repeat(6) + "@example.test",
  );
  assert.equal(
    await page.locator(".auth-email-visual").count(),
    0,
    "long addresses remain native and immediately visible",
  );
  await input.fill("invalid-address");
  const requestsBeforeInvalid = fixture.events.length;
  await page.getByRole("button", { name: "인증 코드 받기" }).click();
  await page
    .getByRole("alert")
    .getByText("이메일 형식을 확인해 주세요")
    .waitFor();
  assert.equal(
    fixture.events.length,
    requestsBeforeInvalid,
    "invalid address never reaches auth",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    () =>
      document.querySelector(".auth-email-box").getAnimations().length === 0,
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await input.fill("coach@example.test");
  assert.equal(
    await page.getByRole("alert").count(),
    0,
    "editing immediately clears the format error",
  );
  const releaseEmail = fixture.holdNext("signup-email");
  await input.press("Enter");
  await input.press("Enter");
  await page.locator('.auth-email[data-state="sending"]').waitFor();
  await page.waitForTimeout(900);
  assert.equal(
    await page.getByText("코드를 보냈어요", { exact: true }).count(),
    0,
    "no optimistic success before a server reply",
  );
  assert.equal(
    fixture.events.filter((e) => e.kind === "signup-email").length,
    1,
    "pending email cannot be sent twice",
  );
  releaseEmail();
  await page.getByText("코드를 보냈어요", { exact: true }).waitFor();
  const fill = await sample(
    ".auth-email-success-fill",
    "email-confirm-fill",
    80,
  );
  assert(
    fill && fill.scale > 0 && fill.scale < 1,
    "server-confirmed lime fill grows across the field",
  );
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).waitFor();
  let log = await motionEvents();
  const emailConfirmed = log.find(
    (e) => e.kind === "email" && e.state === "confirmed",
  );
  const codeRoute = log.find(
    (e) => e.kind === "route" && e.path === "/admin/signup/verify",
  );
  assert(
    codeRoute.time - emailConfirmed.time >= 780 &&
      codeRoute.time - emailConfirmed.time < 1600,
    "email success remains for 800ms before navigation",
  );

  const releaseCode = fixture.holdNext("verify");
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).fill("12345678");
  await page.locator('.auth-verification[data-state="checking"]').waitFor();
  const codeEvent = await fixture.waitForAction("verify");
  log = await motionEvents();
  const queued = log.find((e) => e.kind === "code" && e.state === "queued");
  assert(
    codeEvent.receivedAt - queued.absolute >= 240,
    "verification request starts after the 250ms input pause",
  );
  const digit = await sample(".auth-code-digit", "code-digit-0", 0);
  assert(
    digit && Math.abs(digit.y + 14) < 0.1,
    "code digits start 14px above the cell",
  );
  const shape = await page.locator(".auth-otp").evaluate((group) => {
    const animations = group.getAnimations();
    const merge = animations.find((a) => a.id === "code-merge");
    merge.pause();
    merge.currentTime = 0;
    const initial = Number.parseFloat(getComputedStyle(group).columnGap);
    merge.currentTime = 160;
    const midway = Number.parseFloat(getComputedStyle(group).columnGap);
    merge.finish();
    const cells = [...group.children].map((el) => el.getBoundingClientRect());
    const digits = [...group.querySelectorAll(".auth-code-digit")].map((el) =>
      el.getBoundingClientRect(),
    );
    const bounds = group.getBoundingClientRect();
    return {
      centered:
        Math.abs(
          (digits[0].left + digits[7].right) / 2 -
            bounds.left -
            bounds.width / 2,
        ) < 1.2,
      digitGap: digits[1].left - digits[0].right,
      initial,
      midway,
      final: Number.parseFloat(getComputedStyle(group).columnGap),
      touching: cells
        .slice(1)
        .every((r, i) => Math.abs(r.left - cells[i].right) < 1),
      digits: group.querySelectorAll(".auth-code-digit").length,
    };
  });
  assert.equal(shape.initial, 6);
  assert(shape.midway >= 0 && shape.midway < shape.initial);
  assert.equal(shape.final, 0);
  assert(
    shape.touching,
    "the real eight cells merge, rather than being covered",
  );
  assert.equal(shape.digits, 8);
  assert(shape.centered, "merged numbers stay centered in the pill");
  assert(
    Math.abs(shape.digitGap - 14) < 1,
    "merged numbers keep the canvas 14px spacing",
  );
  const spinner = await page.locator(".auth-code-spinner").boundingBox();
  const lastDigit = await page.locator(".auth-code-digit").last().boundingBox();
  assert(
    spinner.x > lastDigit.x + lastDigit.width,
    "loading indicator does not cover the last digit",
  );
  assert.equal(await page.getByText("확인됐어요", { exact: true }).count(), 0);
  await finishAnimations();
  await capture("merged-code");
  releaseCode();
  await page.getByText("확인됐어요", { exact: true }).waitFor();
  await page.getByLabel("이름", { exact: true }).waitFor();
  log = await motionEvents();
  const verified = log.find((e) => e.kind === "code" && e.state === "verified");
  const profileRoute = log.find(
    (e) => e.kind === "route" && e.path === "/admin/signup/profile",
  );
  assert(
    profileRoute.time - verified.time >= 780 &&
      profileRoute.time - verified.time < 1600,
    "verified success remains for 800ms",
  );
  assert.equal(
    await page.locator(".auth-eye").first().isVisible(),
    false,
    "mobile uses its own password design",
  );
  await page.getByLabel("비밀번호", { exact: true }).fill("aaaaaaaa");
  await page
    .locator(".auth-password-mobile-hint")
    .getByText("8자 이상", { exact: true })
    .waitFor();
  await page.getByLabel("비밀번호 확인", { exact: true }).fill("aaaaaaaa");
  await page
    .locator(".auth-password-mobile-hint")
    .getByText("일치해요", { exact: true })
    .waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel("비밀번호", { exact: true }).fill("");
  await page.getByLabel("비밀번호", { exact: true }).fill("Sunset2026!");
  const bars = await page
    .locator(".auth-password-bars")
    .first()
    .locator("i > span")
    .evaluateAll((elements) =>
      elements.map((el) => ({
        delay: el
          .getAnimations()
          .find((a) => a.id.startsWith("password-bar-"))
          ?.effect.getTiming().delay,
        frames: el
          .getAnimations()
          .find((a) => a.id.startsWith("password-bar-"))
          ?.effect.getKeyframes().length,
      })),
    );
  assert.deepEqual(
    bars.map((b) => b.delay),
    [0, 60, 120, 180],
  );
  assert(
    bars.every((b) => b.frames > 2),
    "strength bars follow the sampled spring with 60ms stagger",
  );
  await page
    .getByRole("button", { name: "비밀번호 보기", exact: true })
    .click();
  const pupil = await sample(".auth-eye .pupil", "password-pupil", 80);
  assert(pupil && pupil.scale > 0.5 && pupil.scale < 1.1);
  assert.equal(
    await page.getByLabel("비밀번호", { exact: true }).getAttribute("type"),
    "text",
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await open("/admin/signup/verify?email=coach@example.test");
  const releaseBadCode = fixture.holdNext("verify");
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).fill("00000000");
  await page.locator('.auth-verification[data-state="checking"]').waitFor();
  await finishAnimations();
  releaseBadCode();
  await page
    .getByRole("alert")
    .getByText(/코드가 맞지/)
    .waitFor();
  const shake = await page.locator(".auth-code-wrap").evaluate((el) => {
    const animation = el.getAnimations()[0];
    animation.pause();
    const frames = animation.effect.getKeyframes();
    return {
      duration: animation.effect.getTiming().duration,
      positions: frames.map((f) => new DOMMatrixReadOnly(f.transform).m41),
    };
  });
  assert.equal(shake.duration, 400);
  assert.deepEqual(shake.positions, [0, -8, 8, -8, 8, -8, 8, 0]);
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
  await finishAnimations();

  await open("/login?unconfirmed");
  await page.getByRole("button", { name: /이메일 계정으로 로그인/ }).click();
  await page.getByLabel("이메일", { exact: true }).fill(fixture.email);
  await page.getByLabel("비밀번호", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.getByRole("button", { name: "인증 코드 받기" }).click();
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).waitFor();
  await page
    .getByRole("heading", { name: "메일로 받은 코드를 입력해요" })
    .waitFor();
  await page
    .locator(".auth-verification-heading")
    .getByText(fixture.email, { exact: true })
    .waitFor();
  const back = new URL(
    await page
      .getByRole("link", { name: /다른 계정으로 로그인/ })
      .getAttribute("href"),
    fixture.base,
  );
  assert.equal(back.pathname, "/login");
  assert(back.searchParams.has("unconfirmed"));
  await open("/auth/social/complete/kakao");
  assert.equal(
    await page
      .getByRole("link", { name: "카카오로 다시 시도" })
      .getAttribute("href"),
    "/auth/social/start/kakao",
  );
  await open("/login?blocked");
  await page.getByRole("button", { name: /이메일 계정으로 로그인/ }).click();
  await page.getByLabel("이메일", { exact: true }).fill(fixture.email);
  await page.getByLabel("비밀번호", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.getByRole("alert").getByText("로그인할 수 없어요").waitFor();
  assert.equal(
    await page
      .getByRole("alert")
      .getByRole("link", { name: "비밀번호 찾기" })
      .count(),
    0,
  );
  await open("/auth/forgot-password/reset");
  assert.equal(await page.locator(".auth-mobile-count").isVisible(), false);
  assert.equal(await page.locator(".auth-kakao-mobile").isVisible(), true);
  await page.getByLabel("이메일", { exact: true }).fill(fixture.email);
  await page.getByRole("button", { name: "재설정 링크 보내기" }).click();
  await page.getByRole("heading", { name: "메일을 보냈어요" }).waitFor();
  fixture.failNext("reset-email");
  await page.getByRole("button", { name: "메일 다시 보내기" }).click();
  await page.getByRole("alert").waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "메일을 보냈어요" }).count(),
    1,
  );
  assert.equal(await page.getByText(fixture.email, { exact: true }).count(), 1);
  assert(
    await page.getByRole("button", { name: "메일 다시 보내기" }).isEnabled(),
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await open("/admin/signup");
  await page.getByLabel("이메일", { exact: true }).fill("coach@example.test");
  assert.equal(await page.locator(".auth-email-visual").count(), 0);
  await page.getByRole("button", { name: "인증 코드 받기" }).click();
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).waitFor();
  const reduceHold = fixture.holdNext("verify");
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).fill("00000000");
  await page.locator('.auth-verification[data-state="checking"]').waitFor();
  assert.equal(
    await page
      .locator(".auth-otp")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
    0,
  );
  reduceHold();
  await page.getByRole("alert").waitFor();
  assert.equal(
    await page
      .locator(".auth-code-wrap")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
    0,
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const switchHold = fixture.holdNext("verify");
  await page.getByRole("textbox", { name: "8자리 인증 코드" }).fill("00000000");
  await page.locator('.auth-verification[data-state="checking"]').waitFor();
  assert(
    await page
      .locator(".auth-otp")
      .evaluate((el) => el.getAnimations({ subtree: true }).length > 0),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    () =>
      document.querySelector(".auth-otp").getAnimations({ subtree: true })
        .length === 0,
  );
  switchHold();
  await page.getByRole("alert").waitFor();
  await capture("reduced-error");
  assert.deepEqual(errors, []);
  console.log(
    "PASS canvas fidelity: actual spring frames, 18ms letters, native editing/IME fallback, server-gated email fill, 250ms code request, merging geometry, 800ms transitions, 400ms shake, password springs, responsive states, retry and reduced motion",
  );
} finally {
  await browser?.close();
  await fixture.close();
}
