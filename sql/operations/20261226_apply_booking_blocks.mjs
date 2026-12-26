// Read-only unless --apply. Apply only migration 0051 after a verified private backup.
import dotenv from "dotenv";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import postgres from "postgres";

const apply = process.argv.includes("--apply");
const project = "smbpzlzbvplhtpqggrjf";
const env = dotenv.parse(
  await fs.readFile(new URL("../../.env", import.meta.url)),
);
assert.equal(new URL(env.SUPABASE_URL).hostname, `${project}.supabase.co`);
const connection = new URL(env.DATABASE_URL);
assert.equal(connection.hostname, "aws-1-ap-northeast-2.pooler.supabase.com");
assert.ok(decodeURIComponent(connection.username).endsWith(`.${project}`));
const db = postgres(env.DATABASE_URL, {
  prepare: false,
  max: 1,
  connect_timeout: 15,
  onnotice() {},
});
const root = new URL("../migrations/", import.meta.url);
const journal = JSON.parse(
  await fs.readFile(new URL("meta/_journal.json", root)),
);
const entry = journal.entries.find((e) => e.idx === 51);
assert.equal(entry.tag, "0051_booking_blocks");
const sources = new Map();
for (const e of journal.entries.filter((e) => e.idx <= 51))
  sources.set(e.idx, await fs.readFile(new URL(`${e.tag}.sql`, root), "utf8"));
