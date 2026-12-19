import { ImpersonationStartForm } from "@/components/activity/impersonation-start-form";
import { POSITION_CODES, getPositionLabel } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/server";

const ELIGIBLE_POSITIONS = POSITION_CODES.filter((code) => code !== "founder_ceo");

export async function ScreenshotImpersonationPanel() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, job_title, position_code, role")
    .eq("employment_status", "active")
    .in("role", ["staff", "hr_manager"])
    .in("position_code", [...ELIGIBLE_POSITIONS])
    .order("first_name");

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
      <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Login as Employee</h2>
        <p className="mt-1 text-xs text-slate-500">Open an active employee portal using a short-lived, audited delegated session.</p>
      </div>
      {error ? (
        <p role="alert" className="p-5 text-sm text-rose-700">Employee accounts could not be loaded.</p>
      ) : data?.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.map((employee) => {
            const name = [employee.first_name, employee.last_name].filter(Boolean).join(" ") || "Unnamed employee";
            const role = employee.role === "hr_manager" ? "HR Manager" : "Staff";
            return (
              <li key={employee.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{name}</p>
                  <p className="truncate text-xs text-slate-500">{getPositionLabel(employee.position_code) || employee.job_title || role}</p>
                </div>
                <ImpersonationStartForm subjectId={employee.id} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-5 text-sm text-slate-500">No active employee accounts are eligible.</p>
      )}
    </section>
  );
}
