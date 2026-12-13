// Built route coverage for Phase 6. Fixtures never invoke live loaders or mutations.
import dotenv from "dotenv";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  StaticRouterProvider,
  createStaticHandler,
  createStaticRouter,
} from "react-router";

import { learningHeatmap } from "../app/features/schedules/utils/learning-records.ts";

dotenv.config({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
  quiet: true,
});
const build = await import("../build/server/index.js");
async function render(id, path, fixture) {
  const route = build.routes[id];
  assert.equal(typeof route?.module.default, "function");
  const handler = createStaticHandler([
    {
      id: route.id,
      path,
      Component: route.module.default,
      loader: () => fixture,
    },
  ]);
  const context = await handler.query(
    new Request(`https://lestly.test${path}`),
  );
  assert.ok(!(context instanceof Response));
  assert.equal(context.errors, null);
  return renderToStaticMarkup(
    React.createElement(StaticRouterProvider, {
      router: createStaticRouter(handler.dataRoutes, context),
      context,
    }),
  ).split("<script")[0];
}
const now = "2026-10-30T03:00:00Z";
const program = {
  program_id: 1,
  title: "온라인 과외",
  location_type: "online",
  location_address: "이전 오프라인 주소",
};
const schedule = {
  schedule_id: 1,
  start_time: "2026-10-29T01:00:00Z",
  end_time: "2026-10-29T01:50:00Z",
  attendance_status: "PRESENT",
  program,
};
const home = {
  profileId: "fixture",
  name: "검증",
  now,
  classStartDate: null,
  classEndDate: null,
  totalHours: 1,
  thisMonthHours: 1,
  thisMonthCount: 1,
  upcomingCount: 1,
  nextSchedule: {
    ...schedule,
    start_time: "2026-11-01T01:00:00Z",
    end_time: "2026-11-01T01:50:00Z",
  },
  chart: [],
};
const online = await render(
  "features/users/screens/coaching-dashboard",
  "/dashboard",
  home,
);
assert.match(online, /온라인 수업 · 접속 방법은 담당 강사/);
assert.doesNotMatch(online, /이전 오프라인 주소|학원/);
const ended = await render(
  "features/users/screens/coaching-dashboard",
  "/dashboard",
  { ...home, graduated: true },
);
assert.match(ended, /이 운영 공간의 수강이 종료된 상태/);
assert.doesNotMatch(ended, /href="\/my-schedules\?book=1"/);
const records = await render(
  "features/users/screens/learning-records",
  "/learning-records",
  {
    profileId: "fixture",
    now,
    year: 2026,
    month: 10,
    all: false,
    firstMonth: "2026-10",
    schedules: [schedule],
    heatmap: learningHeatmap([schedule], new Date(now)),
    totalHours: 0.8,
    periodHours: 0.8,
  },
);
assert.match(records, /수업 1회 · 총 50분/);
assert.match(records, /하루 참여 횟수/);
assert.doesNotMatch(records, /6시간 미만|9시간\+/);
const types = [
  {
    code: "ADULT",
    label: "성인",
    is_active: true,
    is_default: true,
    sort_order: 0,
  },
];
const blank = await render(
  "features/admin/screens/students/create",
  "/admin/students/new",
  { studentTypes: types, classStartDate: "2026-11-04", classEndDate: "" },
);
assert.match(blank, /class="stu-more"(?![^>]*data-open)/);
assert.match(blank, /name="class_start_date"[^>]*value="2026-11-04"/);
const endInput = blank.match(/<input[^>]*id="class_end_date"[^>]*>/)?.[0] ?? "";
assert.match(endInput, /required=""/);
assert.match(endInput, /value=""/);
for (const label of ["1개월", "3개월", "6개월", "1년"])
  assert.ok(blank.includes(label));
assert.doesNotMatch(blank, /1년 후 날짜로 자동 저장/);
assert.match(blank, /보호자 정보 <span class="optl">선택<\/span>/);
const edit = await render(
  "features/admin/screens/students/edit",
  "/admin/students/fixture/edit",
  {
    studentTypes: types,
    student: {
      profile_id: "fixture",
      name: "검증",
      type: "ADULT",
      phone: "01000000000",
      parent_name: "기존 보호자",
      parent_phone: "01011111111",
    },
  },
);
assert.match(edit, /class="stu-more"[^>]*data-open=""/);
assert.match(edit, /name="parent_name"[^>]*value="기존 보호자"/);
assert.match(edit, /name="parent_phone"[^>]*value="010-1111-1111"/);
const catalog = await render(
  "features/admin/screens/programs/create",
  "/admin/programs/new",
  { instructors: [] },
);
const privateSlugInput =
  catalog.match(/<input[^>]*name="slug"[^>]*>/)?.[0] ?? "";
assert.match(privateSlugInput, /type="hidden"/);
assert.doesNotMatch(
  catalog,
  /공개 URL 슬러그|공개 페이지로 게시|외부 페이지는/,
);
assert.match(
  catalog,
  /<input[^>]*type="hidden"[^>]*name="is_public"[^>]*value=""/,
);
assert.doesNotMatch(privateSlugInput, /required=""/);
assert.match(catalog, /담당 강사/);
assert.match(catalog, /미지정/);
assert.match(catalog, /강사 추가/);
const publicCatalog = await render(
  "features/admin/screens/programs/create",
  "/admin/programs/new",
  { instructors: [], defaults: { is_public: true, slug: "kept-Slug" } },
);
const publicSlugInput =
  publicCatalog.match(/<input[^>]*name="slug"[^>]*>/)?.[0] ?? "";
