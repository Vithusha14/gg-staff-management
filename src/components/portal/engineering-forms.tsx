"use client";

import { useActionState } from "react";
import {
  createEngDeploymentAction,
  createEngDocAction,
  createEngHealthCheckAction,
  createEngIssueAction,
  createEngPrAction,
  createEngProjectAction,
  createEngReleaseAction,
  updateEngIssueStatusAction,
  type EngActionState,
} from "@/app/engineering-portal-actions";

const initial: EngActionState = {};
const input =
  "h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm outline-none focus:border-sky-500";
const btn =
  "inline-flex h-10 items-center rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60";

function Msg({ state }: { state: EngActionState }) {
  if (!state.message) return null;
  return (
    <p className={`text-sm font-medium ${state.status === "error" ? "text-rose-700" : "text-emerald-700"}`}>
      {state.message}
    </p>
  );
}

type ProjectOption = { id: string; name: string };

function ProjectSelect({ projects }: { projects: ProjectOption[] }) {
  return (
    <select name="project_id" className={input} defaultValue="">
      <option value="">No project</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

export function EngProjectForm() {
  const [state, action, pending] = useActionState(createEngProjectAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">New project</h3>
      <input name="name" required placeholder="Project name" className={input} />
      <input name="github_repo_url" placeholder="GitHub repo URL (public reference only)" className={input} />
      <select name="status" defaultValue="active" className={input}>
        <option value="planned">Planned</option>
        <option value="active">Active</option>
        <option value="paused">Paused</option>
        <option value="completed">Completed</option>
        <option value="archived">Archived</option>
      </select>
      <textarea name="description" rows={2} placeholder="Description" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Save project"}</button>
      <Msg state={state} />
    </form>
  );
}

export function EngIssueForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngIssueAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">New issue / task</h3>
      <input name="title" required placeholder="Title" className={input} />
      <ProjectSelect projects={projects} />
      <div className="grid gap-3 sm:grid-cols-3">
        <select name="issue_type" defaultValue="task" className={input}>
          <option value="bug">Bug</option>
          <option value="feature">Feature</option>
          <option value="task">Task</option>
          <option value="chore">Chore</option>
          <option value="incident">Incident</option>
        </select>
        <select name="priority" defaultValue="normal" className={input}>
          <option value="low">Low</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </select>
        <select name="status" defaultValue="open" className={input}>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="in_review">In review</option>
          <option value="blocked">Blocked</option>
          <option value="done">Done</option>
        </select>
      </div>
      <input name="github_issue_url" placeholder="GitHub issue URL (optional)" className={input} />
      <textarea name="description" rows={3} placeholder="Description" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Save issue"}</button>
      <Msg state={state} />
    </form>
  );
}

export function EngIssueStatusForm({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState(updateEngIssueStatusAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="status" defaultValue={status} className={input}>
        <option value="open">Open</option>
        <option value="in_progress">In progress</option>
        <option value="in_review">In review</option>
        <option value="blocked">Blocked</option>
        <option value="done">Done</option>
        <option value="cancelled">Cancelled</option>
      </select>
      <button type="submit" disabled={pending} className={btn}>Update</button>
      <Msg state={state} />
    </form>
  );
}

export function EngPrForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngPrAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Track pull request</h3>
      <input name="title" required placeholder="PR title" className={input} />
      <ProjectSelect projects={projects} />
      <input name="pr_url" placeholder="PR URL" className={input} />
      <select name="status" defaultValue="open" className={input}>
        <option value="draft">Draft</option>
        <option value="open">Open</option>
        <option value="in_review">In review</option>
        <option value="approved">Approved</option>
        <option value="merged">Merged</option>
        <option value="closed">Closed</option>
      </select>
      <textarea name="review_notes" rows={2} placeholder="Review notes" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Save PR"}</button>
      <Msg state={state} />
    </form>
  );
}

export function EngDeploymentForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngDeploymentAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Record deployment</h3>
      <ProjectSelect projects={projects} />
      <div className="grid gap-3 sm:grid-cols-3">
        <select name="environment" defaultValue="production" className={input}>
          <option value="development">Development</option>
          <option value="staging">Staging</option>
          <option value="production">Production</option>
        </select>
        <input name="version_label" placeholder="Version" className={input} />
        <select name="status" defaultValue="success" className={input}>
          <option value="planned">Planned</option>
          <option value="in_progress">In progress</option>
          <option value="success">Success</option>
          <option value="failed">Failed</option>
          <option value="rolled_back">Rolled back</option>
        </select>
      </div>
      <textarea name="notes" rows={2} placeholder="Notes (no secrets)" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Save deployment"}</button>
      <Msg state={state} />
    </form>
  );
}

export function EngReleaseForm({ projects }: { projects: ProjectOption[] }) {
  const [state, action, pending] = useActionState(createEngReleaseAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">New release</h3>
      <ProjectSelect projects={projects} />
      <input name="version" required placeholder="Version e.g. 1.4.0" className={input} />
      <textarea name="changelog" rows={4} placeholder="Changelog / technical notes" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Save release"}</button>
      <Msg state={state} />
    </form>
  );
}

export function EngDocForm() {
  const [state, action, pending] = useActionState(createEngDocAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Add documentation</h3>
      <input name="title" required placeholder="Title" className={input} />
      <select name="category" defaultValue="guide" className={input}>
        <option value="guide">Guide</option>
        <option value="runbook">Runbook</option>
        <option value="architecture">Architecture</option>
        <option value="api">API</option>
        <option value="changelog">Changelog</option>
        <option value="other">Other</option>
      </select>
      <input name="link" placeholder="External doc link (optional)" className={input} />
      <textarea name="body" rows={5} placeholder="Body (never paste secrets or API keys)" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Save doc"}</button>
      <Msg state={state} />
    </form>
  );
}

export function EngHealthForm() {
  const [state, action, pending] = useActionState(createEngHealthCheckAction, initial);
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <h3 className="text-sm font-bold">Log system health</h3>
      <input name="service_name" required placeholder="Service e.g. CRM web / Supabase" className={input} />
      <select name="status" defaultValue="healthy" className={input}>
        <option value="healthy">Healthy</option>
        <option value="degraded">Degraded</option>
        <option value="down">Down</option>
        <option value="unknown">Unknown</option>
      </select>
      <textarea name="notes" rows={2} placeholder="Notes (no credentials)" className={`${input} h-auto py-2`} />
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saving…" : "Log check"}</button>
      <Msg state={state} />
    </form>
  );
}
