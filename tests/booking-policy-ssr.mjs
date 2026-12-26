import dotenv from "dotenv";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  StaticRouterProvider,
  createStaticHandler,
  createStaticRouter,
} from "react-router";

dotenv.config({ quiet: true });
const build = await import("../build/server/index.js");
const policy = {
  durationMinutes: [40, 50, 90],
  defaultDurationMinutes: 40,
  firstStart: "09:10",
  lastStart: "20:00",
  startIntervalMinutes: 50,
  leadMinutes: 60,
  bookingWindow: { mode: "monthly", openingDay: 25 },
};
async function render(id, path, fixture, search = "") {
  const route = build.routes[id];
  assert.equal(typeof route?.module.default, "function", id);
  const handler = createStaticHandler([
    {
      id: route.id,
      path,
      Component: route.module.default,
      loader: () => fixture,
    },
  ]);
  const context = await handler.query(
    new Request(`https://lestly.test${path}${search}`),
  );
  assert.ok(!(context instanceof Response));
  assert.equal(context.errors, null);
  return renderToStaticMarkup(
    React.createElement(StaticRouterProvider, {
      router: createStaticRouter(handler.dataRoutes, context),
      context,
    }),
  );
}
const settings = await render(
  "features/admin/screens/settings",
  "/admin/settings",
  {
    now: "2026-10-29T00:00:00Z",
    bookingPolicy: policy,
    studentTypes: [
      {
        code: "STUDENT",
        label: "학생",
        sort_order: 0,
        is_active: true,
        is_default: true,
      },
    ],
    maxConcurrentStudents: 5,
    disabledBookingTimes: ["12:30"],
    disabledBookingDays: [],
  },
);
// "예약 시간" UI is removed (design decision); its stored values are re-posted
// unchanged as hidden inputs of the 예약 규칙 card.
assert.doesNotMatch(settings, /시작 시간 간격|시간표 미리보기/);
assert.match(settings, /name="durationMinutes"[^>]*value="40, 50, 90"/);
assert.match(settings, /name="leadMinutes"[^>]*value="60"/);
assert.match(settings, /name="firstStart"[^>]*value="09:10"/);
assert.match(settings, /name="lastStart"[^>]*value="20:00"/);
assert.match(settings, /name="startIntervalMinutes"[^>]*value="50"/);
assert.match(
  settings,
  /name="disabled_start_times"[^>]*value="\[&quot;12:30&quot;\]"/,
);
const sectionForms =
  settings.split("<script")[0].match(/<form\b[\s\S]*?<\/form>/g) ?? [];
const scopeForms = sectionForms.filter((markup) =>
  markup.includes('name="section"'),
);
assert.equal(scopeForms.length, 4);
const scopeForm = (id) =>
  scopeForms.find((markup) => markup.includes(`name="section" value="${id}"`));
