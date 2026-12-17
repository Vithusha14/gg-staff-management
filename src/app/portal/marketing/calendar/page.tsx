import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Content Calendar | Global Guidance" };

export default async function Page() {
  await requirePosition(["marketing_social_lead", "jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("marketing_content")
    .select("id, title, platform, status, updated_at")
    .in("status", ["scheduled", "in_production", "review", "published"])
    .order("updated_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Marketing" title="Content Calendar" description="Scheduled and in-flight content items." />
      {error ? (
        <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
      ) : (
        <ul className="space-y-2">
          {(data ?? []).map((row) => (
            <li key={String(row.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
              <span className="font-medium">{String(row.title)}</span>
              <span className="text-xs capitalize text-[var(--text-muted)]">
                {String(row.platform)} · {String(row.status).replace(/_/g, " ")}
              </span>
            </li>
          ))}
          {(data ?? []).length === 0 ? (
            <li className="text-sm text-[var(--text-muted)]">No calendar items yet.</li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
