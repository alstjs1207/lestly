// Read-only live verification of grants, closure lookup and preview.
import dotenv from "dotenv";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import postgres from "postgres";

const env = dotenv.parse(
  await fs.readFile(new URL("../../.env", import.meta.url)),
);
const project = "smbpzlzbvplhtpqggrjf";
assert.equal(new URL(env.SUPABASE_URL).hostname, `${project}.supabase.co`);
assert.ok(
  decodeURIComponent(new URL(env.DATABASE_URL).username).endsWith(
    `.${project}`,
  ),
);
const db = postgres(env.DATABASE_URL, {
  prepare: false,
  max: 2,
  connect_timeout: 15,
  onnotice() {},
});

try {
  const [admin] =
    await db`SELECT m.organization_id,p.auth_user_id FROM public.organization_members m
    JOIN public.profiles p ON p.profile_id=m.profile_id WHERE m.role='ADMIN' AND m.state='NORMAL'
    AND p.auth_user_id IS NOT NULL ORDER BY EXISTS (
      SELECT FROM public.schedules s WHERE s.organization_id=m.organization_id
      AND s.start_time>now() AND s.cancelled_at IS NULL AND s.attendance_updated_at IS NULL
    ) DESC, m.organization_id,m.profile_id LIMIT 1`;
  assert.ok(admin, "No eligible admin for read-only verification");
  const asAdmin = async (q) => {
    await q`SET LOCAL ROLE authenticated`;
    await q`SELECT set_config('request.jwt.claim.sub',${admin.auth_user_id},true)`;
    await q`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: admin.auth_user_id, role: "authenticated" })},true)`;
  };
  const read = await db.begin(async (q) => {
    await q`SET TRANSACTION READ ONLY`;
    await asAdmin(q);
    const [row] =
      await q`SELECT public.get_session_closures(${admin.organization_id},
      (now() AT TIME ZONE 'Asia/Seoul')::date,(now() AT TIME ZONE 'Asia/Seoul')::date+30) blocks`;
    assert.ok(Array.isArray(row.blocks));
    const [sample] =
      await q`SELECT program_id,start_time,end_time FROM public.schedules
      WHERE organization_id=${admin.organization_id} AND start_time>now() AND cancelled_at IS NULL AND attendance_updated_at IS NULL ORDER BY start_time LIMIT 1`;
    if (sample) {
      const [preview] =
        await q`SELECT public.manage_session(${admin.organization_id},
          jsonb_build_object('action','suspend','program',${sample.program_id}::bigint,
             'start',${sample.start_time}::timestamptz,'end',${sample.end_time}::timestamptz)) report`;
      assert.ok(
        preview.report.count > 0 &&
          preview.report.allowed &&
          preview.report.token.length === 64,
      );
    }
    return {
      adminReadSucceeded: true,
      returnedCount: row.blocks.length,
      readOnlyPreviewChecked: !!sample,
    };
  });
  const rpcResponse = await fetch(
    `${env.SUPABASE_URL}/rest/v1/rpc/get_session_closures`,
    {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_org: "00000000-0000-4000-8000-000000000000",
        p_from: "2027-01-01",
        p_to: "2027-01-01",
      }),
    },
  );
  assert.ok(
    [401, 403].includes(rpcResponse.status),
    `Anonymous RPC status ${rpcResponse.status}`,
  );
  const result = {
    at: new Date().toISOString(),
    project,
    ...read,
    anonymousRpcDenied: rpcResponse.status,
  };
  await fs.writeFile(
    new URL("20261226_session_actions_postflight.result.json", import.meta.url),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(
    JSON.stringify({
      error:
        error instanceof Error
          ? error.message.split("\n")[0]
          : "Postflight failed",
    }),
  );
  process.exitCode = 1;
} finally {
  await db.end({ timeout: 5 });
}
