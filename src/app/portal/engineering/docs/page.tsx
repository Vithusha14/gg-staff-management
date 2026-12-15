import type { Metadata } from "next";
import { EngDocForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Technical Documentation | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_docs")
    .select("id, title, category, body, link, updated_at")
    .order("updated_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Technical Documentation"
        description="Guides, runbooks, architecture notes and change logs. Never paste production secrets."
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngDocForm />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{error.message}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-bold">{String(row.title)}</h3>
                <span className="text-xs font-semibold capitalize">{String(row.category)}</span>
              </div>
              {row.link ? (
                <a href={String(row.link)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-700 hover:underline">
                  Open link
                </a>
              ) : null}
              {row.body ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{String(row.body)}</p>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
