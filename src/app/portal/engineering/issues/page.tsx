import type { Metadata } from "next";
import { EngIssueForm, EngIssueStatusForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Engineering Issues | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects } = await listEngProjects();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_issues")
    .select("id, title, issue_type, priority, status, github_issue_url, description, updated_at")
    .order("updated_at", { ascending: false })
    .limit(80);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Development Tasks / Bugs / Features"
        description="Track bugs, feature requests, chores and incidents with priority and status."
      />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngIssueForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{error.message}</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-bold">{String(row.title)}</h3>
                <span className="text-xs font-semibold capitalize">
                  {String(row.issue_type)} · {String(row.priority)}
                </span>
              </div>
              {row.description ? (
                <p className="mt-2 text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{String(row.description)}</p>
              ) : null}
              {row.github_issue_url ? (
                <a href={String(row.github_issue_url)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-700 hover:underline">
                  GitHub issue
                </a>
              ) : null}
              <div className="mt-3">
                <EngIssueStatusForm id={String(row.id)} status={String(row.status)} />
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
