import "server-only";

import { admissionSchema, type Admission } from "@/lib/admissions/types";
import { createClient } from "@/lib/supabase/server";

export type AdmissionFilters = {
  search: string;
  status: string;
  page: number;
  pageSize: number;
};

function safeSearchValue(value: string) {
  return value
    .trim()
    .slice(0, 100)
    .replace(/[^\p{L}\p{N}\s@+._-]/gu, " ")
    .replace(/[%_\\]/g, " ");
}

export async function getAdmissions(filters: AdmissionFilters): Promise<
  | { ok: true; rows: Admission[]; count: number }
  | { ok: false }
> {
  const supabase = await createClient();
  let query = supabase
    .from("admissions")
    .select(
      "id, application_number, lead_id, student_name, student_email, student_phone, program, status, managed_by, created_at, updated_at",
      { count: "exact" },
    );

  if (
    [
      "applied",
      "documents_pending",
      "under_review",
      "accepted",
      "rejected",
      "enrolled",
      "withdrawn",
    ].includes(filters.status)
  ) {
    query = query.eq("status", filters.status);
  }
  const search = safeSearchValue(filters.search);
  if (search) {
    const pattern = `*${search}*`;
    query = query.or(
      `application_number.ilike.${pattern},student_name.ilike.${pattern},student_email.ilike.${pattern},student_phone.ilike.${pattern},program.ilike.${pattern}`,
    );
  }

  const from = (filters.page - 1) * filters.pageSize;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, from + filters.pageSize - 1);

  if (error) {
    console.error("Admissions query failed.", error.code ?? "unknown");
    return { ok: false };
  }
  const parsed = admissionSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Admissions query returned invalid data.");
    return { ok: false };
  }
  return { ok: true, rows: parsed.data, count: count ?? 0 };
}

export async function getAdmission(id: string): Promise<Admission | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admissions")
    .select(
      "id, application_number, lead_id, student_name, student_email, student_phone, program, status, managed_by, created_at, updated_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Admission detail query failed.", error.code ?? "unknown");
    return null;
  }
  const parsed = admissionSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function getAdmissionFormOptions() {
  const supabase = await createClient();
  const [leadsResult, staffResult] = await Promise.all([
    supabase
      .from("leads")
      .select("id, student_name, student_email")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("profiles")
      .select("id, first_name, last_name")
      .eq("role", "staff")
      .eq("employment_status", "active")
      .order("first_name"),
  ]);
  if (leadsResult.error || staffResult.error) {
    console.error(
      "Admission form options failed.",
      leadsResult.error?.code ?? staffResult.error?.code ?? "unknown",
    );
    return { ok: false as const };
  }
  return {
    ok: true as const,
    leads: leadsResult.data ?? [],
    staff: staffResult.data ?? [],
  };
}

export async function getAdmissionHistory(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, action, metadata, created_at")
    .eq("entity_type", "admissions")
    .eq("entity_id", id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("Admission history query failed.", error.code ?? "unknown");
    return { ok: false as const, rows: [] };
  }
  return { ok: true as const, rows: data ?? [] };
}

export async function getAdmissionMetrics() {
  const supabase = await createClient();
  const [all, ...statuses] = await Promise.all([
    supabase.from("admissions").select("id", { count: "exact", head: true }),
    ...(
      [
        "applied",
        "documents_pending",
        "under_review",
        "accepted",
        "rejected",
        "enrolled",
        "withdrawn",
      ] as const
    ).map((status) =>
      supabase
        .from("admissions")
        .select("id", { count: "exact", head: true })
        .eq("status", status),
    ),
  ]);
  const error = [all, ...statuses].find((result) => result.error)?.error;
  if (error) {
    console.error("Admission metrics query failed.", error.code ?? "unknown");
    return { ok: false as const };
  }
  return {
    ok: true as const,
    total: all.count ?? 0,
    statuses: [
      "applied",
      "documents_pending",
      "under_review",
      "accepted",
      "rejected",
      "enrolled",
      "withdrawn",
    ].map((status, index) => ({ status, count: statuses[index]?.count ?? 0 })),
  };
}