assert.match(scopeForm("class_defaults"), /name="durationMinutes"/);
assert.doesNotMatch(
  scopeForm("class_defaults"),
  /name="firstStart"|name="cancellationMode"/,
);
// One card saves booking_times + cancellation_policy (posted separately).
assert.match(scopeForm("booking_times"), /name="firstStart"/);
assert.match(scopeForm("booking_times"), /name="cancellationMode"/);
assert.match(scopeForm("booking_times"), /예약 규칙 저장/);
assert.doesNotMatch(
  scopeForm("booking_times"),
  /name="durationMinutes"|name="max_concurrent_students"/,
);
assert.match(scopeForm("booking_window"), /예약 기간 저장/);
assert.doesNotMatch(
  scopeForm("booking_window"),
  /name="cancellationMode"|name="durationMinutes"/,
);
assert.match(scopeForm("booking_days"), /휴무 요일 저장/);
assert.match(settings, /설정 영역 바로가기/);
// One scrolling page: every card is rendered, chips are anchors.
for (const id of [
  "organization",
  "class-defaults",
  "booking-window",
  "booking-rules",
  "booking-days",
  "student-types",
]) {
  assert.match(settings, new RegExp(`href="#${id}"`));
  assert.match(settings, new RegExp(`<section id="${id}"`));
}
const fixture = {
  year: 2026,
  month: 10,
  now: "2026-10-26T00:00:00Z",
  selectedDate: "2026-10-27",
  nextSchedule: null,
  schedules: [],
  programs: [
    {
      program_id: 1,
      title: "분 단위 클래스",
      duration_minutes: 40,
      booking_duration_minutes: [40, 50, 90],
      max_capacity: 2,
    },
  ],
  classStartDate: "2026-10-01",
  classEndDate: "2026-11-30",
  allowedStartDate: "2026-10-26T00:00:00+09:00",
  allowedEndDate: "2026-11-30T23:59:59+09:00",
  canBook: true,
  bookingPolicy: policy,
};
const weekly = await render(
  "features/schedules/screens/calendar",
  "/my-schedules",
  fixture,
);
assert.match(weekly, /40분 수업 예약하기/);
assert.doesNotMatch(weekly, /3시간 수업 예약하기/);
const common = {
  bookingPolicy: policy,
  students: [
    {
      profile_id: "test-student",
      name: "샘플 수강생",
      region: null,
      phone: null,
    },
  ],
  programs: [
    {
      program_id: 1,
      title: "분 단위 클래스",
      duration_minutes: 40,
      booking_duration_minutes: [40, 50, 90],
      max_capacity: 2,
    },
  ],
};
const create = await render(
  "features/admin/screens/schedules/create",
  "/admin/schedules/new",
  common,
);
assert.match(create, /name="duration_minutes"/);
assert.match(create, /40분/);
assert.match(create, /09:10/);
const edit = await render(
  "features/admin/screens/schedules/edit",
  "/admin/schedules/10/edit",
  {
    ...common,
    isPast: false,
    schedule: {
      schedule_id: 10,
      student_id: "test-student",
      program_id: 1,
      start_time: "2099-01-01T21:15:00+09:00",
      end_time: "2099-01-02T00:15:00+09:00",
      student: { name: "샘플 수강생" },
      rrule: null,
    },
  },
);
assert.match(edit, /3시간 \(기존\)/);
assert.match(edit, /21:15 \(기존\)/);
assert.match(edit, /name="duration_minutes"/);
const ownClass = await render(
  "features/admin/screens/schedules/create",
  "/admin/schedules/new",
  {
    ...common,
    programs: [
      {
        program_id: 1,
        title: "클래스 자체 90분",
        subtitle: null,
        duration_minutes: 90,
        booking_duration_minutes: [90, 120],
        max_capacity: 2,
      },
    ],
  },
);
assert.match(ownClass, /name="duration_minutes"/);
assert.match(ownClass, /1시간 30분/);
assert.doesNotMatch(ownClass, /40분/);
const noClass = await render(
  "features/admin/screens/schedules/create",
  "/admin/schedules/new",
  { ...common, programs: [] },
);
assert.match(noClass, /예약할 활성 클래스가 없습니다/);
assert.match(noClass, /href="\/admin\/programs\/new"/);
assert.doesNotMatch(noClass, /name="duration_minutes"/);
const newClass = await render(
  "features/admin/screens/programs/create",
  "/admin/programs/new",
  {
    instructors: [],
    defaults: {
      duration_minutes: 50,
      booking_duration_minutes: [50, 90],
      max_capacity: 7,
    },
  },
);
assert.match(newClass, /name="duration_minutes"[^>]*value="50"/);
assert.match(newClass, /name="max_capacity"[^>]*value="7"/);
assert.match(newClass, /기존 클래스는 유지/);
const date = "2026-12-12";
const session = {
  program: 1,
  title: "토요 정규반",
  teacher: "담당 강사",
  date,
  start: date + "T01:00:00Z",
  end: date + "T02:00:00Z",
  regular: true,
  capacity: 5,
  booked: 1,
  remaining: 4,
  members: [
    { id: 1, studentId: "a", name: "예약 회원", recurring: true },
    { id: 2, studentId: "b", name: "취소 기록", cancelled: true },
  ],
};
const calendarData = {
  now: date + "T00:00:00Z",
  day: date,
  today: date,
  first: "2026-12-07",
  last: "2026-12-13",
  sessions: [session],
  selected: session,
  monthly: false,
  bookingBlocks: [],
  daysOff: [0],
  programs: [{ id: 1, title: session.title, active: true }],
  candidates: [
    {
      id: "c",
      name: "미예약 회원",
      phone: "",
      type: "성인",
      reason: "시간 겹침",
    },
  ],
};
async function calendarMarkup(values, search = "") {
  const html = await render(
    "features/admin/screens/schedules/calendar",
    "/admin/schedules",
    { ...calendarData, ...values },
    search,
  );
  return html.split("<script")[0];
}
// Exercise the home route with a selected week containing no sessions.
const programs = [
  { id: 1, title: session.title, active: true, weeklyStarts: ["2@10:00", "6@10:00"], durationMinutes: 60 },
  { id: 2, title: "자율 예약반", active: true, weeklyStarts: null, durationMinutes: 60 },
  { id: 3, title: "빈 시간표반", active: true, weeklyStarts: [], durationMinutes: 60 },
  { id: 4, title: "보관된 반", active: false, weeklyStarts: ["1@09:00"], durationMinutes: 60 },
];
async function mobileHome(week, sessions, classes = programs, search = "?week=" + week) {
  const board = { sessions, programs: classes, daysOff: [0] };
  const html = await render("features/admin/screens/dashboard", "/admin", {
    now: calendarData.now, today: date, defaultWeek: "2026-12-14", week, board, selected: week === calendarData.first ? null : board,
    ranges: [{ first: calendarData.first, last: "2026-12-26" }],
    count: 0, endingMonth: "2027-01", ending: 0, endingNames: "",
  }, search);
  return html.split('class="mobile-home m-body"')[1].split("<script")[0];
}
const automaticWeek = await mobileHome("2026-12-14", [], programs, "");
assert.match(automaticWeek, /12\/14 – 20/);
assert.match(automaticWeek, /href="\/admin\?week=2026-12-07"/);
assert.match(await mobileHome(calendarData.first, []), /12\/7 – 13/);
const emptyWeek = await mobileHome("2026-11-30", []);
assert.match(emptyWeek, /예정된 수업이 없어요/);
assert.match(emptyWeek, /자율 예약반/);
assert.match(emptyWeek, /빈 시간표반/);
assert.match(emptyWeek, /토요 정규반/);
assert.equal(emptyWeek.match(/class="tb-rh"/g)?.length, 3);
assert.equal(emptyWeek.match(/class="tc off"/g)?.length, 3);
assert.equal(emptyWeek.match(/class="tc none"/g)?.length, 18);
assert.doesNotMatch(emptyWeek, /보관된 반|href="\/admin\/schedules\?date=/);
const withSession = await mobileHome(calendarData.first, [session]);
assert.equal(withSession.match(/class="tb-rh"/g)?.length, 3);
assert.match(withSession, /aria-label="2026-12-12 토요 정규반 10:00 예약 1명, 남은 4자리"/);
assert.match(await mobileHome(calendarData.first, [], []), /이 주에 예정된 수업이 없어요/);

const filtered = await calendarMarkup(
  { sessions: [], selected: undefined, programs },
  "?class=2",
);
const grid = filtered.split('class="six-week wk-v2"')[1].split("<aside")[0];
assert.match(grid, /자율 예약반/);
assert.doesNotMatch(grid, /토요 정규반|보관된 반|aria-pressed=/);
assert.match(grid, /이 주에 예정된 수업이 없어요/);

const week = await calendarMarkup({});
assert.match(week, /<small><i class="dot water"><\/i>토요 정규반<\/small>/);
assert.match(week, /aria-label="2026-12-12 토요 정규반 명단"/);
assert.match(week, /예약됨 1명/);
assert.match(week, /예약 회원<small>매주 토/);
assert.match(week, /수강 중 · 예약 안 됨/);
assert.match(week, /disabled=""[^>]*>미예약 회원<small>시간 겹침/);
assert.doesNotMatch(week, /취소 기록/);
const longer = {
  ...session, end: date + "T04:00:00Z", booked: 2, remaining: 2,
  members: [{ id: 3, studentId: "c", name: "장시간 회원" }, { id: 4, studentId: "d", name: "오후 회원" }],
};
const overlapping = [{ ...session, remaining: 2 }, longer];
const groupedHome = await mobileHome(calendarData.first, overlapping);
assert.match(groupedHome, /예약 3명, 남은 2자리, 회차 2개/);
assert.match(groupedHome, /group=1%7C2026-12-12%7C10%3A00/);
assert.match(groupedHome, /오늘 12\/12\(토\)/);
assert.doesNotMatch(groupedHome, /class="m-plus"/);
const choices = await calendarMarkup({ sessions: overlapping, selected: undefined },
  "?group=1%7C2026-12-12%7C10%3A00");
assert.match(choices, /aria-label="회차 목록"/);
assert.match(choices, /10:00–11:00/);
assert.match(choices, /10:00–13:00/);
const chosen = await calendarMarkup({ sessions: overlapping, selected: longer });
assert.match(chosen, /class="session-list-back"/);
assert.match(chosen, /예약됨 2명/);
const shortRoster = await calendarMarkup({ sessions: overlapping, selected: overlapping[0] });
assert.match(shortRoster, /disabled=""[^>]*>미예약 회원<small>10:00–13:00/);
const month = await calendarMarkup({ monthly: true, selected: undefined });
// Mobile (.sch-m) and web (.sch-web) month grids both render.
assert.match(month, /class="mcal tnum sch-m"/);
assert.match(month, /class="cal-month tnum sch-web"/);
assert.match(month, /class="cal-month-chip available"/);
assert.match(month, /<em>10:00<\/em><b>1\/5<\/b>/);
assert.match(month, /<span class="sr-only">토요 정규반<\/span>/);
assert.match(month, /회차 1개 · 수강생 1명/);
const roster = await calendarMarkup({ monthly: true }, "?roster=full");
assert.match(roster, /full-roster month-view/);
assert.match(roster, /12\/12\(토\) <span class="session-time">10:00–11:00<\/span>/);
assert.match(roster, /aria-label="일정으로 돌아가기"/);
console.log(
  "Booking policy SSR passed: settings preview, minute bookings, admin create and unchanged legacy duration/start.",
);
