import "server-only";

import { createClient } from "@/lib/supabase/server";

export async function listEngProjects() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("eng_projects")
    .select("id, name, status, github_repo_url, description, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  return {
    projects: (data ?? []).map((p) => ({
      id: String(p.id),
      name: String(p.name),
      status: String(p.status ?? "active"),
      github_repo_url: p.github_repo_url == null ? null : String(p.github_repo_url),
      description: p.description == null ? null : String(p.description),
    })),
    error: error?.message ?? null,
  };
}
