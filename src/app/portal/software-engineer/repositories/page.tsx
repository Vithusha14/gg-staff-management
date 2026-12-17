import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import { EngRefForm, EngRepoForm } from "@/components/portal/engineering-forms";
import { StatusPill } from "@/components/portal/status-pill";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Repositories | Global Guidance" };

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects } = await listEngProjects();
  const supabase = await createClient();
  const [repos, refs, issues] = await Promise.all([
    supabase
      .from("eng_repositories")
      .select("id, project_id, name, provider, repo_url, default_branch, docs_url, notes")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("eng_repo_refs")
      .select("id, repository_id, ref_type, ref_name, ref_url, status, notes, issue_id, created_at")
      .order("created_at", { ascending: false })
      .limit(300),
    supabase.from("eng_issues").select("id, title").order("updated_at", { ascending: false }).limit(100),
  ]);

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const issueTitle = new Map((issues.data ?? []).map((i) => [String(i.id), String(i.title)]));
  const repoList = repos.data ?? [];

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Repositories, Branches & Commits"
        description="Link storage for project repositories, working branches and key commits. This portal does not sync with GitHub automatically, and no tokens or credentials are stored."
      />
      {repos.error ? (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {dbErrorMessage(repos.error.message)}. Apply migration 20261216090000_final_position_portal_completion.sql in Supabase.
        </p>
      ) : null}
      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-5">
          <EngRepoForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
          <EngRefForm
            repositories={repoList.map((r) => ({ id: String(r.id), name: String(r.name) }))}
            issues={(issues.data ?? []).map((i) => ({ id: String(i.id), name: String(i.title) }))}
          />
        </div>
        <div className="space-y-4">
          {repoList.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No repositories saved yet.</p>
          ) : (
            repoList.map((r) => {
              const repoRefs = (refs.data ?? []).filter((x) => String(x.repository_id) === String(r.id));
              return (
                <article key={String(r.id)} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold">{String(r.name)}</h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        {String(r.provider).replace(/_/g, " ")} · default branch {String(r.default_branch)}
                        {r.project_id ? ` · ${projectName.get(String(r.project_id)) ?? "Project"}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-3 text-xs font-semibold">
                      <a href={String(r.repo_url)} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-300">
                        Repository
                      </a>
                      {r.docs_url ? (
                        <a href={String(r.docs_url)} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-300">
                          Docs
                        </a>
                      ) : null}
                    </div>
                  </div>
                  {r.notes ? <p className="text-sm text-[var(--text-secondary)]">{String(r.notes)}</p> : null}
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      Branches / commits ({repoRefs.length})
                    </p>
                    {repoRefs.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">Nothing tracked yet.</p>
                    ) : (
                      <ul className="space-y-2">
                        {repoRefs.map((x) => (
                          <li key={String(x.id)} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
                            <span className="rounded bg-slate-100 px-1.5 text-[10px] font-bold uppercase dark:bg-slate-700">
                              {String(x.ref_type)}
                            </span>
                            {x.ref_url ? (
                              <a href={String(x.ref_url)} target="_blank" rel="noreferrer" className="font-mono text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300">
                                {String(x.ref_name)}
                              </a>
                            ) : (
                              <span className="font-mono text-xs font-semibold">{String(x.ref_name)}</span>
                            )}
                            <StatusPill value={String(x.status)} />
                            {x.issue_id ? (
                              <span className="text-xs text-[var(--text-muted)]">
                                → {issueTitle.get(String(x.issue_id)) ?? "linked issue"}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
