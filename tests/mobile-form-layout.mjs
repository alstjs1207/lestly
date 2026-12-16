// Used by the local fixture server in admin-schedule-dock-browser.mjs.
import assert from "node:assert/strict";

import { DEFAULT_BOOKING_POLICY } from "../app/features/app-settings/booking-policy.ts";
import { DEFAULT_BOOKING_WINDOW } from "../app/features/app-settings/booking-window.ts";
import { DEFAULT_STUDENT_TYPES } from "../app/features/organizations/student-types.ts";

export function formFixtures(date, program) {
  const user = {
    name: "관리자",
    id: "fixture",
    email: "user@example.test",
    user_metadata: { name: "관리자" },
    identities: [{ provider: "email" }],
  };
  const profile = { name: "테스트 사용자", marketing_consent: false };
  const account = { user, profile, identities: { data: { identities: [] } } };
  const student = {
    ...profile,
    name: "StudentFullName".repeat(5),
    profile_id: "1",
    birth_date: "1996-02-29",
    class_start_date: date,
    class_end_date: "2027-12-12",
  };
  const studentTypes = DEFAULT_STUDENT_TYPES;
  const organization = { name: "테스트 조직" };
  const template = {
    super_template_id: 1,
    type: "SYS_REMIND_STUDENT",
    name: "수업 알림",
    status: "ACTIVE",
    default_timing: "SCHEDULED",
    content: "알림",
    variables: [],
  };
  const now = date + "T00:00:00Z";
  const calendar = {
    schedules: [],
    programs: [program, { ...program, program_id: 2, title: "두 번째 클래스" }],
    year: 2026,
    month: 12,
    now,
    selectedDate: date,
    nextSchedule: null,
    classStartDate: date,
    classEndDate: "2027-12-12",
    allowedStartDate: date,
    allowedEndDate: "2027-12-12",
    canBook: true,
  };
  return {
    "features/admin/screens/students/create": {
      studentTypes,
      classStartDate: date,
      classEndDate: "2027-12-12",
    },
    "features/admin/screens/students/edit": { studentTypes, student },
    "features/admin/screens/students/bulk-create": {
      studentTypes,
      classStartDate: date,
      draftKey: "form-audit",
    },
    "features/admin/screens/programs/create": { instructors: [] },
    "features/admin/screens/instructors/create": { pushAccounts: [] },
    "features/admin/screens/instructors/edit": {
      instructor: { instructor_id: 1, name: "강사" },
      pushAccounts: [],
    },
    "features/admin/screens/organization": { organization },
    "features/admin/screens/account": account,
    "features/admin/screens/settings": {
      organization,
      studentTypes,
      now,
      maxConcurrentStudents: 5,
      disabledBookingTimes: [],
      disabledBookingDays: [],
      bookingPolicy: {
        ...DEFAULT_BOOKING_POLICY,
        bookingWindow: DEFAULT_BOOKING_WINDOW,
      },
    },
    "features/notifications/screens/templates": {
      templates: [
        template,
        { ...template, super_template_id: 2, type: "ADM_BOOK_STUDENT" },
      ],
      testSendCount: 0,
      maxTestSendPerDay: 5,
    },
    "features/notifications/screens/consultation-detail": {
      consultation: {
        created_at: now,
        recipient_name: "문의자",
        recipient_phone: "01012345678",
      },
    },
    "features/super-admin/layouts/super-admin.layout": {
      user,
      organizations: [],
    },
    "features/super-admin/screens/templates": { templates: [template] },
    "features/super-admin/screens/org-dashboard": {
      organization,
      stats: {
        totalStudents: 1,
        activeStudents: 1,
        graduatedStudents: 0,
        todayScheduleCount: 0,
      },
      events: [],
      notificationsEnabled: false,
    },
    "features/users/screens/coaching-dashboard": {
      profileId: "1",
      name: "회원",
      now,
      classStartDate: date,
      classEndDate: "2027-12-12",
      totalHours: 0,
      thisMonthHours: 0,
      thisMonthCount: 0,
      upcomingCount: 0,
      nextSchedule: null,
      chart: [],
    },
    "features/users/screens/account": account,
    "features/users/layouts/dashboard.layout": {
      user,
      organizationName: organization.name,
      profileName: profile.name,
    },
    "dashboard-schedules": {
      user,
      organizationName: organization.name,
      profileName: profile.name,
    },
    "features/auth/screens/admin-signup-verify": { email: user.email },
    "features/auth/screens/admin-signup-profile": { email: user.email },
    "features/auth/screens/admin-organization-setup": { user },
    "features/auth/screens/set-password": { email: user.email },
    "features/auth/screens/otp/complete": { email: user.email },
    "features/class/screens/class-detail": { program, consultEnabled: true },
    "features/users/screens/learning-records": {
      schedules: [],
      heatmap: Array.from({ length: 84 }, (_, i) => ({
        date: new Date(Date.parse(now) - i * 86400000)
          .toISOString()
          .slice(0, 10),
        count: 0,
        minutes: 0,
      })),
      totalHours: 0,
      periodHours: 0,
      profileId: "1",
      now,
      year: 2026,
      month: 12,
      firstMonth: "2026-12",
    },
    "features/schedules/screens/calendar": calendar,
    "features/schedules/screens/my-schedules": calendar,
  };
}

