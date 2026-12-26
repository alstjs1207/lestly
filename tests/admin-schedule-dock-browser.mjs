// Run after npm run build. Serve the built routes with local data to exercise
// real CSS, hydration, scrolling and pointer hit testing without an account.
import { chromium, webkit } from "@playwright/test";
import { data, redirect } from "react-router";
import { adminNoticeHeaders, readAdminNotice } from "../app/features/admin/lib/admin-notice.server.ts";
import { addDays, monday } from "../app/features/admin/utils/session-board.ts";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import { formFixtures, auditMobileForms } from "./mobile-form-layout.mjs";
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
    title: "AdvancedMakeupMasterclass".repeat(3),
    weekly_starts: ["6@10:00"],
    duration_minutes: 60,
    booking_duration_minutes: [60],
    max_capacity: 8,
  },
];
const classTitle = programs[0].title;
const sessions = [11, 13].map(hour => ({
  program: 1, title: classTitle, teacher: "담당 강사", date,
  start: date + "T01:00:00.000Z", end: date + "T0" + (hour - 9) + ":00:00.000Z",
  regular: hour === 11, capacity: 8, remaining: 6, booked: 1,
  members: [{ id: hour, studentId: String(hour), name: "회원 " + hour, status: "PENDING" }],
}));
function calendarFixture(request) {
  const params = new URL(request.url).searchParams;
  const key = params.get("session");
  const day = params.get("date") ?? date;
  const monthly = params.get("view") === "month";
  const monthStart = day.slice(0, 7) + "-01";
  const monthEnd = addDays(addDays(monthStart, 32).slice(0, 7) + "-01", -1);
  const first = monday(monthly ? monthStart : day);
  const last = addDays(monthly ? monday(monthEnd) : first, 6);
  return {
    sessions: sessions.filter(s => s.date >= first && s.date <= last), selected: sessions.find(s => [s.program, s.start, s.end].join("|") === key),
    day, first, last, today: date, now: date + "T00:00:00.000Z",
    programs: [{ id: 1, title: classTitle, active: true }], daysOff: [], bookingBlocks: [], monthly,
    candidates: students.map(s => ({ id: s.profile_id, name: s.name, type: s.type, phone: "" })), series: {},
  };
}
const fixtures = {
  ...formFixtures(date, programs[0]),
  "features/admin/screens/dashboard": {
    now: date + "T00:59:30.000Z", today: date, week: "2026-12-07", defaultWeek: "2026-12-07",
    board: { sessions, programs: [{ id: 1, title: classTitle, active: true }], daysOff: [] },
    ranges: [{ first: "2026-12-07", last: "2026-12-13" }], selected: null,
    count: 0, endingMonth: "2027-01", ending: 0, endingNames: "",
  },
  "features/admin/layouts/admin.layout": {
    user: { name: "관리자" },
    organizationId: "fixture",
    organizationName: "테스트",
    notificationsEnabled: false,
    pending: 0,
  },
  "features/attendance/screens/attendance": {
    date, pendingOnly: false, page: 1, totalCount: 1, now: date + "T12:00:00Z",
    schedules: [{
      schedule_id: 1, attendance_status: "PENDING", attendance_version: 0,
      program_id: 1, program: programs[0], student_id: "a", student: { name: "윤채원" },
      start_time: date + "T01:00:00Z", end_time: date + "T02:00:00Z",
    }],
  },
  "features/admin/screens/programs/list": {
    programs: [{ ...programs[0], status: "ACTIVE" }], totalCount: 1, scheduleCounts: { 1: 1 },
  },
  "features/admin/screens/programs/detail": { program: { ...programs[0], status: "ACTIVE" }, hasSchedules: false },
  "features/admin/screens/programs/edit": { program: { ...programs[0], status: "ACTIVE" }, instructors: [] },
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
};
const routes = Object.fromEntries(
  Object.entries(build.routes).map(([id, route]) => [
    id,
    {
      ...route,
      module: {
        ...route.module,
        ...(id !== "root" && route.module.loader
          ? { loader: async ({ request }) => {
              if (id === "features/admin/layouts/admin.layout") {
                const { notice, headers } = await readAdminNotice(request);
                return data({ ...fixtures[id], notice }, { headers });
              }
              if (id === "features/attendance/screens/attendance") {
                const params = new URL(request.url).searchParams;
                const selectedDate = params.get("date") ?? date;
                return { ...fixtures[id], date: selectedDate, pendingOnly: params.get("view") === "pending",
                  ...(selectedDate === date ? {} : { schedules: [], totalCount: 0 }) };
              }
              if (id === "features/schedules/api/booking-availability") {
                const params = new URL(request.url).searchParams;
                const hours = Number(params.get("minutes")) / 60;
                return { key: [params.get("program_id"), params.get("date"), hours].join(":"), slots: [] };
              }
              if (id === "features/admin/api/schedules/booking-blocks") {
                return { month: new URL(request.url).searchParams.get("month"), blocks: [] };
              }
              if (id === "features/admin/api/schedules/registration-day") {
                return { date: new URL(request.url).searchParams.get("date"), bookings: [] };
              }
              return id === "features/admin/screens/schedules/calendar" ? calendarFixture(request) : fixtures[id] ?? {};
            } }
          : {}),
        ...(route.module.action
          ? { action: async ({ request }) => {
              if (id === "features/admin/api/programs/update") {
                const form = await request.formData();
                const destination = "/admin/programs/1";
                return redirect(destination, await adminNoticeHeaders(destination, form.get("title") + " 수정했어요 · 새 예약부터 적용"));
              }
              if (id === "features/attendance/screens/attendance") {
                const body = await request.json();
                const changes = Array.isArray(body) ? body : body.changes;
                assert.ok(Array.isArray(changes));
                return data({ success: true, changed: changes.length, error: null });
              }
              if (id === "features/admin/api/schedules/update") {
                return data({ success: false, error: "겹치는 예약이 있습니다." }, { status: 400 });
              }
              if (id === "features/admin/api/schedules/create") {
                const form = await request.formData();
                if (form.get("date") === "2026-12-19") {
                  return redirect("/admin/schedules?date=2026-12-19&view=week");
                }
                return data({ success: false, error: "겹치는 예약이 있습니다." }, { status: 400 });
              }
              return new Response(null, { status: 405 });
            } }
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
  await auditMobileForms(browser, origin);
  const desktop = await browser.newPage({ viewport: { width: 768, height: 640 } });
  desktop.setDefaultTimeout(10000);
  await desktop.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  async function checkDesktopBounds(selector) {
    const elements = desktop.locator(selector);
    await elements.first().waitFor();
    assert.ok(await elements.evaluateAll(items => items.every(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.x >= 0 && rect.right <= document.documentElement.clientWidth + 1
        && el.scrollWidth <= el.clientWidth + 1;
    })), selector + " must fit inside the desktop viewport");
  }
  const session = encodeURIComponent([1, sessions[0].start, sessions[0].end].join("|"));
  for (const width of [768, 1024, 1100, 1440]) {
    await desktop.setViewportSize({ width, height: 640 });
    await desktop.goto(origin + "/admin");
    await checkDesktopBounds(".desktop-home .panel, .desktop-home .tl-label, .desktop-home .stat .k");
    const endingCard = desktop.getByRole("link", { name: /수강 종료 예정.*추천/ });
    assert.equal(await endingCard.locator(".new-tag").innerText(), "추천");
    const timelineLink = desktop.locator(".tl").getByRole("link", { name: new RegExp(classTitle + ".*10:00–11:00.*6자리 남음") });
    assert.ok((await timelineLink.getAttribute("title")).includes("10:00–11:00"));
    await desktop.goto(origin + "/admin/attendance");
    await checkDesktopBounds(".att-group-h");
    await desktop.locator(".att-all:visible").click({ trial: true });
    await desktop.goto(origin + "/admin/programs");
    await checkDesktopBounds(".six-w .nm");
    await desktop.goto(origin + "/admin/programs/1");
    await checkDesktopBounds(".six-w.pg-head");
    await desktop.locator(".six-w.pg-head a").click();
    await desktop.waitForURL("**/admin/programs/1/edit");
    await desktop.goto(origin + "/admin/schedules?date=" + date + "&session=" + session);
    const last = desktop.locator(".rp-roster button").last();
    await last.waitFor({ state: "attached" });
    const panel = await desktop.locator(".schedule-panel").boundingBox();
    await desktop.mouse.move(panel.x + panel.width / 2, Math.min(panel.y + 100, 600));
    await desktop.mouse.wheel(0, 3500);
    await desktop.waitForFunction(() => {
      const button = [...document.querySelectorAll(".rp-roster button")].at(-1);
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
    assert.match(await last.innerText(), /학생 50/);
  }
  await desktop.setViewportSize({ width: 768, height: 640 });
  await Promise.all([
    desktop.waitForResponse(response => response.url().includes("/registration-day")),
    desktop.goto(origin + "/admin/schedules/new?date=" + date),
  ]);
  const nextSaturday = desktop.locator('[data-day="2026-12-19"]');
  await nextSaturday.click();
  assert.equal(await nextSaturday.getAttribute("aria-pressed"), "true");
  await desktop.locator("label.tile").filter({ hasText: "8자리" }).first().click();
  await desktop.locator(".sf-roster button.free").last().click();
  await checkDesktopBounds(".sf-new .cls-pick > button, .sf-dock");
  await desktop.getByRole("button", { name: "등록", exact: true }).click();
  await desktop.waitForURL(url => url.pathname === "/admin/schedules" &&
    url.searchParams.get("date") === "2026-12-19" && url.searchParams.get("view") === "week");
  await desktop.locator(".cal-lanes").waitFor();
  assert.match(await desktop.locator(".sc-range").innerText(), /12\/14/);
  await desktop.getByRole("button", { name: "월", exact: true }).click();
  await desktop.locator(".cal-month").waitFor();
  assert.equal(await desktop.locator(".cal-month .month-cell").count(), 35);
  await desktop.locator(".cal-month .month-cell").filter({ hasText: classTitle }).click();
  await checkDesktopBounds(".schedule-panel");
  await desktop.close();
  console.log("Desktop layout, wheel scrolling, class editing and registration navigation passed");
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  page.setDefaultTimeout(10000);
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
  const chosenStudent = page.locator('.sf-roster [aria-pressed="true"]').last();
  await page.getByRole("button", { name: "등록", exact: true }).click();
  await page.getByRole("alert").filter({ hasText: "겹치는 예약이 있습니다." }).waitFor();
  assert.equal(await chosenStudent.count(), 1);
  assert.equal(await page.locator(".sch-toast").count(), 0);
  const pickerPage = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  pickerPage.setDefaultTimeout(10000);
  await pickerPage.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await pickerPage.goto(origin + "/admin/programs/1/edit");
  assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), 390);
  const trigger = pickerPage.getByRole("button", { name: "묶음 1 1회차 시작 시각" });
  const back = pickerPage.getByRole("link", { name: "뒤로", exact: true });
  const newSlot = pickerPage.getByRole("button", { name: "2회차 삭제" });
  await pickerPage.getByRole("button", { name: "회차 추가", exact: true }).click();
  await back.click();
  const leave = pickerPage.getByRole("dialog", { name: "저장하지 않고 나갈까요?" });
  await leave.getByText("바꾼 내용(11:00 회차 추가)은 저장되지 않아요").waitFor();
  await leave.getByRole("button", { name: "계속 수정" }).click();
  await newSlot.click();
  await back.click();
  await pickerPage.waitForURL("**/admin/programs/1");
  // WebKit exposes the new URL before the prior client navigation settles.
  await pickerPage.waitForLoadState("networkidle");
  await pickerPage.goBack();
  await pickerPage.waitForURL("**/admin/programs/1/edit");
  await pickerPage.locator('input[name="title"]').fill("테스트반");
  await back.click();
  await leave.getByRole("button", { name: "나가기", exact: true }).click();
  await pickerPage.waitForURL("**/admin/programs/1");
  await pickerPage.waitForLoadState("networkidle");
  await pickerPage.goBack();
  await pickerPage.waitForURL("**/admin/programs/1/edit");
  await pickerPage.locator('input[name="title"]').fill("테스트반");
  await pickerPage.getByRole("button", { name: "수정 완료", exact: true }).click();
  await pickerPage.waitForURL("**/admin/programs/1");
  assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), 390);
  const notice = pickerPage.locator(".sch-toast");
  await notice.getByText("테스트반 수정했어요 · 새 예약부터 적용").waitFor();
  assert.equal(await notice.count(), 1);
  await notice.click();
  await notice.waitFor({ state: "hidden" });
  await pickerPage.reload();
  assert.equal(await notice.count(), 0);
  await pickerPage.goto(origin + "/admin/attendance");
  // Some mobile date pickers have an intrinsic width larger than the calendar icon.
  await pickerPage.locator(".att-m .att-native").evaluate(input => { input.style.minWidth = "120px"; });
  for (const width of [320, 375, 390, 430]) {
    await pickerPage.setViewportSize({ width, height: 844 });
    const pageWidths = await pickerPage.evaluate(() => {
      // Date buttons scroll inside the strip. Its outer edge still has to fit.
      const elements = [...document.querySelectorAll(".att6 *:not(.att-week *)")];
      return {
        width: document.documentElement.scrollWidth,
        outside: elements.filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
          .slice(0, 12).map(el => el.className),
      };
    });
    assert.deepEqual(pageWidths, { width, outside: [] });
    assert.equal(await pickerPage.evaluate(() => {
      window.scrollTo({ left: 100, behavior: "instant" });
      return window.scrollX;
    }), 0);
  }
  await pickerPage.setViewportSize({ width: 320, height: 480 });
  const nativeDate = pickerPage.locator(".att-m .att-native");
  await nativeDate.evaluate(input => { input.showPicker = () => { input.dataset.opened = "yes"; }; });
  await pickerPage.getByRole("button", { name: "날짜 선택", exact: true }).click();
  assert.equal(await nativeDate.getAttribute("data-opened"), "yes");
  await pickerPage.goto(origin + "/admin/attendance?view=pending");
  await pickerPage.locator(".att6[data-view=pending]").waitFor();
  assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), 320);
  await pickerPage.getByRole("button", { name: "결석", exact: true }).click();
  await pickerPage.locator(".m-dock.att-m button").click();
  assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), 320);
  await pickerPage.getByRole("button", { name: "확인 후 저장" }).click();
  await notice.getByText("출결 1건을 저장했어요 · 윤채원 예약 1건 취소").waitFor();
  await notice.waitFor({ state: "hidden", timeout: 5000 });
  await pickerPage.setViewportSize({ width: 390, height: 844 });
  await pickerPage.goto(origin + "/admin/programs/1/edit");
  await trigger.click();
  const sheet = pickerPage.getByRole("dialog");
  await sheet.getByRole("button", { name: "18:00" }).click();
  const minutes = sheet.getByRole("listbox", { name: "분" });
  await minutes.evaluate(el => { el.scrollTop = 60; });
  await sheet.getByText("18:20 ~ 19:20").waitFor();
  await minutes.press("ArrowUp");
  await sheet.getByText("18:10 ~ 19:10").waitFor();
  await sheet.getByRole("button", { name: "적용" }).click();
  assert.equal(await pickerPage.locator('input[name="weekly_starts"]').inputValue(), '["6@18:10"]');
  await trigger.click();
  await sheet.getByRole("button", { name: "13:00" }).click();
  await pickerPage.keyboard.press("Escape");
  assert.equal(await trigger.textContent(), "18:10");
  await trigger.click();
  await sheet.getByRole("button", { name: "이 회차 삭제" }).click();
  assert.equal(await pickerPage.locator('input[name="weekly_starts"]').inputValue(), "[]");
  if (browser.browserType().name() === "chromium") {
    const cdp = await pickerPage.context().newCDPSession(pickerPage);
    const board = pickerPage.locator(".six-board");
    async function swipe(dx, dy, surface = board) {
      await surface.scrollIntoViewIfNeeded();
      const box = await surface.boundingBox();
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + Math.min(20, box.height / 2));
      const dispatch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await dispatch("touchStart", [{ x, y }]);
      for (let step = 1; step <= 4; step++) {
        await dispatch("touchMove", [{ x: x + dx * step / 4, y: y + dy * step / 4 }]);
      }
      await dispatch("touchEnd", []);
    }
    await pickerPage.goto(origin + "/admin/attendance");
    const strip = pickerPage.getByRole("group", { name: "출결 날짜 선택" });
    await pickerPage.waitForFunction(() => document.querySelector(".att-week")?.scrollLeft > 0);
    const initialOffset = await strip.evaluate(row => row.scrollLeft);
    await swipe(-120, 1, strip);
    await pickerPage.waitForFunction(left => document.querySelector(".att-week").scrollLeft > left + 20, initialOffset);
    assert.equal(new URL(pickerPage.url()).searchParams.get("date"), null);
    await strip.getByRole("button", { name: /12월 16일/ }).tap();
    await pickerPage.waitForURL(url => url.searchParams.get("date") === "2026-12-16");
    assert.equal(await strip.getByRole("button", { name: /12월 16일/ }).getAttribute("aria-pressed"), "true");
    await pickerPage.getByText("이 날짜에 등록된 예약이 없습니다.", { exact: true }).first().waitFor();
    assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), 390);
    await pickerPage.goto(origin + "/admin/schedules?date=" + date + "&class=1");
    // A hydrated session cell opens a group with a regular tap.
    await pickerPage.locator(".tc.multi").tap();
    await pickerPage.getByRole("region", { name: "회차 목록" }).waitFor();
    const selectedUrl = pickerPage.url();
    await swipe(3, 72);
    await swipe(-18, 1);
    assert.equal(pickerPage.url(), selectedUrl);
    await swipe(-108, 4);
    await pickerPage.waitForURL(url => url.searchParams.get("date") === "2026-12-19");
    assert.equal(new URL(pickerPage.url()).searchParams.get("class"), "1");
    assert.equal(new URL(pickerPage.url()).searchParams.has("group"), false);
    assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), 390);
    await pickerPage.emulateMedia({ reducedMotion: "reduce" });
    await swipe(108, 4);
    await pickerPage.waitForURL(url => url.searchParams.get("date") === date);
    assert.equal(await board.evaluate(el => el.getAnimations({ subtree: true })
      .some(animation => animation.effect?.target === el.firstElementChild)), false);
    await pickerPage.getByRole("button", { name: "이전 기간" }).tap();
    await pickerPage.waitForURL(url => url.searchParams.get("date") === "2026-12-05");
    await cdp.detach();
  }
  for (const width of [320, 390, 1280]) {
    await pickerPage.setViewportSize({ width, height: 844 });
    await pickerPage.goto(origin + "/admin/schedules?date=" + date);
    if (width === 320) await pickerPage.evaluate(() => document.documentElement.classList.add("dark"));
    const cell = pickerPage.locator(width < 768 ? ".tc.multi" : ".cal-lane-card.multi");
    await cell.click();
    assert.equal(await pickerPage.evaluate(() => document.documentElement.scrollWidth), width);
    const choices = pickerPage.getByRole("region", { name: "회차 목록" });
    await choices.waitFor();
    assert.equal(await choices.locator(".wr-head b").textContent(), classTitle + " 10:00 시작");
    for (const end of ["11:00", "13:00"]) {
      await choices.getByRole("button", { name: new RegExp("10:00–" + end) }).click();
      const roster = pickerPage.locator(width < 768 ? ".m-roster .wr-head" : ".rp-roster .rp-head");
      await roster.getByText(new RegExp("10:00–" + end)).waitFor();
      assert.ok((await roster.innerText()).includes(classTitle));
      assert.doesNotMatch(await roster.innerText(), /12\/12/);
      const fits = await roster.locator(".session-time").evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = range.getClientRects();
        const header = el.closest("header").getBoundingClientRect();
        return lines.length === 1 && lines[0].left >= header.left && lines[0].right <= header.right;
      });
      assert.ok(fits, "Time range must fit on one line at " + width);
      await pickerPage.getByRole("button", { name: "회차 목록", exact: true }).click();
      await choices.waitFor();
    }
  }
  // The two Saturday sessions share a start but end at 11:00 and 13:00.
  await pickerPage.setViewportSize({ width: 390, height: 844 });
  await pickerPage.clock.install({ time: new Date(date + "T00:59:30Z") });
  await pickerPage.goto(origin + "/admin?week=2026-12-07");
  const homeBoard = pickerPage.locator(".mobile-home .six-week");
  await homeBoard.locator(".tc.multi").waitFor();
  assert.equal(await homeBoard.locator(".live").count(), 0);
  await pickerPage.clock.fastForward(31_000);
  async function checkLiveRing(board, heading, cell) {
    await board.locator(heading + ".live").waitFor();
    const getRing = selector => board.locator(selector + ".live").evaluate(el => {
      const css = getComputedStyle(el, "::after");
      return [css.borderColor, css.borderWidth, css.borderStyle];
    });
    const ring = await getRing(heading);
    assert.deepEqual(ring.slice(1), ["2px", "solid"]);
    assert.deepEqual(await getRing(cell), ring);
    assert.match(await board.locator(cell + ".live").getAttribute("aria-label"), /진행 중/);
  }
  await checkLiveRing(homeBoard, ".tb-rh", ".tc");
  await pickerPage.goto(origin + "/admin/schedules?date=" + date);
  const schedule = pickerPage.locator(".six-board");
  await checkLiveRing(schedule, ".tb-rh", ".tc");
  await pickerPage.clock.fastForward(3_600_000);
  await pickerPage.setViewportSize({ width: 1280, height: 844 });
  await pickerPage.evaluate(() => document.documentElement.classList.add("dark"));
  const liveCard = schedule.locator(".cal-lane-card.live");
  await liveCard.waitFor();
  assert.match(await liveCard.getAttribute("aria-label"), /진행 중/);
  await pickerPage.clock.fastForward(7_200_000);
  await schedule.locator(".cal-lane-card.past").waitFor();
  assert.equal(await schedule.locator(".live").count(), 0);
  await pickerPage.close();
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
  await page.setViewportSize({ width: 390, height: 844 });
  const sourceKey = [sessions[0].program, sessions[0].start, sessions[0].end].join("|");
  await page.goto(origin + "/admin/schedules?date=" + date + "&session=" + encodeURIComponent(sourceKey));
  async function openMoveConfirmation() {
    await page.getByRole("button", { name: /회원 11/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "옮기기" }).click();
    await page.locator(".tc.multi").click();
    await page.getByRole("region", { name: "회차 목록" }).getByRole("button", { name: /10:00–13:00/ }).click();
    await page.getByRole("region", { name: "예약 옮기기" }).getByRole("button", { name: "옮기기" }).click();
  }
  const confirmation = page.getByRole("dialog", { name: "예약을 옮길까요?" });
  await openMoveConfirmation();
  await confirmation.getByRole("button", { name: "옮기기" }).click();
  await confirmation.getByRole("alert").filter({ hasText: "겹치는 예약이 있습니다." }).waitFor();
  await confirmation.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("button", { name: "그만두기" }).click();
  await openMoveConfirmation();
  await confirmation.waitFor();
  assert.equal(await confirmation.getByRole("alert").count(), 0);
  console.log("Mobile move confirmation clears the previous error after quitting");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
