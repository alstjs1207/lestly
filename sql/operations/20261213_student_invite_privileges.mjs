// Read-only unless --apply is explicitly requested. No invitation is issued.
import "dotenv/config";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import postgres from "postgres";

const project = "smbpzlzbvplhtpqggrjf";
assert.equal(
  new URL(process.env.SUPABASE_URL).hostname,
  `${project}.supabase.co`,
);
assert.ok(
  decodeURIComponent(new URL(process.env.DATABASE_URL).username).endsWith(
    `.${project}`,
  ),
);
const migrationRoot = new URL("../migrations/", import.meta.url);
const journal = JSON.parse(
  await fs.readFile(new URL("meta/_journal.json", migrationRoot), "utf8"),
);
const entry = journal.entries.find((e) => e.idx === 48);
assert.equal(entry.tag, "0048_student_invite_server_privileges");
const source = await fs.readFile(
  new URL(`${entry.tag}.sql`, migrationRoot),
  "utf8",
);
const digest = (s) => createHash("sha256").update(s).digest("hex");
const hash = digest(source);
const apply = process.argv.includes("--apply");
const db = postgres(process.env.DATABASE_URL, {
  max: 1,
  prepare: false,
  connect_timeout: 10,
  onnotice() {},
});

async function snapshot(q) {
  const rows = {};
  const tables =
    await q`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
  for (const { tablename } of tables) {
    rows[tablename] = (
      await q`SELECT to_jsonb(t) row FROM public.${q(tablename)} t ORDER BY to_jsonb(t)::text`
    ).map((r) => r.row);
  }
  return {
    rows,
    grants:
      await q`SELECT table_name,grantee,privilege_type,is_grantable FROM information_schema.role_table_grants WHERE table_schema='public' ORDER BY table_name,grantee,privilege_type,is_grantable`,
    policies:
      await q`SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname`,
    jobs: await q`SELECT to_jsonb(j) row FROM cron.job j ORDER BY jobid`,
  };
}

try {
  const result = await db.begin(async (q) => {
    await q`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`;
    if (!apply) await q`SET TRANSACTION READ ONLY`;
    await q`SET LOCAL lock_timeout='5s'`;
    await q`SET LOCAL statement_timeout='60s'`;
    if (apply) await q`SELECT pg_advisory_xact_lock(20261213,48)`;
    const ledger =
      await q`SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`;
    assert.ok(
      !ledger.some((e) => Number(e.created_at) > entry.when),
      "Unknown newer migration",
    );
    for (const prerequisite of journal.entries.filter(
      (e) => e.idx >= 28 && e.idx < 48,
    )) {
      assert.equal(
        ledger.find((l) => Number(l.created_at) === prerequisite.when)?.hash,
        digest(
          await fs.readFile(new URL(`${prerequisite.tag}.sql`, migrationRoot)),
        ),
        `Prerequisite ${prerequisite.idx}`,
      );
    }
    const installed = ledger.find((e) => Number(e.created_at) === entry.when);
    if (installed) assert.equal(installed.hash, hash);
    const before = await snapshot(q);
    let backup;
    if (apply) {
      const folder = new URL("../../.vercel/backups/", import.meta.url);
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      backup = `0048-invite-privileges-before-${Date.now()}.json`;
      const file = new URL(backup, folder);
      const content = JSON.stringify({ project, hash, ledger, ...before });
      await fs.writeFile(file, content, { flag: "wx", mode: 0o600 });
      assert.equal(await fs.readFile(file, "utf8"), content);
      assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
      await q.unsafe(source);
      if (!installed)
        await q`INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES(${hash},${entry.when})`;
    }
    const after = await snapshot(q);
    assert.deepEqual(after.rows, before.rows, "Business records changed");
    assert.deepEqual(after.policies, before.policies, "RLS policies changed");
    assert.deepEqual(after.jobs, before.jobs, "Scheduled jobs changed");
    const targetGrant = (g) =>
      g.table_name === "student_invites" &&
      g.grantee === "service_role" &&
      ["SELECT", "INSERT", "UPDATE"].includes(g.privilege_type) &&
      g.is_grantable === "NO";
    assert.deepEqual(
      after.grants.filter((g) => !targetGrant(g)),
      before.grants.filter((g) => !targetGrant(g)),
      "Unrelated grants changed",
    );
    const [state] =
      await q`SELECT has_table_privilege('service_role','public.student_invites','SELECT') can_select,has_table_privilege('service_role','public.student_invites','INSERT') can_insert,has_table_privilege('service_role','public.student_invites','UPDATE') can_update`;
    if (apply || installed)
      assert.ok(state.can_select && state.can_insert && state.can_update);
    return {
      at: new Date().toISOString(),
      project,
      migration: entry.tag,
      hash,
      readOnly: !apply,
      applied: apply,
      alreadyInstalled: Boolean(installed),
      backup,
      state,
      businessRowsUnchanged: true,
      rlsUnchanged: true,
      jobsUnchanged: true,
      unrelatedGrantsUnchanged: true,
      counts: Object.fromEntries(
        Object.entries(before.rows).map(([name, rows]) => [name, rows.length]),
      ),
    };
  });
  const file = new URL(
    `20261213_student_invite_privileges_${apply ? "apply" : "preflight"}.result.json`,
    import.meta.url,
  );
  await fs.writeFile(file, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(
    "Invite privilege verification failed",
    error.code ?? "",
    String(error.message).split("\n")[0],
  );
  process.exitCode = 1;
} finally {
  await db.end({ timeout: 5 });
}
