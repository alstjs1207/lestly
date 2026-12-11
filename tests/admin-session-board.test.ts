import assert from "node:assert/strict";
import test from "node:test";

import {
  type AdminSession,
  attHref,
  homeCards,
  monday,
  sessionHref,
  sessionKey,
  validDay,
} from "../app/features/admin/utils/session-board.ts";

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
