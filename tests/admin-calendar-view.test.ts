import assert from "node:assert/strict";
import test from "node:test";

import {
  calendarGroups,
  calendarOccupancy,
  calendarState,
} from "../app/features/admin/utils/calendar-view.ts";
import {
  type AdminSession,
  groupOccupancy,
} from "../app/features/admin/utils/session-board.ts";

const session = (
  program: number,
  start: string,
  end: string,
): AdminSession => ({
  program,
  start,
  end,
  date: "2026-11-18",
  title: "수채화",
  teacher: "김하린",
  regular: true,
  capacity: 8,
  remaining: 5,
  booked: 2,
  members: [],
});
const a = session(1, "2026-11-18T06:00:00Z", "2026-11-18T08:00:00Z");
const b = {
  ...a,
  end: "2026-11-18T09:00:00Z",
  regular: false,
  booked: 1,
  remaining: 6,
};
const c = session(2, "2026-11-18T06:00:00Z", "2026-11-18T07:00:00Z");
const d = session(1, "2026-11-18T09:00:00Z", "2026-11-18T10:00:00Z");

test("calendar cards keep same-start durations together without merging other classes or times", () => {
  const input = [d, c, b, a];
  const groups = calendarGroups(input);
  assert.deepEqual(groups, [[a, b], [c], [d]]);
  assert.deepEqual(groupOccupancy(groups[0]), {
    booked: 3,
    capacity: 8,
    remaining: 5,
  });
  assert.deepEqual(input, [d, c, b, a]);
});

test("calendar phase honors half-open intervals and keeps an overlapping longer session live", () => {
  assert.equal(calendarState([a, b], Date.parse(a.start)), "live");
  assert.equal(calendarState([a, b], Date.parse(a.end)), "live");
  assert.equal(calendarState([a, b], Date.parse(b.end)), "past");
  const full = { ...a, remaining: 0 };
  assert.equal(calendarState([full], Date.parse(a.start) - 1), "full");
  assert.equal(calendarState([full], Date.parse(a.start)), "live");
  assert.equal(calendarState([full], Date.parse(a.end)), "past");
  assert.equal(calendarState([a], Date.parse(a.start) - 1), "available");
});

test("monthly occupancy sums bookings but counts shared capacity once", () => {
  assert.deepEqual(calendarOccupancy([a, b, c, d]), {
    booked: 7,
    capacity: 24,
    full: false,
  });
  assert.deepEqual(calendarOccupancy([]), {
    booked: 0,
    capacity: 0,
    full: false,
  });
  assert.equal(calendarOccupancy([{ ...a, remaining: 0 }, b]).full, false);
  assert.equal(
    calendarOccupancy([
      { ...a, remaining: 0 },
      { ...b, remaining: 0 },
    ]).full,
    true,
  );
});
