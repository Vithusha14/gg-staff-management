import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Lead Sources | Global Guidance" };

const SOCIAL_HINTS = ["instagram", "facebook", "linkedin", "whatsapp", "tiktok", "office", "call", "dm"];

export default async function Page() {
  await requirePosition(["marketing_social_lead"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("leads").select("source");

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const raw = String((row as { source?: string | null }).source ?? "unknown").trim() || "unknown";
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Marketing"
        title="Lead Source Tracking"
        description="Counts from existing lead.source values (Instagram DM, Facebook DM, LinkedIn, WhatsApp, Office Call, etc.)."
      />
      {error ? (
        <p className="text-sm text-rose-700">{dbErrorMessage(error.message)}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          {ranked.map(([source, count]) => (
            <li key={source} className="flex justify-between gap-3 px-4 py-3 text-sm">
              <span>
                {source}
                {SOCIAL_HINTS.some((h) => source.toLowerCase().includes(h)) ? (
                  <span className="ml-2 text-[10px] font-bold uppercase text-sky-700">social/ops</span>
                ) : null}
              </span>
              <span className="font-bold tabular-nums">{count}</span>
            </li>
          ))}
          {ranked.length === 0 ? (
            <li className="px-4 py-8 text-center text-[var(--text-muted)]">No lead sources yet.</li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
