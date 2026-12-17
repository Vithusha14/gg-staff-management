import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Marketing Analytics | Global Guidance" };

export default async function Page() {
  await requirePosition(["marketing_social_lead"]);
  const supabase = await createClient();
  const [content, campaigns] = await Promise.all([
    supabase.from("marketing_content").select("status, platform"),
    supabase.from("marketing_campaigns").select("spend, leads_count"),
  ]);

  const byPlatform = new Map<string, number>();
  for (const row of content.data ?? []) {
    const p = String((row as { platform?: string }).platform ?? "other");
    byPlatform.set(p, (byPlatform.get(p) ?? 0) + 1);
  }
  const spend = (campaigns.data ?? []).reduce((s, r) => s + Number((r as { spend?: number }).spend ?? 0), 0);
  const leads = (campaigns.data ?? []).reduce((s, r) => s + Number((r as { leads_count?: number }).leads_count ?? 0), 0);
  const cpl = leads > 0 ? spend / leads : null;

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Marketing" title="Marketing Analytics" description="Spend vs leads and content by platform." />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">Total spend</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">LKR {spend.toLocaleString("en-LK")}</p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">Campaign leads</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{leads}</p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">Cost per lead</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {cpl == null ? "—" : `LKR ${cpl.toLocaleString("en-LK", { maximumFractionDigits: 0 })}`}
          </p>
        </div>
      </div>
      <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
        {[...byPlatform.entries()].map(([platform, count]) => (
          <li key={platform} className="flex justify-between px-4 py-3 text-sm capitalize">
            <span>{platform}</span>
            <span className="font-bold tabular-nums">{count}</span>
          </li>
        ))}
        {byPlatform.size === 0 ? (
          <li className="px-4 py-8 text-center text-[var(--text-muted)]">No content analytics yet.</li>
        ) : null}
      </ul>
    </div>
  );
}
