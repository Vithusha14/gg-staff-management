import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Content Performance | Global Guidance" };

export default async function Page() {
  await requirePosition(["jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("marketing_content")
    .select("status")
    .eq("platform", "tiktok");

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const s = String((row as { status?: string }).status ?? "unknown");
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Jr Counsellor" title="Content Performance Tracking" description="TikTok content status rollup." />
      {error ? (
        <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          {[...counts.entries()].map(([status, count]) => (
            <li key={status} className="flex justify-between px-4 py-3 text-sm capitalize">
              <span>{status.replace(/_/g, " ")}</span>
              <span className="font-bold tabular-nums">{count}</span>
            </li>
          ))}
          {counts.size === 0 ? (
            <li className="px-4 py-8 text-center text-[var(--text-muted)]">No TikTok content tracked yet.</li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
