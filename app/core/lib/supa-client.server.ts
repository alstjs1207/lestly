/**
 * Supabase Client Server Module
 *
 * This module provides a function to create a Supabase client for server-side operations
 * with proper cookie handling for authentication. It's a critical part of the authentication
 * system, allowing server components to interact with Supabase while maintaining user sessions.
 *
 * The module handles:
 * - Creating a Supabase client with environment variables
 * - Setting up cookie-based authentication
 * - Properly managing Set-Cookie headers for authentication responses
 * - Type safety with the Database type
 *
 * This is used throughout the application for server-side data fetching, authentication,
 * and other Supabase operations that need to run on the server.
 */
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "database.types";

import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
} from "@supabase/ssr";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";

import { cacheAuthenticatedProfile } from "./authenticated-profile.server.ts";

const clientCache = new WeakMap<Request, [SupabaseClient<Database>, Headers]>();

type AuthRequest = {
  request: Request;
  cookies: Map<string, string>;
  cacheHeaders: Headers;
  cookieValues: Map<string, string>;
};
const authRequest = new AsyncLocalStorage<AuthRequest>();

// Route loaders receive separate Request objects even within a single navigation.
export async function withAuthRequest(
  request: Request,
  next: () => Promise<Response>,
) {
  const scope: AuthRequest = {
    request,
    cookies: new Map(),
    cookieValues: new Map(),
    cacheHeaders: new Headers(),
  };
  const response = await authRequest.run(scope, next);
  if (!scope.cookies.size) return response;

  const headers = new Headers(response.headers);
  const existing = headers.getSetCookie();
  headers.delete("Set-Cookie");
  for (const cookie of existing) {
    if (!scope.cookies.has(cookie.slice(0, cookie.indexOf("="))))
      headers.append("Set-Cookie", cookie);
  }
  for (const cookie of scope.cookies.values())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  scope.cacheHeaders.forEach((value, name) => headers.set(name, value));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Only share the pending token exchange, never a client, profile or completed session.
const refreshing = new Map<string, Promise<Response>>();
function sessionFetch(onRefreshStatus: (status: number) => void): typeof fetch {
  return async (input, init) => {
    if (
      typeof input !== "string" ||
      init?.method !== "POST" ||
      typeof init.body !== "string" ||
      input !==
        process.env.SUPABASE_URL?.replace(/\/$/, "") +
          "/auth/v1/token?grant_type=refresh_token"
    ) {
      return fetch(input, init);
    }
    const key = createHash("sha256")
      .update(input)
      .update("\0")
      .update(init.body)
      .digest("hex");
    let pending = refreshing.get(key);
    if (!pending) {
      pending = fetch(input, {
        ...init,
        signal: AbortSignal.timeout(8000),
      }).finally(() => refreshing.delete(key));
      refreshing.set(key, pending);
    }
    try {
      const response = await pending;
      onRefreshStatus(response.status);
      return response.clone();
    } catch (error) {
      onRefreshStatus(503);
      throw error;
    }
  };
}

export default function makeServerClient(
  request: Request,
): [SupabaseClient<Database>, Headers] {
  const scope = authRequest.getStore();
  // Do not reuse pre-mutation identity or role caches for revalidation after an action.
  if (
    scope &&
    (scope.request.method === "GET" || scope.request.method === "HEAD")
  ) {
    request = scope.request;
  }
  const cached = clientCache.get(request);
  if (cached) return cached;

  const headers = new Headers();
  let refreshUnavailable = false;
  const client = createServerClient<Database>(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      global: {
        fetch: sessionFetch((status) => {
          refreshUnavailable = status === 429 || status >= 500;
        }),
      },
      cookies: {
        getAll() {
          const values = new Map<string, string>();
          for (const { name, value } of parseCookieHeader(
            request.headers.get("Cookie") ?? "",
          )) {
            if (value !== undefined) values.set(name, value);
          }
          // A document POST can run loaders after the action with the old request cookies.
          scope?.cookieValues.forEach((value, name) => {
            if (value) values.set(name, value);
            else values.delete(name);
          });
          return Array.from(values, ([name, value]) => ({ name, value }));
        },
        setAll(cookiesToSet, cacheHeaders) {
          // On a throttled refresh the SDK can locally discard an expired session.
          // A failed read must not delete a browser cookie another request can renew.
          if (
            request.method === "GET" &&
            refreshUnavailable &&
            cookiesToSet.every((c) => !c.value)
          )
            return;
          for (const { name, value, options } of cookiesToSet) {
            const cookie = serializeCookieHeader(name, value, options);
            headers.append("Set-Cookie", cookie);
            scope?.cookies.set(name, cookie);
            scope?.cookieValues.set(name, value);
          }
          for (const [name, value] of Object.entries(cacheHeaders)) {
            headers.set(name, value);
            scope?.cacheHeaders.set(name, value);
          }
        },
      },
    },
  );

  const result: [SupabaseClient<Database>, Headers] = [client, headers];
  clientCache.set(request, result);
  return result;
}

const userCache = new WeakMap<SupabaseClient, Promise<User | null>>();

async function verifyAuthUser(client: SupabaseClient): Promise<User | null> {
  const { data: claimsData, error: claimsError } =
    await client.auth.getClaims();

  if (!claimsError && claimsData?.claims.sub) {
    const claims = claimsData.claims;
    const issuedAt = new Date(claims.iat * 1000).toISOString();

    // These values come only from the signed, expiry-checked JWT. Avoid reading
    // the cookie-backed session user again after verification; Supabase warns
    // against treating that unverified object as authoritative on the server.
    return {
      id: claims.sub,
      aud: Array.isArray(claims.aud)
        ? (claims.aud[0] ?? "authenticated")
        : claims.aud,
      role: claims.role,
      email: claims.email,
      phone: claims.phone,
      app_metadata: claims.app_metadata ?? {},
      user_metadata: claims.user_metadata ?? {},
      created_at: issuedAt,
      updated_at: issuedAt,
      is_anonymous: claims.is_anonymous === true,
    };
  }

  if (
    claimsError?.status === 429 ||
    (claimsError?.status ?? 0) >= 500 ||
    claimsError?.name === "AuthRetryableFetchError"
  ) {
    throw new Response(
      "인증 서버 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.",
      {
        status: 503,
        headers: { "Retry-After": "5", "Cache-Control": "no-store" },
      },
    );
  }
  if (claimsError?.name === "AuthSessionMissingError") return null;

  // Keep compatibility with legacy/symmetric tokens and temporary JWKS
  // failures. getUser() performs the same verification through Supabase Auth.
  const {
    data: { user },
  } = await client.auth.getUser();
  return user;
}

async function loadVerifiedAuthUser(
  client: SupabaseClient,
): Promise<User | null> {
  const user = await verifyAuthUser(client);
  if (!user) return null;
  const { data: context, error } = await client.rpc("get_account_auth_context");
  if (error) throw error;
  if (!context || context.allowed !== true) {
    await client.auth.signOut({ scope: "local" });
    return null;
  }
  cacheAuthenticatedProfile(
    client as SupabaseClient<Database>,
    user.id,
    context.profile ?? null,
  );
  return user;
}

export function getAuthUser(client: SupabaseClient): Promise<User | null> {
  let cached = userCache.get(client);
  if (cached) return cached;

  cached = loadVerifiedAuthUser(client);
  userCache.set(client, cached);
  return cached;
}

export async function getSessionUser(
  client: SupabaseClient,
): Promise<User | null> {
  // Keep the legacy helper name for existing callers. getAuthUser() validates
  // the access token and caches the result per request/client.
  return getAuthUser(client);
}
