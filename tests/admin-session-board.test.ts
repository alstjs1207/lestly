import assert from "node:assert/strict";
import test from "node:test";
import { createElement, Fragment } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { Link, MemoryRouter } from "react-router";

import { loadMockedModule } from "./helpers/mocked-module.ts";
import * as sessionBoard from "../app/features/admin/utils/session-board.ts";

import {
  type AdminSession,
  attHref,
  classTone,
  classToneVar,
  homeCards,
  monday,
  sessionHref,
  sessionKey,
  teacherLabel,
  validDay,
  weekRows,
} from "../app/features/admin/utils/session-board.ts";

import { coversHomeWeek, defaultHomeWeek, revalidateHomeWeek } from "../app/features/admin/utils/home-week.ts";

const day = "2026-12-11",
  now = "2026-12-11T05:00:00.000Z";
function session(
  id: number,
  start: string,
  end: string,
  date = day,
): AdminSession {
  return {
    program: id,
    start: date + "T" + start + ":00.000Z",
    end: date + "T" + end + ":00.000Z",
    title: "class",
    teacher: "teacher",
    date,
    booked: 1,
    capacity: 5,
    remaining: 4,
    regular: false,
    members: [
      {
        id: 1,
        studentId: "member",
        name: "name",
        status: "PENDING",
        version: 0,
        recurring: false,
      },
    ],
  };
}
test("home prioritizes the running session, then a same-day upcoming roster, then an ended roster with pending attendance", () => {
  const past = session(1, "01:00", "02:00"),
    live = session(2, "04:00", "06:00"),
    next = session(1, "07:00", "09:00"),
    tomorrow = session(2, "04:00", "06:00", "2026-12-12");
  assert.deepEqual(homeCards([past, live, next, tomorrow], day, now), {
    hero: live,
    panel: live,
    pair: [past, next],
  });
  assert.equal(homeCards([past, next, tomorrow], day, now).panel, next);
  assert.equal(homeCards([past, tomorrow], day, now).panel, past);
  assert.equal(homeCards([past, tomorrow], day, now).hero, tomorrow);
  // Live session is today's last: pending ended sessions fill both slots.
  const past2 = session(2, "02:00", "03:00"),
    later = session(1, "07:00", "09:00", "2026-12-12");
  assert.deepEqual(
    homeCards([past, past2, live, tomorrow, later], day, now).pair,
    [past, past2],
  );
  // One pending ended session → it plus the next upcoming one.
  assert.deepEqual(homeCards([past, live, tomorrow, later], day, now).pair, [
    past,
    tomorrow,
  ]);
});
test("both admin board entry points preserve class and complete interval when sessions start together", () => {
  const a = session(1, "04:00", "06:00"),
    b = session(2, "04:00", "06:00"),
    c = session(1, "04:00", "07:00");
  assert.equal(new Set([a, b, c].map(sessionKey)).size, 3);
  for (const path of [attHref(a), sessionHref(a)]) {
    const q = new URL(path, "https://fixture.test").searchParams;
    assert.equal(q.get("session"), sessionKey(a));
    assert.equal(q.get("date"), day);
  }
  assert.equal(monday("2027-01-03"), "2026-12-28");
  assert.equal(validDay("2026-02-30", day), day);
});

test("teacherLabel appends 강사 once and keeps the unassigned fallback", () => {
  assert.equal(teacherLabel("김하린"), "김하린 강사");
  assert.equal(teacherLabel("김하린 강사"), "김하린 강사");
  assert.equal(teacherLabel("강사 미지정"), "강사 미지정");
  assert.equal(teacherLabel(" "), "강사 미지정");
});

test("classTone cycles water/draw by program id", () => {
  assert.equal(classTone(1), "water");
  assert.equal(classTone(2), "draw");
  assert.equal(classTone(3), "water");
  assert.equal(classToneVar(2), "--cls-draw");
});

test("weekly timetable rows retain real intervals and never fabricate sessions", () => {
  const regular = session(1, "01:00", "02:00"),
    longer = session(1, "01:00", "03:00"),
    other = session(2, "01:00", "02:00"),
    archived = session(3, "02:00", "03:00"),
    outside = session(4, "01:00", "02:00", "2026-12-18");
  const programs = [1, 2, 3, 4].map((id) => ({
    id,
    title: "class",
    active: id !== 3,
    weeklyStarts: id === 4 ? null : ["1@10:00", "5@10:00"],
    durationMinutes: 60,
  }));
  const rows = weekRows([longer, regular, other, archived, outside], [day], programs)
    .map(([, row]) => row);
  assert.deepEqual(rows.map((row) => [row.program, row.label, row.cells.get(day)]), [
    [1, "10:00", regular],
    [1, "10:00", longer],
    [2, "10:00", other],
    [3, "11:00", archived],
    [4, "", undefined],
  ]);
});

