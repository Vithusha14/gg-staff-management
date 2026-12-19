import Link from "next/link";
import { AdminPasswordRequestActions } from "@/components/staff/admin-password-request-actions";

export type AdminPasswordRequestCardData = {
  id: string;
  employee_id: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  requested_at: string;
  handled_at: string | null;
  completed_at: string | null;
  handled_by: string | null;
};

export function AdminPasswordRequestCard({
  request,
  employeeName,
  username,
  handledByName,
  detailHref,
}: {
  request: AdminPasswordRequestCardData;
  employeeName: string;
  username: string | null;
  handledByName: string | null;
  detailHref?: string;
}) {
  return (
    <article className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-[var(--text-primary)]">
            {detailHref ? (
              <Link href={detailHref} className="hover:underline">
                {employeeName}
              </Link>
            ) : (
              employeeName
            )}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {username ? `Username ${username} · ` : ""}
            Employee ID {request.employee_id}
          </p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Requested {new Date(request.requested_at).toLocaleString()}
          </p>
        </div>
        <span className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
          {request.status === "approved" ? "Approved" : request.status === "rejected" ? "Rejected" : "Pending"}
        </span>
      </div>
      <p className="mt-3 text-sm text-[var(--text-primary)]">{request.reason || "No reason provided."}</p>
      {request.handled_by ? (
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Handled by {handledByName ?? "Admin"}
          {request.completed_at
            ? ` · completed ${new Date(request.completed_at).toLocaleString()}`
            : request.handled_at
              ? ` · ${new Date(request.handled_at).toLocaleString()}`
              : ""}
        </p>
      ) : null}
      {request.status === "pending" ? (
        <AdminPasswordRequestActions requestId={request.id} employeeId={request.employee_id} />
      ) : null}
    </article>
  );
}
