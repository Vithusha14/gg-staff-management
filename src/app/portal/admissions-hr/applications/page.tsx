import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Applications Overview | Global Guidance" };

export default async function AdmissionsApplicationsPage() {
  await requirePosition(["head_admissions_hr"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admissions")
    .select(
      "id, application_number, student_name, program, status, managed_by, created_at, updated_at",
    )
    .order("updated_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="Student Applications Overview"
        description="Live admissions records. Admin Admissions module remains the full management surface."
        action={
          <Link
            href="/admin/admissions"
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-sky-400"
          >
            Admin admissions
          </Link>
        }
      />
      {error ? (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Could not load admissions ({error.message}). Confirm RLS allows HR Manager select on
          admissions, or use Admin Admissions.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <table className="w-full min-w-[44rem] text-left text-sm">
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
                    No applications found.
                  </td>
                </tr>
              ) : (
                (data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-[var(--border)]">
                    <td className="px-3 py-3 font-mono text-xs">
                      {String(row.application_number ?? "—")}
                    </td>
                    <td className="px-3 py-3 font-medium">{String(row.student_name ?? "—")}</td>
                    <td className="px-3 py-3">{String(row.program ?? "—")}</td>
                    <td className="px-3 py-3 capitalize">
                      {String(row.status ?? "").replace(/_/g, " ")}
                    </td>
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
      )}
    </div>
  );
}
