import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { commonModulePaths, requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Field Visits | Global Guidance" };

export default async function Page() {
  const profile = await requirePosition(["bd_executive"]);
  const paths = commonModulePaths(profile);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bd_daily_logs")
    .select("id, log_date, field_visits, activity_summary")
    .eq("author_id", profile.id)
    .gt("field_visits", 0)
    .order("log_date", { ascending: false })
    .limit(40);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="BD Executive"
        title="Field Visit Management"
        description="Field visits recorded in daily BD logs. Use attendance / presence for location check-in."
        action={
          <Link href={paths.attendance} className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white">
            Attendance / location
          </Link>
        }
      />
      {error ? (
        <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
      ) : (data ?? []).length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">
          No field visits logged yet. Add visits via Daily BD Log.
        </p>
      ) : (
        <ul className="space-y-2">
          {(data ?? []).map((row) => (
            <li key={String(row.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
              <p className="font-semibold">
                {String(row.log_date)} · {Number(row.field_visits)} visit(s)
              </p>
              <p className="mt-1 text-[var(--text-secondary)]">{String(row.activity_summary)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
