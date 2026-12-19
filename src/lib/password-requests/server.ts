import "server-only";

import { createClient } from "@/lib/supabase/server";

export type PasswordRequestStatus = "pending" | "approved" | "rejected";

export async function loadLatestPasswordRequestIds(employeeIds: string[]) {
  const ids = [...new Set(employeeIds.filter(Boolean))];
  const requestIds = new Map<string, string>();
  if (ids.length === 0) return requestIds;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("password_change_requests")
    .select("id, employee_id, requested_at")
    .in("employee_id", ids)
    .order("requested_at", { ascending: false });

  if (error || !data) return requestIds;

  for (const row of data) {
    if (typeof row.employee_id === "string" && typeof row.id === "string" && !requestIds.has(row.employee_id)) {
      requestIds.set(row.employee_id, row.id);
    }
  }
  return requestIds;
}

export async function loadLatestPasswordRequest(employeeId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("password_change_requests")
    .select("status, requested_at")
    .eq("employee_id", employeeId)
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return { status: null, requestedAt: null };
  const status = data.status === "pending" || data.status === "approved" || data.status === "rejected"
    ? data.status
    : null;
  return {
    status,
    requestedAt: typeof data.requested_at === "string" ? data.requested_at : null,
  };
}
