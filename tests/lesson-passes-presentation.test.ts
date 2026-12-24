import type {
  LessonPassEvent,
  LessonPassSummary,
} from "../app/features/lesson-passes/types.ts";

import assert from "node:assert/strict";
import test from "node:test";

import {
  addPassMonths,
  eligiblePasses,
  groupedPassHistory,
  passHistory,
  passState,
} from "../app/features/lesson-passes/presentation.ts";
import { bookingDateReason } from "../app/features/schedules/utils/student-booking.ts";

const pass: LessonPassSummary = {
  pass_id: "a",
  student_id: "s",
  name: "수채화 수강권",
  initial_credits: 8,
  total_credits: 8,
  remaining: 3,
  reserved: 2,
  used: 3,
  starts_on: "2026-12-01",
  expires_on: "2026-12-31",
  program_ids: [1],
  cancelled_at: null,
  version: 0,
  created_at: "2026-12-01T00:00:00Z",
  usable: true,
};
test("pass status preserves cancellation, inclusive KST dates, future start, reserved and spent precedence", () => {
  assert.equal(
    passState({ ...pass, cancelled_at: "2026-12-01" }, "2027-01-01").key,
    "cancelled",
  );
  assert.equal(passState(pass, "2027-01-01").key, "expired");
  assert.equal(
    passState({ ...pass, usable: false }, "2026-11-30").key,
    "upcoming",
  );
  assert.equal(passState(pass, "2026-12-31").label, "D-0 만료");
  assert.equal(passState(pass, "2026-12-24").tone, "warn");
  assert.equal(passState(pass, "2026-12-23").tone, "ok");
  assert.equal(
    passState({ ...pass, remaining: 0 }, "2026-12-24").key,
    "reserved",
  );
  assert.equal(
    passState({ ...pass, remaining: 0, reserved: 0 }, "2026-12-24").key,
    "spent",
  );
});
test("automatic pass selection uses lesson day, class, balance and stable expiry/issued/id order", () => {
  const future = {
    ...pass,
    starts_on: "2027-01-01",
    expires_on: "2027-03-01",
    usable: false,
  };
  assert.equal(eligiblePasses([future], 1, "2027-01-01")[0], future);
  assert.equal(eligiblePasses([future], 1, "2026-12-31").length, 0);
  assert.equal(eligiblePasses([pass], 2, "2026-12-24").length, 0);
  assert.equal(
    eligiblePasses([{ ...pass, remaining: 0 }], 1, "2026-12-24").length,
    0,
  );
  assert.deepEqual(
    eligiblePasses(
      [
        { ...pass, pass_id: "b" },
        { ...pass, pass_id: "a" },
        { ...pass, pass_id: "c", expires_on: "2027-01-01" },
      ],
      1,
      "2026-12-24",
    ).map((p) => p.pass_id),
    ["a", "b", "c"],
  );
});
test("template months clamp to calendar end including leap year", () => {
  assert.equal(addPassMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addPassMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addPassMonths("2026-12-24", 3), "2027-03-24");
});

test("series history groups explicit batches and retains individual cancellation and original balances", () => {
  const event = (
    event_id: number,
    allocation_id: string,
    closed = false,
  ): LessonPassEvent => ({
    event_id,
    allocation_id,
    kind: "DEBIT",
    delta: -1,
    recorded_at: "2026-12-24T01:00:02Z",
    booking_group: "series-1",
    allocation_closed: closed,
    schedule: null,
  });
  const events = [
    { ...event(1, "issue"), kind: "ISSUE", delta: 8, booking_group: null },
    event(2, "a"),
    event(3, "b", true),
    { ...event(4, "b", true), kind: "CANCEL", delta: 0, booking_group: null },
  ];
  const result = groupedPassHistory(events);
  assert.equal(result.length, 3);
  assert.equal(result[1].entries.length, 2);
  assert.equal(result[1].delta, -2);
  assert.equal(result[1].balance, 6);
  assert.equal(
    result[1].entries.find((e) => e.allocation_id === "b")?.cancelled,
    true,
  );
  assert.equal(
    passHistory([
      { ...event(2, "a"), allocation_refunded: true, allocation_closed: false },
    ])[0].cancelled,
    false,
  );
});
test("immutable event balances retain original debits when a later cancellation retains the credit", () => {
  const event = (id: number, kind: string, delta: number): LessonPassEvent => ({
    event_id: id,
    kind,
    delta,
    recorded_at: "2026-12-24T00:00:00Z",
    allocation_id: kind === "ISSUE" ? null : "allocation",
    schedule: null,
  });
  const events = [
    event(1, "ISSUE", 8),
    event(2, "DEBIT", -1),
    event(3, "CANCEL", 0),
  ];
  const result = passHistory(events.reverse());
  assert.deepEqual(
    result.map((e) => e.balance),
    [7, 7, 8],
  );
  assert.equal(result[1].cancelled, true);
  assert.equal(events[1].delta, -1);
});
test("lesson-pass booking bypasses profile dates while retaining past-day, weekly closure and booking window checks", () => {
  const now = new Date("2026-12-24T03:00:00Z");
  const course = {
    classStartDate: null,
    classEndDate: null,
    bookingEntitlementMode: "lesson_pass",
  };
  assert.equal(bookingDateReason("2026-12-25", course, now), null);
  assert.ok(bookingDateReason("2026-12-23", course, now)?.includes("지난"));
  assert.ok(
    bookingDateReason(
      "2026-12-25",
      { ...course, disabledBookingDays: [5] },
      now,
    )?.includes("휴무"),
  );
  assert.ok(
    bookingDateReason(
      "2026-12-25",
      { ...course, bookingEntitlementMode: "course_period" },
      now,
    )?.includes("수강 기간"),
  );
});
