import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Coordination Reports | Global Guidance" };

export default async function Page() {
  await requirePosition(["comms_coordinator"]);
  const supabase = await createClient();
  const { data } = await supabase.from("company_document_registry").select("confidentiality");
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const c = String((row as { confidentiality?: string }).confidentiality ?? "restricted");
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Coordinator" title="Coordination Reports" description="Document registry by confidentiality level." />
      <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
        {[...counts.entries()].map(([level, count]) => (
          <li key={level} className="flex justify-between px-4 py-3 text-sm capitalize">
            <span>{level.replace(/_/g, " ")}</span>
            <span className="font-bold tabular-nums">{count}</span>
          </li>
        ))}
        {counts.size === 0 ? (
          <li className="px-4 py-8 text-center text-[var(--text-muted)]">No registry entries yet.</li>
        ) : null}
      </ul>
    </div>
  );
}
