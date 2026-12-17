import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { colomboDate } from "@/lib/attendance/today";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Front Desk Daily Report | Global Guidance" };

export default async function Page() {
  await requirePosition(["front_desk"]);
  const supabase = await createClient();
  const today = colomboDate();
  const dayStart = `${today}T00:00:00+05:30`;
  const { data } = await supabase
    .from("office_visitors")
    .select("category")
    .gte("time_in", dayStart);

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const c = String((row as { category?: string }).category ?? "other");
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Front Desk" title="Daily Visitor Report" description={`Category breakdown for ${today}.`} />
      <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
        {[...counts.entries()].map(([category, count]) => (
          <li key={category} className="flex justify-between px-4 py-3 text-sm capitalize">
            <span>{category}</span>
            <span className="font-bold tabular-nums">{count}</span>
          </li>
        ))}
        {counts.size === 0 ? (
          <li className="px-4 py-8 text-center text-[var(--text-muted)]">No visitors today.</li>
        ) : null}
      </ul>
    </div>
  );
}
