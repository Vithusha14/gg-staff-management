"use server";

import { dbErrorMessage } from "@/lib/db-errors";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePosition } from "@/lib/positions/access";
import {
  ENG_ATTACHMENT_BUCKET,
  ENG_ATTACHMENT_MAX_BYTES,
  ENG_ATTACHMENT_MIME_TYPES,
  ENG_DOC_CATEGORIES,
  ENG_ISSUE_STAGES,
  ENG_ISSUE_STATUSES,
  ENG_PROJECT_STAGES,
} from "@/lib/positions/eng-constants";
import { createClient } from "@/lib/supabase/server";

export type EngActionState = {
  status?: "success" | "error";
  message?: string;
};

async function engActor() {
  return requirePosition(["software_engineer"]);
}

const ENG_PATHS = [
  "",
  "/projects",
  "/repositories",
  "/issues",
  "/workflow",
  "/pull-requests",
  "/deployments",
  "/releases",
  "/docs",
  "/health",
  "/reports",
];

function revalidateEng() {
  for (const suffix of ENG_PATHS) {
    revalidatePath(`/portal/software-engineer${suffix}`);
  }
}

function opt(formData: FormData, key: string): string | null {
  const raw = formData.get(key);
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

function optUuid(formData: FormData, key: string): string | null {
  const value = opt(formData, key);
  return value && z.string().uuid().safeParse(value).success ? value : null;
}

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^https?:\/\//i.test(v), "Use a full http(s) link.");

function optionalUrl(value: string | null) {
  if (!value) return { ok: true as const, value: null };
  const parsed = httpUrl.safeParse(value);
  return parsed.success
    ? { ok: true as const, value: parsed.data }
    : { ok: false as const, value: null };
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
const projectSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000).nullable(),
  objective: z.string().trim().max(4000).nullable(),
  requirements: z.string().trim().max(8000).nullable(),
  status: z.enum(["planned", "active", "paused", "completed", "archived"]),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  workflow_stage: z.enum(ENG_PROJECT_STAGES),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  expected_end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  progress_percent: z.number().int().min(0).max(100),
});

export async function createEngProjectAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const repo = optionalUrl(opt(formData, "github_repo_url"));
  if (!repo.ok) return { status: "error", message: "Repository link must start with http(s)://" };

  const parsed = projectSchema.safeParse({
    name: formData.get("name"),
    description: opt(formData, "description"),
    objective: opt(formData, "objective"),
    requirements: opt(formData, "requirements"),
    status: formData.get("status") || "active",
    priority: formData.get("priority") || "normal",
    workflow_stage: formData.get("workflow_stage") || "planning",
    start_date: opt(formData, "start_date"),
    expected_end_date: opt(formData, "expected_end_date"),
    progress_percent: Number(formData.get("progress_percent") || 0),
  });
  if (!parsed.success) return { status: "error", message: "Check project fields." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_projects")
    .insert({
      ...parsed.data,
      github_repo_url: repo.value,
      owner_id: profile.id,
      created_by: profile.id,
    })
    .select("id")
    .single();
  if (error || !data) return { status: "error", message: dbErrorMessage(error?.message, "Could not save project.") };

  await supabase.from("eng_project_members").insert({
    project_id: data.id,
    profile_id: profile.id,
    member_role: "lead",
    added_by: profile.id,
  });
  revalidateEng();
  return { status: "success", message: "Project saved." };
}

export async function updateEngProjectAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const id = optUuid(formData, "id");
  if (!id) return { status: "error", message: "Missing project." };

  const parsed = projectSchema
    .pick({ status: true, priority: true, workflow_stage: true, progress_percent: true })
    .safeParse({
      status: formData.get("status"),
      priority: formData.get("priority"),
      workflow_stage: formData.get("workflow_stage"),
      progress_percent: Number(formData.get("progress_percent") || 0),
    });
  if (!parsed.success) return { status: "error", message: "Check project fields." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("eng_projects")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Project updated." };
}

