// Actual built UI with local loader data. No real DB, authentication or delivery.
import { chromium, expect, webkit } from "@playwright/test";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import assert from "node:assert/strict";
import { once } from "node:events";
import { data } from "react-router";

import {
  addDays,
  monday,
  sessionGroupKey,
  sessionKey,
} from "../app/features/admin/utils/session-board.ts";
import { isolateBackgroundPush } from "./helpers/auth-browser-fixture.mjs";

Object.assign(process.env, {
  DATABASE_URL: "postgres://local:local@127.0.0.1:1/test",
  SUPABASE_URL: "http://127.0.0.1:1",
  SUPABASE_ANON_KEY: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  RESEND_API_KEY: "re_fixture",
  SESSION_SECRET: "fixture",
});
const build = await import("../build/server/index.js");
const today = "2026-11-17",
  now = "2026-11-17T07:20:00.000Z";
const stamp = (day, time) => new Date(`${day}T${time}:00+09:00`).toISOString();
const slot = (
  day,
  time,
  end,
  program = 1,
  booked = 7,
  capacity = 10,
  remaining = capacity - booked,
) => ({
  program,
  title: program === 1 ? "수채화 정규반" : "드로잉 기초",
  teacher: "김하린",
  date: day,
  start: stamp(day, time),
  end: stamp(day, end),
  regular: true,
  capacity,
  booked,
  remaining,
  members: Array.from({ length: booked }, (_, i) => ({
    id: i + 1,
    studentId: String(i),
    name: "예약 학생 " + (i + 1),
    status: "PENDING",
    version: 0,
    recurring: true,
  })),
});
const sessions = [
  slot("2026-10-30", "15:00", "18:00"),
  slot("2026-11-16", "15:00", "18:00", 1, 10),
  slot(today, "10:00", "12:00", 2, 6, 6),
  slot(today, "15:00", "18:00", 1, 8),
  slot(today, "18:00", "20:30", 1, 10),
  slot("2026-11-18", "15:00", "18:00"),
  slot("2026-11-18", "18:00", "20:30", 1, 9),
  slot("2026-11-19", "15:00", "17:00", 1, 2, 8, 5),
  slot("2026-11-19", "15:00", "18:00", 1, 1, 8, 6),
  slot("2026-11-20", "10:00", "12:00", 2, 0, 6),
  slot("2026-11-24", "10:00", "12:00", 2, 6, 6),
];
function calendar(request) {
  const p = new URL(request.url).searchParams;
  const day = p.get("date") || today,
    monthly = p.get("view") === "month";
  const nextMonth = addDays(day.slice(0, 7) + "-01", 32).slice(0, 7) + "-01";
  const first = monday(monthly ? day.slice(0, 7) + "-01" : day);
  const last = addDays(monthly ? monday(addDays(nextMonth, -1)) : first, 6);
  const source = p.has("stress")
    ? Array.from({ length: 50 }, (_, i) => {
        const s = slot(
          "2026-11-18",
          `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`,
          "23:59",
        );
        return { ...s, title: "아주긴클래스이름LongTitle".repeat(12) };
      })
    : sessions;
  const rows = source.filter((s) => s.date >= first && s.date <= last);
  const group = rows.filter((s) => sessionGroupKey(s) === p.get("group"));
  const selected =
    rows.find((s) => sessionKey(s) === p.get("session")) ??
    (group.length === 1 ? group[0] : undefined);
  return {
    sessions: rows,
    selected,
    day,
    first,
    last,
    today,
    now,
    monthly,
    bookingBlocks: [],
    daysOff: [0],
    programs: [
      {
        id: 1,
        title: "수채화 정규반",
        active: true,
        weeklyStarts: ["3@15:00"],
        durationMinutes: 180,
      },
      {
        id: 2,
        title: "드로잉 기초",
        active: true,
        weeklyStarts: ["5@10:00"],
        durationMinutes: 120,
      },
    ],
    candidates: Array.from({ length: 50 }, (_, i) => ({
      id: String(i),
      name: "학생 " + (i + 1),
      type: "성인",
      phone: "",
      reason: "",
    })),
    series: {},
  };
}
let writes = 0;
const routes = Object.fromEntries(
  Object.entries(build.routes).map(([id, route]) => [
    id,
    {
      ...route,
      module: {
        ...route.module,
        ...(route.module.loader && id !== "root"
          ? {
              loader: async ({ request }) => {
                if (id === "features/admin/layouts/admin.layout")
                  return {
                    user: { name: "김하린", email: "coach@example.test" },
                    organizationId: "fixture",
                    organizationName: "오후의 작업실",
                    notificationsEnabled: false,
                    pending: 3,
                    menuCounts: {},
                    notice: new URL(request.url).searchParams.has("notice")
                      ? { id: "fixture", message: "수강생을 추가했어요" }
                      : null,
                  };
                if (id === "features/admin/screens/schedules/calendar")
                  return calendar(request);
                return {};
              },
            }
          : {}),
        ...(route.module.action && id !== "features/settings/api/set-theme"
          ? {
              action: async () => {
                writes++;
                return data({ success: true });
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
let browser;
try {
  const safari = process.env.PLAYWRIGHT_BROWSER === "webkit";
  browser = safari
    ? await webkit.launch()
    : await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await isolateBackgroundPush(page);
  await page.clock.install({ time: new Date(now) });
  await page.emulateMedia({ colorScheme: "light" });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function open(query = "") {
    if (safari) await page.waitForLoadState("networkidle");
    await page.goto(origin + "/admin/schedules" + query, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(
      () => window.__reactRouterDataRouter?.state.initialized,
    );
  }
  async function bounds() {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "page must not overflow horizontally",
    );
  }
  await open("?date=" + today);
  assert.equal(await page.locator(".cal-lane").count(), 7);
  assert.equal(await page.locator(".cal-lane-card.live").count(), 1);
  assert.equal(await page.locator(".cal-lane-card.full").count(), 1);
  assert.equal(
    await page.locator(".cal-lane.off .cal-day-off").innerText(),
    "휴무",
  );
  assert.equal(await page.locator(".schedule-panel").isVisible(), false);
  assert.equal(await page.locator(".cal-now").count(), 1);
  assert.match(await page.locator(".cal-now").innerText(), /16:20/);
  const add = page.getByRole("link", { name: "11월 18일 수요일 일정 등록" });
  assert.match(await add.getAttribute("href"), /date=2026-11-18/);
  await page
    .getByRole("button", { name: /2026-11-18 수채화 정규반 15:00/ })
    .click();
  await page.locator(".rp-roster").waitFor();
  assert.equal(await page.locator(".cal-lane-card.sel").count(), 1);
  await open("?date=" + today);
  await page.locator(".cal-lane-card.multi").click();
  await page.getByRole("region", { name: "회차 목록" }).waitFor();
  await page.getByRole("button", { name: /15:00–17:00/ }).click();
  await page.locator(".rp-roster").waitFor();
  await open("?date=" + today);
  await page.getByRole("combobox", { name: "클래스 필터" }).selectOption("2");
  await page.waitForURL((url) => url.searchParams.get("class") === "2");
  await expect(page.locator(".cal-lane-card")).toHaveCount(2);
  assert.equal(
    await page.locator(".cal-lane-card").filter({ hasText: "수채화" }).count(),
    0,
  );
  await open("?date=2026-11-18&view=month");
  assert.equal(await page.locator(".cal-month .month-cell").count(), 42);
  assert.ok(
    (await page.locator(".cal-month .out .cal-month-chip").count()) > 0,
    "adjacent-month sessions remain visible",
  );
  assert.match(
    await page.locator(".cal-month .month-cell").last().getAttribute("class"),
    /hol/,
  );
  assert.equal(await page.locator(".cal-month-chip.live").count(), 1);
  assert.equal(await page.locator(".cal-agenda-card").count(), 2);
  assert.match(
    await page
      .locator(".cal-month .hol")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundImage),
    /repeating-linear-gradient/,
  );
  await page.locator(".cal-agenda-card").first().click();
  await page.locator(".rp-roster").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("view"), "month");
  assert.equal(await page.locator(".cal-agenda-card").count(), 2);
  assert.equal(await page.locator(".cal-agenda-card.sel").count(), 1);
  const lastCandidate = page.locator(".rp-roster button").last();
  await lastCandidate.scrollIntoViewIfNeeded();
  assert.ok(
    await lastCandidate.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        ),
      );
    }),
    "month agenda and roster keep the last student reachable",
  );
  await page
    .getByRole("button", { name: "11월 20일 금요일 회차 1개", exact: true })
    .click();
  await page.waitForURL((url) => url.searchParams.get("date") === "2026-11-20");
  await expect(page.locator(".rp-roster")).toHaveCount(0);
  await expect(page.locator(".cal-agenda-card")).toHaveCount(1);
  await page.getByRole("button", { name: "주", exact: true }).click();
  await page.locator(".cal-lanes").waitFor();
  await open("?date=" + today + "&view=month");
  const agendaStates = await page.evaluate(() => {
    const live = document.querySelector(".cal-agenda-card.live");
    const full = document.querySelector(".cal-agenda-card.full");
    const probe = document.createElement("span");
    live.append(probe);
    probe.style.backgroundColor = "var(--primary)";
    const primary = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = "var(--card)";
    const card = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return {
      live: getComputedStyle(live).backgroundColor === primary,
      full: getComputedStyle(full).backgroundColor !== card,
    };
  });
  assert.deepEqual(agendaStates, { live: true, full: true });
  // Minute and phase transitions use actual time boundaries without a reload.
  await open("?date=" + today);
  await page.clock.fastForward(40 * 60_000);
  assert.match(await page.locator(".cal-now").innerText(), /17:00/);
  await page.clock.fastForward(60 * 60_000);
  assert.equal(await page.locator(".cal-lane-card.live").count(), 1);
  assert.equal(await page.locator(".cal-lane-card.full").count(), 0);
  // Screen mode uses the existing real cookie action, including across reload.
  await page.getByRole("button", { name: "김하린 계정 메뉴" }).click();
  assert.equal(
    await page.locator(".account-identity small").innerText(),
    "coach@example.test",
  );
  const themeSaved = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/settings/theme" &&
      r.request().method() === "POST",
  );
  await page.getByRole("menuitemradio", { name: "다크", exact: true }).click();
  assert.equal((await themeSaved).status(), 200);
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  assert.equal(
    await page.locator(".account-mode-option[data-state=checked]").innerText(),
    "다크",
  );
  assert.equal(
    await page
      .locator(".concept-admin")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(23, 20, 19)",
  );
  assert.equal(
    await page
      .locator(".six-account-menu")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(33, 29, 28)",
  );
  if (process.env.CAPTURE)
    await page.screenshot({
      path: `/tmp/lestly-calendar-account-${safari ? "webkit" : "chrome"}.png`,
      animations: "disabled",
    });
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .getByRole("button", { name: "김하린 계정 메뉴" })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await open("?date=2026-11-18&view=month");
  assert.equal(
    await page
      .locator("html")
      .getAttribute("class")
      .then((v) => v.includes("dark")),
    true,
  );
  if (process.env.CAPTURE)
    await page.screenshot({
      path: `/tmp/lestly-calendar-month-${safari ? "webkit" : "chrome"}.png`,
      animations: "disabled",
    });
  await page.getByRole("button", { name: "김하린 계정 메뉴" }).click();
  await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/settings/theme" &&
        r.request().method() === "POST",
    ),
    page.getByRole("menuitemradio", { name: "시스템", exact: true }).click(),
  ]);
  await page.keyboard.press("Escape");
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(
    () => !document.documentElement.classList.contains("dark"),
  );
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  for (const width of [768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await open("?date=" + today);
    await bounds();
    await open("?date=2026-11-18&view=month");
    await bounds();
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("?date=" + today);
  if (process.env.CAPTURE)
    await page.screenshot({
      path: `/tmp/lestly-calendar-week-${safari ? "webkit" : "chrome"}.png`,
      animations: "disabled",
    });
  await open("?date=2026-11-18&stress=1");
  await bounds();
  assert.equal(await page.locator(".cal-lane-card").count(), 50);
  assert.ok(
    await page
      .locator(".six-board")
      .evaluate((el) => el.scrollHeight > el.clientHeight),
  );
  await page.locator(".cal-lane-card").last().scrollIntoViewIfNeeded();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await open("?date=2026-11-18");
    await bounds();
    assert.equal(await page.locator(".cal-lanes").isVisible(), false);
    assert.equal(await page.locator(".wk-v2").isVisible(), true);
    await page.getByRole("button", { name: "월", exact: true }).click();
    await page.locator(".mcal").waitFor();
    await bounds();
    const mobileDay = (day) =>
      page.locator(`.mcal button[aria-label^="11월 ${day}일 "]`);
    await expect(mobileDay(17).locator("small")).toHaveText("24/26");
    await expect(mobileDay(19).locator("small")).toHaveText("3/8");
    await expect(mobileDay(20).locator("small")).toHaveText("0/6");
    await expect(mobileDay(24).locator(".mfull")).toHaveCount(1);
    await expect(mobileDay(24).locator("small, .ob")).toHaveCount(0);
    await expect(mobileDay(16).locator("small, .ob, .mfull")).toHaveCount(0);
    await expect(mobileDay(23).locator("small, .ob, .mfull")).toHaveCount(0);
    await mobileDay(20).click();
    await page.locator(".m-roster .wr-head").waitFor();
    assert.equal(new URL(page.url()).searchParams.has("roster"), false);
    await expect(page.locator(".mcal")).toBeVisible();
    assert.ok(
      await page
        .locator(".m-roster-list")
        .evaluate((el) => el.scrollHeight > el.clientHeight),
    );
    const list = page.locator(".m-roster-list");
    const last = list.getByRole("button", { name: "학생 50" });
    const calendarTop = await page
      .locator(".mcal")
      .evaluate((el) => el.getBoundingClientRect().top);
    await last.scrollIntoViewIfNeeded();
    assert.equal(
      await page
        .locator(".mcal")
        .evaluate((el) => el.getBoundingClientRect().top),
      calendarTop,
    );
    await last.click();
    await expect(page.locator(".roster-dock")).toBeVisible();
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await last.scrollIntoViewIfNeeded();
    assert.ok(
      await last.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(
          document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
        );
      }),
      "last name remains reachable above the add dock",
    );
    await page.getByRole("button", { name: "1명 선택 · 선택 해제" }).click();
    await page
      .locator(".m-roster .wr-head")
      .getByRole("button", { name: "전체 보기" })
      .click();
    await expect(page.locator(".mcal")).toBeHidden();
    await page.getByRole("button", { name: "일정으로 돌아가기" }).click();
    await expect(page.locator(".mcal")).toBeVisible();
    await mobileDay(18).click();
    await expect(page.locator(".dsm .day-session")).toHaveCount(2);
    await page.locator(".dsm .day-session").first().click();
    await expect(page.locator(".m-roster .wr-head")).toBeVisible();
    await expect(page.locator(".mcal")).toBeVisible();
    if (process.env.CAPTURE)
      await page.screenshot({
        path: `/tmp/lestly-mobile-month-${width}-${safari ? "webkit" : "chrome"}.png`,
      });
  }
  for (const reducedMotion of ["no-preference", "reduce"]) {
    await page.emulateMedia({ reducedMotion });
    await open("?date=2026-11-20&view=month&notice=1");
    const toast = page.locator(".sch-toast");
    await expect(toast).toHaveText("수강생을 추가했어요");
    assert.equal(
      await toast.evaluate((el) => getComputedStyle(el).animationName),
      reducedMotion === "reduce" ? "none" : "sch-toast-in",
    );
    await page.clock.fastForward(3520);
    await expect(toast).toHaveClass(/leaving/);
    assert.equal(
      await toast.evaluate((el) => getComputedStyle(el).animationName),
      reducedMotion === "reduce" ? "none" : "sch-toast-out",
    );
    await page.clock.fastForward(300);
    await expect(toast).toHaveCount(0);
    await open("?date=2026-11-20&view=month&notice=1");
    await page.clock.fastForward(400);
    await toast.click();
    await expect(toast).toHaveClass(/leaving/);
    await page.clock.fastForward(300);
    await expect(toast).toHaveCount(0);
  }
  // A new notice replaces an exiting notice; its old timer must not remove it.
  await page.emulateMedia({
    reducedMotion: "no-preference",
    colorScheme: "dark",
  });
  const empty = sessions.find((s) => s.date === "2026-11-20");
  await open(
    "?date=2026-11-20&view=month&notice=1&session=" +
      encodeURIComponent(sessionKey(empty)),
  );
  await expect(page.locator(".sch-toast")).toHaveText("수강생을 추가했어요");
  await page.clock.fastForward(3520);
  await expect(page.locator(".sch-toast")).toHaveClass(/leaving/);
  await page
    .locator(".m-roster-list")
    .getByRole("button", { name: "학생 1", exact: false })
    .first()
    .click();
  await page
    .locator(".roster-dock")
    .getByRole("button", { name: "1명 추가", exact: true })
    .click();
  await expect(page.locator(".sch-toast")).toHaveText(/1명 추가했어요/);
  await expect(page.locator(".sch-toast")).not.toHaveClass(/leaving/);
  await page.clock.fastForward(300);
  await expect(page.locator(".sch-toast")).toHaveText(/1명 추가했어요/);
  if (process.env.CAPTURE)
    await page.screenshot({
      path: `/tmp/lestly-mobile-month-dark-${safari ? "webkit" : "chrome"}.png`,
      animations: "disabled",
    });
  await page.clock.fastForward(3220);
  await expect(page.locator(".sch-toast")).toHaveClass(/leaving/);
  await page.clock.fastForward(300);
  await expect(page.locator(".sch-toast")).toHaveCount(0);
  assert.equal(
    writes,
    1,
    "only the isolated fixture add action; no live DB or delivery",
  );
  assert.deepEqual(errors, []);
  console.log(
    `PASS CAL-C/CAL-B views, phases, date/filter/group/roster, theme cookie+system+keyboard, responsive/long content and mobile (${safari ? "WebKit" : "Chrome"})`,
  );
} finally {
  await browser?.close();
  await new Promise((resolve, reject) =>
    server.close((e) => (e ? reject(e) : resolve())),
  );
}
