import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Shortlist | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["student_counsellor", "jr_counsellor_tiktok"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("programme_shortlist")
    .select("id, university, program, country, is_favourite, is_expressed, created_at")
    .order("created_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Counsellor"
        title="Course & University Shortlisting"
        description="Recent shortlist / interest rows. Use Course Finder to add more."
        action={
          <Link href={paths.courseFinder} className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white">
            Course Finder
          </Link>
        }
      />
      {error ? (
        <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-3 py-3">University</th>
                <th className="px-3 py-3">Programme</th>
                <th className="px-3 py-3">Flags</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((row) => (
                <tr key={String(row.id)} className="border-b border-[var(--border)]">
                    <td className="px-3 py-3">{String(row.university ?? "—")}</td>
                  <td className="px-3 py-3">{String(row.program ?? "—")}</td>
                  <td className="px-3 py-3 text-xs">
                    {row.is_favourite ? "Favourite " : ""}
                    {row.is_expressed ? "Expressed" : ""}
                    {!row.is_favourite && !row.is_expressed ? "—" : ""}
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
