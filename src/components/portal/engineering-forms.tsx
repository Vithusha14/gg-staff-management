"use client";

import { useActionState } from "react";
import {
  addEngProjectMemberAction,
  createEngDeploymentAction,
  createEngDocAction,
  createEngHealthCheckAction,
  createEngIssueAction,
  createEngPrAction,
  createEngProjectAction,
  createEngReleaseAction,
  createEngRepoRefAction,
  createEngRepositoryAction,
  deleteEngAttachmentAction,
  moveEngIssueStageAction,
  removeEngProjectMemberAction,
  updateEngIssueAction,
  updateEngProjectAction,
  uploadEngAttachmentAction,
  type EngActionState,
} from "@/app/engineering-portal-actions";
import {
  ENG_DOC_CATEGORIES,
  ENG_ISSUE_STAGES,
  ENG_ISSUE_STATUSES,
  ENG_PROJECT_STAGES,
  humanize,
} from "@/lib/positions/eng-constants";

const initial: EngActionState = {};
const input =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";
const area = `${input} h-auto py-2`;
const btn =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";
const btnGhost =
  "inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-bold hover:border-sky-400 disabled:opacity-60";
const card = "space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4";
const label = "block space-y-1 text-xs font-semibold text-[var(--text-muted)]";

function Msg({ state }: { state: EngActionState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={`text-sm font-medium ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}
    >
      {state.message}
    </p>
  );
}

type ProjectOption = { id: string; name: string };

function ProjectSelect({ projects, name = "project_id" }: { projects: ProjectOption[]; name?: string }) {
  return (
    <select name={name} className={input} defaultValue="" aria-label="Project">
      <option value="">No project</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function Options({ values }: { values: readonly string[] }) {
  return (
    <>
      {values.map((v) => (
        <option key={v} value={v}>
          {humanize(v).replace(/^\w/, (c) => c.toUpperCase())}
        </option>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
export function EngProjectForm() {
  const [state, action, pending] = useActionState(createEngProjectAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">New project</h3>
      <input name="name" required placeholder="Project name" className={input} />
      <textarea name="objective" rows={2} placeholder="Objective / goal" className={area} />
      <textarea name="requirements" rows={2} placeholder="Requirements" className={area} />
      <textarea name="description" rows={2} placeholder="Description" className={area} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Start date
          <input type="date" name="start_date" className={input} />
        </label>
        <label className={label}>
          Expected end date
          <input type="date" name="expected_end_date" className={input} />
        </label>
        <label className={label}>
          Status
          <select name="status" defaultValue="active" className={input}>
            <Options values={["planned", "active", "paused", "completed", "archived"]} />
          </select>
        </label>
        <label className={label}>
          Priority
          <select name="priority" defaultValue="normal" className={input}>
            <Options values={["low", "normal", "high", "urgent"]} />
          </select>
        </label>
        <label className={label}>
          Workflow stage
          <select name="workflow_stage" defaultValue="planning" className={input}>
            <Options values={ENG_PROJECT_STAGES} />
          </select>
        </label>
        <label className={label}>
          Progress %
          <input type="number" name="progress_percent" min={0} max={100} defaultValue={0} className={input} />
        </label>
      </div>
      <input name="github_repo_url" placeholder="Primary repository URL (reference only)" className={input} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save project"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngProjectUpdateForm({
  id,
  status,
  priority,
  stage,
  progress,
}: {
  id: string;
  status: string;
  priority: string;
  stage: string;
  progress: number;
}) {
  const [state, action, pending] = useActionState(updateEngProjectAction, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-2 sm:grid-cols-4">
        <select name="status" defaultValue={status} className={input} aria-label="Status">
          <Options values={["planned", "active", "paused", "completed", "archived"]} />
        </select>
        <select name="priority" defaultValue={priority} className={input} aria-label="Priority">
          <Options values={["low", "normal", "high", "urgent"]} />
        </select>
        <select name="workflow_stage" defaultValue={stage} className={input} aria-label="Workflow stage">
          <Options values={ENG_PROJECT_STAGES} />
        </select>
        <input
          type="number"
          name="progress_percent"
          min={0}
          max={100}
          defaultValue={progress}
          className={input}
          aria-label="Progress percent"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btnGhost}>
          {pending ? "Saving…" : "Update project"}
        </button>
        <Msg state={state} />
      </div>
    </form>
  );
}

export function EngMemberForm({
  projectId,
  candidates,
}: {
  projectId: string;
  candidates: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(addEngProjectMemberAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="project_id" value={projectId} />
      <select name="profile_id" required defaultValue="" className={`${input} max-w-56`} aria-label="Team member">
        <option value="" disabled>
          Add member…
        </option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input name="member_role" placeholder="Role (developer)" className={`${input} max-w-40`} />
      <button type="submit" disabled={pending} className={btnGhost}>
        Add
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngMemberRemoveButton({ projectId, profileId }: { projectId: string; profileId: string }) {
  const [, action, pending] = useActionState(removeEngProjectMemberAction, initial);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="profile_id" value={profileId} />
      <button
        type="submit"
        disabled={pending}
        className="ml-1 text-xs font-bold text-rose-700 hover:underline"
        aria-label="Remove member"
      >
        ×
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Repositories
// ---------------------------------------------------------------------------
export function EngRepoForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngRepositoryAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Add repository link</h3>
      <p className="text-xs text-[var(--text-muted)]">
        Links are stored for reference only. There is no automatic GitHub synchronisation. Never paste tokens.
      </p>
      <input name="name" required placeholder="Repository name" className={input} />
      <input name="repo_url" required placeholder="https://github.com/org/repo" className={input} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="provider" defaultValue="github" className={input} aria-label="Provider">
          <Options values={["github", "gitlab", "bitbucket", "azure_devops", "other"]} />
        </select>
        <input name="default_branch" defaultValue="main" placeholder="Default branch" className={input} />
      </div>
      <ProjectSelect projects={projects} />
      <input name="docs_url" placeholder="Documentation / wiki link (optional)" className={input} />
      <textarea name="notes" rows={2} placeholder="Notes" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save repository"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngRefForm({
  repositories,
  issues,
}: {
  repositories: ProjectOption[];
  issues: ProjectOption[];
}) {
  const [state, action, pending] = useActionState(createEngRepoRefAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Track branch / commit / tag</h3>
      <select name="repository_id" required defaultValue="" className={input} aria-label="Repository">
        <option value="" disabled>
          Choose repository…
        </option>
        {repositories.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      <div className="grid gap-3 sm:grid-cols-3">
        <select name="ref_type" defaultValue="branch" className={input} aria-label="Type">
          <Options values={["branch", "commit", "tag"]} />
        </select>
        <input name="ref_name" required placeholder="feature/login-fix or a1b2c3d" className={`${input} sm:col-span-2`} />
      </div>
      <input name="ref_url" placeholder="Link to branch / commit (optional)" className={input} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="status" defaultValue="active" className={input} aria-label="Status">
          <Options values={["active", "merged", "stale", "closed"]} />
        </select>
        <select name="issue_id" defaultValue="" className={input} aria-label="Linked issue">
          <option value="">No linked issue</option>
          {issues.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save reference"}
      </button>
      <Msg state={state} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Issues / bugs
// ---------------------------------------------------------------------------
export function EngIssueForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngIssueAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">New bug / task</h3>
      <input name="title" required placeholder="Title" className={input} />
      <ProjectSelect projects={projects} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>
          Type
          <select name="issue_type" defaultValue="bug" className={input}>
            <Options values={["bug", "feature", "task", "chore", "incident"]} />
          </select>
        </label>
        <label className={label}>
          Priority
          <select name="priority" defaultValue="normal" className={input}>
            <Options values={["low", "normal", "high", "urgent"]} />
          </select>
        </label>
        <label className={label}>
          Severity (bugs)
          <select name="severity" defaultValue="medium" className={input}>
            <Options values={["low", "medium", "high", "critical"]} />
          </select>
        </label>
        <label className={label}>
          Status
          <select name="status" defaultValue="open" className={input}>
            <Options values={ENG_ISSUE_STATUSES.filter((s) => s !== "cancelled")} />
          </select>
        </label>
        <label className={label}>
          Workflow stage
          <select name="workflow_stage" defaultValue="backlog" className={input}>
            <Options values={ENG_ISSUE_STAGES} />
          </select>
        </label>
        <label className={label}>
          Due date
          <input type="date" name="due_date" className={input} />
        </label>
      </div>
      <textarea name="description" rows={3} placeholder="Description" className={area} />
      <textarea name="steps_to_reproduce" rows={3} placeholder="Steps to reproduce (bugs)" className={area} />
      <div className="grid gap-3 sm:grid-cols-2">
        <textarea name="expected_behavior" rows={2} placeholder="Expected behaviour" className={area} />
        <textarea name="actual_behavior" rows={2} placeholder="Actual behaviour" className={area} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="environment" placeholder="Environment (prod, staging, browser…)" className={input} />
        <input name="branch_name" placeholder="Branch name" className={input} />
      </div>
      <input name="commit_url" placeholder="Fix commit link (optional)" className={input} />
      <input name="github_issue_url" placeholder="GitHub issue link (optional)" className={input} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save issue"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngIssueUpdateForm({ id, status, stage }: { id: string; status: string; stage: string }) {
  const [state, action, pending] = useActionState(updateEngIssueAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="status" defaultValue={status} className={`${input} max-w-40`} aria-label="Status">
        <Options values={ENG_ISSUE_STATUSES} />
      </select>
      <select name="workflow_stage" defaultValue={stage} className={`${input} max-w-44`} aria-label="Workflow stage">
        <Options values={ENG_ISSUE_STAGES} />
      </select>
      <button type="submit" disabled={pending} className={btnGhost}>
        Update
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngStageMoveForm({ id, stage }: { id: string; stage: string }) {
  const [state, action, pending] = useActionState(moveEngIssueStageAction, initial);
  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="id" value={id} />
      <select name="workflow_stage" defaultValue={stage} className={`${input} h-8 text-xs`} aria-label="Move to stage">
        <Options values={ENG_ISSUE_STAGES} />
      </select>
      <button type="submit" disabled={pending} className={btnGhost}>
        Move
      </button>
      {state.status === "error" ? <span className="text-xs text-rose-700">{state.message}</span> : null}
    </form>
  );
}

export function EngAttachmentForm({ issueId }: { issueId: string }) {
  const [state, action, pending] = useActionState(uploadEngAttachmentAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2" encType="multipart/form-data">
      <input type="hidden" name="issue_id" value={issueId} />
      <input
        type="file"
        name="file"
        required
        accept="image/*,.pdf,.txt,.json,.csv,.zip,.log"
        className="max-w-60 text-xs"
        aria-label="Attachment"
      />
      <button type="submit" disabled={pending} className={btnGhost}>
        {pending ? "Uploading…" : "Attach"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngAttachmentDeleteButton({ id }: { id: string }) {
  const [, action, pending] = useActionState(deleteEngAttachmentAction, initial);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="text-xs font-bold text-rose-700 hover:underline">
        Remove
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// PRs, deployments, releases, docs, health
// ---------------------------------------------------------------------------
export function EngPrForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngPrAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Track pull request</h3>
      <input name="title" required placeholder="PR title" className={input} />
      <ProjectSelect projects={projects} />
      <input name="pr_url" placeholder="PR URL" className={input} />
      <select name="status" defaultValue="open" className={input} aria-label="Status">
        <Options values={["draft", "open", "in_review", "approved", "merged", "closed"]} />
      </select>
      <textarea name="review_notes" rows={2} placeholder="Review notes" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save PR"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngDeploymentForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngDeploymentAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Record deployment</h3>
      <ProjectSelect projects={projects} />
      <div className="grid gap-3 sm:grid-cols-3">
        <select name="environment" defaultValue="production" className={input} aria-label="Environment">
          <Options values={["development", "staging", "production"]} />
        </select>
        <input name="version_label" placeholder="Version" className={input} />
        <select name="status" defaultValue="success" className={input} aria-label="Status">
          <Options values={["planned", "in_progress", "success", "failed", "rolled_back"]} />
        </select>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes (no secrets)" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save deployment"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngReleaseForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngReleaseAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">New release</h3>
      <ProjectSelect projects={projects} />
      <input name="version" required placeholder="Version e.g. 1.4.0" className={input} />
      <textarea name="changelog" rows={4} placeholder="Changelog / technical notes" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save release"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngDocForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngDocAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Add technical documentation</h3>
      <input name="title" required placeholder="Title" className={input} />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="category" defaultValue="guide" className={input} aria-label="Document type">
          <Options values={ENG_DOC_CATEGORIES} />
        </select>
        <ProjectSelect projects={projects} />
      </div>
      <input name="link" placeholder="External doc link (optional)" className={input} />
      <textarea
        name="body"
        rows={6}
        placeholder="Content (never paste secrets, tokens or passwords)"
        className={area}
      />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Save doc"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function EngHealthForm() {
  const [state, action, pending] = useActionState(createEngHealthCheckAction, initial);
  return (
    <form action={action} className={card}>
      <h3 className="text-sm font-bold">Log system health</h3>
      <input name="service_name" required placeholder="Service e.g. CRM web / Supabase" className={input} />
      <select name="status" defaultValue="healthy" className={input} aria-label="Status">
        <Options values={["healthy", "degraded", "down", "unknown"]} />
      </select>
      <textarea name="notes" rows={2} placeholder="Notes (no credentials)" className={area} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : "Log check"}
      </button>
      <Msg state={state} />
    </form>
  );
}
