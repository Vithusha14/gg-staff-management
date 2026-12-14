import "server-only";

import { createClient } from "@/lib/supabase/server";
import { leadSchema, type Lead } from "@/lib/leads/types";

export type NewPortalLead = Lead & {
  destination: string | null;
  intake: string | null;
  pipeline_stage: string | null;
  student_user_id: string | null;
  lead_category: string | null;
};

export async function loadNewPortalLeads(opts?: {
  /** Staff: include own assigned portal leads + unassigned pool */
  staffId?: string;
  limit?: number;
}): Promise<
  | { ok: true; leads: NewPortalLead[] }
  | { ok: false; message: string }
> {
  const supabase = await createClient();
  const limit = opts?.limit ?? 100;

  let query = supabase
    .from("leads")
    .select("*")
    .eq("source", "student_portal")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (opts?.staffId) {
    query = query.or(`assigned_to.is.null,assigned_to.eq.${opts.staffId}`);
  }

  const { data, error } = await query;
  if (error) {
    console.error("load new portal leads failed", error.message);
    return { ok: false, message: "Could not load new student portal leads." };
  }

  const leads: NewPortalLead[] = [];
  for (const row of data ?? []) {
    const parsed = leadSchema.safeParse(row);
    if (!parsed.success) continue;
    const raw = row as Record<string, unknown>;
    leads.push({
      ...parsed.data,
      destination: raw.destination == null ? null : String(raw.destination),
      intake: raw.intake == null ? null : String(raw.intake),
      pipeline_stage: raw.pipeline_stage == null ? null : String(raw.pipeline_stage),
      student_user_id:
        raw.student_user_id == null ? null : String(raw.student_user_id),
      lead_category: raw.lead_category == null ? null : String(raw.lead_category),
    });
  }

  return { ok: true, leads };
}
