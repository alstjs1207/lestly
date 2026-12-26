import assert from "node:assert/strict";
import test from "node:test";

import { isSameOriginRequest } from "../app/core/lib/request-security.ts";
import * as blocks from "../app/features/app-settings/booking-blocks.ts";
import { DEFAULT_BOOKING_POLICY } from "../app/features/app-settings/booking-policy.ts";
import { desktopBookingSlots } from "../app/features/schedules/utils/desktop-booking.ts";
import { loadMockedModule } from "./helpers/mocked-module.ts";

test("dated blocks validate civil dates, minute starts, class scope and bounded internal notes", () => {
  for (const value of [
    "2027-02-29",
    "2027-13-01",
    "2027-00-01",
    "infinity",
    "2027-01-01T00:00Z",
    "1999-12-31",
  ])
    assert.equal(blocks.validBookingBlockDate(value), false, value);
  assert.equal(blocks.validBookingBlockDate("2028-02-29"), true);
  assert.deepEqual(blocks.bookingBlockMonthRange("2028-02"), {
    from: "2028-02-01",
    to: "2028-02-29",
  });
  const form = new FormData();
  form.set("date", "2027-01-01");
  assert.deepEqual(blocks.bookingBlockValues(form), {
    date: "2027-01-01",
    programId: null,
    startTime: null,
    note: "",
  });
  form.set("start_time", "15:00");
  assert.throws(() => blocks.bookingBlockValues(form));
  form.set("program_id", "1");
  assert.equal(blocks.bookingBlockValues(form).startTime, "15:00");
  for (const value of ["24:00", "15:00:30", "3:00", "<script>"]) {
    form.set("start_time", value);
    assert.throws(() => blocks.bookingBlockValues(form));
  }
  form.set("start_time", "15:00");
  form.set("internal_note", "x".repeat(1001));
  assert.throws(() => blocks.bookingBlockValues(form));
});

test("block matching keeps whole date, class date and start minute scopes independent", () => {
  const whole = {
    blocked_date: "2027-01-01",
    program_id: null,
    start_time: null,
  };
  const cls = { ...whole, program_id: 1 };
  const session = { ...cls, start_time: "15:00:00" };
  assert.equal(
    blocks.matchesBookingBlock(whole, "2027-01-01", 2, "08:00"),
    true,
  );
  assert.equal(
    blocks.matchesBookingBlock(whole, "2027-01-02", 1, "15:00"),
    false,
  );
  assert.equal(
    blocks.matchesBookingBlock(cls, "2027-01-01", 2, "15:00"),
    false,
  );
  assert.equal(
    blocks.matchesBookingBlock(session, "2027-01-01", 1, "15:00"),
    true,
  );
  assert.equal(
    blocks.matchesBookingBlock(session, "2027-01-01", 1, "16:00"),
    false,
  );
});

function fixture({
  authorized = true,
  error = null as { message: string } | null,
} = {}) {
  const calls: { name: string; args: any }[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return { data: { existing_bookings: 3 }, error };
    },
  };
  const route = loadMockedModule<any>(
    new URL(
      "../app/features/admin/api/schedules/booking-blocks.ts",
      import.meta.url,
    ),
    {
      "react-router": { data: (body: any, init: any) => ({ body, init }) },
      "~/core/lib/guards.server": {
        requireMethod: (method: string) => (request: Request) => {
          if (request.method !== method)
            throw new Response(null, { status: 405 });
          if (!isSameOriginRequest(request))
            throw new Response(null, { status: 403 });
        },
      },
      "~/core/lib/supa-client.server": {
        default: () => [client, new Headers()],
      },
      "~/features/app-settings/booking-blocks": blocks,
      "~/features/app-settings/booking-blocks.server": {
        getAdminBookingBlocks: async (
          _: unknown,
          org: string,
          from: string,
          to: string,
        ) => {
          calls.push({ name: "list", args: { org, from, to } });
          return [];
        },
      },
      "~/features/schedules/utils/kst": { toKSTDateString: () => "2027-01-01" },
      "../../guards.server": {
        requireAdminRole: async () => {
          if (!authorized) throw new Response(null, { status: 403 });
          return { organizationId: "org-a" };
        },
      },
    },
    { URL },
  );
  const run = (
    values: Record<string, string>,
    method = "POST",
    origin = "https://lestly.test",
  ) => {
    const body = new FormData();
    Object.entries(values).forEach(([k, v]) => body.set(k, v));
    return route.action({
      request: new Request(
        "https://lestly.test/api/admin/schedules/booking-blocks",
        { method, headers: { Origin: origin }, body },
      ),
    });
  };
  return { route, calls, run };
}

