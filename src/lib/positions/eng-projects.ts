import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type EngProject = {
  id: string;
  name: string;
  status: string;
  priority: string;
  workflow_stage: string;
  progress_percent: number;
  description: string | null;
  objective: string | null;
  requirements: string | null;
  github_repo_url: string | null;
  start_date: string | null;
  expected_end_date: string | null;
  updated_at: string | null;
};

export type EngMember = {
  project_id: string;
  profile_id: string;
  member_role: string;
  name: string;
};

export async function listEngProjects() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_projects")
    .select(
      "id, name, status, priority, workflow_stage, progress_percent, description, objective, requirements, github_repo_url, start_date, expected_end_date, updated_at",
    )
    .order("updated_at", { ascending: false })
    .limit(100);

  const projects: EngProject[] = (data ?? []).map((p) => ({
    id: String(p.id),
    name: String(p.name),
    status: String(p.status ?? "active"),
    priority: String(p.priority ?? "normal"),
    workflow_stage: String(p.workflow_stage ?? "planning"),
    progress_percent: Number(p.progress_percent ?? 0),
    description: p.description == null ? null : String(p.description),
    objective: p.objective == null ? null : String(p.objective),
    requirements: p.requirements == null ? null : String(p.requirements),
    github_repo_url: p.github_repo_url == null ? null : String(p.github_repo_url),
    start_date: p.start_date == null ? null : String(p.start_date),
    expected_end_date: p.expected_end_date == null ? null : String(p.expected_end_date),
    updated_at: p.updated_at == null ? null : String(p.updated_at),
  }));

  return { projects, error: error?.message ?? null };
}

/** Active employees that can be added to a project (server-side lookup; names only). */
export async function listEngMemberCandidates() {
  const admin = createAdminClient();
  if (!admin) return [] as { id: string; name: string }[];
  const { data } = await admin
    .from("profiles")
    .select("id, first_name, last_name, position_code")
    .in("role", ["staff", "hr_manager", "admin"])
    .eq("employment_status", "active")
    .order("first_name", { ascending: true })
    .limit(200);
  return (data ?? []).map((p) => ({
    id: String(p.id),
    name: [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Unnamed",
  }));
}

export async function listEngMembers(projectIds: string[]) {
  if (projectIds.length === 0) return [] as EngMember[];
  const supabase = await createClient();
  const { data } = await supabase
    .from("eng_project_members")
    .select("project_id, profile_id, member_role")
    .in("project_id", projectIds);
  const rows = data ?? [];
  if (rows.length === 0) return [] as EngMember[];

  const names = new Map<string, string>();
  const admin = createAdminClient();
  if (admin) {
    const { data: people } = await admin
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", [...new Set(rows.map((r) => String(r.profile_id)))]);
    for (const p of people ?? []) {
      names.set(
        String(p.id),
        [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Unnamed",
      );
    }
  }
  return rows.map((r) => ({
    project_id: String(r.project_id),
    profile_id: String(r.profile_id),
    member_role: String(r.member_role ?? "developer"),
    name: names.get(String(r.profile_id)) ?? "Team member",
  }));
}
