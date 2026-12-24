// Defaults to a read-only preflight. --apply runs only 0049/0050 atomically.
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
const digest = (value) => createHash("sha256").update(value).digest("hex");
const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
const sources = new Map();
for (const entry of journal.entries.filter((e) => e.idx <= 50))
  sources.set(
    entry.idx,
    await fs.readFile(new URL(`${entry.tag}.sql`, root), "utf8"),
  );
const entries = [49, 50].map((idx) => ({
  ...journal.entries.find((e) => e.idx === idx),
  source: sources.get(idx),
}));
assert.deepEqual(
  entries.map((e) => e.tag),
  ["0049_manual_lesson_passes", "0050_lesson_pass_display_history"],
);
const bodies = (source) =>
  [
    ...source.matchAll(
      /CREATE(?:\s+OR\s+REPLACE)?\s+FUNCTION\s+public\.([a-z_]+)\s*\([\s\S]*?\bAS\s+\$\$([\s\S]*?)\$\$\s*;/g,
    ),
  ].map((m) => ({ name: m[1], body: m[2] }));
const replaced = [
  ...entries[0].source.matchAll(
    /CREATE OR REPLACE FUNCTION public\.([a-z_]+)\(/g,
  ),
].map((m) => m[1]);
const expected = new Map(
  entries.flatMap((e) => bodies(e.source)).map((f) => [f.name, f.body]),
);
const previous = new Map(
  [...sources]
    .filter(([idx]) => idx < 49)
    .flatMap(([, source]) => bodies(source))
    .map((f) => [f.name, f.body]),
);
const definitions = (
  q,
) => q`SELECT p.proname,pg_get_function_identity_arguments(p.oid) arguments,
  pg_get_functiondef(p.oid) definition,p.prosrc,p.proacl,p.prosecdef,p.proconfig,p.provolatile
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f' ORDER BY p.proname,p.oid`;
async function snapshot(q, tables, stripNewColumns = false) {
  const rows = {},
    fingerprints = {};
  for (const table of tables) {
    assert.match(table, /^[a-z_][a-z0-9_]*$/);
    rows[table] = (
      await q.unsafe(
        `SELECT to_jsonb(t) row FROM public."${table}" t ORDER BY to_jsonb(t)::text`,
      )
    ).map((r) => r.row);
    const normalized = rows[table].map((row) =>
      stripNewColumns && ["programs", "schedules"].includes(table)
        ? Object.fromEntries(
            Object.entries(row).filter(
              ([key]) =>
                key !== "booking_entitlement_mode" &&
                (table !== "schedules" || key !== "lesson_pass_id"),
            ),
          )
        : row,
    );
    fingerprints[table] = {
      count: normalized.length,
      hash: digest(normalized.map(canonical).sort().join("\n")),
    };
  }
  return { rows, fingerprints };
}
let committedResult;
let transactionCommitted = false;
try {
  committedResult = await db.begin(async (q) => {
    if (!apply)
      await q`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`;
    await q`SET LOCAL lock_timeout='10s'`;
    await q`SET LOCAL statement_timeout='90s'`;
    if (apply) await q`SELECT pg_advisory_xact_lock(20261225,49)`;
    const ledger =
      await q`SELECT created_at,hash FROM drizzle.__drizzle_migrations ORDER BY created_at`;
    assert.ok(
      !ledger.some((r) => Number(r.created_at) > entries[1].when),
      "Unknown newer migration; no changes applied",
    );
    for (const idx of [47, 48]) {
      const entry = journal.entries.find((e) => e.idx === idx);
      assert.equal(
        ledger.find((r) => Number(r.created_at) === entry.when)?.hash,
        digest(sources.get(idx)),
        `Prerequisite ${idx} mismatch`,
      );
    }
    const installed = (entry) =>
      ledger.some((r) => Number(r.created_at) === entry.when);
    for (const entry of entries)
      if (installed(entry))
        assert.equal(
          ledger.find((r) => Number(r.created_at) === entry.when).hash,
          digest(entry.source),
          `Installed ${entry.tag} hash mismatch`,
        );
    assert.ok(
      !installed(entries[1]) || installed(entries[0]),
      "0050 cannot exist without 0049",
    );
    const beforeDefinitions = await definitions(q);
    if (!installed(entries[0])) {
      for (const name of replaced) {
        if (previous.has(name))
          assert.equal(
            beforeDefinitions.find((f) => f.proname === name)?.prosrc,
            previous.get(name),
            `Unexpected live definition: ${name}`,
          );
        else
          assert.ok(
            !beforeDefinitions.some((f) => f.proname === name),
            `Unexpected existing function: ${name}`,
          );
      }
      for (const name of expected.keys())
        if (!previous.has(name))
          assert.ok(
            !beforeDefinitions.some((f) => f.proname === name),
            `Unexpected existing function: ${name}`,
          );
    }
    const tables = (
      await q`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`
    ).map((r) => r.tablename);
    const pending = entries.filter((e) => !installed(e));
    if (!apply)
      return {
        at: new Date().toISOString(),
        project,
        mode: "preflight",
        pending: pending.map((e) => e.tag),
        latestMigration: ledger.at(-1)?.created_at,
        validatedReplacementFunctions: replaced.length,
        tables: tables.length,
      };
    if (pending.length)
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
    if (pending.length) {
      backup = new URL(
        `../../.vercel/backups/20261225-lesson-passes-before-${Date.now()}.json`,
        import.meta.url,
      );
      await fs.mkdir(new URL(".", backup), { recursive: true, mode: 0o700 });
      const payload =
        JSON.stringify(
          {
            at: new Date().toISOString(),
            project,
            ledger,
            definitions: beforeDefinitions,
            policies,
            columns:
              await q`SELECT * FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position`,
            constraints:
              await q`SELECT c.conname,c.conrelid::regclass::text relation,pg_get_constraintdef(c.oid) definition FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public'`,
            triggers:
              await q`SELECT pg_get_triggerdef(t.oid) definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal`,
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
      for (const entry of pending) {
        for (const statement of entry.source.split("--> statement-breakpoint"))
          if (statement.trim()) await q.unsafe(statement);
        await q`INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES(${digest(entry.source)},${entry.when})`;
      }
      await q`SET CONSTRAINTS ALL IMMEDIATE`;
      await q`NOTIFY pgrst,'reload schema'`;
    }
    const after = await snapshot(q, tables, !installed(entries[0]));
    assert.deepEqual(
      after.fingerprints,
      before.fingerprints,
      "Existing business data changed; transaction will roll back",
    );
    const afterDefinitions = await definitions(q);
    for (const [name, body] of expected)
      assert.equal(
        afterDefinitions.find((f) => f.proname === name)?.prosrc,
        body,
        `Applied function mismatch: ${name}`,
      );
    for (const original of beforeDefinitions)
      if (!expected.has(original.proname))
        assert.deepEqual(
          afterDefinitions.find(
            (f) =>
              f.proname === original.proname &&
              f.arguments === original.arguments,
          ),
          original,
          `Unrelated function changed: ${original.proname}`,
        );
    const afterPolicies =
      await q`SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname`;
    assert.deepEqual(
      afterPolicies.filter((p) => tables.includes(p.tablename)),
      [...policies],
      "Existing RLS policies changed",
    );
    const newTables = [
      "lesson_pass_templates",
      "lesson_passes",
      "lesson_pass_allocations",
      "lesson_pass_events",
      "lesson_pass_requests",
    ];
    const tableSecurity =
      await q`SELECT relname,relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY(${newTables}) ORDER BY relname`;
    assert.equal(tableSecurity.length, 5);
    assert.ok(tableSecurity.every((t) => t.relrowsecurity));
    for (const table of newTables) {
      const [permission] =
        await q`SELECT has_table_privilege('anon',${`public.${table}`},'SELECT') anonymous,has_table_privilege('authenticated',${`public.${table}`},'SELECT') member`;
      assert.deepEqual(
        permission,
        { anonymous: false, member: false },
        `Direct pass table read exposed: ${table}`,
      );
      if (!installed(entries[0]))
        assert.equal(
          Number(
            (await q.unsafe(`SELECT count(*) n FROM public."${table}"`))[0].n,
          ),
          0,
          `Unexpected new pass rows: ${table}`,
        );
    }
    const defaults =
      await q`SELECT (SELECT count(*) FROM public.programs WHERE booking_entitlement_mode<>'course_period') nonperiod_classes,(SELECT count(*) FROM public.schedules WHERE booking_entitlement_mode<>'course_period' OR lesson_pass_id IS NOT NULL) linked_existing_bookings`;
    if (!installed(entries[0]))
      assert.deepEqual(
        Object.values(defaults[0]).map(Number),
        [0, 0],
        "Existing class or booking mode changed",
      );
    for (const name of [
      "get_lesson_passes",
      "get_lesson_pass_history",
      "issue_lesson_passes",
      "manage_lesson_pass",
    ]) {
      const rows =
        await q`SELECT has_function_privilege('anon',p.oid,'EXECUTE') anonymous,has_function_privilege('authenticated',p.oid,'EXECUTE') member FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=${name}`;
      assert.deepEqual(
        rows.map((r) => ({ ...r })),
        [{ anonymous: false, member: true }],
        `RPC grants differ: ${name}`,
      );
    }
    return {
      at: new Date().toISOString(),
      project,
      mode: "apply",
      applied: pending.map((e) => e.tag),
      migrations: entries.map((e) => ({ tag: e.tag, hash: digest(e.source) })),
      backup: backup?.pathname,
      businessDataPreserved: true,
      counts: Object.fromEntries(
        Object.entries(before.fingerprints).map(([table, f]) => [
          table,
          f.count,
        ]),
      ),
      passTablesRlsAndRpcOnly: true,
      existingBookingsRemainCoursePeriod: true,
    };
  });
  transactionCommitted = apply;
  const output = new URL(
    `20261225_lesson_passes_${apply ? "apply" : "preflight"}.result.json`,
    import.meta.url,
  );
  await fs.writeFile(
    output,
    JSON.stringify({ ...committedResult, committed: apply }, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({ ...committedResult, committed: apply }, null, 2),
  );
} catch (error) {
  console.error(
    JSON.stringify({
      error:
        error instanceof Error
          ? error.message.split("\n")[0]
          : "Database operation failed",
      committed: transactionCommitted,
    }),
  );
  process.exitCode = 1;
} finally {
  await db.end({ timeout: 5 });
}
