import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngDocForm } from "@/components/portal/engineering-forms";
import { StatusPill } from "@/components/portal/status-pill";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Technical Documentation | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects } = await listEngProjects();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_docs")
    .select("id, title, category, body, link, project_id, updated_at")
    .order("updated_at", { ascending: false })
    .limit(80);
  const projectName = new Map(projects.map((p) => [p.id, p.name]));

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Technical Documentation"
        description="Setup guides, architecture, database and API notes, deployment steps, bug fixes, release notes and troubleshooting. Never paste production secrets."
      />
      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <EngDocForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).length === 0 ? <p className="text-sm text-[var(--text-muted)]">No documents yet.</p> : null}
          {(data ?? []).map((row) => (
            <article key={String(row.id)} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-bold">{String(row.title)}</h3>
                <StatusPill value={String(row.category)} tone="info" />
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {row.project_id ? `${projectName.get(String(row.project_id)) ?? "Project"} · ` : ""}
                Updated{" "}
                {new Date(String(row.updated_at)).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" })}
              </p>
              {row.link ? (
                <a href={String(row.link)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300">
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