const source = sources.get(51);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
const bodies = (sql) =>
  [
    ...sql.matchAll(
      /CREATE(?:\s+OR\s+REPLACE)?\s+FUNCTION\s+public\.([a-z_]+)\s*\([\s\S]*?\bAS\s+\$\$([\s\S]*?)\$\$\s*;/g,
    ),
  ].map((m) => [m[1], m[2]]);
const expected = new Map(bodies(source));
const previous = new Map(
  [...sources].filter(([idx]) => idx < 51).flatMap(([, s]) => bodies(s)),
);
const definitions = (
  q,
) => q`SELECT p.proname,pg_get_function_identity_arguments(p.oid) arguments,
  pg_get_functiondef(p.oid) definition,p.prosrc,p.proacl,p.prosecdef,p.proconfig,p.provolatile
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f' ORDER BY p.proname,p.oid`;
async function snapshot(q, tables) {
  const rows = {},
    fingerprints = {};
  for (const table of tables) {
    assert.match(table, /^[a-z_][a-z0-9_]*$/);
    rows[table] = (
      await q.unsafe(
        `SELECT to_jsonb(t) row FROM public."${table}" t ORDER BY to_jsonb(t)::text`,
      )
    ).map((r) => r.row);
    fingerprints[table] = {
      count: rows[table].length,
      hash: hash(rows[table].map(canonical).sort().join("\n")),
    };
  }
  return { rows, fingerprints };
}
let committed = false;
try {
  const result = await db.begin(async (q) => {
    if (!apply)
      await q`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`;
    await q`SET LOCAL lock_timeout='10s'`;
    await q`SET LOCAL statement_timeout='90s'`;
    if (apply)
      await q`LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE`;
    const ledger =
      await q`SELECT created_at,hash FROM drizzle.__drizzle_migrations ORDER BY created_at`;
    assert.ok(
      !ledger.some((r) => Number(r.created_at) > entry.when),
      "Unknown newer migration",
    );
    for (const idx of [49, 50]) {
      const prerequisite = journal.entries.find((e) => e.idx === idx);
      assert.equal(
        ledger.find((r) => Number(r.created_at) === prerequisite.when)?.hash,
        hash(sources.get(idx)),
        `Prerequisite ${idx} mismatch`,
      );
    }
    const installed = ledger.find((r) => Number(r.created_at) === entry.when);
    if (installed)
      assert.equal(
        installed.hash,
        hash(source),
        "Installed 0051 hash mismatch",
      );
    const beforeDefinitions = await definitions(q);
    for (const [name, body] of expected) {
      const actual = beforeDefinitions.find((f) => f.proname === name);
      if (installed)
        assert.equal(
          actual?.prosrc,
          body,
          `Installed function mismatch: ${name}`,
        );
      else if (previous.has(name))
        assert.equal(
          actual?.prosrc,
          previous.get(name),
          `Unexpected live definition: ${name}`,
        );
      else
        assert.equal(
          actual,
          undefined,
          `Unexpected existing function: ${name}`,
        );
    }
    const tables = (
      await q`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`
    ).map((r) => r.tablename);
    if (!apply)
      return {
        at: new Date().toISOString(),
        project,
        mode: "preflight",
        pending: installed ? [] : [entry.tag],
        latestMigration: ledger.at(-1)?.created_at,
        tables: tables.length,
        functionDefinitionsVerified: true,
      };
    if (!installed)
      await q.unsafe(
        `LOCK TABLE ${tables
          .map((t) => {
            assert.match(t, /^[a-z_][a-z0-9_]*$/);
            return `public."${t}"`;
          })
          .join(",")} IN SHARE ROW EXCLUSIVE MODE`,
      );
    const before = await snapshot(q, tables);
    const policies =
      await q`SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname`;
    let backup;
    if (!installed) {
      backup = new URL(
        `../../.vercel/backups/20261226-booking-blocks-before-${Date.now()}.json`,
        import.meta.url,
      );
      await fs.mkdir(new URL(".", backup), { recursive: true, mode: 0o700 });
      const payload =
        JSON.stringify(
          {
            project,
            at: new Date().toISOString(),
            ledger,
            definitions: beforeDefinitions,
            policies,
            columns:
              await q`SELECT * FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position`,
            constraints:
              await q`SELECT c.conname,c.conrelid::regclass::text relation,pg_get_constraintdef(c.oid) definition FROM pg_constraint c WHERE c.connamespace='public'::regnamespace`,
            triggers:
              await q`SELECT pg_get_triggerdef(t.oid) definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal`,
            indexes:
              await q`SELECT * FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname`,
            grants:
              await q`SELECT * FROM information_schema.role_table_grants WHERE table_schema='public' ORDER BY table_name,grantee,privilege_type`,
            sequences:
              await q`SELECT * FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename`,
            ...before,
          },
          null,
          2,
        ) + "\n";
      await fs.writeFile(backup, payload, { mode: 0o600, flag: "wx" });
      assert.equal(
        await fs.readFile(backup, "utf8"),
        payload,
        "Backup readback failed",
      );
      assert.equal(
        (await fs.stat(backup)).mode & 0o777,
        0o600,
        "Backup is not private",
      );
      for (const statement of source.split("--> statement-breakpoint"))
        if (statement.trim()) await q.unsafe(statement);
      await q`INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES(${hash(source)},${entry.when})`;
      await q`SET CONSTRAINTS ALL IMMEDIATE`;
      await q`NOTIFY pgrst,'reload schema'`;
    }
    assert.deepEqual(
      (await snapshot(q, tables)).fingerprints,
      before.fingerprints,
      "Business rows changed; rolling back",
    );
    const afterDefinitions = await definitions(q);
    for (const [name, body] of expected)
      assert.equal(
        afterDefinitions.find((f) => f.proname === name)?.prosrc,
        body,
        `Applied function mismatch: ${name}`,
      );
    for (const f of beforeDefinitions)
      if (!expected.has(f.proname))
        assert.equal(
          canonical(
            afterDefinitions.find(
              (r) => r.proname === f.proname && r.arguments === f.arguments,
            ),
          ),
          canonical(f),
          `Unrelated function changed: ${f.proname}`,
        );
    assert.equal(
      canonical(
        (
          await q`SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname`
        ).filter((p) => tables.includes(p.tablename)),
      ),
      canonical(policies),
      "Existing RLS changed",
    );
    const [security] =
      await q`SELECT relrowsecurity FROM pg_class WHERE oid='public.booking_blocks'::regclass`;
    assert.equal(security.relrowsecurity, true);
    for (const role of ["anon", "authenticated"])
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"])
        assert.equal(
          (
            await q`SELECT has_table_privilege(${role},'public.booking_blocks',${privilege}) allowed`
          )[0].allowed,
          false,
        );
    const exposed = [
      "preview_booking_block",
      "create_booking_block",
      "release_booking_block",
      "get_admin_booking_blocks",
    ];
    for (const name of expected.keys())
      if (!previous.has(name)) {
        const grants =
          await q`SELECT has_function_privilege('anon',p.oid,'EXECUTE') anonymous,has_function_privilege('authenticated',p.oid,'EXECUTE') member FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=${name}`;
        assert.deepEqual(
          grants.map((r) => ({ ...r })),
          [{ anonymous: false, member: exposed.includes(name) }],
          `RPC exposure mismatch: ${name}`,
        );
      }
    if (!installed)
      assert.equal(
        Number((await q`SELECT count(*) n FROM public.booking_blocks`)[0].n),
        0,
      );
    return {
      at: new Date().toISOString(),
      project,
      mode: "apply",
      applied: installed ? [] : [entry.tag],
      migrationHash: hash(source),
      backup: backup?.pathname,
      businessDataPreserved: true,
      counts: Object.fromEntries(
        Object.entries(before.fingerprints).map(([t, f]) => [t, f.count]),
      ),
      existingPoliciesPreserved: true,
      rpcOnlyManagement: true,
    };
  });
  committed = apply;
  const output = { ...result, committed };
  await fs.writeFile(
    new URL(
      `20261226_booking_blocks_${apply ? "apply" : "preflight"}.result.json`,
      import.meta.url,
    ),
    JSON.stringify(output, null, 2) + "\n",
  );
  console.log(JSON.stringify(output, null, 2));
} catch (error) {
  console.error(
    JSON.stringify({
      error:
        error instanceof Error
          ? error.message.split("\n")[0]
          : "Database operation failed",
      committed,
    }),
  );
  process.exitCode = 1;
} finally {
  await db.end({ timeout: 5 });
}
