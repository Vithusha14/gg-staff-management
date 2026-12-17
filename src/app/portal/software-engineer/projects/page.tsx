import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import {
  EngMemberForm,
  EngMemberRemoveButton,
  EngProjectForm,
  EngProjectUpdateForm,
} from "@/components/portal/engineering-forms";

import { ProgressBar, StatusPill } from "@/components/portal/status-pill";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { humanize } from "@/lib/positions/eng-constants";
import {
  listEngMemberCandidates,
  listEngMembers,
  listEngProjects,
} from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Engineering Projects | Global Guidance" };

function fmt(date: string | null) {
  return date ? new Date(`${date}T00:00:00+05:30`).toLocaleDateString("en-LK", { timeZone: "Asia/Colombo" }) : "—";
}

export default async function Page() {
  await requirePosition(["software_engineer"]);
  const { projects, error } = await listEngProjects();
  const supabase = await createClient();
  const [members, candidates, repos, issues] = await Promise.all([
    listEngMembers(projects.map((p) => p.id)),
    listEngMemberCandidates(),
    supabase.from("eng_repositories").select("id, project_id"),
    supabase.from("eng_issues").select("project_id, status"),
  ]);

  const repoCount = new Map<string, number>();
  for (const r of repos.data ?? []) {
    const k = String(r.project_id ?? "");
    repoCount.set(k, (repoCount.get(k) ?? 0) + 1);
  }
  const openIssues = new Map<string, number>();
  for (const i of issues.data ?? []) {
    if (["done", "cancelled"].includes(String(i.status))) continue;
    const k = String(i.project_id ?? "");
    openIssues.set(k, (openIssues.get(k) ?? 0) + 1);
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Project Management"
        description="Software projects with objectives, requirements, timeline, priority, team members and workflow stage."
      />
      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <EngProjectForm />
        <div className="space-y-4">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error)}</p> : null}
          {projects.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No projects yet. Create the first one.</p>
          ) : (
            projects.map((p) => {
              const team = members.filter((m) => m.project_id === p.id);
              return (
                <article key={p.id} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-base font-bold">{p.name}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusPill value={p.status} />
                      <StatusPill value={p.priority} />
                      <StatusPill value={p.workflow_stage} tone="info" />
                    </div>
                  </div>
                  {p.objective ? (
                    <p className="text-sm">
                      <span className="font-semibold">Objective: </span>
                      {p.objective}
                    </p>
                  ) : null}
                  {p.description ? <p className="text-sm text-[var(--text-secondary)]">{p.description}</p> : null}
                  {p.requirements ? (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-semibold">Requirements</summary>
                      <p className="mt-1 whitespace-pre-wrap text-[var(--text-secondary)]">{p.requirements}</p>
                    </details>
                  ) : null}
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-[var(--text-muted)]">
                      <span>
                        {fmt(p.start_date)} → {fmt(p.expected_end_date)}
                      </span>
                      <span className="font-bold tabular-nums">{p.progress_percent}%</span>
                    </div>
                    <ProgressBar value={p.progress_percent} />
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-[var(--text-muted)]">
                    <span>{repoCount.get(p.id) ?? 0} repositories</span>
                    <span>{openIssues.get(p.id) ?? 0} open issues</span>
                    {p.github_repo_url ? (
                      <a href={p.github_repo_url} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 hover:underline dark:text-sky-300">
                        Primary repo
                      </a>
                    ) : null}
                  </div>
                  <div className="text-sm">
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Team</p>
                    <ul className="flex flex-wrap gap-2">
                      {team.length === 0 ? <li className="text-xs text-[var(--text-muted)]">No members yet.</li> : null}
                      {team.map((m) => (
                        <li key={m.profile_id} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs">
                          {m.name} · {humanize(m.member_role)}
                          <EngMemberRemoveButton projectId={p.id} profileId={m.profile_id} />
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2">
                      <EngMemberForm projectId={p.id} candidates={candidates} />
                    </div>
                  </div>
                  <EngProjectUpdateForm
                    id={p.id}
                    status={p.status}
                    priority={p.priority}
                    stage={p.workflow_stage}
                    progress={p.progress_percent}
                  />
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