async function prepareStudent(page) {
  const toggle = page.locator(".stu-more-toggle");
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
  if (page.url().endsWith("/edit"))
    assert.equal(await page.locator("#birth_date").inputValue(), "1996-02-29");
  const birthday = page.locator("#birth_date");
  await birthday.fill("20010229");
  assert.equal(await birthday.evaluate((input) => input.validity.valid), false);
  await birthday.fill("");
  assert.equal(await birthday.evaluate((input) => input.validity.valid), true);
  await birthday.fill("20000229");
  assert.equal(await birthday.evaluate((input) => input.validity.valid), true);
  await page.locator("#parent_phone").fill("01012345678");
  const values = await page
    .locator(".stu-form-card")
    .evaluate((form) => Object.fromEntries(new FormData(form)));
  assert.equal(values.birth_date, "2000-02-29");
  assert.equal(values.parent_phone, "010-1234-5678");
  await page.getByRole("button", { name: "3개월", exact: true }).click();
  assert.equal(
    await page.locator("#class_end_date").inputValue(),
    "2027-03-12",
  );
}
async function prepareProgram(page) {
  const more = page.locator('.six-more-toggle[aria-expanded="false"]');
  if (await more.count()) await more.first().click();
  const add = page
    .getByRole("button", { name: "회차 추가", exact: true })
    .last();
  if (await add.isVisible()) await add.click();
}

const button = (name) => (page) =>
  page.getByRole("button", { name, exact: true }).last().click();
