import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";

import { isSameOriginRequest } from "../app/core/lib/request-security.ts";
import {
  type AdminSession,
  groupClosure,
  groupOccupancy,
  phase,
} from "../app/features/admin/utils/session-board.ts";
import { loadMockedModule } from "./helpers/mocked-module.ts";

const input = {
  program: 1,
  start: "2027-01-05T06:00:00.000Z",
  end: "2027-01-05T07:00:00.000Z",
  action: "move_all",
  close: true,
  destination: "2027-01-05T07:00:00.000Z",
};
function setup(authorized = true, error?: string) {
  const calls: { name: string; args: any }[] = [];
  const api = loadMockedModule<any>(
    new URL(
      "../app/features/admin/api/schedules/session-actions.ts",
      import.meta.url,
    ),
    {
      zod: { z },
      "~/core/lib/guards.server": {
        requireMethod: (verb: string) => (r: Request) => {
          if (r.method !== verb) throw new Response(null, { status: 405 });
          if (!isSameOriginRequest(r))
            throw new Response(null, { status: 403 });
        },
      },
      "~/core/lib/supa-client.server": {
        default: () => [
          {
            rpc: async (name: string, args: any) => {
              calls.push({ name, args });
              return {
                data: { count: 2 },
                error: error ? { message: error } : null,
              };
            },
          },
          new Headers(),
        ],
      },
      "../../guards.server": {
        requireAdminRole: async () => {
          if (!authorized) throw new Response(null, { status: 403 });
          return { organizationId: "org-a" };
        },
      },
    },
  );
  const run = (
    value: unknown,
    method = "POST",
    origin = "https://lestly.test",
  ) =>
    api.action({
      request: new Request(
        "https://lestly.test/api/admin/schedules/session-actions",
        { method, headers: { Origin: origin }, body: JSON.stringify(value) },
      ),
    });
  return { calls, run };
}
test("session confirmation requires explicit boolean and forwards unchecked false", async () => {
  const { calls, run } = setup();
  for (const close of [undefined, null, 0, "false", 1]) {
    assert.equal((await run({ input: { ...input, close } })).status, 400);
  }
  const confirmation = { token: "a".repeat(64), key: crypto.randomUUID() };
  for (const close of [true, false]) {
    const response = await run({ input: { ...input, close }, confirmation });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(calls.at(-1)?.args.p_input.close, close);
    assert.equal(calls.at(-1)?.args.p_org, "org-a");
    assert.equal(calls.at(-1)?.args.p_request, confirmation.key);
  }
  assert.equal(calls.length, 2);
});
test("session API cannot mix selection, closure, tenant or preview and execution", async () => {
  const { calls, run } = setup();
  for (const invalid of [
    { ...input, organization_id: "org-b" },
    { ...input, ids: [1] },
    { ...input, action: "move", ids: [1] },
    { ...input, action: "move", close: undefined, ids: [1, 1] },
  ]) {
    assert.equal((await run({ input: invalid })).status, 400);
  }
  await assert.rejects(run({ input }, "PUT"), { status: 405 });
  await assert.rejects(run({ input }, "POST", "https://other.test"), {
    status: 403,
  });
  await assert.rejects(setup(false).run({ input }), { status: 403 });
  assert.equal(calls.length, 0);
  assert.equal(
    (await setup(true, "session_changed").run({ input })).status,
    409,
  );
  assert.equal((await run({ input, optionsFor: "2027-01-12" })).status, 200);
  assert.equal(calls[0].name, "session_move_options");
});
test("a closed duration does not hide seats for a different end time", () => {
  const closed = {
    ...input,
    capacity: 8,
    remaining: 0,
    booked: 0,
    closure: { action: "suspend", destination: null },
  } as unknown as AdminSession;
  const other = {
    ...closed,
    closure: undefined,
    end: "2027-01-05T07:30:00.000Z",
    booked: 3,
    remaining: 5,
  };
  assert.equal(groupClosure([closed]), "휴강");
  assert.equal(phase(closed, input.start), "휴강");
  assert.equal(groupClosure([closed, other]), "");
  assert.equal(groupOccupancy([closed, other]).remaining, 5);
});
