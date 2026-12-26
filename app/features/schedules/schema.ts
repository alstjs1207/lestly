/**
 * Schedule Schema
 *
 * This file defines the database schema for schedules and sets up
 * Supabase Row Level Security (RLS) policies to control data access.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";

import { timestamps } from "~/core/db/helpers";
import { organizations } from "~/features/organizations/schema";
import { programs } from "~/features/programs/schema";
import { profiles } from "~/features/users/schema";

/**
 * Schedules Table
 *
 * Stores schedule information for students.
 * Each schedule stores its actual start/end time and optional recurrence rule.
 */
export const schedules = pgTable(
  "schedules",
  {
    schedule_id: bigint("schedule_id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    // Organization reference for multi-tenancy
    organization_id: uuid("organization_id")
      .notNull()
      .references(() => organizations.organization_id, { onDelete: "cascade" }),
    // Every reservation belongs to a class; existing reservations are preserved.
    program_id: bigint("program_id", { mode: "number" })
      .notNull()
      .references(() => programs.program_id, { onDelete: "restrict" }),
    student_id: uuid("student_id")
      .notNull()
      .references(() => profiles.profile_id, { onDelete: "cascade" }),
    booking_entitlement_mode: text("booking_entitlement_mode")
      .notNull()
      .default("course_period"),
    lesson_pass_id: uuid("lesson_pass_id"),
    cancellation_policy: jsonb("cancellation_policy")
      .notNull()
      .default(sql`'{"mode":"previous_day"}'::jsonb`),
    start_time: timestamp("start_time", { withTimezone: true }).notNull(),
    end_time: timestamp("end_time", { withTimezone: true }).notNull(),
    // rrule.js format for recurring schedules (e.g., "FREQ=WEEKLY;BYDAY=MO")
    rrule: text(),
    // Reference to parent schedule for recurring schedule instances
    parent_schedule_id: bigint("parent_schedule_id", { mode: "number" }),
    // Whether this is an exception to a recurring schedule
    is_exception: boolean("is_exception").notNull().default(false),
    attendance_status: text("attendance_status").notNull().default("PENDING"),
    attendance_version: integer("attendance_version").notNull().default(0),
    attendance_updated_at: timestamp("attendance_updated_at", {
      withTimezone: true,
    }),
    attendance_updated_by: uuid("attendance_updated_by"),
    cancelled_at: timestamp("cancelled_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("schedules_attendance_pending_idx")
      .on(table.organization_id, table.start_time, table.schedule_id)
      .where(sql`${table.attendance_status} = 'PENDING'`),
    check(
      "schedules_attendance_status_check",
      sql`${table.attendance_status} IN ('PENDING', 'PRESENT', 'ABSENT')`,
    ),
    check(
      "schedules_attendance_cancellation_check",
      sql`(${table.attendance_status} = 'ABSENT') = (${table.cancelled_at} IS NOT NULL)`,
    ),
    check(
      "schedules_attendance_version_check",
      sql`${table.attendance_version} >= 0`,
    ),
    // DEFERRABLE schedules_program_tenant_fk and eligibility triggers are
    // maintained in SQL; Drizzle cannot express deferred FK timing.
    unique("schedules_id_org_unique").on(
      table.schedule_id,
      table.organization_id,
    ),
    check(
      "schedules_valid_time_range",
      sql`${table.end_time} > ${table.start_time}`,
    ),
    index("schedules_program_start_active_idx")
      .on(table.organization_id, table.program_id, table.start_time)
      .where(sql`${table.cancelled_at} IS NULL`),
    index("schedules_org_start_idx").on(
      table.organization_id,
      table.start_time,
    ),
    index("schedules_lifecycle_idx").on(
      table.organization_id,
      table.student_id,
      table.start_time,
    ),
    index("schedules_student_start_idx").on(table.student_id, table.start_time),
    index("schedules_parent_idx")
      .on(table.parent_schedule_id)
      .where(sql`${table.parent_schedule_id} IS NOT NULL`),
    pgPolicy("super-admin-all-schedules-policy", {
      for: "all",
      to: authenticatedRole,
      as: "permissive",
      using: sql`public.is_super_admin()`,
      withCheck: sql`public.is_super_admin()`,
    }),
    // RLS Policy: Students can view their own schedules (within same organization)
    pgPolicy("student-select-own-schedules-policy", {
      for: "select",
      to: authenticatedRole,
      as: "permissive",
      using: sql`${table.student_id} = (SELECT public.get_current_profile_id()) AND (
        ${table.organization_id} = ANY ((SELECT public.get_account_org_ids('STUDENT', ARRAY['NORMAL']::public.user_state[]))::uuid[])
        OR (${table.end_time} <= now() AND ${table.organization_id} = ANY ((SELECT public.get_account_org_ids('STUDENT', ARRAY['GRADUATE']::public.user_state[]))::uuid[]))`,
    }),
    // Student creation uses book_student_schedule; no direct INSERT policy.
    // Students cancel using the immutable rule saved with each reservation.
    pgPolicy("student-delete-own-schedules-policy", {
      for: "delete",
      to: authenticatedRole,
      as: "permissive",
      using: sql`${table.student_id} = public.get_current_profile_id() AND ${table.organization_id} = ANY ((SELECT public.get_account_org_ids('STUDENT', ARRAY['NORMAL']::public.user_state[]))::uuid[]) AND ${table.cancelled_at} IS NULL AND public.cancellation_allowed(${table.start_time}, ${table.cancellation_policy}, clock_timestamp())`,
    }),
    // RLS Policy: ADMIN can view schedules in their organization
    pgPolicy("admin-select-org-schedules-policy", {
      for: "select",
      to: authenticatedRole,
      as: "permissive",
      using: sql`is_org_admin(${table.organization_id})`,
    }),
    // RLS Policy: ADMIN can insert schedules in their organization
    pgPolicy("admin-insert-org-schedules-policy", {
      for: "insert",
      to: authenticatedRole,
      as: "permissive",
      withCheck: sql`is_org_admin(${table.organization_id})`,
    }),
    // RLS Policy: ADMIN can update schedules in their organization (future only)
    pgPolicy("admin-update-org-schedules-policy", {
      for: "update",
      to: authenticatedRole,
      as: "permissive",
      using: sql`is_org_admin(${table.organization_id}) AND ${table.start_time}::date >= CURRENT_DATE`,
      withCheck: sql`is_org_admin(${table.organization_id})`,
    }),
    // RLS Policy: ADMIN can delete schedules in their organization (future only)
    pgPolicy("admin-delete-org-schedules-policy", {
      for: "delete",
      to: authenticatedRole,
      as: "permissive",
      using: sql`is_org_admin(${table.organization_id}) AND ${table.start_time}::date >= CURRENT_DATE`,
    }),
  ],
).enableRLS();

// RPC-only. Keep action history when schedules or an empty class are removed.
export const sessionActions = pgTable(
  "session_actions",
  {
    organization_id: uuid("organization_id")
      .notNull()
      .references(() => organizations.organization_id, { onDelete: "cascade" }),
    actor_id: uuid("actor_id").notNull(),
    request_id: uuid("request_id").notNull(),
    program_id: bigint("program_id", { mode: "number" }).notNull(),
    starts_at: timestamp("starts_at", { withTimezone: true }).notNull(),
    ends_at: timestamp("ends_at", { withTimezone: true }).notNull(),
    destination: timestamp("destination", { withTimezone: true }),
    action: text("action").notNull(),
    request: jsonb("request").notNull(),
    result: jsonb("result").notNull(),
    created_at: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    closed: boolean("closed").notNull(),
    reopened_at: timestamp("reopened_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.organization_id, t.actor_id, t.request_id] }),
    uniqueIndex("session_actions_closed")
      .on(t.organization_id, t.program_id, t.starts_at, t.ends_at)
      .where(sql`${t.closed} and ${t.reopened_at} is null`),
  ],
).enableRLS();
