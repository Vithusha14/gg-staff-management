import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Pending / Blocked Applications | Global Guidance" };

export default async function AdmissionsBlockedPage() {
  await requirePosition(["head_admissions_hr"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admissions")
    .select("id, application_number, student_name, program, status, updated_at")
    .in("status", ["documents_pending", "under_review"])
    .order("updated_at", { ascending: true })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="Pending / Blocked Files"
        description="Applications waiting on documents or review."
      />
      {error ? (
        <p className="text-sm text-amber-800">{error.message}</p>
      ) : (data ?? []).length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No pending or blocked applications.</p>
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((row) => (
            <article
              key={String(row.id)}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{String(row.student_name ?? "Student")}</h3>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {String(row.application_number ?? "—")} · {String(row.program ?? "Program TBD")}
                  </p>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold capitalize text-amber-800 dark:text-amber-200">
                  {String(row.status ?? "").replace(/_/g, " ")}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