const screens = [
  ["/admin/students/new", prepareStudent],
  ["/admin/students/1/edit", prepareStudent],
  ["/admin/students/bulk"],
  ["/admin/programs/new", prepareProgram],
  ["/admin/programs/1/edit", prepareProgram],
  ["/admin/instructors/new", button("경력 추가")],
  ["/admin/instructors/1/edit", button("경력 추가")],
  [
    "/admin/programs/new",
    async (page) => {
      await page.locator("#instructor_id").click();
      await page
        .getByRole("option", { name: "+ 강사 추가", exact: true })
        .click();
      await page.getByRole("dialog").waitFor();
    },
  ],
  ["/admin/schedules/new"],
  ["/admin/schedules/new", button("타임 외 시간으로 등록")],
  ["/admin/schedules/1/edit"],
  ...[
    "조직 정보",
    "클래스 기본값",
    "예약 기간",
    "예약 규칙",
    "휴무 요일",
    "수강생 유형",
  ].map((name) => [
    "/admin/settings",
    (page) => page.getByRole("link", { name, exact: true }).click(),
  ]),
  ["/admin/organization"],
  ["/admin/account"],
  ["/admin/consultations/1"],
  [
    "/admin/notifications/templates",
    (page) =>
      page.getByRole("button", { name: "설정", exact: true }).first().click(),
  ],
  [
    "/admin/notifications/templates",
    async (page) => {
      await button("설정")(page);
      await page.locator('input[name="scheduledSendTime"]').waitFor();
    },
  ],
  [
    "/super-admin/templates",
    (page) => page.locator("tbody button").first().click(),
  ],
  ["/super-admin/org/fixture"],
  ["/dashboard", (page) => page.locator("#daily-reflection").waitFor()],
  ["/admin/signup"],
  ["/admin/signup/verify"],
  [
    "/admin/signup/profile",
    async (page) => {
      await page.locator("#name").fill("가입 검증");
      await page.locator("#password").fill("Layout-Test-123!");
      await page.locator("#passwordConfirm").fill("Layout-Test-123!");
    },
  ],
  ["/admin/signup/organization"],
  ["/login", async (page) => {
    await page.getByRole("button", { name: /이메일.*로그인/ }).click();
    await page.locator("#email").waitFor({ state: "visible" });
  }],
  ["/auth/forgot-password/reset"],
  ["/auth/forgot-password/create"],
  ["/auth/set-password"],
  ["/auth/magic-link"],
  ["/auth/otp/start"],
  ["/auth/otp/complete"],
  ["/account"],
  ["/contact"],
  [
    "/class/test",
    (page) => page.locator('footer[aria-label="클래스 상담"] button').click(),
  ],
  [
    "/learning-records?tab=reflections",
    (page) => page.locator("#daily-reflection").waitFor(),
  ],
  [
    "/my-schedules",
    (page) => page.locator("#student-booking-program").waitFor(),
  ],
  ["/my-schedules", button("다른 날짜 선택")],
  [
    "/my-schedules/list",
    async (page) => {
      await button("수업 예약")(page);
      await page.locator("#booking-program").waitFor();
    },
  ],
];

