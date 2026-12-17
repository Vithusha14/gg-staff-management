import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngPrForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Pull Requests | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects } = await listEngProjects();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_pull_requests")
    .select("id, title, pr_url, status, review_notes, updated_at")
    .order("updated_at", { ascending: false })
    .limit(60);

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Engineering" title="Pull Request & Code Review Tracking" description="Track PR status and review notes. Store URLs only — never tokens." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngPrForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-bold">{String(row.title)}</h3>
                <span className="text-xs font-semibold capitalize">{String(row.status).replace(/_/g, " ")}</span>
              </div>
              {row.pr_url ? (
                <a href={String(row.pr_url)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-700 hover:underline">
                  Open PR
                </a>
              ) : null}
              {row.review_notes ? <p className="mt-2 text-sm text-[var(--text-secondary)]">{String(row.review_notes)}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
