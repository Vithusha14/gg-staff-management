import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { LeaveRequestForm, LeaveReviewForm } from "@/components/leave/leave-forms";
import type { AppRole } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

type LeaveRequest = {
  id: string;
  employee_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: string;
  hr_recommendation: string | null;
  hr_review_note: string | null;
  admin_decision_note: string | null;
  created_at: string;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

const statusClass: Record<string, string> = {
  pending_hr: "bg-amber-50 text-amber-800",
  pending_admin: "bg-sky-50 text-sky-800",
  approved: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-800",
  cancelled: "bg-slate-100 text-slate-700",
};

export async function LeaveCenter({
  role,
  userId,
}: {
  role: AppRole;
  userId: string;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("leave_requests")
    .select(
      "id, employee_id, leave_type, start_date, end_date, reason, status, hr_recommendation, hr_review_note, admin_decision_note, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  // "My Leave" is always personal, even for managers who also hold the HR role.
  if (role === "staff") query = query.eq("employee_id", userId);
  const { data, error } = await query;
  const requests = (data ?? []) as LeaveRequest[];
  let names = new Map<string, string>();
  let loadError = Boolean(error);

  if (!error && role !== "staff" && requests.length > 0) {
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", [...new Set(requests.map((request) => request.employee_id))]);
    if (profilesError) {
      loadError = true;
    } else {
      names = new Map(
        ((profiles ?? []) as ProfileName[]).map((profile) => [
          profile.id,
          [profile.first_name, profile.last_name]
            .filter((name): name is string => Boolean(name?.trim()))
            .join(" ") || "Team member",
        ]),
      );
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Leave workflow"
        title={role === "staff" ? "My Leave" : "Leave Management"}
        description={
          role === "staff"
            ? "Submit requests and track their HR and Admin review status."
            : "Open leave requests can be accepted or rejected by Admin. HR can still send a recommendation first."
        }
      />
      {role === "staff" ? <LeaveRequestForm /> : null}
      {loadError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Leave requests could not be loaded.
        </p>
      ) : requests.length === 0 ? (
        <EmptyState
          title="No leave requests"
          description="Leave requests will appear here when they are submitted."
        />
      ) : (
        <div className="space-y-4">
          {requests.map((request) => (
            <article key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold capitalize text-slate-900">
                      {request.leave_type} leave
                    </h3>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass[request.status] ?? "bg-slate-100 text-slate-700"}`}>
                      {request.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {request.start_date} - {request.end_date}
                    {role !== "staff" ? ` · ${names.get(request.employee_id) ?? "Team member"}` : ""}
                  </p>
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                {request.reason}
              </p>
              {request.hr_recommendation ? (
                <p className="mt-3 text-sm text-slate-600">
                  HR recommendation: <span className="font-semibold capitalize">{request.hr_recommendation}</span>
                  {request.hr_review_note ? ` · ${request.hr_review_note}` : ""}
                </p>
              ) : null}
              {request.admin_decision_note ? (
                <p className="mt-2 text-sm text-slate-600">
                  Admin note: {request.admin_decision_note}
                </p>
              ) : null}
              {role === "staff" && request.employee_id === userId && request.status === "pending_hr" ? (
                <LeaveReviewForm id={request.id} mode="cancel" />
              ) : null}
              {role === "hr_manager" && request.status === "pending_hr" ? (
                <LeaveReviewForm id={request.id} mode="hr" />
              ) : null}
              {role === "admin" && (request.status === "pending_hr" || request.status === "pending_admin") ? (
                <LeaveReviewForm id={request.id} mode="admin" />
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
