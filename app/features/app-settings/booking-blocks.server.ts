import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "database.types";

import type { BookingBlock } from "./booking-blocks";

export async function getAdminBookingBlocks(
  client: SupabaseClient<Database>,
  organizationId: string,
  from: string,
  to: string,
): Promise<BookingBlock[]> {
  // Calendar grids can include the previous/next year at supported date edges.
  const first = from < "2000-01-01" ? "2000-01-01" : from;
  const last = to > "2100-12-31" ? "2100-12-31" : to;
  if (first > last) return [];
  const { data, error } = await client.rpc("get_admin_booking_blocks", {
    p_org: organizationId,
    p_from: first,
    p_to: last,
  });
  if (error) throw error;
  return data as unknown as BookingBlock[];
}
