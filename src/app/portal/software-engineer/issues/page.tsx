import { dbErrorMessage } from "@/lib/db-errors";
import type { Metadata } from "next";
import Link from "next/link";
import {
  EngAttachmentDeleteButton,
  EngAttachmentForm,
  EngIssueForm,
  EngIssueUpdateForm,
} from "@/components/portal/engineering-forms";

import { StatusPill } from "@/components/portal/status-pill";
import { SectionHeading } from "@/components/dashboard/section-heading";
import { requirePosition } from "@/lib/positions/access";
import { ENG_ATTACHMENT_BUCKET } from "@/lib/positions/eng-constants";
import { listEngProjects } from "@/lib/positions/eng-projects";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = { title: "Bugs & Tasks | Global Guidance" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const FILTERS = [
  ["all", "All"],
  ["bug", "Bugs"],
  ["feature", "Features"],
  ["task", "Tasks"],
  ["incident", "Incidents"],
] as const;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requirePosition(["software_engineer"]);
  const params = await searchParams;
  const type = first(params.type) ?? "all";
  const show = first(params.show) === "closed" ? "closed" : "open";

  const { projects } = await listEngProjects();
  const supabase = await createClient();
  let query = supabase
    .from("eng_issues")
    .select(
      "id, title, issue_type, priority, severity, status, workflow_stage, description, steps_to_reproduce, expected_behavior, actual_behavior, environment, branch_name, commit_url, github_issue_url, due_date, project_id, updated_at",
    )
    .order("updated_at", { ascending: false })
    .limit(100);
  if (FILTERS.some(([key]) => key === type) && type !== "all") query = query.eq("issue_type", type);
  query = show === "closed" ? query.in("status", ["done", "cancelled"]) : query.in("status", ["open", "in_progress", "in_review", "blocked"]);
  const { data, error } = await query;

  const ids = (data ?? []).map((r) => String(r.id));
  const attachments = ids.length
    ? await supabase
        .from("eng_issue_attachments")
        .select("id, issue_id, storage_path, file_name, mime_type, size_bytes")
        .in("issue_id", ids)
    : { data: [] as { id: string; issue_id: string; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null }[] };

  const signed = new Map<string, string>();
  for (const a of attachments.data ?? []) {
    const { data: url } = await supabase.storage
      .from(ENG_ATTACHMENT_BUCKET)
      .createSignedUrl(String(a.storage_path), 60 * 30);
    if (url?.signedUrl) signed.set(String(a.id), url.signedUrl);
  }

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const link = (t: string, s: string) => `/portal/software-engineer/issues?type=${t}&show=${s}`;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Engineering"
        title="Bugs, Tasks & Features"
        description="Bug reports with severity, reproduction steps and screenshots, plus feature and task tracking through the development workflow."
      />
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([key, text]) => (
          <Link
            key={key}
            href={link(key, show)}
            className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${
              type === key ? "border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200" : "border-[var(--border)]"
            }`}
          >
            {text}
          </Link>
        ))}
        <span className="mx-2 h-5 w-px bg-[var(--border)]" aria-hidden />
        <Link href={link(type, "open")} className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${show === "open" ? "border-sky-500" : "border-[var(--border)]"}`}>
          Open
        </Link>
        <Link href={link(type, "closed")} className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${show === "closed" ? "border-sky-500" : "border-[var(--border)]"}`}>
          Closed
        </Link>
      </div>
      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <EngIssueForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <div className="space-y-3">
          {error ? <p className="text-sm text-amber-800">{dbErrorMessage(error.message)}</p> : null}
          {(data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Nothing matches this filter.</p>
          ) : null}
          {(data ?? []).map((row) => {
            const files = (attachments.data ?? []).filter((a) => String(a.issue_id) === String(row.id));
            return (
              <article key={String(row.id)} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-bold">{String(row.title)}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusPill value={String(row.issue_type)} tone="muted" />
                    {row.severity ? <StatusPill value={`${String(row.severity)} severity`} tone={String(row.severity) === "critical" ? "bad" : String(row.severity) === "high" ? "warn" : "info"} /> : null}
                    <StatusPill value={String(row.priority)} />
                    <StatusPill value={String(row.status)} />
                    <StatusPill value={String(row.workflow_stage)} tone="info" />
                  </div>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {row.project_id ? `${projectName.get(String(row.project_id)) ?? "Project"} · ` : ""}
                  {row.environment ? `${String(row.environment)} · ` : ""}
                  {row.due_date ? `Due ${String(row.due_date)}` : "No due date"}
                </p>
                {row.description ? (
                  <p className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">{String(row.description)}</p>
                ) : null}
                {row.steps_to_reproduce || row.expected_behavior || row.actual_behavior ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold">Bug details</summary>
                    <dl className="mt-2 space-y-2">
                      {row.steps_to_reproduce ? (
                        <div>
                          <dt className="text-xs font-bold uppercase text-[var(--text-muted)]">Steps to reproduce</dt>
                          <dd className="whitespace-pre-wrap">{String(row.steps_to_reproduce)}</dd>
                        </div>
                      ) : null}
                      {row.expected_behavior ? (
                        <div>
                          <dt className="text-xs font-bold uppercase text-[var(--text-muted)]">Expected</dt>
                          <dd className="whitespace-pre-wrap">{String(row.expected_behavior)}</dd>
                        </div>
                      ) : null}
                      {row.actual_behavior ? (
                        <div>
                          <dt className="text-xs font-bold uppercase text-[var(--text-muted)]">Actual</dt>
                          <dd className="whitespace-pre-wrap">{String(row.actual_behavior)}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </details>
                ) : null}
                <div className="flex flex-wrap gap-4 text-xs font-semibold">
                  {row.branch_name ? <span className="font-mono">{String(row.branch_name)}</span> : null}
                  {row.commit_url ? (
                    <a href={String(row.commit_url)} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-300">
                      Fix commit
                    </a>
                  ) : null}
                  {row.github_issue_url ? (
                    <a href={String(row.github_issue_url)} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline dark:text-sky-300">
                      GitHub issue
                    </a>
                  ) : null}
                </div>
                <div>
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    Attachments ({files.length})
                  </p>
                  <ul className="space-y-1">
                    {files.map((f) => (
                      <li key={String(f.id)} className="flex flex-wrap items-center gap-3 text-sm">
                        {signed.get(String(f.id)) ? (
                          <a href={signed.get(String(f.id))} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 hover:underline dark:text-sky-300">
                            {String(f.file_name)}
                          </a>
                        ) : (
                          <span>{String(f.file_name)}</span>
                        )}
                        <span className="text-xs text-[var(--text-muted)]">
                          {f.size_bytes ? `${Math.max(1, Math.round(Number(f.size_bytes) / 1024))} KB` : ""}
                        </span>
                        <EngAttachmentDeleteButton id={String(f.id)} />
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2">
                    <EngAttachmentForm issueId={String(row.id)} />
                  </div>
                </div>
                <EngIssueUpdateForm id={String(row.id)} status={String(row.status)} stage={String(row.workflow_stage)} />
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
