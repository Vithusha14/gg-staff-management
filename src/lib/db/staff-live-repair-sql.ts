import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Paste into Supabase SQL Editor → Run. Fixes grants, lead RPCs, task delete, docs RLS. */
export function getStaffLiveRepairSql(): string {
  try {
    return readFileSync(
      join(process.cwd(), "supabase/migrations/20261211120000_staff_live_db_repair.sql"),
      "utf8",
    );
  } catch {
    return "-- Missing migration file supabase/migrations/20261211120000_staff_live_db_repair.sql";
  }
}