assert.match(publicSlugInput, /type="hidden"/);
assert.doesNotMatch(publicSlugInput, /required=""/);
assert.match(
  publicCatalog,
  /<input[^>]*type="hidden"[^>]*name="is_public"[^>]*value="on"/,
);
assert.match(publicSlugInput, /value="kept-Slug"/);
assert.match(catalog, /이 클래스의 실제 예약에 적용/);
assert.match(catalog, /반복 예약은 이 횟수가 아닌/);
assert.match(catalog, /같은 시간대 수업에 참여할 수 있는 최대 인원/);
// Menu audit regressions exercise built screens without live loaders or writes.
const menuProgram = {
  program_id: 71,
  title: "무료 검토 클래스",
  status: "ACTIVE",
  price: 0,
  duration_minutes: 60,
  booking_duration_minutes: [60],
  max_capacity: 5,
  total_sessions: null,
  weekly_starts: ["1@10:00"],
  description: "등록된 클래스 설명",
  cover_image_url: "https://example.test/cover.png",
  created_at: now,
  updated_at: now,
  curriculum: Array.from({ length: 3 }, (_, i) => ({
    session: i + 1,
    title: `과정 ${i + 1}`,
    description: `세부 설명 ${i + 1}`,
  })),
};
const menuEdit = await render(
  "features/admin/screens/programs/edit",
  "/admin/programs/71/edit",
  { program: menuProgram, instructors: [] },
);
assert.match(menuEdit, /name="price"[^>]*value="0"/);
assert.match(menuEdit, /name="total_sessions"[^>]*value=""/);
const menuDetail = await render(
  "features/admin/screens/programs/detail",
  "/admin/programs/71",
  { program: menuProgram, hasSchedules: false },
);
assert.ok(menuDetail.includes("0원"));
assert.equal(
  menuDetail.split("등록된 클래스 설명").length - 1,
  2,
  "description appears on PC and mobile",
);
assert.equal(
  menuDetail.split("세부 설명 3").length - 1,
  2,
  "complete curriculum appears on PC and mobile",
);
assert.match(menuDetail, /alt="무료 검토 클래스 커버 이미지"/);
const person = {
  instructor_id: 71,
  name: "검토강사",
  photo_url: "https://example.test/teacher.png",
  created_at: now,
};
const personDetail = await render(
  "features/admin/screens/instructors/detail",
  "/admin/instructors/71",
  { person, classes: [], account: undefined },
);
assert.equal(
  (
    personDetail.match(
      /<img[^>]*src="https:\/\/example\.test\/teacher\.png"/g,
    ) ?? []
  ).length,
  2,
  "photo appears on PC and mobile",
);
const personList = await render(
  "features/admin/screens/instructors/list",
  "/admin/instructors",
  { instructors: [{ ...person, classes: [] }] },
);
assert.equal(
  (
    personList.match(/<img[^>]*src="https:\/\/example\.test\/teacher\.png"/g) ??
    []
  ).length,
  2,
  "photo appears in both lists",
);
const noDates = await render(
  "features/admin/screens/students/edit",
  "/admin/students/fixture/edit",
  {
    studentTypes: types,
    student: {
      profile_id: "fixture",
      name: "검증",
      type: "ADULT",
      phone: "029876543",
    },
  },
);
assert.match(
  noDates,
  /필수 <!-- -->3<!-- -->개 중 <!-- -->3<!-- -->개|필수 3개 중 3개/,
);
const studentDetail = await render(
  "features/admin/screens/students/detail",
  "/admin/students/fixture",
  {
    studentTypes: types,
    student: {
      profile_id: "fixture",
      name: "검증",
      type: "ADULT",
      state: "NORMAL",
      birth_date: "2999-01-01",
      color: "#123abc",
    },
    monthlySchedules: [],
    nextMonthSchedules: [],
    currentMonth: 12,
    nextMonth: 1,
    totalHours: Promise.resolve({ fixture: 0 }),
  },
);
assert.equal(studentDetail.split("캘린더 색상").length - 1, 2);
assert.doesNotMatch(studentDetail, /-\d+세/);
const originalTz = process.env.TZ;
try {
  process.env.TZ = "America/Los_Angeles";
  const monthList = await render(
    "features/admin/screens/schedules/list",
    "/admin/schedules/list",
    {
      year: 2026,
      month: 12,
      allDays: [
        {
          date: "2026-12-13",
          day: 13,
          isToday: true,
          isPast: false,
          schedules: [
            {
              schedule_id: 71,
              start_time: "2026-12-13T01:00:00Z",
              end_time: "2026-12-13T02:00:00Z",
              student: { name: "시간검증" },
            },
          ],
        },
      ],
    },
  );
  assert.match(monthList, /오전 10:00/);
  assert.match(monthList, />일<\/td>/);
  const notice = await render(
    "features/notifications/screens/list",
    "/admin/notifications",
    {
      notifications: [
        {
          notification_id: 71,
          type: "ALIMTALK",
          recipient_name: "시간검증",
          recipient_phone: "0212345678",
          created_at: "2026-12-13T01:00:00Z",
          alimtalk_status: "SENT",
          email_status: null,
        },
      ],
      totalCount: 1,
      totalPages: 1,
      currentPage: 1,
    },
  );
  assert.ok(notice.includes("02-1234-5678"));
  assert.match(notice, /오전 10:00/);
} finally {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
}
console.log(
  "Phase 6 built-route SSR passed: online home, ended access, short lesson heatmap, optional guardian data and catalog policy guidance.",
);
