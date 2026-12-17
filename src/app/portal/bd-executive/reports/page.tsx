import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Executive Reports | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["bd_executive"]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("bd_daily_logs")
    .select("leads_generated, field_visits, partners_contacted")
    .eq("author_id", profile.id);

  let leads = 0;
  let visits = 0;
  let contacted = 0;
  for (const row of data ?? []) {
    leads += Number((row as { leads_generated?: number }).leads_generated ?? 0);
    visits += Number((row as { field_visits?: number }).field_visits ?? 0);
    contacted += Number((row as { partners_contacted?: number }).partners_contacted ?? 0);
  }

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="BD Executive" title="Daily / Monthly BD Reports" description="Totals from your BD logs." />
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Leads generated", leads],
          ["Field visits", visits],
          ["Partners contacted", contacted],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
            <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">{label}</p>
            <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
