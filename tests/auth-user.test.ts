import assert from "node:assert/strict";
import test from "node:test";

import makeServerClient, {
  getSessionUser,
  withAuthRequest,
} from "../app/core/lib/supa-client.server.ts";

test("legacy session helper uses a locally verified asymmetric JWT", async () => {
  let getUserCalls = 0;
  const expectedUser = { id: "verified-user" };
  const client = {
    rpc: async () => ({ data: { allowed: true, profile: null }, error: null }),
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            sub: expectedUser.id,
            aud: "authenticated",
            role: "authenticated",
            iat: 1_700_000_000,
            email: "admin@example.com",
            app_metadata: {},
            user_metadata: { name: "Admin" },
          },
        },
        error: null,
      }),
      getUser: async () => {
        getUserCalls += 1;
        return { data: { user: expectedUser } };
      },
    },
  };

  const user = await getSessionUser(client as never);

  assert.equal(user?.id, expectedUser.id);
  assert.equal(user?.email, "admin@example.com");
  assert.equal(user?.user_metadata.name, "Admin");
  assert.equal(getUserCalls, 0);
});

test("auth helper falls back to auth.getUser when claims cannot be verified", async () => {
  let getUserCalls = 0;
  const expectedUser = { id: "fallback-user" };
  const client = {
    rpc: async () => ({ data: { allowed: true, profile: null }, error: null }),
    auth: {
      getClaims: async () => ({ data: null, error: new Error("no jwks") }),
      getUser: async () => {
        getUserCalls += 1;
        return { data: { user: expectedUser } };
      },
    },
  };

  const user = await getSessionUser(client as never);

  assert.equal(user?.id, expectedUser.id);
  assert.equal(getUserCalls, 1);
});

test("concurrent SSR reads rotate once and return the replacement cookie on every response", async (t) => {
  const oldUrl = process.env.SUPABASE_URL,
    oldKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = "https://fixture.supabase.test";
  process.env.SUPABASE_ANON_KEY = "fixture";
  t.after(() => {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = oldKey;
  });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(
      url,
      "https://fixture.supabase.test/auth/v1/token?grant_type=refresh_token",
    );
    const { refresh_token: key } = JSON.parse(String(init.body));
    calls.push(key);
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (key === "busy")
      return Response.json({ message: "rate limited" }, { status: 429 });
    if (key === "expired")
      return Response.json(
        { error_code: "refresh_token_not_found", message: "expired" },
        { status: 400 },
      );
    return Response.json({
      access_token: "next-access",
      refresh_token: key + "-next",
      expires_in: 3600,
      token_type: "bearer",
      user: { id: key },
    });
  });

  async function read(key: string, redirect = false) {
    const session = {
      access_token: "old-access",
      refresh_token: key,
      expires_at: 1,
      user: { id: key },
    };
    const value = Buffer.from(JSON.stringify(session)).toString("base64url");
    const request = new Request("https://lestly.test/admin", {
      headers: { cookie: "sb-fixture-auth-token=base64-" + value },
    });
    return withAuthRequest(request, async () => {
      const [client, updated] = makeServerClient(request.clone());
      assert.equal(makeServerClient(request.clone())[0], client);
      const result = await client.auth.getSession();
      if (!result.error)
        assert.equal(result.data.session?.refresh_token, key + "-next");
      const headers = new Headers(redirect ? updated : undefined);
      headers.append("set-cookie", "theme=dark; Path=/");
      if (redirect) headers.set("location", "/admin");
      return new Response(null, { status: redirect ? 302 : 200, headers });
    });
  }

  const responses = await Promise.all([read("a"), read("a", true), read("b")]);
  assert.deepEqual(calls.sort(), ["a", "b"]);
  for (const [index, response] of responses.entries()) {
    const cookies = response.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    assert.ok(cookies.includes("theme=dark; Path=/"));
    const cookie = cookies.find((c) =>
      c.startsWith("sb-fixture-auth-token=base64-"),
    )!;
    const json = JSON.parse(
      Buffer.from(
        cookie.split("base64-")[1].split(";")[0],
        "base64url",
      ).toString(),
    );
    assert.equal(json.refresh_token, index === 2 ? "b-next" : "a-next");
    assert.match(response.headers.get("cache-control")!, /private.*no-store/);
  }
  assert.equal(responses[1].status, 302);
  assert.equal(responses[1].headers.get("location"), "/admin");
  const post = new Request("https://lestly.test/settings", { method: "POST" });
  await withAuthRequest(post, async () => {
    assert.notEqual(
      makeServerClient(post)[0],
      makeServerClient(new Request(post.url))[0],
    );
    return new Response();
  });
  await read("a");
  assert.equal(calls.filter((key) => key === "a").length, 2);
  assert.equal((await read("busy")).headers.getSetCookie().length, 1);
  assert.match(
    (await read("expired")).headers.getSetCookie().join(" "),
    /sb-fixture-auth-token=;/,
  );
});

test("temporary Auth failures do not trigger a second verification or authorize access", async () => {
  for (const status of [429, 504]) {
    const client = {
      auth: {
        getClaims: async () => ({ data: null, error: { status } }),
        getUser: () => assert.fail("unexpected retry"),
      },
      rpc: () => assert.fail("unexpected policy read"),
    };
    await assert.rejects(
      getSessionUser(client as never),
      (error: unknown) => error instanceof Response && error.status === 503,
    );
  }
});

test("preview timing preserves the status, response body, cookies and cache directives", async (t) => {
  const previous = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "preview";
  t.after(() => {
    if (previous === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous;
  });
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Server-Timing": "existing;dur=1",
  });
  headers.append("Set-Cookie", "a=1; Path=/");
  headers.append("Set-Cookie", "b=2; Path=/");
  const response = await withAuthRequest(
    new Request("https://lestly.test"),
    async () => new Response("body", { status: 202, headers }),
  );
  assert.equal(response.status, 202);
  assert.equal(await response.text(), "body");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(response.headers.getSetCookie(), headers.getSetCookie());
  assert.match(
    response.headers.get("server-timing") ?? "",
    /existing;dur=1, app;dur=\d+/,
  );
});
