import assert from "node:assert/strict";
import test from "node:test";

import { requireSameOrigin } from "../app/core/lib/guards.server.ts";
import {
  RequestBodyError,
  readBoundedJson,
} from "../app/core/lib/request-body.ts";
import { loadMockedModule } from "./helpers/mocked-module.ts";

type Result = { data: unknown; init?: { status?: number } };
type Route = {
  action(args: { request: Request }): Promise<Result>;
  loader(args: { request: Request }): Promise<Result>;
};

function setup(authorized = true, enabled = true) {
  const updates: Array<Record<string, unknown>> = [];
  const filters: Array<[string, unknown]> = [];
  let guardCalls = 0;
  const chain = {
    select() {
      return chain;
    },
    order() {
      return chain;
    },
    limit() {
      return chain;
    },
    eq(column: string, value: unknown) {
      filters.push([column, value]);
      return chain;
    },
    then(resolve: (value: { error: null }) => unknown) {
      return Promise.resolve({ error: null, data: [], count: 0 }).then(resolve);
    },
  };
  const client = {
    from(table: string) {
      assert.equal(table, "in_app_notifications");
      return {
        select: () => chain,
        update(values: Record<string, unknown>) {
          updates.push(values);
          return chain;
        },
      };
    },
  };
  const route = loadMockedModule<Route>(
    new URL(
      "../app/features/notifications/api/in-app-notifications.tsx",
      import.meta.url,
    ),
    {
      "react-router": {
        data: (data: unknown, init?: unknown) => ({ data, init }),
      },
      "~/core/lib/guards.server": { requireSameOrigin },
      "~/core/lib/request-body": { readBoundedJson, RequestBodyError },
      "~/core/lib/supa-admin-client.server": { default: {} },
      "~/features/app-settings/queries": {
        getNotificationsEnabled: async () => enabled,
      },
      "~/core/lib/supa-client.server": {
        default: () => [client, new Headers()],
      },
      "~/features/admin/guards.server": {
        requireAdminRole: async () => {
          guardCalls += 1;
          if (!authorized) throw new Response(null, { status: 403 });
          return {
            organizationId: "authorized-org",
            profileId: "stable-profile",
            user: { id: "login-id" },
          };
        },
        requireNotificationsEnabled: async () => {},
      },
    },
  );
  return {
    route,
    updates,
    filters,
    get guardCalls() {
      return guardCalls;
    },
  };
}

function request(
  method: string,
  body: unknown,
  origin = "https://lestly.test",
) {
  return new Request("https://lestly.test/api/notifications", {
    method,
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
}

test("notification route blocks unsupported methods, foreign origins, and unauthorized users before writes", async () => {
  const state = setup();
  assert.equal(
    (await state.route.action({ request: request("DELETE", {}) })).init?.status,
    405,
  );
  await assert.rejects(
    state.route.action({
      request: request(
        "PATCH",
        { in_app_notification_id: 1 },
        "https://evil.test",
      ),
    }),
  );
  assert.equal(state.guardCalls, 0);
  assert.equal(state.updates.length, 0);
  const denied = setup(false);
  await assert.rejects(
    denied.route.action({
      request: request("PATCH", { in_app_notification_id: 1 }),
    }),
    (error: unknown) => error instanceof Response && error.status === 403,
  );
  assert.equal(denied.updates.length, 0);
});

test("notification PATCH rejects malformed IDs and scopes stable profile attribution to its tenant", async () => {
  const state = setup();
  for (const id of [undefined, "1", 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(
      (
        await state.route.action({
          request: request("PATCH", { in_app_notification_id: id }),
        })
      ).init?.status,
      400,
    );
  }
  assert.equal(state.updates.length, 0);
  await state.route.action({
    request: request("PATCH", {
      in_app_notification_id: 12,
      organization_id: "attacker-org",
    }),
  });
  assert.equal(state.updates[0].read_by, "stable-profile");
  assert.deepEqual(state.filters, [
    ["in_app_notification_id", 12],
    ["organization_id", "authorized-org"],
  ]);
});

test("notification POST marks only its own tenant unread rows and uses stable profile identity", async () => {
  const state = setup();
  await state.route.action({ request: request("POST", {}) });
  assert.equal(state.updates[0].read_by, "stable-profile");
  assert.deepEqual(state.filters, [
    ["organization_id", "authorized-org"],
    ["is_read", false],
  ]);
});

test("consult bell updates remain available with AlimTalk disabled and cannot mark hidden non-consult notices", async () => {
  const state = setup(true, false);
  await state.route.action({ request: request("POST", {}) });
  assert.deepEqual(state.filters, [
    ["organization_id", "authorized-org"],
    ["is_read", false],
    ["template_type", "SYS_CONSULT_ADMIN"],
  ]);
});

test("consult bell remains readable with AlimTalk disabled and filters both list and total unread count", async () => {
  const state = setup(true, false);
  await state.route.loader({
    request: new Request("https://lestly.test/api/notifications"),
  });
  assert.equal(
    state.filters.filter(
      ([column, value]) =>
        column === "template_type" && value === "SYS_CONSULT_ADMIN",
    ).length,
    2,
  );
  assert.equal(
    state.filters.filter(
      ([column, value]) =>
        column === "organization_id" && value === "authorized-org",
    ).length,
    2,
  );
});

test("template settings preserve midnight instead of using the default 23", async () => {
  const saved: Array<{ batchStartHour: number | undefined }> = [];
  const route = loadMockedModule<{ action(args: any): Promise<unknown> }>(
    new URL(
      "../app/features/notifications/screens/templates.tsx",
      import.meta.url,
    ),
    {
      "lucide-react": {},
      react: {},
      "react/jsx-runtime": {},
      "react-router": {},
      ...Object.fromEntries(
        [
          "badge",
          "button",
          "card",
          "checkbox",
          "dialog",
          "input",
          "label",
          "select",
        ].map((name) => [`~/core/components/ui/${name}`, {}]),
      ),
      "~/core/lib/guards.server": { requireMethod: () => () => {} },
      "~/core/lib/supa-client.server": { default: () => [{}] },
      "~/features/admin/guards.server": {
        requireAdminRole: async () => ({ organizationId: "review-org" }),
        requireNotificationsEnabled: async () => {},
      },
      "../queries": {
        upsertOrgTemplate: async (
          _: unknown,
          value: { batchStartHour: number | undefined },
        ) => saved.push(value),
      },
    },
  );
  for (const hour of [0, 1, 23]) {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      intent: "updateTemplate",
      superTemplateId: "1",
      sendTiming: "SCHEDULED",
      batchStartHour: String(hour),
    }))
      form.set(key, value);
    await route.action({
      request: new Request(
        "https://lestly.test/admin/notifications/templates",
        { method: "POST", body: form },
      ),
    });
    assert.equal(saved.at(-1)?.batchStartHour, hour);
  }
});
