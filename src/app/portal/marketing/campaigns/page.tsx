import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { MarketingCampaignForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Campaigns | Global Guidance" };

export default async function Page() {
  await requirePosition(["marketing_social_lead"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("marketing_campaigns")
    .select("id, name, action_summary, spend, currency, result_summary, leads_count, status")
    .order("created_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Marketing" title="Campaign Management" description="Campaign, action, spend and result." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <MarketingCampaignForm />
        <div className="space-y-3">
          {error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No campaigns yet.</p>
          ) : (
            (data ?? []).map((row) => (
              <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-bold">{String(row.name)}</h3>
                  <span className="text-xs font-semibold capitalize">{String(row.status)}</span>
                </div>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">{String(row.action_summary ?? "")}</p>
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Spend {String(row.currency)} {Number(row.spend).toLocaleString("en-LK")} · Leads{" "}
                  {Number(row.leads_count)}
                </p>
                {row.result_summary ? (
                  <p className="mt-1 text-sm">Result: {String(row.result_summary)}</p>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
