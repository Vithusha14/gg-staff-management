import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { colomboDate } from "@/lib/attendance/today";
import { humanizeStatus } from "@/lib/admissions/application-status";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Admissions Daily Report | Global Guidance" };

export default async function Page() {
  await requirePosition(["admissions_executive"]);
  const supabase = await createClient();
  const today = colomboDate();
  const monthStart = `${today.slice(0, 8)}01T00:00:00+05:30`;
  const dayStart = `${today}T00:00:00+05:30`;

  const [all, month, todayRows] = await Promise.all([
    supabase.from("student_applications").select("application_status"),
    supabase.from("student_applications").select("id", { count: "exact", head: true }).gte("created_at", monthStart),
    supabase.from("student_applications").select("id", { count: "exact", head: true }).gte("created_at", dayStart),
  ]);

  const counts = new Map<string, number>();
  for (const row of all.data ?? []) {
    const s = String((row as { application_status?: string }).application_status ?? "unknown");
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Admissions Executive"
        title="Daily / Monthly Application Report"
        description="Status rollup from live student applications. Submit your End of Day report from My Work."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Created today" value={todayRows.count ?? 0} />
        <Tile label="Created this month" value={month.count ?? 0} />
        <Tile label="Total applications" value={(all.data ?? []).length} />
      </div>
      <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
        {[...counts.entries()].map(([status, count]) => (
          <li key={status} className="flex justify-between px-4 py-3 text-sm">
            <span className="capitalize">{humanizeStatus(status)}</span>
            <span className="font-bold tabular-nums">{count}</span>
          </li>
        ))}
        {counts.size === 0 ? <li className="px-4 py-8 text-center text-[var(--text-muted)]">No data.</li> : null}
      </ul>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
