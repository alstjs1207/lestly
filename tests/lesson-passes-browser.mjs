// Built production route modules and CSS; all loaders/writes use local fixtures.
import { chromium, webkit } from "@playwright/test";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";

Object.assign(process.env, {
  DATABASE_URL: "postgres://local:local@127.0.0.1:1/test",
  SUPABASE_URL: "http://127.0.0.1:1",
  SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  RESEND_API_KEY: "re_fixture",
  SESSION_SECRET: "fixture",
});
const build = await import("../build/server/index.js");
const org = "10000000-0000-4000-8000-000000000001";
const id = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const today = "2026-12-24";
const people = Array.from({ length: 55 }, (_, i) => ({
  id: id(i + 1),
  name: `수강생 ${String(i + 1).padStart(2, "0")}`,
  phone: `0101234${String(i).padStart(4, "0")}`,
  state: "NORMAL",
  role: "STUDENT",
}));
const programs = [
  { program_id: 1, title: "수채화 정규반", status: "ACTIVE" },
  { program_id: 2, title: "드로잉 기초", status: "ACTIVE" },
];
const templates = [
  {
    template_id: id(80),
    name: "수채화 정규반 수강권",
    credits: 8,
    valid_months: 2,
    program_ids: [1],
    archived: false,
    version: 0,
  },
];
const passes = people.slice(0, 34).map((p, i) => ({
  pass_id: id(100 + i),
  student_id: p.id,
  name: i === 1 ? "드로잉 기초 수강권" : "수채화 정규반 수강권",
  initial_credits: i === 2 ? 60 : 8,
  total_credits: i === 2 ? 60 : 8,
  remaining: i === 2 ? 52 : i % 4 === 0 ? 0 : 3,
  reserved: i % 4 === 0 ? 3 : 2,
  used: 3,
  starts_on: i === 4 ? "2027-01-01" : "2026-12-01",
  expires_on: i === 3 ? "2026-12-20" : i === 5 ? "2026-12-30" : "2027-02-03",
  program_ids: [i === 1 ? 2 : 1],
  cancelled_at: i === 6 ? today : null,
  version: 0,
  created_at: "2026-12-01T00:00:00Z",
  usable: i !== 3 && i !== 4 && i !== 6 && i % 4 !== 0,
  issue_reason: "신규 결제",
  internal_note: "관리자 전용 메모",
  issued_by: people[0].id,
}));
const events = [
  {
    event_id: 1,
    kind: "ISSUE",
    delta: 8,
    recorded_at: "2026-12-01T00:00:00Z",
    allocation_id: null,
    schedule: null,
    reason: "신규 결제",
  },
  {
    event_id: 2,
    kind: "DEBIT",
    delta: -1,
    recorded_at: "2026-12-02T00:00:00Z",
    allocation_id: "allocation",
    allocation_closed: true,
    schedule: {
      schedule_id: 1,
      program_id: 1,
      start_time: "2026-12-25T06:00:00Z",
    },
  },
  {
    event_id: 3,
    kind: "CANCEL",
    delta: 0,
    recorded_at: "2026-12-03T00:00:00Z",
    allocation_id: "allocation",
    allocation_closed: true,
    schedule: {
      schedule_id: 1,
      program_id: 1,
      start_time: "2026-12-25T06:00:00Z",
    },
  },
];
let impactCount = 2,
  manageConflict = true,
  issueFail = true;
