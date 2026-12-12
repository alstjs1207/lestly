// Run after npm run build. Serve the built routes with local data to exercise
// real CSS, hydration, scrolling and pointer hit testing without an account.
import { chromium, webkit } from "@playwright/test";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import assert from "node:assert/strict";
import { once } from "node:events";

Object.assign(process.env, {
  DATABASE_URL: "postgres://local:local@127.0.0.1:1/test",
  SUPABASE_URL: "http://127.0.0.1:1",
  SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  RESEND_API_KEY: "re_fixture",
  SESSION_SECRET: "fixture",
});
const build = await import("../build/server/index.js");
const date = "2026-12-12";
const students = Array.from({ length: 50 }, (_, i) => ({
  profile_id: String(i),
  name: `학생 ${i + 1}`,
  type: "학생",
  class_start_date: date,
  class_end_date: "2027-12-12",
}));
const programs = [
  {
    program_id: 1,
    title: "수업",
    weekly_starts: ["6@10:00"],
    duration_minutes: 60,
    booking_duration_minutes: [60],
    max_capacity: 8,
  },
];
const fixtures = {
  "features/admin/layouts/admin.layout": {
    user: { name: "관리자" },
    organizationId: "fixture",
    organizationName: "테스트",
    notificationsEnabled: false,
    pending: 0,
  },
  "features/admin/screens/schedules/create": {
    students,
    programs,
  },
  "features/admin/screens/schedules/edit": {
    students,
    programs,
    isPast: false,
    schedule: {
      schedule_id: 1,
      student_id: "1",
      program_id: 1,
      start_time: date + "T10:00:00+09:00",
      end_time: date + "T11:00:00+09:00",
      rrule: "FREQ=WEEKLY",
    },
  },
  "features/admin/screens/schedules/sessions": { date, rows: [] },
  "features/admin/api/schedules/registration-day": { date, bookings: [] },
};
const routes = Object.fromEntries(
  Object.entries(build.routes).map(([id, route]) => [
    id,
    {
      ...route,
      module: {
        ...route.module,
        ...(id !== "root" && route.module.loader
          ? { loader: () => fixtures[id] ?? {} }
          : {}),
        ...(route.module.action
          ? { action: () => new Response(null, { status: 405 }) }
          : {}),
      },
    },
  ]),
);
const app = express();
app.use(express.static("build/client"));
app.use(createRequestHandler({ build: { ...build, routes } }));
const server = app.listen(0, "127.0.0.1");
let browser;
try {
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser =
    process.env.PLAYWRIGHT_BROWSER === "webkit"
      ? await webkit.launch()
      : await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(origin + "/admin/schedules/new?date=" + date);
    await page
      .locator("label.tile")
      .filter({ hasText: "8자리" })
      .first()
      .click();
    const last = page.locator(".sf-roster button.free").last();
    await last.waitFor();
    assert.equal(
      await page.locator(".sf-roster button.free").count(),
      students.length,
    );
    await page.evaluate(() =>
      window.scrollTo({
        top: document.scrollingElement.scrollHeight,
        behavior: "instant",
      }),
    );
    const reachable = await last.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const top = document
        .querySelector(".sf-dock")
        .getBoundingClientRect().top;
      const hit = document.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
      );
      return window.scrollY > 0 && rect.bottom <= top && button.contains(hit);
    });
    assert.ok(reachable, `Last student is obscured at ${viewport.width}px`);
    await last.tap();
    assert.equal(await last.getAttribute("aria-pressed"), "true");
  }
  // A native date editor can have a wider intrinsic size than its icon.
  const dateInput = page.locator(".sf-date-jump input");
  await dateInput.evaluate((input) => {
    input.style.minWidth = "90px";
  });
  const widths = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    page: document
      .querySelector(".schedule-create-page")
      .getBoundingClientRect().right,
    dock: document.querySelector(".sf-dock").getBoundingClientRect().right,
  }));
  assert.deepEqual(widths, { document: 390, page: 390, dock: 390 });
  const dateIcon = page.locator(".sf-date-jump svg");
  await dateIcon.scrollIntoViewIfNeeded();
  assert.ok(
    await dateIcon.evaluate((icon) => {
      const box = icon.getBoundingClientRect();
      return document
        .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        ?.matches('input[type="date"]');
    }),
  );
  const search = page.locator('.sf-roster input[type="search"]');
  assert.ok(
    await search.evaluate(
      (el) => parseFloat(getComputedStyle(el).fontSize) >= 16,
    ),
  );
  const farDate = page.locator(".prow .dpill").last();
  await farDate.tap();
  assert.equal(await farDate.getAttribute("aria-pressed"), "true");
  assert.equal(await page.evaluate(() => window.scrollX), 0);
  await page.goto(origin + "/admin/schedules/1/edit");
  const editDock = page.locator(".registration-dock");
  const tabs = page.locator(".tabbar");
  const bar = await editDock.boundingBox(),
    menu = await tabs.boundingBox();
  assert.ok(
    bar && menu && bar.y + bar.height < menu.y,
    "Edit actions overlap navigation",
  );
  await page.setViewportSize({ width: 320, height: 260 });
  assert.equal(
    await editDock.evaluate((el) => getComputedStyle(el).position),
    "static",
  );
  await page.getByRole("button", { name: "일정 삭제", exact: true }).click();
  const confirm = page.getByRole("dialog").locator("button[type=submit]");
  await confirm.click({ trial: true });
  console.log(
    "Mobile dock checks passed for the roster, edit actions, navigation and dialog",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
