import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { MarketingContentForm } from "@/components/portal/phase3-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Content Production | Global Guidance" };

export default async function Page() {
  await requirePosition(["marketing_social_lead", "jr_counsellor_tiktok"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("marketing_content")
    .select("id, title, format, platform, status, link, updated_at")
    .order("updated_at", { ascending: false })
    .limit(80);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Marketing" title="Content Production" description="Title, format, platform, status and link." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <MarketingContentForm />
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)]">
          {error ? (
            <p className="p-4 text-sm text-amber-800">{dbErrorMessage(error.message)}</p>
          ) : (
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-3 py-3">Title</th>
                  <th className="px-3 py-3">Format</th>
                  <th className="px-3 py-3">Platform</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((row) => (
                  <tr key={String(row.id)} className="border-b border-[var(--border)]">
                    <td className="px-3 py-3">
                      <p className="font-medium">{String(row.title)}</p>
                      {row.link ? (
                        <a href={String(row.link)} target="_blank" rel="noreferrer" className="text-xs text-sky-700 hover:underline">
                          Open link
                        </a>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 capitalize">{String(row.format)}</td>
                    <td className="px-3 py-3 capitalize">{String(row.platform)}</td>
                    <td className="px-3 py-3 capitalize">{String(row.status).replace(/_/g, " ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
