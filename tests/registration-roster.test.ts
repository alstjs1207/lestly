import assert from "node:assert/strict";
import test from "node:test";

import { registrationSlot } from "../app/features/admin/utils/registration-roster.ts";

test("registration roster counts peak seats and separates exact bookings from conflicts", () => {
  const date = "2026-12-12";
  const at = (time: string) => date + "T" + time + ":00+09:00";
  const booking = (
    id: string,
    program: number,
    start: string,
    end: string,
  ) => ({
    id,
    name: id,
    program,
    start: at(start),
    end: at(end),
    recurring: false,
  });
  const rows = [
    booking("booked", 1, "10:00", "12:00"),
    booking("first", 1, "09:30", "11:00"),
    booking("second", 1, "11:00", "13:00"),
    booking("other-class", 2, "10:30", "11:00"),
    booking("touching", 1, "08:00", "10:00"),
  ];
  const result = registrationSlot(rows, 1, 4, date, "10:00", 120);
  assert.equal(result.remaining, 2);
  assert.deepEqual(
    result.members.map((m) => m.id),
    ["booked"],
  );
  assert.deepEqual(
    [...result.conflicts],
    ["booked", "first", "second", "other-class"],
  );
});

test("a manual session spanning midnight includes the next day's overlapping booking", () => {
  const row = {
    id: "a",
    name: "A",
    program: 1,
    start: "2026-12-13T00:00:00+09:00",
    end: "2026-12-13T01:00:00+09:00",
    recurring: true,
  };
  assert.equal(
    registrationSlot([row], 1, 1, "2026-12-12", "23:30", 60).remaining,
    0,
  );
  assert.equal(
    registrationSlot([row], 1, 1, "2026-12-12", "23:00", 60).remaining,
    1,
  );
});