const requests = [];
const impact = () => ({
  cancel_count: impactCount,
  token: `token-${impactCount}`,
  in_progress: false,
  schedules: Array.from({ length: impactCount }, (_, i) => ({
    id: i + 1,
    start_time: `2027-01-${String(i + 1).padStart(2, "0")}T06:00:00Z`,
    attendance_version: 0,
  })),
});
const routes = Object.fromEntries(
  Object.entries(build.routes).map(([key, r]) => [
    key,
    {
      ...r,
      module: {
        ...r.module,
        ...(key !== "root" && r.module.loader
          ? {
              loader: async ({ request, params }) => {
                if (key === "features/admin/layouts/admin.layout")
                  return {
                    user: { name: "관리자" },
                    organizationId: org,
                    organizationName: "오후의 작업실",
                    notificationsEnabled: false,
                    pending: 0,
                  };
                if (key === "features/users/layouts/dashboard.layout")
                  return {
                    user: { user_metadata: {} },
                    organizationName: "오후의 작업실",
                    profileName: "서연",
                    hasLessonPasses: true,
                  };
                if (key === "features/lesson-passes/admin-screen")
                  return {
                    organizationId: org,
                    today,
                    view: params.passView ?? "list",
                    people,
                    programs,
                    templates,
                    passes,
                    events,
                  };
                if (key === "features/lesson-passes/member-screen")
                  return {
                    organizationId: org,
                    today,
                    passes: passes
                      .slice(0, 7)
                      .map(
                        ({ internal_note, issue_reason, issued_by, ...p }) => p,
                      ),
                    programs,
                    events: events.map(({ reason, ...e }) => e),
                    selected: params.passId
                      ? passes.find((p) => p.pass_id === params.passId)
                      : null,
                    organizations: [],
                    canBook: true,
                  };
                if (key === "features/lesson-passes/api/admin")
                  return Response.json({ success: true, result: impact() });
                return {};
              },
            }
          : {}),
        ...(r.module.action
          ? {
              action: async ({ request }) => {
                if (key === "features/lesson-passes/api/admin") {
                  const body = await request.json();
                  requests.push(body);
                  if (body.operation === "issue" && issueFail) {
                    issueFail = false;
                    return Response.json(
                      {
                        success: false,
                        error: "저장하지 못했어요. 다시 시도해 주세요",
                      },
                      { status: 503 },
                    );
                  }
                  if (body.operation === "manage" && manageConflict) {
                    manageConflict = false;
                    impactCount = 3;
                    passes.find((p) => p.pass_id === body.pass_id).version++;
                    return Response.json(
                      {
                        success: false,
                        error:
                          "수강권이 변경되었습니다. 최신 정보를 확인해 주세요.",
                        code: "lesson_pass_conflict",
                      },
                      { status: 409 },
                    );
                  }
                  return Response.json({
                    success: true,
                    result: body.operation === "issue" ? [id(999)] : {},
                  });
                }
                return new Response(null, { status: 405 });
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
const origin = `http://127.0.0.1:${server.address().port}`;
const output =
  process.env.LESSON_PASS_ARTIFACTS ??
  "/private/tmp/lestly-lesson-passes-browser";
await mkdir(output, { recursive: true });
try {
  for (const [engine, name] of [
    [chromium, "chromium"],
    [webkit, "webkit"],
  ]) {
    impactCount = 2;
    manageConflict = true;
    const browser = await engine.launch(
      name === "chromium"
        ? { channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome" }
        : {
            ...(process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE
              ? { executablePath: process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE }
              : {}),
          },
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 950 },
      });
      page.setDefaultTimeout(10000);
      // Keep the unrelated global push-session reconciliation fully local.
      await page.addInitScript(() => {
        const original = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = new URL(
            input instanceof Request ? input.url : String(input),
            location.href,
          );
          if (url.pathname === "/api/notifications/push-session")
            return Promise.resolve(new Response(null, { status: 204 }));
          return original(input, init);
        };
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/api/notifications/push-session")
          return route.fulfill({ status: 204 });
        return url.origin === origin ? route.continue() : route.abort();
      });
      const fits = async () =>
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "page must fit viewport",
        );
      await page.goto(origin + "/admin/lesson-passes");
      await page.locator(".lp-pass-row").first().waitFor();
      assert.equal(await page.locator(".lp-pass-row").count(), 20);
      await fits();
      await page.screenshot({
        path: `${output}/${name}-desktop-list.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: /곧 만료/ }).click();
      assert.equal(await page.locator(".lp-pass-row").count(), 1);
      await page.getByRole("button", { name: /^전체/ }).click();
      await page
        .locator(".lp-head")
        .getByRole("link", { name: "수강권 발급" })
        .click();
      await page.locator(".lp-options button").first().click();
      await page.locator(".lp-person-list input").nth(0).check();
      await page.locator(".lp-person-list input").nth(1).check();
      await page
        .locator(".lp-issue-main")
        .getByRole("link", { name: "양식 관리" })
        .click();
      await page.waitForURL("**/templates");
      await page.goBack();
      assert.equal(
        await page.locator(".lp-person-list input:checked").count(),
        2,
      );
      assert.equal(
        await page.locator(".lp-issue input[type=date]").last().inputValue(),
        "2027-02-24",
      );
      for (let i = 2; i < 50; i++)
        await page.locator(".lp-person-list input").nth(i).check();
      await page.locator(".lp-person-list input").nth(50).click();
      assert.equal(
        await page.locator(".lp-person-list input:checked").count(),
        50,
      );
      assert.ok((await page.getByRole("alert").innerText()).includes("50명"));
      issueFail = true;
      await page.getByRole("button", { name: "50명에게 발급" }).click();
      await page
        .getByRole("alert")
        .filter({ hasText: "저장하지 못했어요" })
        .waitFor();
      await page.getByRole("button", { name: "50명에게 발급" }).click();
      await page.waitForURL("**/admin/lesson-passes");
      const issues = requests.filter((r) => r.operation === "issue");
      assert.equal(issues.at(-1).request_key, issues.at(-2).request_key);
      assert.equal(issues.at(-1).values.student_ids.length, 50);
      await page.goto(origin + "/admin/lesson-passes/templates?new=1");
      const templateForm = page.locator(".lp-template-form");
      await templateForm.locator("select").selectOption("1");
      await templateForm.getByRole("button", { name: "이름 바꾸기" }).click();
      await templateForm.getByPlaceholder("수강권 이름").fill("여름 특강권");
      await templateForm.locator("select").selectOption("2");
      assert.equal(
        await templateForm.getByPlaceholder("수강권 이름").inputValue(),
        "여름 특강권",
      );
      await templateForm.locator("input[type=number]").nth(0).fill("12");
      await templateForm.locator("input[type=number]").nth(1).fill("3");
      await templateForm.getByRole("button", { name: "양식 만들기" }).click();
      await templateForm.waitFor({ state: "hidden" });
      const templateRequest = requests
        .filter((r) => r.operation === "template")
        .at(-1);
      assert.deepEqual(templateRequest.values.program_ids, [2]);
      assert.equal(templateRequest.values.name, "여름 특강권");
      assert.equal(templateRequest.values.credits, 12);
      await page.goto(origin + "/admin/lesson-passes/" + id(101));
      await page
        .locator(".lp-head")
        .getByRole("button", { name: "기간 변경" })
        .click();
      await page
        .getByRole("dialog")
        .locator("input[type=date]")
        .fill("2026-12-28");
      await page.getByRole("dialog").locator("textarea").fill("등록 기간 정정");
      impactCount = 2;
      manageConflict = true;
      await page
        .getByRole("button", { name: "예약 2건 취소하고 줄이기" })
        .click();
      await page
        .getByRole("button", { name: "예약 3건 취소하고 줄이기" })
        .waitFor();
      assert.equal(
        await page.getByRole("dialog").locator("textarea").inputValue(),
        "등록 기간 정정",
      );
      await page.screenshot({
        path: `${output}/${name}-conflict-review.png`,
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "예약 3건 취소하고 줄이기" })
        .click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(origin + "/admin/lesson-passes");
      await page.locator(".lp-pass-row").first().waitFor();
      await fits();
      await page.screenshot({
        path: `${output}/${name}-mobile-list.png`,
        fullPage: true,
      });
      await page.goto(
        origin + "/admin/lesson-passes/new?student_id=" + people[0].id,
      );
      await page.locator(".lp-options button").first().click();
      await fits();
      assert.equal(await page.locator(".lp-person-list").isVisible(), false);
      assert.ok(
        (await page.locator(".lp-selected").innerText()).includes("수강생 01"),
      );
      await page.screenshot({
        path: `${output}/${name}-mobile-issue.png`,
        fullPage: true,
      });
      assert.equal(await page.locator(".tabbar").isVisible(), false);
      const submitBox = await page.locator(".lp-submit").boundingBox();
      assert.ok(submitBox && submitBox.y + submitBox.height <= 844);
      await page.locator(".lp-submit button").click({ trial: true });
      for (const width of [320, 768, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(origin + "/admin/lesson-passes");
        await page.locator(".lp-pass-row").first().waitFor();
        await fits();
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(origin + "/dashboard/lesson-passes");
      await page
        .getByRole("heading", { name: "내 수강권", exact: true })
        .waitFor();
      await fits();
      assert.equal(await page.getByText("관리자 전용 메모").count(), 0);
      await page.screenshot({
        path: `${output}/${name}-member-list.png`,
        fullPage: true,
      });
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${name}: list/filter, draft preservation, 50-person cap, retry key, conflict review, mobile bounds and member privacy`,
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}
