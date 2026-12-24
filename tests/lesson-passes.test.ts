import assert from "node:assert/strict";
import test from "node:test";

import * as body from "../app/core/lib/request-body.ts";
import * as attendance from "../app/features/attendance/lib/attendance.ts";
import { saveAttendance } from "../app/features/attendance/queries.server.ts";
import * as contracts from "../app/features/lesson-passes/contracts.ts";
import { loadMockedModule } from "./helpers/mocked-module.ts";

const org = "10000000-0000-4000-8000-000000000001";
const member = "10000000-0000-4000-8000-000000000002";
const key = "10000000-0000-4000-8000-000000000003";
const issue = {
  operation: "issue",
  request_key: key,
  values: {
    student_ids: [member],
    name: "10회권",
    credits: 10,
    starts_on: "2099-01-01",
    expires_on: "2099-04-01",
    program_ids: [1],
    reason: "외부 결제",
  },
};

test("pass commands validate integer credits, unique members, explicit conditions and unknown fields", () => {
  assert.ok(contracts.adminPassCommand.safeParse(issue).success);
  for (const values of [
    { ...issue.values, credits: 0 },
    { ...issue.values, credits: 1.5 },
    { ...issue.values, student_ids: [member, member] },
    { ...issue.values, expires_on: "2098-01-01" },
    { ...issue.values, program_ids: [] },
    { ...issue.values, organization_id: org },
  ])
    assert.equal(
      contracts.adminPassCommand.safeParse({ ...issue, values }).success,
      false,
    );
  assert.equal(
    contracts.adminPassCommand.safeParse({ ...issue, organization_id: org })
      .success,
    false,
  );
});

function fixture({ admin = true, signedIn = true } = {}) {
  const calls: { name: string; args: unknown }[] = [];
  const guards: string[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return { data: [], error: null };
    },
  };
  const deps = {
    "react-router": {
      data: (data: unknown, init: unknown) => ({ data, init }),
    },
    "~/core/lib/guards.server": {
      requireMethod: (method: string) => (request: Request) => {
        if (request.method !== method)
          throw new Response(null, { status: 405 });
      },
    },
    "~/core/lib/request-body": body,
    "~/core/lib/supa-client.server": {
      default: () => [client, new Headers()],
      getSessionUser: async () => (signedIn ? { id: member } : null),
    },
    "~/features/admin/guards.server": {
      requireAdminRole: async (_: unknown, selected?: string) => {
        guards.push(selected ?? "default");
        if (!admin) throw new Response(null, { status: 403 });
        return { organizationId: org };
      },
    },
    "../contracts": contracts,
  };
  const adminRoute = loadMockedModule<any>(
    new URL("../app/features/lesson-passes/api/admin.ts", import.meta.url),
    deps,
    { URL },
  );
  const memberRoute = loadMockedModule<any>(
    new URL("../app/features/lesson-passes/api/member.ts", import.meta.url),
    deps,
    { URL },
  );
  const post = (input: unknown) =>
    adminRoute.action({
      request: new Request("https://lestly.test/api/admin/lesson-passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    });
  return { calls, guards, post, adminRoute, memberRoute, deps };
}

test("admin pass API checks role and derives tenant before issuing; malformed input performs no RPC", async () => {
  const f = fixture();
  assert.equal((await f.post(issue)).data.success, true);
  assert.equal(f.calls[0].name, "issue_lesson_passes");
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].args)), {
    p_org: org,
    p_request_key: key,
    p_values: issue.values,
  });
  assert.deepEqual(f.guards, ["default"]);
  assert.equal(
    (await f.post({ ...issue, organization_id: member })).init.status,
    400,
  );
  assert.equal(f.calls.length, 1);
  const denied = fixture({ admin: false });
  await assert.rejects(denied.post(issue), (e: any) => e.status === 403);
  assert.equal(denied.calls.length, 0);
});

test("member pass API requires login, validates tenant and never accepts a student override", async () => {
  const f = fixture();
  const result = await f.memberRoute.loader({
    request: new Request(
      `https://lestly.test/api/lesson-passes?organization_id=${org}&student_id=${member}`,
    ),
  });
  assert.equal(result.init.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0])), {
    name: "get_lesson_passes",
    args: { p_org: org },
  });
  assert.equal(
    (
      await f.memberRoute.loader({
        request: new Request("https://lestly.test/api/lesson-passes"),
      })
    ).init.status,
    400,
  );
  const denied = fixture({ signedIn: false });
  await assert.rejects(
    denied.memberRoute.loader({
      request: new Request(
        `https://lestly.test/api/lesson-passes?organization_id=${org}`,
      ),
    }),
    (e: any) => e.status === 401,
  );
  assert.equal(denied.calls.length, 0);
});

test("pass impact API requires a pass ID and all write methods are POST-only", async () => {
  const f = fixture();
  assert.equal(
    (
      await f.adminRoute.loader({
        request: new Request(
          "https://lestly.test/api/admin/lesson-passes?view=impact",
        ),
      })
    ).init.status,
    400,
  );
  await assert.rejects(
    f.adminRoute.action({
      request: new Request("https://lestly.test/api/admin/lesson-passes"),
    }),
    (e: any) => e.status === 405,
  );
  assert.equal(f.calls.length, 0);
});

test("attendance route returns a recharge conflict and forwards an explicit confirmation with trusted organization", async () => {
  const f = fixture();
  const calls: { name: string; args: unknown }[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return name === "save_attendance"
        ? {
            data: null,
            error: { message: "lesson_pass_recharge_confirmation_required" },
          }
        : { data: 1, error: null };
    },
  };
  const route = loadMockedModule<any>(
    new URL(
      "../app/features/attendance/screens/attendance.tsx",
      import.meta.url,
    ),
    {
      ...f.deps,
      "react/jsx-runtime": { jsx: () => null },
      "~/core/lib/supa-client.server": {
        default: () => [client, new Headers()],
      },
      "~/features/lesson-passes/contracts": contracts,
      "../components/attendance-manager": { default: () => null },
      "../lib/attendance": attendance,
      "../queries.server": { saveAttendance },
    },
  );
  const changes = [{ schedule_id: 1, version: 2, status: "PRESENT" }];
  const post = (values: unknown) =>
    route.action({
      request: new Request("https://lestly.test/admin/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      }),
    });
  const conflict = await post({ changes });
  assert.equal(conflict.init.status, 409);
  assert.equal(
    conflict.data.code,
    "lesson_pass_recharge_confirmation_required",
  );
  const result = await post({
    changes,
    confirmRecharge: true,
    organization_id: member,
  });
  assert.equal(result.data.success, true);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), {
    name: "save_attendance_with_passes",
    args: { p_org: org, p_changes: changes, p_confirm_recharge: true },
  });
});
