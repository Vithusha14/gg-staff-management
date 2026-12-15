"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export type EngActionState = {
  status?: "success" | "error";
  message?: string;
};

async function engActor() {
  return requirePosition(["software_engineer"]);
}

function revalidateEng() {
  revalidatePath("/portal/engineering");
  revalidatePath("/portal/engineering/projects");
  revalidatePath("/portal/engineering/issues");
  revalidatePath("/portal/engineering/pull-requests");
  revalidatePath("/portal/engineering/deployments");
  revalidatePath("/portal/engineering/releases");
  revalidatePath("/portal/engineering/docs");
  revalidatePath("/portal/engineering/health");
  revalidatePath("/portal/engineering/reports");
}

export async function createEngProjectAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(200),
      description: z.string().trim().max(4000).optional().nullable(),
      status: z.enum(["planned", "active", "paused", "completed", "archived"]),
      github_repo_url: z.string().trim().max(500).optional().nullable(),
    })
    .safeParse({
      name: formData.get("name"),
      description: formData.get("description") || null,
      status: formData.get("status") || "active",
      github_repo_url: formData.get("github_repo_url") || null,
    });
  if (!parsed.success) return { status: "error", message: "Check project fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_projects").insert({
    ...parsed.data,
    github_repo_url: parsed.data.github_repo_url || null,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Project saved." };
}

export async function createEngIssueAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const projectRaw = String(formData.get("project_id") ?? "").trim();
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      issue_type: z.enum(["bug", "feature", "task", "chore", "incident"]),
      priority: z.enum(["low", "normal", "high", "urgent"]),
      status: z.enum(["open", "in_progress", "in_review", "blocked", "done", "cancelled"]),
      description: z.string().trim().max(8000).optional().nullable(),
      github_issue_url: z.string().trim().max(500).optional().nullable(),
      project_id: z.string().uuid().nullable(),
    })
    .safeParse({
      title: formData.get("title"),
      issue_type: formData.get("issue_type") || "task",
      priority: formData.get("priority") || "normal",
      status: formData.get("status") || "open",
      description: formData.get("description") || null,
      github_issue_url: formData.get("github_issue_url") || null,
      project_id: projectRaw || null,
    });
  if (!parsed.success) return { status: "error", message: "Check issue fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_issues").insert({
    ...parsed.data,
    github_issue_url: parsed.data.github_issue_url || null,
    assignee_id: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Issue saved." };
}

export async function updateEngIssueStatusAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  await engActor();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) return { status: "error", message: "Missing status update." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("eng_issues")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Status updated." };
}

export async function createEngPrAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const projectRaw = String(formData.get("project_id") ?? "").trim();
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      pr_url: z.string().trim().max(500).optional().nullable(),
      status: z.enum(["draft", "open", "in_review", "approved", "merged", "closed"]),
      review_notes: z.string().trim().max(4000).optional().nullable(),
      project_id: z.string().uuid().nullable(),
    })
    .safeParse({
      title: formData.get("title"),
      pr_url: formData.get("pr_url") || null,
      status: formData.get("status") || "open",
      review_notes: formData.get("review_notes") || null,
      project_id: projectRaw || null,
    });
  if (!parsed.success) return { status: "error", message: "Check PR fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_pull_requests").insert({
    ...parsed.data,
    pr_url: parsed.data.pr_url || null,
    author_id: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Pull request tracked." };
}

export async function createEngDeploymentAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const projectRaw = String(formData.get("project_id") ?? "").trim();
  const parsed = z
    .object({
      environment: z.enum(["development", "staging", "production"]),
      version_label: z.string().trim().max(80).optional().nullable(),
      status: z.enum(["planned", "in_progress", "success", "failed", "rolled_back"]),
      notes: z.string().trim().max(4000).optional().nullable(),
      project_id: z.string().uuid().nullable(),
    })
    .safeParse({
      environment: formData.get("environment") || "production",
      version_label: formData.get("version_label") || null,
      status: formData.get("status") || "success",
      notes: formData.get("notes") || null,
      project_id: projectRaw || null,
    });
  if (!parsed.success) return { status: "error", message: "Check deployment fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_deployments").insert({
    ...parsed.data,
    deployed_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Deployment recorded." };
}

export async function createEngReleaseAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const projectRaw = String(formData.get("project_id") ?? "").trim();
  const parsed = z
    .object({
      version: z.string().trim().min(1).max(80),
      changelog: z.string().trim().max(8000).optional().nullable(),
      project_id: z.string().uuid().nullable(),
    })
    .safeParse({
      version: formData.get("version"),
      changelog: formData.get("changelog") || null,
      project_id: projectRaw || null,
    });
  if (!parsed.success) return { status: "error", message: "Check release fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_releases").insert({
    ...parsed.data,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Release recorded." };
}

export async function createEngDocAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const profile = await engActor();
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      category: z.enum(["guide", "runbook", "architecture", "api", "changelog", "other"]),
      body: z.string().trim().max(20000).optional().nullable(),
      link: z.string().trim().max(500).optional().nullable(),
    })
    .safeParse({
      title: formData.get("title"),
      category: formData.get("category") || "guide",
      body: formData.get("body") || "",
      link: formData.get("link") || null,
    });
  if (!parsed.success) return { status: "error", message: "Check documentation fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_docs").insert({
    ...parsed.data,
    body: parsed.data.body || "",
    link: parsed.data.link || null,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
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
      notes: z.string().trim().max(2000).optional().nullable(),
    })
    .safeParse({
      service_name: formData.get("service_name"),
      status: formData.get("status") || "healthy",
      notes: formData.get("notes") || null,
    });
  if (!parsed.success) return { status: "error", message: "Check health fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("eng_health_checks").insert({
    ...parsed.data,
    checked_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateEng();
  return { status: "success", message: "Health check logged." };
}
