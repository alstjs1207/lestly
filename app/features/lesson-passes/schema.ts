import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { organizations } from "../organizations/schema";
import { profiles } from "../users/schema";

// RPC-only access. Composite constraints, append-only audit triggers and all
// grants/authorization are defined in 0049_manual_lesson_passes.sql.
export const lessonPassTemplates = pgTable("lesson_pass_templates", {
  template_id: uuid().primaryKey().defaultRandom(),
  organization_id: uuid()
    .notNull()
    .references(() => organizations.organization_id, { onDelete: "restrict" }),
  name: text().notNull(),
  credits: integer().notNull(),
  valid_months: integer().notNull(),
  program_ids: bigint({ mode: "number" }).array().notNull(),
  archived: boolean().notNull().default(false),
  version: integer().notNull().default(0),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const lessonPasses = pgTable("lesson_passes", {
  pass_id: uuid().primaryKey().defaultRandom(),
  organization_id: uuid()
    .notNull()
    .references(() => organizations.organization_id, { onDelete: "restrict" }),
  student_id: uuid()
    .notNull()
    .references(() => profiles.profile_id, { onDelete: "restrict" }),
  template_id: uuid().references(() => lessonPassTemplates.template_id, {
    onDelete: "restrict",
  }),
  name: text().notNull(),
  initial_credits: integer().notNull(),
  total_credits: integer().notNull(),
  starts_on: date().notNull(),
  expires_on: date().notNull(),
  program_ids: bigint({ mode: "number" }).array().notNull(),
  issue_reason: text().notNull(),
  internal_note: text().notNull().default(""),
  issued_by: uuid()
    .notNull()
    .references(() => profiles.profile_id, { onDelete: "restrict" }),
  cancelled_at: timestamp({ withTimezone: true }),
  version: integer().notNull().default(0),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const lessonPassAllocations = pgTable("lesson_pass_allocations", {
  allocation_id: uuid().primaryKey().defaultRandom(),
  pass_id: uuid().notNull(),
  organization_id: uuid().notNull(),
  student_id: uuid().notNull(),
  schedule_id: bigint({ mode: "number" }).notNull(),
  program_id: bigint({ mode: "number" }).notNull(),
  start_time: timestamp({ withTimezone: true }).notNull(),
  end_time: timestamp({ withTimezone: true }).notNull(),
  snapshot: jsonb().notNull(),
  refunded_at: timestamp({ withTimezone: true }),
  closed_at: timestamp({ withTimezone: true }),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const lessonPassEvents = pgTable("lesson_pass_events", {
  event_id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  organization_id: uuid().notNull(),
  pass_id: uuid()
    .notNull()
    .references(() => lessonPasses.pass_id, { onDelete: "restrict" }),
  allocation_id: uuid().references(() => lessonPassAllocations.allocation_id, {
    onDelete: "restrict",
  }),
  kind: text().notNull(),
  delta: integer().notNull().default(0),
  actor_id: uuid(),
  reason: text().notNull(),
  internal_note: text().notNull().default(""),
  snapshot: jsonb().notNull().default({}),
  recorded_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const lessonPassRequests = pgTable(
  "lesson_pass_requests",
  {
    organization_id: uuid().notNull(),
    request_key: uuid().notNull(),
    operation: text().notNull(),
    payload: jsonb().notNull(),
    result: jsonb().notNull(),
  },
  (t) => [primaryKey({ columns: [t.organization_id, t.request_key] })],
).enableRLS();
