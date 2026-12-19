import type { Metadata } from "next";
import { AdminPasswordRequestCard } from "@/components/staff/admin-password-request-card";
import { requireRole } from "@/lib/auth/server";
import { passwordRequestDetailPath } from "@/lib/notifications/links";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Password Requests | Global Guidance",
};

type RequestRow = {
  id: string;
  employee_id: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requested_at: string;
  handled_at: string | null;
  completed_at: string | null;
  handled_by: string | null;
};

export default async function AdminPasswordRequestsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("password_change_requests")
    .select("id, employee_id, reason, status, requested_at, handled_at, completed_at, handled_by")
    .order("requested_at", { ascending: false })
    .limit(100);

  const rows = ((data ?? []) as RequestRow[]).slice().sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (a.status !== "pending" && b.status === "pending") return 1;
    return 0;
  });
  const profileIds = [...new Set(rows.flatMap((row) => [row.employee_id, row.handled_by].filter((id): id is string => Boolean(id))))];
  const { data: profiles } = profileIds.length
    ? await supabase.from("profiles").select("id, first_name, last_name, username, role").in("id", profileIds)
    : { data: [] };

  const names = new Map(
    (profiles ?? []).map((profile) => [
      profile.id,
      [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.username || "Employee",
    ]),
  );
  const usernames = new Map(
    (profiles ?? []).map((profile) => [profile.id, profile.username as string | null]),
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Password management</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Open a request to create the employee&apos;s new password, then share it privately. Passwords are never stored in this history.
        </p>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Password requests could not be loaded. Apply migration 20261219123000_admin_password_management.sql in Supabase, then refresh.
        </p>
      ) : null}

      {!error && rows.length === 0 ? (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-6 text-sm text-[var(--text-secondary)]">
          No password change requests yet.
        </p>
      ) : null}

      <div className="space-y-4">
        {rows.map((row) => (
          <AdminPasswordRequestCard
            key={row.id}
            request={row}
            employeeName={names.get(row.employee_id) ?? "Employee"}
            username={usernames.get(row.employee_id) ?? null}
            handledByName={row.handled_by ? names.get(row.handled_by) ?? "Admin" : null}
            detailHref={passwordRequestDetailPath(row.id)}
          />
        ))}
      </div>
    </div>
  );
}
