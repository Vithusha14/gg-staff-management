import { connection } from "next/server";
import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { CheckInControl, CheckOutControl } from "@/components/attendance/attendance-controls";
import { ColomboClock } from "@/components/attendance/colombo-clock";
import { DailyPlanSummary } from "@/components/attendance/daily-plan-summary";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/auth/types";

type AttendanceRecord = {
  id: string;
  employee_id: string;
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
};

type ProfileName = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

function colomboDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export async function AttendanceCenter({
  role,
  userId,
  variant = "full",
}: {
  role: AppRole;
  userId: string;
  variant?: "full" | "history";
}) {
  await connection();
  const supabase = await createClient();
  let query = supabase
    .from("attendance")
    .select("id, employee_id, work_date, check_in_at, check_out_at")
    .order("work_date", { ascending: false })
    .order("check_in_at", { ascending: false })
    .limit(100);
  // Staff view is always personal, even for managers who also hold the HR role.
  if (role === "staff") query = query.eq("employee_id", userId);
  const { data, error } = await query;

  const rows = (data ?? []) as AttendanceRecord[];
  let names = new Map<string, string>();
  let loadError = Boolean(error);

  if (!error && rows.length > 0) {
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", [...new Set(rows.map((row) => row.employee_id))]);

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

  const todaysRecord = rows.find(
    (row) => row.employee_id === userId && row.work_date === colomboDate(),
  );

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Time and attendance"
        title={role === "staff" ? "My Attendance" : role === "hr_manager" ? "Attendance" : "Attendance"}
        description={
          role === "staff" || role === "hr_manager"
            ? "Record today's check-in and check-out, then review team attendance visible to your account."
            : "Review attendance records visible to your account."
        }
      />
      {(role === "staff" || role === "hr_manager") && variant === "full" ? (
        <>
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-6">
          <h3 className="font-bold text-[var(--text-primary)]">My check-in today</h3>
          <div className="mt-2"><ColomboClock /></div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {todaysRecord
              ? `Checked in at ${formatTime(todaysRecord.check_in_at)}`
              : "No attendance record has been recorded for today."}
          </p>
          <div className="mt-4">
            {!todaysRecord ? (
              <CheckInControl />
            ) : todaysRecord.check_out_at ? (
              <p className="text-sm font-semibold text-emerald-700">
                Checked out at {formatTime(todaysRecord.check_out_at)}
              </p>
            ) : (
              <CheckOutControl id={todaysRecord.id} />
            )}
          </div>
          <p className="mt-4 border-t border-[var(--border)] pt-3 text-xs leading-5 text-[var(--text-muted)]">
            Times use Asia/Colombo. This check-in does not collect location data or infer late status.
          </p>
        </section>
        {role === "staff" ? <DailyPlanSummary userId={userId} /> : null}
        </>
      ) : null}
      {loadError ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Attendance records could not be loaded.
        </p>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No attendance records"
          description="Attendance records will appear here after team members check in."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-[var(--bg-elevated)] text-xs uppercase tracking-wide text-[var(--text-muted)]">
              <tr>
                {role !== "staff" ? <th className="px-5 py-3">Employee</th> : null}
                <th className="px-5 py-3">Work date</th>
                <th className="px-5 py-3">Check in</th>
                <th className="px-5 py-3">Check out</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row) => (
                <tr key={row.id}>
                  {role !== "staff" ? (
                    <td className="px-5 py-4 font-medium text-[var(--text-primary)]">
                      {names.get(row.employee_id) ?? "Team member"}
                    </td>
                  ) : null}
                  <td className="px-5 py-4 text-[var(--text-primary)]">{row.work_date}</td>
                  <td className="px-5 py-4 text-[var(--text-secondary)]">
                    {formatTime(row.check_in_at)}
                  </td>
                  <td className="px-5 py-4 text-[var(--text-secondary)]">
                    {row.check_out_at ? formatTime(row.check_out_at) : "-"}
                  </td>
                  <td className="px-5 py-4">
                    <span className="rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]">
                      {row.check_out_at ? "Complete" : "Checked in"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
