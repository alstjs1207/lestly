/**
 * App Settings Schema
 *
 * This file defines the database schema for application settings.
 * Settings are key-value pairs stored as JSONB for flexibility.
 * Settings are now scoped per organization for multi-tenancy.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";

import { timestamps } from "~/core/db/helpers";
import { organizations } from "~/features/organizations/schema";
import { programs } from "~/features/programs/schema";
import { profiles } from "~/features/users/schema";

/**
 * Settings Table
 *
 * Stores organization-specific settings as key-value pairs.
 * - max_concurrent_students: Maximum number of students allowed in the same time slot
 * - booking_policy: Minute durations, start range/interval and booking cutoff
 * - booking_window: Monthly opening day or rolling days ahead
 * - schedule_duration_hours: Legacy compatibility key
 * - time_slot_interval_minutes: Legacy compatibility key
 */
export const settings = pgTable(
  "settings",
  {
    // Organization reference for multi-tenancy
    organization_id: uuid("organization_id")
      .notNull()
      .references(() => organizations.organization_id, { onDelete: "cascade" }),
    setting_key: text("setting_key").notNull(),
    setting_value: jsonb("setting_value").notNull(),
    ...timestamps,
  },
  (table) => [
    // Composite primary key (organization_id, setting_key)
    primaryKey({ columns: [table.organization_id, table.setting_key] }),
    // RLS Policy: Users can read public settings in their organization
    pgPolicy("public-select-org-settings-policy", {
      for: "select",
      to: authenticatedRole,
      as: "permissive",
      using: sql`is_org_member(${table.organization_id}) AND ${table.setting_key} IN ('max_concurrent_students', 'schedule_duration_hours', 'time_slot_interval_minutes', 'disabled_booking_start_times', 'disabled_booking_weekdays', 'booking_policy', 'booking_window', 'cancellation_policy')`,
    }),
    // RLS Policy: ADMIN can read all settings in their organization
    pgPolicy("admin-select-org-settings-policy", {
      for: "select",
      to: authenticatedRole,
      as: "permissive",
      using: sql`is_org_admin(${table.organization_id})`,
    }),
    // RLS Policy: ADMIN can update settings in their organization
    pgPolicy("admin-update-org-settings-policy", {
      for: "update",
      to: authenticatedRole,
      as: "permissive",
      using: sql`is_org_admin(${table.organization_id})`,
      withCheck: sql`is_org_admin(${table.organization_id})`,
    }),
    // RLS Policy: ADMIN can insert settings in their organization
    pgPolicy("admin-insert-org-settings-policy", {
      for: "insert",
      to: authenticatedRole,
      as: "permissive",
      withCheck: sql`is_org_admin(${table.organization_id})`,
    }),
  ],
).enableRLS();

/**
 * Setting Keys
 */
export const SETTING_KEYS = {
  MAX_CONCURRENT_STUDENTS: "max_concurrent_students",
  SCHEDULE_DURATION_HOURS: "schedule_duration_hours",
  TIME_SLOT_INTERVAL_MINUTES: "time_slot_interval_minutes",
  NOTIFICATIONS_ENABLED: "notifications_enabled",
} as const;

/**
 * Default Settings Values
 */
export const DEFAULT_SETTINGS = {
  [SETTING_KEYS.MAX_CONCURRENT_STUDENTS]: { value: 5 },
  [SETTING_KEYS.SCHEDULE_DURATION_HOURS]: { value: 3 },
  [SETTING_KEYS.TIME_SLOT_INTERVAL_MINUTES]: { value: 30 },
  [SETTING_KEYS.NOTIFICATIONS_ENABLED]: { value: false },
} as const;

// RPC-only permissions and serialized writes live in 0051_booking_blocks.sql.
export const bookingBlocks = pgTable(
  "booking_blocks",
  {
    block_id: uuid("block_id").primaryKey().defaultRandom(),
    organization_id: uuid("organization_id")
      .notNull()
      .references(() => organizations.organization_id, { onDelete: "cascade" }),
    blocked_date: date("blocked_date").notNull(),
    program_id: bigint("program_id", { mode: "number" }),
    start_time: time("start_time"),
    internal_note: text("internal_note").notNull().default(""),
    created_at: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    created_by: uuid("created_by").references(() => profiles.profile_id, {
      onDelete: "set null",
    }),
    released_at: timestamp("released_at", { withTimezone: true }),
    released_by: uuid("released_by").references(() => profiles.profile_id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    foreignKey({
      name: "booking_blocks_program_tenant_fk",
      columns: [t.program_id, t.organization_id],
      foreignColumns: [programs.program_id, programs.organization_id],
    }).onDelete("cascade"),
    check(
      "booking_blocks_date_check",
      sql`${t.blocked_date} BETWEEN date '2000-01-01' AND date '2100-12-31'`,
    ),
    check(
      "booking_blocks_time_check",
      sql`${t.start_time} IS NULL OR (${t.program_id} IS NOT NULL AND ${t.start_time}<time '24:00' AND extract(second FROM ${t.start_time})=0)`,
    ),
    check("booking_blocks_note_check", sql`length(${t.internal_note})<=1000`),
    uniqueIndex("booking_blocks_active_unique")
      .on(
        t.organization_id,
        t.blocked_date,
        sql`coalesce(${t.program_id},0)`,
        sql`coalesce(${t.start_time},time '24:00')`,
      )
      .where(sql`${t.released_at} IS NULL`),
  ],
).enableRLS();
