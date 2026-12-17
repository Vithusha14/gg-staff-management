import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { MarketingContentForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "TikTok Content Tracker | Global Guidance" };

export default async function Page() {
  await requirePosition(["jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("marketing_content")
    .select("id, title, format, platform, status, link")
    .in("platform", ["tiktok", "instagram", "youtube"])
    .order("updated_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Jr Counsellor"
        title="Marketing Content Tracker"
        description="TikTok / short-form planning, production status and links."
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <MarketingContentForm />
        <div className="space-y-2">
          {error ? (
            <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No content yet.</p>
          ) : (
            (data ?? []).map((row) => (
              <article key={String(row.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3 text-sm">
                <p className="font-semibold">{String(row.title)}</p>
                <p className="mt-1 text-xs capitalize text-[var(--text-muted)]">
                  {String(row.platform)} · {String(row.format)} · {String(row.status).replace(/_/g, " ")}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
