import { ApplicationUpdateForm } from "@/components/portal/admissions-forms";
import { StatusPill } from "@/components/portal/status-pill";
import type { ApplicationStatus } from "@/lib/admissions/application-status";
import { createClient } from "@/lib/supabase/server";

/**
 * Live student applications (Phase 5 `student_applications`) for position portals.
 * `editable` shows the status/notes update form (Admissions Executive / Head of Admissions only).
 */
export async function AdmissionsStatusTable({
  statuses,
  dayStart,
  dayEnd,
  emptyLabel = "No matching applications.",
  editable = false,
}: {
  statuses?: readonly ApplicationStatus[];
  dayStart?: string;
  dayEnd?: string;
  emptyLabel?: string;
  editable?: boolean;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("student_applications")
    .select(
      "id, application_number, student_name, university_name, course_name, intake, application_status, offer_type, notes, submission_date, updated_at, created_at",
    )
    .order("updated_at", { ascending: false })
    .limit(100);
  if (statuses?.length) query = query.in("application_status", [...statuses]);
  if (dayStart) query = query.gte("created_at", dayStart);
  if (dayEnd) query = query.lte("created_at", dayEnd);

  const { data, error } = await query;
  if (error) {
    return (
      <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
        Applications could not be loaded ({error.message}). Apply the latest Supabase migrations.
      </p>
    );
  }

  const rows = data ?? [];
  if (rows.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
        {emptyLabel}
      </p>
    );
  }

  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {rows.map((row) => (
        <li key={String(row.id)} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold">{String(row.student_name)}</p>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">{String(row.application_number)}</p>
            </div>
            <StatusPill value={String(row.application_status)} />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {[row.university_name, row.course_name, row.intake].filter(Boolean).map(String).join(" · ") ||
              "University / course not set"}
          </p>
          {row.offer_type ? <p className="text-xs">Offer: {String(row.offer_type)}</p> : null}
          {row.notes && !editable ? (
            <p className="whitespace-pre-wrap text-xs text-[var(--text-muted)]">{String(row.notes)}</p>
          ) : null}
          <p className="text-xs text-[var(--text-muted)]">
            Updated{" "}
            {row.updated_at
              ? new Date(String(row.updated_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })
              : "—"}
            {row.submission_date ? ` · Submitted ${String(row.submission_date)}` : ""}
          </p>
          {editable ? (
            <details>
              <summary className="cursor-pointer text-xs font-bold text-sky-700 dark:text-sky-300">
                Update status / notes
              </summary>
              <div className="mt-3">
                <ApplicationUpdateForm
                  id={String(row.id)}
                  status={String(row.application_status)}
                  offerType={row.offer_type == null ? null : String(row.offer_type)}
                  notes={row.notes == null ? null : String(row.notes)}
                />
              </div>
            </details>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
