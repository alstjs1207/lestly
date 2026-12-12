import assert from "node:assert/strict";
import test from "node:test";

import {
  allowedLengthsWithDefault,
  monthDay,
} from "../app/features/admin/utils/settings-format.ts";
import * as sections from "../app/features/app-settings/settings-sections.ts";

// The merged "예약 규칙" card posts one FormData twice (section=booking_times,
// then section=cancellation_policy). Removed "예약 시간" fields ride along as
// hidden inputs holding the stored values.
const rulesCard = (section: string) => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    firstStart: "09:10",
    lastStart: "18:40",
    startIntervalMinutes: "50",
    booking_times_present: "1",
    disabled_start_times: '["12:30","09:10"]',
    leadMinutes: "90",
    cancellationMode: "hours_before",
    cancellationHours: "24",
  }))
    form.set(key, value);
  form.set("section", section);
  return form;
};

test("예약 규칙 card keeps stored start times and saves lead minutes and cancellation separately", () => {
  assert.deepEqual(
    sections.settingsSectionFromForm(rulesCard("booking_times")),
    {
      section: "booking_times",
      values: {
        firstStart: "09:10",
        lastStart: "18:40",
        startIntervalMinutes: 50,
        leadMinutes: 90,
        disabledStartTimes: ["09:10", "12:30"],
      },
    },
  );
  assert.deepEqual(
    sections.settingsSectionFromForm(rulesCard("cancellation_policy")),
    {
      section: "cancellation_policy",
      values: { mode: "hours_before", hours: 24 },
    },
  );
});

test("class defaults keep the stored allowed lengths and only add a missing default", () => {
  assert.deepEqual(allowedLengthsWithDefault([120, 180], 180), [120, 180]);
  assert.deepEqual(allowedLengthsWithDefault([120, 180], 210), [120, 180, 210]);
  assert.deepEqual(allowedLengthsWithDefault([120, 180], NaN), [120, 180]);
});

test("bookable range is shown as M/D in Korea time", () => {
  assert.equal(monthDay(new Date("2026-11-16T15:00:00Z")), "11/17");
  assert.equal(monthDay(new Date("2026-12-31T14:59:59Z")), "12/31");
});