test("block actions derive organization from guard and distinguish preview/create/release", async () => {
  const f = fixture();
  const values = {
    date: "2027-01-01",
    program_id: "1",
    start_time: "15:00",
    organization_id: "org-b",
  };
  assert.equal(
    (await f.run({ ...values, intent: "preview" })).body.success,
    true,
  );
  assert.equal(f.calls[0].name, "preview_booking_block");
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].args)), {
    p_org: "org-a",
    p_date: "2027-01-01",
    p_program: 1,
    p_time: "15:00",
  });
  await f.run({ ...values, intent: "create", internal_note: "강사 개인 메모" });
  assert.equal(f.calls[1].name, "create_booking_block");
  assert.equal(f.calls[1].args.p_note, "강사 개인 메모");
  await f.run({
    intent: "release",
    block_id: "00000000-0000-4000-8000-000000000001",
  });
  assert.equal(f.calls[2].name, "release_booking_block");
  assert.equal(
    (await f.run({ intent: "create", date: "2027-02-30" })).init.status,
    400,
  );
  assert.equal(
    (await f.run({ intent: "release", block_id: "bad" })).init.status,
    400,
  );
  assert.equal((await f.run({ intent: "destroy" })).init.status, 400);
  assert.equal(f.calls.length, 3);
});

test("management rejects wrong method, cross origin, missing admin and raw server errors", async () => {
  const f = fixture();
  const values = { intent: "create", date: "2027-01-01" };
  await assert.rejects(f.run(values, "PUT"), (e: Response) => e.status === 405);
  await assert.rejects(
    f.run(values, "POST", "https://attacker.test"),
    (e: Response) => e.status === 403,
  );
  await assert.rejects(
    fixture({ authorized: false }).run(values),
    (e: Response) => e.status === 403,
  );
  assert.equal(f.calls.length, 0);
  const failed = await fixture({
    error: { message: "secret database detail" },
  }).run(values);
  assert.equal(failed.body.success, false);
  assert.doesNotMatch(failed.body.error, /secret/);
  const list = fixture();
  const result = await list.route.loader({
    request: new Request(
      "https://lestly.test/api/admin/schedules/booking-blocks?month=2028-02",
    ),
  });
  assert.equal(result.init.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(JSON.parse(JSON.stringify(list.calls[0].args)), {
    org: "org-a",
    from: "2028-02-01",
    to: "2028-02-29",
  });
});

test("student slot presentation disables blocked starts, preserves other starts and ignores stale class responses", () => {
  const course = {
    programId: 1,
    classStartDate: "2027-01-01",
    classEndDate: "2027-12-31",
    bookingPolicy: {
      ...DEFAULT_BOOKING_POLICY,
      durationMinutes: [60],
      defaultDurationMinutes: 60,
      bookingWindow: { mode: "rolling" as const, daysAhead: 30 },
    },
  };
  const response = {
    key: "1:2027-01-02:1",
    slots: [
      {
        start_time: "2027-01-02T15:00:00+09:00",
        available: false,
        reason: "booking_blocked",
      },
      {
        start_time: "2027-01-02T16:00:00+09:00",
        available: true,
        reason: null,
      },
    ],
  };
  const values = desktopBookingSlots(
    "2027-01-02",
    1,
    course,
    [],
    new Date("2027-01-01T12:00:00+09:00"),
    response,
  );
  assert.equal(values.find((s) => s.time === "15:00")?.label, "예약 차단");
  assert.equal(values.find((s) => s.time === "16:00")?.reason, null);
  const stale = desktopBookingSlots(
    "2027-01-02",
    1,
    course,
    [],
    new Date("2027-01-01T12:00:00+09:00"),
    { ...response, key: "2:2027-01-02:1" },
  );
  assert.equal(stale.find((s) => s.time === "15:00")?.reason, null);
});

test("calendar boundary weeks request only supported block dates", async () => {
  const calls: any[] = [];
  const helper = loadMockedModule<any>(
    new URL(
      "../app/features/app-settings/booking-blocks.server.ts",
      import.meta.url,
    ),
    {},
  );
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return { data: [], error: null };
    },
  };
  await helper.getAdminBookingBlocks(
    client,
    "org-a",
    "1999-12-27",
    "2000-01-02",
  );
  await helper.getAdminBookingBlocks(
    client,
    "org-a",
    "2100-12-27",
    "2101-01-02",
  );
  assert.equal(calls[0].args.p_from, "2000-01-01");
  assert.equal(calls[1].args.p_to, "2100-12-31");
});
