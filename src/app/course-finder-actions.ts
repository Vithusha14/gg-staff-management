"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import type {
  Programme,
  ProgrammeQuotationItem,
  SavedQuotation,
} from "@/lib/courses/types";

export type QuoteActionResult =
  | { ok: true; id: string; message: string }
  | { ok: false; message: string };

const itemSchema = z.object({
  programme_id: z.string().min(1),
  university: z.string(),
  city: z.string(),
  country: z.string(),
  program: z.string(),
  study_level: z.string(),
  duration: z.string(),
  tuition_label: z.string(),
  intake: z.string(),
  ielts: z.string(),
  entry_requirements: z.string(),
});

export async function saveProgrammeQuotationAction(input: {
  studentName: string;
  message?: string;
  items: ProgrammeQuotationItem[];
}): Promise<QuoteActionResult> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);

  const parsed = z
    .object({
      studentName: z.string().trim().min(1, "Enter the student name.").max(160),
      message: z.string().trim().max(2000).optional(),
      items: z.array(itemSchema).min(1, "Select at least one programme."),
    })
    .safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Invalid quotation.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("programme_quotations")
    .insert({
      student_name: parsed.data.studentName,
      message: parsed.data.message || null,
      prepared_by: actor.id,
      items: parsed.data.items,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("save programme quotation failed", error?.message);
    return {
      ok: false,
      message: /relation|does not exist|schema cache|programme_quotations/i.test(
        error?.message ?? "",
      )
        ? "Quotations table missing. Run migration 20261214140000_course_finder_quotations.sql."
        : "Could not save quotation. Try again.",
    };
  }

  revalidatePath("/staff/course-finder");
  revalidatePath("/hr/course-finder");
  revalidatePath("/admin/course-finder");

  return { ok: true, id: String(data.id), message: "Quotation saved." };
}

export async function listMyQuotationsAction(): Promise<{
  ok: true;
  rows: SavedQuotation[];
} | { ok: false; message: string }> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const supabase = await createClient();

  let query = supabase
    .from("programme_quotations")
    .select("id, student_name, message, prepared_by, items, created_at")
    .order("created_at", { ascending: false })
    .limit(30);

  if (actor.role === "staff") {
    query = query.eq("prepared_by", actor.id);
  }

  const { data, error } = await query;
  if (error) {
    return {
      ok: false,
      message: /relation|does not exist|schema cache/i.test(error.message)
        ? "Quotations table missing. Run migration 20261214140000_course_finder_quotations.sql."
        : "Could not load quotations.",
    };
  }

  return {
    ok: true,
    rows: (data ?? []).map((row) => ({
      id: String(row.id),
      student_name: String(row.student_name),
      message: row.message == null ? null : String(row.message),
      prepared_by: String(row.prepared_by),
      created_at: String(row.created_at),
      items: Array.isArray(row.items)
        ? (row.items as ProgrammeQuotationItem[])
        : [],
    })),
  };
}

export async function getQuotationAction(
  id: string,
): Promise<{ ok: true; row: SavedQuotation } | { ok: false; message: string }> {
  await requireAnyRole(["staff", "hr_manager", "admin"]);
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Invalid quotation." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("programme_quotations")
    .select("id, student_name, message, prepared_by, items, created_at")
    .eq("id", parsed.data)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, message: "Quotation not found." };
  }

  return {
    ok: true,
    row: {
      id: String(data.id),
      student_name: String(data.student_name),
      message: data.message == null ? null : String(data.message),
      prepared_by: String(data.prepared_by),
      created_at: String(data.created_at),
      items: Array.isArray(data.items)
        ? (data.items as ProgrammeQuotationItem[])
        : [],
    },
  };
}

export async function searchLeadsForAssignAction(query: string): Promise<{
  ok: true;
  rows: Array<{ id: string; student_name: string; student_email: string | null; student_phone: string | null }>;
} | { ok: false; message: string }> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const q = query.trim();
  if (q.length < 2) return { ok: true, rows: [] };

  const supabase = await createClient();
  const pattern = `%${q.replace(/%/g, "")}%`;
  let req = supabase
    .from("leads")
    .select("id, student_name, student_email, student_phone")
    .or(
      `student_name.ilike.${pattern},student_email.ilike.${pattern},student_phone.ilike.${pattern}`,
    )
    .limit(12);

  if (actor.role === "staff") {
    req = req.eq("assigned_to", actor.id);
  }

  const { data, error } = await req;
  if (error) {
    return { ok: false, message: "Could not search leads." };
  }

  return {
    ok: true,
    rows: (data ?? []).map((row) => ({
      id: String(row.id),
      student_name: String(row.student_name ?? "Lead"),
      student_email: row.student_email == null ? null : String(row.student_email),
      student_phone: row.student_phone == null ? null : String(row.student_phone),
    })),
  };
}