test("weekly rows prioritize more weekday starts, then group by name and identity", () => {
  const programs = [
    { id: 3, title: "소묘", times: ["1@09:00", "5@09:00", "5@15:00"] },
    { id: 2, title: "기초", times: ["1@12:00", "5@12:00"] },
    { id: 1, title: "기초", times: ["5@14:00", "5@10:00"] },
  ].map(({ id, title, times }) => ({
    id, title, weeklyStarts: times, active: true, durationMinutes: 60,
  }));
  const rows = weekRows([], [day], programs).map(([, r]) => [r.program, r.label]);
  assert.deepEqual(rows, [
    [3, "09:00"], [3, "15:00"], [1, "10:00"], [1, "14:00"], [2, "12:00"],
  ]);
});

test("regular and booked intervals at the same start count once, including extra sessions only in the selected week", () => {
  const programs = [
    { id: 1, title: "가", weeklyStarts: ["5@10:00"] },
    { id: 2, title: "나", weeklyStarts: ["1@10:00", "5@10:00"] },
  ].map(p => ({ ...p, active: true, durationMinutes: 60 }));
  const sessions = [
    session(1, "01:00", "02:00"),
    session(1, "01:00", "03:00"),
    session(1, "04:00", "05:00", "2026-12-18"),
  ].map(s => ({ ...s, title: "가" }));
  const firstProgram = () => weekRows(sessions, [day], programs)[0][1].program;
  assert.equal(firstProgram(), 2);
  sessions.push({ ...session(1, "04:00", "05:00"), title: "가" });
  assert.equal(firstProgram(), 1);
});

test("home advances at the last regular or separately booked session's actual end", () => {
  const first = "2026-12-07", next = "2026-12-14";
  const regular = { ...session(1, "01:00", "04:00"), regular: true, booked: 0 };
  const extended = session(1, "01:00", "07:00");
  const cancelled = { ...session(1, "08:00", "09:00"), booked: 0 };
  const sunday = session(2, "01:00", "03:00", "2026-12-13");
  const followingWeek = session(2, "01:00", "03:00", next);
  const choose = (time: string, rows: AdminSession[]) =>
    defaultHomeWeek(first, new Date(time), rows);

  assert.equal(choose(regular.start, [regular]), first);
  assert.equal(choose(regular.end, [regular, extended]), first);
  assert.equal(choose(extended.end, [regular, extended, cancelled, followingWeek]), next);
  assert.equal(choose(extended.end, [extended, sunday]), first);
  const overnight = { ...regular, end: "2026-12-11T16:00:00.000Z" };
  assert.equal(choose("2026-12-11T15:30:00.000Z", [overnight]), first);
  assert.equal(choose(overnight.end, [overnight]), next);
  assert.equal(choose(sunday.end, []), next);
});

test("week reuse requires all seven days, including when ranges touch", () => {
  const week = "2026-12-14";
  const first = { first: "2026-12-07", last: "2026-12-19" };
  assert.ok(!coversHomeWeek([first], week));
  assert.ok(
    coversHomeWeek([first, { first: "2026-12-20", last: "2026-12-24" }], week),
  );
  assert.ok(
    !coversHomeWeek([first, { first: "2026-12-21", last: "2026-12-30" }], week),
  );
  assert.ok(coversHomeWeek([first], "2026-12-07"));
});
test("only a home week link skips revalidation; refresh and writes still reload", () => {
  const check = (from: string, to: string, formMethod?: "POST") =>
    revalidateHomeWeek({
      currentUrl: new URL(from, "https://example.test"),
      nextUrl: new URL(to, "https://example.test"),
      formMethod,
      currentParams: {},
      nextParams: {},
      defaultShouldRevalidate: true,
    });
  const w = "/admin?week=2026-12-14";
  assert.equal(check("/admin", w), false);
  assert.equal(check(w, "/admin"), false);
  assert.equal(check(w, w), true);
  assert.equal(check("/admin", w, "POST"), true);
  assert.equal(check("/admin?lang=en", w), true);
  assert.equal(check("/admin/schedules", w), true);
});

test("weekly boards show a seat meter only for sessions with applicants", () => {
  const { WeekBoard } = loadMockedModule<typeof import("../app/features/admin/components/week-board")>(
    new URL("../app/features/admin/components/week-board.tsx", import.meta.url),
    {
      react: { Fragment },
      "react/jsx-runtime": jsxRuntime,
      "react-router": { Link },
      "../utils/session-board": sessionBoard,
    },
  );
  for (const compact of [true, false]) {
    for (const [booked, remaining] of [[0, 5], [0, 3], [0, 0], [1, 4], [5, 0]]) {
      const slot = { ...session(1, "07:00", "09:00"), booked, remaining };
      const html = renderToStaticMarkup(createElement(MemoryRouter, {},
        createElement(WeekBoard, {
          sessions: [slot], first: monday(day), today: day, now, daysOff: [],
          compact, selected: sessionKey(slot), onSelect: compact ? undefined : () => {},
        }),
      ));
      assert.ok(html.includes(`예약 ${booked}명, 남은 ${remaining}자리`));
      assert.equal(html.includes('class="bar thin'), booked > 0);
      assert.equal(html.includes('class="wbar"'), !compact && booked > 0);
    }
  }
});
