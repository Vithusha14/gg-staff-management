import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { BdDailyLogForm } from "@/components/portal/bd-simple-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "BD Executive Daily Log | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["bd_executive"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_daily_logs")
    .select("id, log_date, activity_summary, partners_contacted, leads_generated, field_visits")
    .eq("author_id", profile.id)
    .order("log_date", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="BD Executive" title="Daily BD Activity Log" description="Your personal daily BD log." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <BdDailyLogForm />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <p className="text-xs text-[var(--text-muted)]">{String(row.log_date)}</p>
              <p className="mt-1 whitespace-pre-wrap">{String(row.activity_summary)}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
