import type { Metadata } from "next";
import { EngProjectForm } from "@/components/portal/engineering-forms";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";

export const metadata: Metadata = { title: "Engineering Projects | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects, error } = await listEngProjects();

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Engineering" title="Project Management" description="CRM and internal software projects with optional GitHub repo references." />
      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <EngProjectForm />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{error}</p> : null}
          {projects.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No projects yet.</p>
          ) : (
            projects.map((p) => (
              <article key={p.id} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-bold">{p.name}</h3>
                  <span className="text-xs font-semibold capitalize">{p.status}</span>
                </div>
                {p.description ? <p className="mt-2 text-sm text-[var(--text-secondary)]">{p.description}</p> : null}
                {p.github_repo_url ? (
                  <a href={p.github_repo_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-700 hover:underline">
                    GitHub repo
                  </a>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
