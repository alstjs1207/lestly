// Render the real built UI and CSS. All auth/data/write boundaries are local fixtures.
import { chromium, expect, webkit } from "@playwright/test";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";

import { DEFAULT_BOOKING_POLICY } from "../app/features/app-settings/booking-policy.ts";

Object.assign(process.env, {
  DATABASE_URL: "postgres://local:local@127.0.0.1:1/test",
  SUPABASE_URL: "http://127.0.0.1:1",
  SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  RESEND_API_KEY: "re_fixture",
  SESSION_SECRET: "fixture",
});
const build = await import("../build/server/index.js");
const today = "2026-12-26",
  day = "2027-01-05";
const programs = [
  {
    id: 1,
    title: "수채화 클래스와 아주 긴 이름의 정규 수업",
    active: true,
    capacity: 8,
    teacher: "강사",
    weeklyStarts: ["2@15:00"],
    durationMinutes: 60,
  },
  {
    id: 2,
    title: "드로잉",
    active: true,
    capacity: 4,
    teacher: "강사",
    weeklyStarts: ["2@16:00"],
    durationMinutes: 60,
  },
];
const session = {
  program: 1,
  title: programs[0].title,
  teacher: "강사",
  date: day,
  start: day + "T06:00:00.000Z",
  end: day + "T07:00:00.000Z",
  capacity: 8,
  booked: 1,
  remaining: 7,
  regular: true,
  members: [
    {
      id: 1,
      studentId: "student",
      name: "기존 예약 수강생",
      status: "PENDING",
      version: 0,
      recurring: false,
    },
  ],
};
let blocks = [],
  count = 1,
  failCreate = true,
  failRelease = true;
