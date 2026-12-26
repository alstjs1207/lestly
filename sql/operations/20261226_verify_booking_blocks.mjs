// Read-only postflight; --lock-probe additionally creates a block in a transaction
// which always rolls back, and verifies the organization lock from a second connection.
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
let unlock;
let holder;
try {
  const [admin] =
    await db`SELECT m.organization_id,p.auth_user_id FROM public.organization_members m
    JOIN public.profiles p ON p.profile_id=m.profile_id WHERE m.role='ADMIN' AND m.state='NORMAL'
    AND p.auth_user_id IS NOT NULL ORDER BY m.organization_id,m.profile_id LIMIT 1`;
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
      await q`SELECT public.get_admin_booking_blocks(${admin.organization_id},
      (now() AT TIME ZONE 'Asia/Seoul')::date,(now() AT TIME ZONE 'Asia/Seoul')::date+30) blocks`;
    assert.ok(Array.isArray(row.blocks));
    return { adminReadSucceeded: true, returnedCount: row.blocks.length };
  });
  const rpcResponse = await fetch(
    `${env.SUPABASE_URL}/rest/v1/rpc/get_admin_booking_blocks`,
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
    rollbackLockProbe: false,
  };
  if (process.argv.includes("--lock-probe")) {
    let signalReady, blockId;
    const ready = new Promise((resolve) => {
      signalReady = resolve;
    });
    const release = new Promise((resolve) => {
      unlock = resolve;
    });
    const rollback = new Error("rollback booking block lock probe");
    holder = db
      .begin(async (q) => {
        await q`SET LOCAL lock_timeout='5s'`;
        await q`SET LOCAL statement_timeout='15s'`;
        await asAdmin(q);
        // No rule is ever committed. The far-future date also avoids existing lessons.
        const [row] =
          await q`SELECT public.create_booking_block(${admin.organization_id},date '2100-12-31',NULL,NULL,'rollback-only lock probe') block`;
        assert.equal(
          row.block.already_exists,
          false,
          "Reserved probe date already has a block",
        );
        blockId = row.block.block_id;
        signalReady();
        await release;
        throw rollback;
      })
      .catch((error) => {
        if (error !== rollback) throw error;
      });
    // Attach rejection immediately so a failed role/RPC cannot become unhandled.
    await Promise.race([
      ready,
      holder.then(() => {
        throw new Error("Lock holder ended before ready");
      }),
    ]);
    try {
      await db.begin(async (q) => {
        const [row] =
          await q`SELECT pg_try_advisory_xact_lock(hashtextextended('schedule-org:'||${admin.organization_id}::text,0)) acquired`;
        assert.equal(
          row.acquired,
          false,
          "Block creation did not retain organization lock",
        );
      });
    } finally {
      unlock();
    }
    await holder;
    await db.begin(async (q) => {
      const [row] =
        await q`SELECT pg_try_advisory_xact_lock(hashtextextended('schedule-org:'||${admin.organization_id}::text,0)) acquired`;
      assert.equal(
        row.acquired,
        true,
        "Organization lock did not release after rollback",
      );
      assert.equal(
        Number(
          (
            await q`SELECT count(*) n FROM public.booking_blocks WHERE block_id=${blockId}`
          )[0].n,
        ),
        0,
        "Probe block persisted",
      );
    });
    result.rollbackLockProbe = true;
  }
  await fs.writeFile(
    new URL("20261226_booking_blocks_postflight.result.json", import.meta.url),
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
  unlock?.();
  if (holder) await holder.catch(() => {});
  await db.end({ timeout: 5 });
}
