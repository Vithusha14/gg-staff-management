import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admissions Daily Report | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  const supabase = await createClient();
  const { data } = await supabase.from("admissions").select("status");
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const s = String((row as { status?: string }).status ?? "unknown");
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Admissions Executive" title="Daily / Monthly Application Report" description="Status rollup from admissions records." />
      <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
        {[...counts.entries()].map(([status, count]) => (
          <li key={status} className="flex justify-between px-4 py-3 text-sm">
            <span className="capitalize">{status.replace(/_/g, " ")}</span>
            <span className="font-bold tabular-nums">{count}</span>
          </li>
        ))}
        {counts.size === 0 ? (
          <li className="px-4 py-8 text-center text-[var(--text-muted)]">No data.</li>
        ) : null}
      </ul>
    </div>
  );
}
