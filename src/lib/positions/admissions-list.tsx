import { createClient } from "@/lib/supabase/server";

export async function AdmissionsStatusTable({
  statuses,
  dayStart,
  dayEnd,
  emptyLabel = "No matching applications.",
}: {
  statuses?: string[];
  dayStart?: string;
  dayEnd?: string;
  emptyLabel?: string;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("admissions")
    .select("id, application_number, student_name, program, status, created_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (statuses?.length) query = query.in("status", statuses);
  if (dayStart) query = query.gte("created_at", dayStart);
  if (dayEnd) query = query.lte("created_at", dayEnd);

  const { data, error } = await query;
  if (error) {
    return (
      <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
        {error.message}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            <th className="px-3 py-3">App #</th>
            <th className="px-3 py-3">Student</th>
            <th className="px-3 py-3">Program</th>
            <th className="px-3 py-3">Status</th>
            <th className="px-3 py-3">Updated</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).length === 0 ? (
            <tr>
              <td colSpan={5} className="px-3 py-8 text-center text-[var(--text-muted)]">
                {emptyLabel}
              </td>
            </tr>
          ) : (
            (data ?? []).map((row) => (
              <tr key={String(row.id)} className="border-b border-[var(--border)]">
                <td className="px-3 py-3 font-mono text-xs">{String(row.application_number ?? "—")}</td>
                <td className="px-3 py-3 font-medium">{String(row.student_name ?? "—")}</td>
                <td className="px-3 py-3">{String(row.program ?? "—")}</td>
                <td className="px-3 py-3 capitalize">{String(row.status ?? "").replace(/_/g, " ")}</td>
                <td className="px-3 py-3 text-xs text-[var(--text-muted)]">
                  {row.updated_at
                    ? new Date(String(row.updated_at)).toLocaleDateString("en-LK", {
                        timeZone: "Asia/Colombo",
                      })
                    : "—"}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
