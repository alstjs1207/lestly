import { sql } from "drizzle-orm";

import db from "~/core/db/drizzle-client.server";

/**
 * Admin accounts that can receive an instructor's booking/cancel pushes —
 * the same rows as `getInstructorPushAccounts`, plus the login email from
 * the existing profiles → auth.users link, for display only.
 */
export async function getInstructorAccountsWithEmail(organizationId: string) {
  return Array.from(
    await db.execute<{
      profile_id: string;
      name: string;
      email: string | null;
    }>(sql`
    SELECT p.profile_id, p.name, u.email FROM public.organization_members m
    JOIN public.profiles p USING (profile_id)
    LEFT JOIN auth.users u ON u.id = p.auth_user_id
    WHERE m.organization_id = ${organizationId}::uuid AND m.role = 'ADMIN'
      AND m.state = 'NORMAL' AND p.auth_user_id IS NOT NULL ORDER BY p.name
  `),
  );
}