export async function assignProgrammesToLeadAction(input: {
  leadId: string;
  programmes: Array<{ university: string; program: string; study_level: string }>;
}): Promise<QuoteActionResult> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      programmes: z
        .array(
          z.object({
            university: z.string(),
            program: z.string(),
            study_level: z.string(),
          }),
        )
        .min(1),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: "Invalid assign request." };
  }

  const supabase = await createClient();
  let leadQuery = supabase
    .from("leads")
    .select("id")
    .eq("id", parsed.data.leadId);
  if (actor.role === "staff") {
    leadQuery = leadQuery.eq("assigned_to", actor.id);
  }
  const { data: lead, error: leadError } = await leadQuery.maybeSingle();
  if (leadError || !lead) {
    return { ok: false, message: "Lead not found or not assigned to you." };
  }

  const note = [
    "[Courses] Shortlisted from Course Finder:",
    ...parsed.data.programmes.map(
      (p) => `• ${p.program} — ${p.university} (${p.study_level})`,
    ),
  ].join("\n");

  const { error } = await supabase.from("lead_followups").insert({
    lead_id: parsed.data.leadId,
    author_id: actor.id,
    interaction_type: "note",
    notes: note,
    outcome: "course_shortlist",
  });

  if (error) {
    console.error("assign programmes to lead failed", error.message);
    return { ok: false, message: "Could not add programmes to the lead shortlist." };
  }

  revalidatePath("/staff/leads/centre");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/admin/leads/centre");
  return {
    ok: true,
    id: parsed.data.leadId,
    message: `Added ${parsed.data.programmes.length} programme(s) to the lead shortlist.`,
  };
}

export async function listProgrammeShortlistAction(): Promise<
  | { ok: true; ids: string[] }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("programme_shortlist")
    .select("programme_id")
    .eq("user_id", actor.id)
    .order("created_at", { ascending: false });

  if (error) {
    return {
      ok: false,
      message: /relation|does not exist|schema cache/i.test(error.message)
        ? "Shortlist table missing. Run migration 20261214141000_programme_shortlist.sql."
        : "Could not load shortlist.",
    };
  }

  return {
    ok: true,
    ids: (data ?? []).map((row) => String(row.programme_id)),
  };
}

export async function toggleProgrammeShortlistAction(
  programme: Pick<
    Programme,
    | "id"
    | "university"
    | "program"
    | "study_level"
    | "country"
    | "city"
    | "duration"
    | "intake"
    | "tuition_amount"
    | "currency"
    | "ielts"
    | "field"
  >,
): Promise<
  | { ok: true; shortlisted: boolean; message: string }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);
  const id = String(programme.id ?? "").trim();
  if (!id) return { ok: false, message: "Programme required." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("programme_shortlist")
    .select("id")
    .eq("user_id", actor.id)
    .eq("programme_id", id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("programme_shortlist")
      .delete()
      .eq("id", existing.id);
    if (error) {
      return { ok: false, message: "Could not remove from shortlist." };
    }
    revalidatePath("/staff/course-finder");
    revalidatePath("/hr/course-finder");
    revalidatePath("/admin/course-finder");
    revalidatePath("/student/course-finder");
    return { ok: true, shortlisted: false, message: "Removed from shortlist." };
  }

  const { error } = await supabase.from("programme_shortlist").insert({
    user_id: actor.id,
    programme_id: id,
    university: programme.university,
    program: programme.program,
    study_level: programme.study_level,
    country: programme.country,
    city: programme.city,
    snapshot: programme,
  });

  if (error) {
    console.error("shortlist insert failed", error.message);
    return {
      ok: false,
      message: /relation|does not exist|schema cache/i.test(error.message)
        ? "Shortlist table missing. Run migration 20261214141000_programme_shortlist.sql."
        : "Could not save shortlist.",
    };
  }

  revalidatePath("/staff/course-finder");
  revalidatePath("/hr/course-finder");
  revalidatePath("/admin/course-finder");
  revalidatePath("/student/course-finder");
  return { ok: true, shortlisted: true, message: "Added to shortlist." };
}
