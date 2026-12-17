import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Admissions Pipeline | Global Guidance" };

export default async function AdmissionsPipelinePage() {
  const profile = await requirePosition(["head_admissions_hr"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const { data, error } = await supabase.from("leads").select("pipeline_stage");

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const key = String((row as { pipeline_stage?: string | null }).pipeline_stage ?? "unspecified");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions"
        title="Student Pipeline"
        description="Lead pipeline stages across the company. Counsellor assignment continues in Lead Centre."
        action={
          <Link
            href={paths.leads}
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
          >
            Lead Centre
          </Link>
        }
      />
      {error ? (
        <p className="text-sm text-rose-700">Pipeline could not be loaded.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          {rows.map(([stage, count]) => (
            <li key={stage} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="capitalize">{stage.replace(/_/g, " ")}</span>
              <span className="font-bold tabular-nums">{count}</span>
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="px-4 py-8 text-center text-[var(--text-muted)]">No pipeline data.</li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
