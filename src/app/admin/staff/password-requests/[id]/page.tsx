import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPasswordRequestCard } from "@/components/staff/admin-password-request-card";
import { requireRole } from "@/lib/auth/server";
import { passwordRequestListPath } from "@/lib/notifications/links";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Password Request | Global Guidance",
};

export default async function AdminPasswordRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("password_change_requests")
    .select("id, employee_id, reason, status, requested_at, handled_at, completed_at, handled_by")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) notFound();

  const profileIds = [data.employee_id, data.handled_by].filter((value): value is string => Boolean(value));
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, username")
    .in("id", profileIds);

  const employee = (profiles ?? []).find((profile) => profile.id === data.employee_id);
  const handler = data.handled_by
    ? (profiles ?? []).find((profile) => profile.id === data.handled_by)
    : null;
  const employeeName =
    [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") || employee?.username || "Employee";
  const handledByName = handler
    ? [handler.first_name, handler.last_name].filter(Boolean).join(" ") || handler.username || "Admin"
    : null;

  return (
    <div className="space-y-5">
      <div>
        <Link href={passwordRequestListPath()} className="text-sm font-semibold text-sky-700 hover:underline">
          Back to password requests
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-[var(--text-primary)]">Set employee password</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Create a new password for this employee, then share it privately. The employee keeps using that password until Admin sets another one.
        </p>
      </div>
      <AdminPasswordRequestCard
        request={{
          id: data.id,
          employee_id: data.employee_id,
          reason: data.reason,
          status: data.status,
          requested_at: data.requested_at,
          handled_at: data.handled_at,
          completed_at: data.completed_at,
          handled_by: data.handled_by,
        }}
        employeeName={employeeName}
        username={employee?.username ?? null}
        handledByName={handledByName}
      />
      <Link
        href={`/admin/staff/${data.employee_id}`}
        className="inline-flex text-sm font-semibold text-sky-700 hover:underline"
      >
        Open employee profile
      </Link>
    </div>
  );
}
