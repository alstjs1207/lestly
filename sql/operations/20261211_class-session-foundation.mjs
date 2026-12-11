// Read-only by default. Keep the pre-change backup private and verify the same
// transaction snapshot before writing the migration ledger.
import dotenv from "dotenv";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import postgres from "postgres";

const root = new URL("../../", import.meta.url);
const env = dotenv.parse(await fs.readFile(new URL(".env", root)));
const project = "smbpzlzbvplhtpqggrjf";
assert.equal(new URL(env.SUPABASE_URL).hostname, project + ".supabase.co");
assert.ok(
  decodeURIComponent(new URL(env.DATABASE_URL).username).endsWith(
    "." + project,
  ),
);
const dir = new URL("sql/migrations/", root);
const journal = JSON.parse(
  await fs.readFile(new URL("meta/_journal.json", dir)),
);
const entry = journal.entries.find((e) => e.idx === 47);
const sql = await fs.readFile(new URL(entry.tag + ".sql", dir), "utf8");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const apply = process.argv.includes("--apply");
const db = postgres(env.DATABASE_URL, {
  max: 1,
  prepare: false,
  connect_timeout: 10,
  onnotice() {},
});
const tables = ["schedules", "programs", "attendance_events"];
async function records(q) {
  const rows = {};
  for (const table of tables) {
    const projection =
      table === "programs" ? "to_jsonb(t)-'weekly_starts'" : "to_jsonb(t)";
    rows[table] = (
      await q.unsafe(
        `SELECT ${projection} AS row FROM public.${table} t ORDER BY 1`,
      )
    ).map((r) => r.row);
  }
  return rows;
}
try {
  const result = await db.begin(async (q) => {
    await q`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`;
    if (!apply) await q`SET TRANSACTION READ ONLY`;
    await q`SET LOCAL lock_timeout='5s'`;
    await q`SET LOCAL statement_timeout='60s'`;
    if (apply) await q`SELECT pg_advisory_xact_lock(20261211,47)`;
    const ledger =
      await q`SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`;
    assert.ok(
      !ledger.some((e) => Number(e.created_at) > entry.when),
      "Unknown newer migration",
    );
    for (const e of journal.entries.filter((e) => e.idx >= 28 && e.idx < 47)) {
      assert.equal(
        ledger.find((l) => Number(l.created_at) === e.when)?.hash,
        hash(await fs.readFile(new URL(e.tag + ".sql", dir))),
        "Prerequisite " + e.idx,
      );
    }
    const installed = ledger.find((e) => Number(e.created_at) === entry.when);
    if (installed) assert.equal(installed.hash, hash(sql));
    const before = await records(q);
    let backup;
    if (apply && !installed) {
      const previous =
        await q`SELECT pg_get_functiondef(oid) definition FROM pg_proc WHERE oid IN ('public.guard_schedule_write()'::regprocedure,'public.get_student_program_booking_availability(uuid,bigint,date,integer)'::regprocedure)`;
      const folder = new URL(".vercel/backups/", root);
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      backup = "0047-before-" + Date.now() + ".json";
      const file = new URL(backup, folder);
      const contents = JSON.stringify({ previous, ledger, rows: before });
      await fs.writeFile(file, contents, { flag: "wx", mode: 0o600 });
      assert.equal(hash(await fs.readFile(file)), hash(contents));
      await q.unsafe(sql);
      await q`INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES(${hash(sql)},${entry.when})`;
      assert.deepEqual(await records(q), before);
      assert.equal(
        (
          await q`SELECT count(*)::int n FROM programs WHERE weekly_starts IS NOT NULL`
        )[0].n,
        0,
      );
    }
    if (apply || installed) {
      const [access] =
        await q`SELECT has_function_privilege('authenticated','public.admin_class_sessions(uuid,date,bigint,timestamptz,timestamptz)','EXECUTE') ok,has_function_privilege('anon','public.admin_class_sessions(uuid,date,bigint,timestamptz,timestamptz)','EXECUTE') public_read,has_function_privilege('anon','public.create_admin_booking_batch(uuid,bigint,uuid[],date,time[],integer,boolean,boolean)','EXECUTE') public_write`;
      assert.ok(access.ok && !access.public_read && !access.public_write);
    }
    return {
      installed: Boolean(installed || apply),
      backup,
      counts: Object.fromEntries(tables.map((t) => [t, before[t].length])),
      reservationsHash: hash(JSON.stringify(before.schedules)),
    };
  });
  console.log(JSON.stringify(result));
} catch (e) {
  console.error(
    "0047 verification failed",
    e.code ?? "",
    String(e.message)
      .split("\n")[0]
      .replace(/postgres(?:ql)?:\/\/\S+/g, "[database]"),
  );
  process.exitCode = 1;
} finally {
  await db.end({ timeout: 5 });
}
