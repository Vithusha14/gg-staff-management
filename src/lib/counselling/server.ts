import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  counsellingRecordSchema,
  type CounsellingRecord,
} from "@/lib/counselling/types";

export async function getCounsellingRecords(search: string): Promise<
  | { ok: true; rows: CounsellingRecord[]; count: number }
  | { ok: false }
> {
  const supabase = await createClient();
  let query = supabase
    .from("counselling_records")
    .select(
      "id, lead_id, admission_id, counsellor_id, created_by, session_at, duration_minutes, summary, outcome, private_notes, created_at, updated_at",
      { count: "exact" },
    );
  const normalized = search
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s@+._-]/gu, " ")
    .replace(/[%_\\]/g, " ");
  if (normalized) {
    const pattern = `*${normalized}*`;
    query = query.or(`summary.ilike.${pattern},outcome.ilike.${pattern},private_notes.ilike.${pattern}`);
  }
  const { data, error, count } = await query
    .order("session_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("Counselling records query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  const parsed = counsellingRecordSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Counselling query returned invalid data.");
    return { ok: false };
  }
  return { ok: true, rows: parsed.data, count: count ?? 0 };
}

export async function getCounsellingRecord(id: string): Promise<CounsellingRecord | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("counselling_records")
    .select(
      "id, lead_id, admission_id, counsellor_id, created_by, session_at, duration_minutes, summary, outcome, private_notes, created_at, updated_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Counselling detail query failed.", error.code ?? "unknown");
    return null;
  }
  const parsed = counsellingRecordSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function getCounsellingFormOptions() {
  const supabase = await createClient();
  const [leadsResult, admissionsResult, staffResult] = await Promise.all([
    supabase.from("leads").select("id, student_name").order("created_at", { ascending: false }).limit(500),
    supabase.from("admissions").select("id, application_number, student_name").order("created_at", { ascending: false }).limit(500),
    supabase.from("profiles").select("id, first_name, last_name").eq("role", "staff").eq("employment_status", "active").order("first_name"),
  ]);
  if (leadsResult.error || admissionsResult.error || staffResult.error) {
    console.error(
      "Counselling form options failed.",
      leadsResult.error?.code ?? admissionsResult.error?.code ?? staffResult.error?.code ?? "unknown",
    );
    return { ok: false as const };
  }
  return {
    ok: true as const,
    leads: leadsResult.data ?? [],
    admissions: admissionsResult.data ?? [],
    staff: staffResult.data ?? [],
  };
}

export async function getCounsellingHistory(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, action, metadata, created_at")
    .eq("entity_type", "counselling_records")
    .eq("entity_id", id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("Counselling history query failed.", error.code ?? "unknown");
    return { ok: false as const, rows: [] };
  }
  return { ok: true as const, rows: data ?? [] };
}