export async function auditMobileForms(browser, origin) {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 720 },
  });
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date("2026-12-12T00:00:00Z"));
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const failures = [];
  for (const [path, prepare] of screens) {
    try {
      console.log("Checking", path);
      await page.setViewportSize({ width: 320, height: 720 });
      await page.goto(origin + path, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        () => window.__reactRouterDataRouter?.state.initialized,
      );
      await prepare?.(page);
      for (const width of [320, 375, 390, 430]) {
        await page.setViewportSize({ width, height: 720 });
        const faults = await page.evaluate(async () => {
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          const viewport = document.documentElement.clientWidth;
          const container =
            document.querySelector('[role="dialog"][data-state="open"]') ??
            document;
          const fields = [
            ...container.querySelectorAll(
              'input:not([type="hidden"]), textarea, select, [role="combobox"], .six-settings .set-cards button, form button[type="submit"]',
            ),
          ].filter(
            (el) =>
              el.offsetWidth > 2 &&
              el.offsetHeight > 2 &&
              !el.closest('[aria-hidden="true"]') &&
              getComputedStyle(el).visibility !== "hidden",
          );
          const issues = [];
          // Measure the card's content edge, even if the form itself has expanded.
          if (location.pathname === "/admin/signup/profile") {
            const card = document.querySelector(".auth-card");
            const bounds = card.getBoundingClientRect();
            const css = getComputedStyle(card);
            for (const id of ["name", "password", "passwordConfirm"]) {
              const rect = document.getElementById(id).getBoundingClientRect();
              if (
                rect.left < bounds.left + parseFloat(css.paddingLeft) - 1 ||
                rect.right > bounds.right - parseFloat(css.paddingRight) + 1
              )
                issues.push(id + " exceeds profile card padding");
            }
          }
          for (const picker of container.querySelectorAll(
            'input#date[type="date"], input[name="start_time"][type="time"], input[name="scheduledSendTime"], input#student-booking-date',
          )) {
            // Reproduce native content-box sizing and compare against the field
            // that also contains the label, not just the new flex wrapper.
            picker.style.setProperty("box-sizing", "content-box", "important");
            const field = picker.parentElement.parentElement;
            const bounds = field.getBoundingClientRect();
            const css = getComputedStyle(field);
            const rect = picker.getBoundingClientRect();
            if (
              rect.left < bounds.left + parseFloat(css.paddingLeft) - 1 ||
              rect.right > bounds.right - parseFloat(css.paddingRight) + 1
            )
              issues.push(
                (picker.name || picker.id) + " exceeds native picker field",
              );
            picker.style.removeProperty("box-sizing");
          }
          const studentForm = document.querySelector(".stu-form-card");
          if (studentForm) {
            const name = studentForm
              .querySelector("#name")
              .getBoundingClientRect();
            for (const field of ["class_start_date", "class_end_date"]) {
              const input = studentForm.elements.namedItem(field);
              const frame = input.parentElement.getBoundingClientRect();
              const editor = input.getBoundingClientRect();
              if (
                Math.abs(frame.left - name.left) > 1 ||
                Math.abs(frame.right - name.right) > 1 ||
                Math.abs(frame.height - name.height) > 1 ||
                editor.left < frame.left ||
                editor.right > frame.right
              )
                issues.push(field + " does not fit the name field dimensions");
            }
          }
          if (!fields.length) issues.push("no editable controls rendered");
          for (const el of fields) {
            const rect = el.getBoundingClientRect();
            const id =
              el.name ||
              el.id ||
              el.getAttribute("aria-label") ||
              el.outerHTML.slice(0, 65);
            if (
              el.matches(
                "textarea,input:is([type=text],[type=email],[type=tel],[type=number],[type=date],[type=password],[type=search],:not([type]))",
              ) &&
              !el.readOnly &&
              !el.disabled &&
              parseFloat(getComputedStyle(el).fontSize) < 16 &&
              getComputedStyle(el).opacity !== "0"
            )
              issues.push(id + " focus font " + getComputedStyle(el).fontSize);
            // A bulk table intentionally scrolls, but its fields must fit their cells.
            const host =
              el.closest(
                ".field, [role=cell], td, label:has(input[type=date]), .registration-dock, .card2, [role=dialog], form:not(.contents)",
              ) ?? el.parentElement;
            const box = host.getBoundingClientRect();
            const inScrollTable = el.closest(".stu-bulk-tbl");
            if (
              (!inScrollTable &&
                (rect.left < -1 || rect.right > viewport + 1)) ||
              rect.left < box.left - 1 ||
              rect.right > box.right + 1
            )
              issues.push(
                id +
                  " extends outside field or viewport (" +
                  Math.round(rect.left) +
                  ".." +
                  Math.round(rect.right) +
                  ")",
              );
          }
          const textField = fields.find(
            (el) =>
              el.matches(
                "input:not([type=hidden]):not([type=file]),textarea",
              ) && !el.disabled,
          );
          if (textField) {
            textField.focus();
            if (window.scrollX)
              issues.push(
                "horizontal page movement on focus: " + window.scrollX,
              );
            textField.blur();
          }
          window.scrollTo({ left: 200, behavior: "instant" });
          if (
            window.scrollX ||
            document.documentElement.scrollWidth > viewport + 1
          )
            issues.push(
              "page scrollWidth " +
                document.documentElement.scrollWidth +
                " / " +
                viewport,
            );
          window.scrollTo({ left: 0, behavior: "instant" });
          return issues;
        });
        if (faults.length)
          failures.push(path + " " + width + ": " + faults.join(", "));
      }
    } catch (error) {
      failures.push(
        path +
          " (" +
          (await page.locator("body").innerText()).slice(0, 100) +
          "): " +
          error.message.split("\n").slice(0, 3).join(" "),
      );
    }
  }
  await page.close();
  assert.deepEqual(failures, []);
  console.log(
    screens.length + " mobile form states passed at 320, 375, 390 and 430px",
  );
}