const requests = [];
const routes = Object.fromEntries(
  Object.entries(build.routes).map(([id, r]) => [
    id,
    {
      ...r,
      module: {
        ...r.module,
        ...(id !== "root" && r.module.loader
          ? {
              loader: async ({ request }) => {
                const url = new URL(request.url);
                if (id === "features/admin/layouts/admin.layout")
                  return {
                    user: { name: "관리자" },
                    organizationId: "org",
                    organizationName: "작업실",
                    notificationsEnabled: false,
                    pending: 0,
                  };
                if (id === "features/admin/screens/settings")
                  return {
                    now: today + "T03:00:00Z",
                    organization: { name: "작업실", description: null },
                    bookingPolicy: DEFAULT_BOOKING_POLICY,
                    maxConcurrentStudents: 8,
                    disabledBookingTimes: [],
                    disabledBookingDays: [0],
                    studentTypes: [],
                    bookingBlockPrograms: programs,
                    bookingBlockDate:
                      url.searchParams.get("blocks_date") ?? day,
                  };
                if (id === "features/admin/api/schedules/booking-blocks") {
                  const month =
                    url.searchParams.get("month") ?? day.slice(0, 7);
                  return {
                    month,
                    blocks: blocks.filter((b) =>
                      b.blocked_date.startsWith(month),
                    ),
                  };
                }
                if (id === "features/admin/screens/schedules/calendar")
                  return {
                    day,
                    today,
                    now: today + "T03:00:00Z",
                    first: "2027-01-04",
                    last: "2027-01-10",
                    monthly: false,
                    daysOff: [0],
                    programs,
                    sessions: [session],
                    bookingBlocks: blocks,
                    selected: url.searchParams.has("session")
                      ? session
                      : undefined,
                    candidates: [],
                    series: {},
                  };
                return {};
              },
            }
          : {}),
        ...(r.module.action
          ? {
              action: async ({ request }) => {
                if (id !== "features/admin/api/schedules/booking-blocks")
                  return new Response(null, { status: 204 });
                const input = Object.fromEntries(await request.formData());
                requests.push(input);
                if (input.intent === "preview")
                  return Response.json({
                    success: true,
                    intent: "preview",
                    result: { existing_bookings: 2 },
                  });
                if (input.intent === "create") {
                  if (failCreate) {
                    failCreate = false;
                    return Response.json(
                      {
                        success: false,
                        error: "저장하지 못했어요. 다시 시도해 주세요.",
                      },
                      { status: 503 },
                    );
                  }
                  blocks.push({
                    block_id: `00000000-0000-4000-8000-${String(count++).padStart(12, "0")}`,
                    blocked_date: input.date,
                    program_id: input.program_id
                      ? Number(input.program_id)
                      : null,
                    program_title:
                      programs.find((p) => p.id === Number(input.program_id))
                        ?.title ?? null,
                    start_time: input.start_time || null,
                    internal_note: input.internal_note,
                    existing_bookings: 2,
                    created_at: today + "T03:00:00Z",
                  });
                  return Response.json({
                    success: true,
                    intent: "create",
                    result: { existing_bookings: 2 },
                  });
                }
                if (failRelease) {
                  failRelease = false;
                  return Response.json(
                    {
                      success: false,
                      error: "해제하지 못했어요. 다시 시도해 주세요.",
                    },
                    { status: 503 },
                  );
                }
                blocks = blocks.filter((b) => b.block_id !== input.block_id);
                return Response.json({
                  success: true,
                  intent: "release",
                  result: {},
                });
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
  process.env.BOOKING_BLOCK_ARTIFACTS ??
  "/private/tmp/lestly-booking-blocks-browser";
await mkdir(output, { recursive: true });
try {
  for (const [engine, name] of [
    [chromium, "chromium"],
    [webkit, "webkit"],
  ]) {
    blocks = [];
    failCreate = true;
    failRelease = true;
    const browser = await engine.launch(
      name === "chromium"
        ? { channel: "chrome" }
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
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(() => {
        const original = window.fetch.bind(window);
        window.fetch = (input, init) =>
          new URL(
            input instanceof Request ? input.url : String(input),
            location.href,
          ).pathname === "/api/notifications/push-session"
            ? Promise.resolve(new Response(null, { status: 204 }))
            : original(input, init);
      });
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      );
      const fits = async () =>
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "page fits viewport",
        );
      await page.goto(
        origin + "/admin/settings?blocks_date=" + day + "#booking-blocks",
      );
      await page
        .getByRole("button", { name: "차단 추가", exact: true })
        .click();
      let dialog = page.getByRole("dialog");
      await expect(dialog.getByLabel("날짜", { exact: true })).toHaveValue(day);
      await dialog.getByRole("button", { name: "차단 내용 확인" }).click();
      await expect(
        dialog.getByText(
          "신규 예약을 차단합니다. 기존 예약 2건은 그대로 유지돼요.",
        ),
      ).toBeVisible();
      // Changing scope invalidates the old preview and requires confirmation again.
      await dialog.getByLabel("대상 클래스").selectOption("1");
      await expect(
        dialog.getByRole("button", { name: "차단 내용 확인" }),
      ).toBeVisible();
      await dialog
        .getByLabel("차단 범위", { exact: true })
        .selectOption("session");
      await dialog.getByLabel("차단할 회차 시작 시간").fill("");
      await expect(dialog.getByLabel("차단 범위", { exact: true })).toHaveValue(
        "session",
      );
      await expect(dialog.getByLabel("차단할 회차 시작 시간")).toBeVisible();
      await dialog.getByLabel("차단할 회차 시작 시간").fill("15:00");
      await dialog
        .getByLabel(/관리자 메모/)
        .fill("학생에게 공개하지 않는 긴 내부 메모 ".repeat(10));
      await dialog.getByRole("button", { name: "차단 내용 확인" }).click();
      await dialog
        .getByRole("button", { name: "신규 예약 차단", exact: true })
        .click();
      await expect(dialog.getByRole("alert")).toContainText(
        "저장하지 못했어요",
      );
      await expect(dialog.getByLabel("차단할 회차 시작 시간")).toHaveValue(
        "15:00",
      );
      await dialog
        .getByRole("button", { name: "신규 예약 차단", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(".booking-block-list > li")).toHaveCount(1);
      await fits();
      await page
        .locator("#booking-blocks")
        .screenshot({
          path: `${output}/${name}-desktop-settings.png`,
          animations: "disabled",
        });
      for (const width of [320, 390, 768, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(
          origin + "/admin/settings?blocks_date=" + day + "#booking-blocks",
        );
        await expect(page.locator("#booking-blocks")).toBeVisible();
        await expect(page.locator(".booking-block-list > li")).toHaveCount(1);
        await fits();
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(
        origin + "/admin/settings?blocks_date=" + day + "#booking-blocks",
      );
      await expect(page.locator("#booking-blocks")).toBeVisible();
      await page.emulateMedia({ colorScheme: "dark" });
      await page
        .getByRole("button", { name: "차단 추가", exact: true })
        .click();
      dialog = page.getByRole("dialog");
      await fits();
      await page.screenshot({
        path: `${output}/${name}-mobile-dialog-dark.png`,
        animations: "disabled",
      });
      await dialog.getByRole("button", { name: "닫기", exact: true }).click();
      await page
        .locator(".booking-block-list")
        .getByRole("button", { name: "차단 해제", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "차단 해제", exact: true })
        .click();
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
        "해제하지 못했어요",
      );
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "차단 해제", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.locator(".booking-block-list > li")).toHaveCount(0);
      await page.goto(
        origin +
          "/admin/schedules?date=" +
          day +
          "&session=" +
          encodeURIComponent([1, session.start, session.end].join("|")),
      );
      await page
        .getByRole("button", { name: "이 회차 예약 차단", exact: true })
        .click();
      dialog = page.getByRole("dialog");
      await expect(dialog.getByLabel("대상 클래스")).toHaveValue("1");
      await expect(dialog.getByLabel("날짜", { exact: true })).toHaveValue(day);
      await expect(dialog.getByLabel("차단할 회차 시작 시간")).toHaveValue(
        "15:00",
      );
      await dialog.getByRole("button", { name: "차단 내용 확인" }).click();
      await dialog
        .getByRole("button", { name: "신규 예약 차단", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page
          .locator(".booking-block-notice")
          .filter({ hasText: "이 회차는 학생 신규 예약" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /기존 예약 수강생/ }).first(),
      ).toBeVisible();
      await fits();
      assert.deepEqual(errors, []);
      assert.equal(
        requests.filter((r) => r.intent === "create").at(-1).start_time,
        "15:00",
      );
      console.log(
        `PASS ${name}: preview reset, save/release retry, calendar session shortcut, existing roster, 320–1440px and dark dialog`,
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}