export async function addEngProjectMemberAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const actor = await engActor();
  const projectId = optUuid(formData, "project_id");
  const profileId = optUuid(formData, "profile_id");
  const role = (opt(formData, "member_role") ?? "developer").slice(0, 60);
  if (!projectId || !profileId) return { status: "error", message: "Choose a project and member." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_project_members").upsert(
    { project_id: projectId, profile_id: profileId, member_role: role, added_by: actor.id },
    { onConflict: "project_id,profile_id" },
  );
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Member added." };
}

export async function removeEngProjectMemberAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const projectId = optUuid(formData, "project_id");
  const profileId = optUuid(formData, "profile_id");
  if (!projectId || !profileId) return { status: "error", message: "Missing member." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("eng_project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("profile_id", profileId);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Member removed." };
}

// ---------------------------------------------------------------------------
// Repositories, branches, commits (link storage only — no GitHub sync)
// ---------------------------------------------------------------------------
export async function createEngRepositoryAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const url = optionalUrl(opt(formData, "repo_url"));
  const docs = optionalUrl(opt(formData, "docs_url"));
  if (!url.ok || !url.value || !docs.ok) {
    return { status: "error", message: "Repository and docs links must start with http(s)://" };
  }

  const parsed = z
    .object({
      name: z.string().trim().min(1).max(200),
      provider: z.enum(["github", "gitlab", "bitbucket", "azure_devops", "other"]),
      default_branch: z.string().trim().min(1).max(120),
      notes: z.string().trim().max(2000).nullable(),
    })
    .safeParse({
      name: formData.get("name"),
      provider: formData.get("provider") || "github",
      default_branch: opt(formData, "default_branch") ?? "main",
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check repository fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_repositories").insert({
    ...parsed.data,
    repo_url: url.value,
    docs_url: docs.value,
    project_id: optUuid(formData, "project_id"),
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Repository saved." };
}

export async function createEngRepoRefAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const url = optionalUrl(opt(formData, "ref_url"));
  if (!url.ok) return { status: "error", message: "Link must start with http(s)://" };
  const repositoryId = optUuid(formData, "repository_id");
  if (!repositoryId) return { status: "error", message: "Choose a repository." };

  const parsed = z
    .object({
      ref_type: z.enum(["branch", "commit", "tag"]),
      ref_name: z.string().trim().min(1).max(200),
      status: z.enum(["active", "merged", "stale", "closed"]),
      notes: z.string().trim().max(2000).nullable(),
    })
    .safeParse({
      ref_type: formData.get("ref_type") || "branch",
      ref_name: formData.get("ref_name"),
      status: formData.get("status") || "active",
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check branch / commit fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_repo_refs").insert({
    ...parsed.data,
    repository_id: repositoryId,
    ref_url: url.value,
    issue_id: optUuid(formData, "issue_id"),
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Reference saved." };
}

// ---------------------------------------------------------------------------
// Issues / bugs
// ---------------------------------------------------------------------------
export async function createEngIssueAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const commit = optionalUrl(opt(formData, "commit_url"));
  const gh = optionalUrl(opt(formData, "github_issue_url"));
  if (!commit.ok || !gh.ok) {
    return { status: "error", message: "Links must start with http(s)://" };
  }

  const issueType = String(formData.get("issue_type") || "task");
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      issue_type: z.enum(["bug", "feature", "task", "chore", "incident"]),
      priority: z.enum(["low", "normal", "high", "urgent"]),
      status: z.enum(ENG_ISSUE_STATUSES),
      workflow_stage: z.enum(ENG_ISSUE_STAGES),
      severity: z.enum(["low", "medium", "high", "critical"]).nullable(),
      description: z.string().trim().max(8000).nullable(),
      steps_to_reproduce: z.string().trim().max(6000).nullable(),
      expected_behavior: z.string().trim().max(3000).nullable(),
      actual_behavior: z.string().trim().max(3000).nullable(),
      environment: z.string().trim().max(120).nullable(),
      branch_name: z.string().trim().max(200).nullable(),
      due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    })
    .safeParse({
      title: formData.get("title"),
      issue_type: issueType,
      priority: formData.get("priority") || "normal",
      status: formData.get("status") || "open",
      workflow_stage: formData.get("workflow_stage") || "backlog",
      severity: issueType === "bug" || issueType === "incident" ? opt(formData, "severity") : null,
      description: opt(formData, "description"),
      steps_to_reproduce: opt(formData, "steps_to_reproduce"),
      expected_behavior: opt(formData, "expected_behavior"),
      actual_behavior: opt(formData, "actual_behavior"),
      environment: opt(formData, "environment"),
      branch_name: opt(formData, "branch_name"),
      due_date: opt(formData, "due_date"),
    });
  if (!parsed.success) return { status: "error", message: "Check issue fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_issues").insert({
    ...parsed.data,
    github_issue_url: gh.value,
    commit_url: commit.value,
    project_id: optUuid(formData, "project_id"),
    assignee_id: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Issue saved." };
}

export async function updateEngIssueAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const id = optUuid(formData, "id");
  if (!id) return { status: "error", message: "Missing issue." };

  const parsed = z
    .object({
      status: z.enum(ENG_ISSUE_STATUSES),
      workflow_stage: z.enum(ENG_ISSUE_STAGES),
    })
    .safeParse({
      status: formData.get("status"),
      workflow_stage: formData.get("workflow_stage"),
    });
  if (!parsed.success) return { status: "error", message: "Invalid status or stage." };

  const done = parsed.data.status === "done" || parsed.data.workflow_stage === "released";
  const supabase = await createClient();
  const { error } = await supabase
    .from("eng_issues")
    .update({
      ...parsed.data,
      resolved_at: done ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Issue updated." };
}

/** Kept for backwards compatibility with older forms. */
export async function updateEngIssueStatusAction(
  prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const id = optUuid(formData, "id");
  const status = String(formData.get("status") ?? "");
  if (!id || !ENG_ISSUE_STATUSES.includes(status as (typeof ENG_ISSUE_STATUSES)[number])) {
    return { status: "error", message: "Missing status update." };
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("eng_issues")
    .update({
      status,
      resolved_at: status === "done" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  void prev;
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Status updated." };
}

export async function moveEngIssueStageAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const id = optUuid(formData, "id");
  const stage = String(formData.get("workflow_stage") ?? "");
  if (!id || !ENG_ISSUE_STAGES.includes(stage as (typeof ENG_ISSUE_STAGES)[number])) {
    return { status: "error", message: "Invalid stage." };
  }
  const statusFromStage: Record<string, string> = {
    backlog: "open",
    in_development: "in_progress",
    code_review: "in_review",
    testing: "in_review",
    staging: "in_review",
    released: "done",
  };
  const status = statusFromStage[stage] ?? "open";
  const supabase = await createClient();
  const { error } = await supabase
    .from("eng_issues")
    .update({
      workflow_stage: stage,
      status,
      resolved_at: stage === "released" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Moved." };
}

function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120) || "file";
}

export async function uploadEngAttachmentAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const issueId = optUuid(formData, "issue_id");
  const file = formData.get("file");
  if (!issueId) return { status: "error", message: "Missing issue." };
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Choose a file to attach." };
  }
  if (file.size > ENG_ATTACHMENT_MAX_BYTES) {
    return { status: "error", message: "File is larger than 10 MB." };
  }
  if (!ENG_ATTACHMENT_MIME_TYPES.includes(file.type)) {
    return { status: "error", message: "Allowed: images, PDF, text, JSON, CSV or ZIP." };
  }

  const supabase = await createClient();
  const path = `${issueId}/${randomUUID()}-${safeFileName(file.name)}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadError } = await supabase.storage
    .from(ENG_ATTACHMENT_BUCKET)
    .upload(path, buffer, { contentType: file.type, upsert: false });
  if (uploadError) return { status: "error", message: uploadError.message };

  const { error } = await supabase.from("eng_issue_attachments").insert({
    issue_id: issueId,
    storage_path: path,
    file_name: file.name.slice(0, 200),
    mime_type: file.type,
    size_bytes: file.size,
    uploaded_by: profile.id,
  });
  if (error) {
    await supabase.storage.from(ENG_ATTACHMENT_BUCKET).remove([path]);
    return { status: "error", message: dbErrorMessage(error.message) };
  }
  revalidateEng();
  return { status: "success", message: "Attachment uploaded." };
}

export async function deleteEngAttachmentAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const id = optUuid(formData, "id");
  if (!id) return { status: "error", message: "Missing attachment." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("eng_issue_attachments")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();
  const { error } = await supabase.from("eng_issue_attachments").delete().eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  if (row?.storage_path) {
    await supabase.storage.from(ENG_ATTACHMENT_BUCKET).remove([String(row.storage_path)]);
  }
  revalidateEng();
  return { status: "success", message: "Attachment removed." };
}

// ---------------------------------------------------------------------------
// Pull requests, deployments, releases, docs, health
// ---------------------------------------------------------------------------
export async function createEngPrAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const url = optionalUrl(opt(formData, "pr_url"));
  if (!url.ok) return { status: "error", message: "PR link must start with http(s)://" };
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      status: z.enum(["draft", "open", "in_review", "approved", "merged", "closed"]),
      review_notes: z.string().trim().max(4000).nullable(),
    })
    .safeParse({
      title: formData.get("title"),
      status: formData.get("status") || "open",
      review_notes: opt(formData, "review_notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check PR fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_pull_requests").insert({
    ...parsed.data,
    pr_url: url.value,
    project_id: optUuid(formData, "project_id"),
    author_id: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Pull request tracked." };
}

export async function createEngDeploymentAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const parsed = z
    .object({
      environment: z.enum(["development", "staging", "production"]),
      version_label: z.string().trim().max(80).nullable(),
      status: z.enum(["planned", "in_progress", "success", "failed", "rolled_back"]),
      notes: z.string().trim().max(4000).nullable(),
    })
    .safeParse({
      environment: formData.get("environment") || "production",
      version_label: opt(formData, "version_label"),
      status: formData.get("status") || "success",
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check deployment fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_deployments").insert({
    ...parsed.data,
    project_id: optUuid(formData, "project_id"),
    deployed_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Deployment recorded." };
}

export async function createEngReleaseAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const parsed = z
    .object({
      version: z.string().trim().min(1).max(80),
      changelog: z.string().trim().max(8000).nullable(),
    })
    .safeParse({
      version: formData.get("version"),
      changelog: opt(formData, "changelog"),
    });
  if (!parsed.success) return { status: "error", message: "Check release fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_releases").insert({
    ...parsed.data,
    project_id: optUuid(formData, "project_id"),
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Release recorded." };
}

export async function createEngDocAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const link = optionalUrl(opt(formData, "link"));
  if (!link.ok) return { status: "error", message: "Link must start with http(s)://" };
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      category: z.enum(ENG_DOC_CATEGORIES),
      body: z.string().trim().max(20000),
    })
    .safeParse({
      title: formData.get("title"),
      category: formData.get("category") || "guide",
      body: opt(formData, "body") ?? "",
    });
  if (!parsed.success) return { status: "error", message: "Check documentation fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_docs").insert({
    ...parsed.data,
    link: link.value,
    project_id: optUuid(formData, "project_id"),
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Documentation saved." };
}

export async function createEngHealthCheckAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const parsed = z
    .object({
      service_name: z.string().trim().min(1).max(120),
      status: z.enum(["healthy", "degraded", "down", "unknown"]),
      notes: z.string().trim().max(2000).nullable(),
    })
    .safeParse({
      service_name: formData.get("service_name"),
      status: formData.get("status") || "healthy",
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check health fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_health_checks").insert({
    ...parsed.data,
    checked_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateEng();
  return { status: "success", message: "Health check logged." };
}
