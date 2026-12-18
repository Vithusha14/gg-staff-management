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
import {
  mapShortlistRow,
  recordDetailViewActivity,
  recordExpressedInterest,
  recordFavouriteActivity,
  type ShortlistInterest,
} from "@/lib/student/interests";
import { ensureUniversityLogos } from "@/lib/courses/university-logos";
import { universityInterestId } from "@/lib/student/interest-ids";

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

export type ProgrammeShortlistItem = ShortlistInterest;

const SHORTLIST_SELECT =
  "id, programme_id, university, program, study_level, country, city, created_at, is_favourite, is_expressed, expressed_at, interest_scope";

function mapItems(data: Record<string, unknown>[] | null): ProgrammeShortlistItem[] {
  return (data ?? []).map((row) => mapShortlistRow(row));
}

export async function listProgrammeShortlistAction(): Promise<
  | {
      ok: true;
      ids: string[];
      favouriteIds: string[];
      expressedIds: string[];
      items: ProgrammeShortlistItem[];
      favourites: ProgrammeShortlistItem[];
      expressed: ProgrammeShortlistItem[];
    }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin", "student"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("programme_shortlist")
    .select(SHORTLIST_SELECT)
    .eq("user_id", actor.id)
    .order("created_at", { ascending: false });

  if (error) {
    // Pre-migration DBs without new columns
    const legacy = await supabase
      .from("programme_shortlist")
      .select(
        "id, programme_id, university, program, study_level, country, city, created_at",
      )
      .eq("user_id", actor.id)
      .order("created_at", { ascending: false });
    if (legacy.error) {
      return {
        ok: false,
        message: /relation|does not exist|schema cache/i.test(legacy.error.message)
          ? "Shortlist table missing. Run migration 20261214141000_programme_shortlist.sql."
          : "Could not load shortlist.",
      };
    }
    const items = mapItems(
      (legacy.data ?? []).map((row) => ({
        ...row,
        is_favourite: true,
        is_expressed: false,
        expressed_at: null,
        interest_scope: "course",
      })),
    );
    return {
      ok: true,
      items,
      favourites: items,
      expressed: [],
      ids: items.map((i) => i.programme_id),
      favouriteIds: items.map((i) => i.programme_id),
      expressedIds: [],
    };
  }

  const items = mapItems((data ?? []) as Record<string, unknown>[]);
  const favourites = items.filter((i) => i.is_favourite);
  const expressed = items.filter((i) => i.is_expressed);
  return {
    ok: true,
    items,
    favourites,
    expressed,
    ids: favourites.map((i) => i.programme_id),
    favouriteIds: favourites.map((i) => i.programme_id),
    expressedIds: expressed.map((i) => i.programme_id),
  };
}

/** Staff/HR/Admin: interests saved by a linked student for a lead. */
export async function listLeadStudentInterestsAction(
  leadId: string,
): Promise<
  | {
      ok: true;
      items: ProgrammeShortlistItem[];
      favourites: ProgrammeShortlistItem[];
      expressed: ProgrammeShortlistItem[];
      studentUserId: string | null;
    }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const id = String(leadId ?? "").trim();
  if (!id) return { ok: false, message: "Lead required." };

  const supabase = await createClient();
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, student_user_id, assigned_to")
    .eq("id", id)
    .maybeSingle();

  if (leadError || !lead) {
    return { ok: false, message: "Lead not found." };
  }
  if (actor.role === "staff" && lead.assigned_to !== actor.id) {
    return { ok: false, message: "Not your assigned lead." };
  }
  if (!lead.student_user_id) {
    return { ok: true, items: [], favourites: [], expressed: [], studentUserId: null };
  }

  const { data, error } = await supabase
    .from("programme_shortlist")
    .select(SHORTLIST_SELECT)
    .eq("user_id", lead.student_user_id)
    .order("created_at", { ascending: false });

  if (error) {
    const legacy = await supabase
      .from("programme_shortlist")
      .select(
        "id, programme_id, university, program, study_level, country, city, created_at",
      )
      .eq("user_id", lead.student_user_id)
      .order("created_at", { ascending: false });
    if (legacy.error) {
      return { ok: false, message: "Could not load student interests." };
    }
    const items = mapItems(
      (legacy.data ?? []).map((row) => ({
        ...row,
        is_favourite: true,
        is_expressed: false,
        expressed_at: null,
        interest_scope: "course",
      })),
    );
    return {
      ok: true,
      studentUserId: String(lead.student_user_id),
      items,
      favourites: items,
      expressed: [],
    };
  }

  const items = mapItems((data ?? []) as Record<string, unknown>[]);
  return {
    ok: true,
    studentUserId: String(lead.student_user_id),
    items,
    favourites: items.filter((i) => i.is_favourite),
    expressed: items.filter((i) => i.is_expressed),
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
    .select("id, is_favourite, is_expressed")
    .eq("user_id", actor.id)
    .eq("programme_id", id)
    .maybeSingle();

  if (existing?.is_favourite) {
    if (existing.is_expressed) {
      const { error } = await supabase
        .from("programme_shortlist")
        .update({ is_favourite: false })
        .eq("id", existing.id);
      if (error) return { ok: false, message: "Could not remove favourite." };
    } else {
      const { error } = await supabase
        .from("programme_shortlist")
        .delete()
        .eq("id", existing.id);
      if (error) return { ok: false, message: "Could not remove favourite." };
    }

    if (actor.role === "student") {
      await recordFavouriteActivity({
        studentUserId: actor.id,
        studentName: actor.fullName,
        change: {
          type: "removed",
          university: programme.university,
          program: programme.program,
          country: programme.country,
          scope: "course",
        },
      });
    }

    revalidateInterestPaths();
    return {
      ok: true,
      shortlisted: false,
      message:
        actor.role === "student"
          ? "Removed from Liked items."
          : "Removed from shortlist.",
    };
  }

  if (existing && !existing.is_favourite) {
    const { error } = await supabase
      .from("programme_shortlist")
      .update({ is_favourite: true })
      .eq("id", existing.id);
    if (error) return { ok: false, message: "Could not save favourite." };
  } else if (!existing) {
    const { error } = await supabase.from("programme_shortlist").insert({
      user_id: actor.id,
      programme_id: id,
      university: programme.university,
      program: programme.program,
      study_level: programme.study_level,
      country: programme.country,
      city: programme.city,
      snapshot: programme,
      is_favourite: true,
      is_expressed: false,
      interest_scope: "course",
    });

    if (error) {
      console.error("shortlist insert failed", error.message);
      if (error.code === "23505") {
        await supabase
          .from("programme_shortlist")
          .update({ is_favourite: true })
          .eq("user_id", actor.id)
          .eq("programme_id", id);
      } else if (/is_favourite|interest_scope|schema cache|column/i.test(error.message)) {
        // Pre-migration fallback
        const legacy = await supabase.from("programme_shortlist").insert({
          user_id: actor.id,
          programme_id: id,
          university: programme.university,
          program: programme.program,
          study_level: programme.study_level,
          country: programme.country,
          city: programme.city,
          snapshot: programme,
        });
        if (legacy.error && legacy.error.code !== "23505") {
          return {
            ok: false,
            message: /relation|does not exist/i.test(legacy.error.message)
              ? "Shortlist table missing. Run migration 20261214141000_programme_shortlist.sql."
              : "Could not save favourite.",
          };
        }
      } else {
        return { ok: false, message: "Could not save favourite." };
      }
    }
  }

  if (actor.role === "student") {
    await recordFavouriteActivity({
      studentUserId: actor.id,
      studentName: actor.fullName,
      change: {
        type: "added",
        university: programme.university,
        program: programme.program,
        country: programme.country,
        scope: "course",
      },
    });
  }

  revalidateInterestPaths();
  return {
    ok: true,
    shortlisted: true,
    message:
      actor.role === "student"
        ? "Saved to Liked items under My Interests."
        : "Added to shortlist.",
  };
}

export async function toggleUniversityFavouriteAction(input: {
  university: string;
  country: string;
  city?: string;
}): Promise<
  | { ok: true; shortlisted: boolean; message: string }
  | { ok: false; message: string }
> {
  const actor = await requireAnyRole(["student"]);
  const university = String(input.university ?? "").trim();
  if (!university) return { ok: false, message: "University required." };

  const id = universityInterestId(university);
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("programme_shortlist")
    .select("id, is_favourite, is_expressed")
    .eq("user_id", actor.id)
    .eq("programme_id", id)
    .maybeSingle();

  if (existing?.is_favourite) {
    if (existing.is_expressed) {
      await supabase
        .from("programme_shortlist")
        .update({ is_favourite: false })
        .eq("id", existing.id);
    } else {
      await supabase.from("programme_shortlist").delete().eq("id", existing.id);
    }
    await recordFavouriteActivity({
      studentUserId: actor.id,
      studentName: actor.fullName,
      change: {
        type: "removed",
        university,
        program: "",
        country: input.country,
        scope: "university",
      },
    });
    revalidateInterestPaths();
    return { ok: true, shortlisted: false, message: "University removed from Liked items." };
  }

  if (existing) {
    await supabase
      .from("programme_shortlist")
      .update({ is_favourite: true, interest_scope: "university" })
      .eq("id", existing.id);
  } else {
    const { error } = await supabase.from("programme_shortlist").insert({
      user_id: actor.id,
      programme_id: id,
      university,
      program: "",
      study_level: "",
      country: input.country,
      city: input.city ?? "",
      snapshot: { university, country: input.country, city: input.city ?? "" },
      is_favourite: true,
      is_expressed: false,
      interest_scope: "university",
    });
    if (error && error.code !== "23505") {
      return { ok: false, message: "Could not like university." };
    }
  }

  await recordFavouriteActivity({
    studentUserId: actor.id,
    studentName: actor.fullName,
    change: {
      type: "added",
      university,
      program: "",
      country: input.country,
      scope: "university",
    },
  });
  revalidateInterestPaths();
  return { ok: true, shortlisted: true, message: "University saved to Liked items." };
}

export async function expressProgrammeInterestAction(input: {
  id: string;
  university: string;
  program: string;
  study_level: string;
  country: string;
  city?: string;
  scope?: "course" | "university";
}): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const actor = await requireAnyRole(["student"]);
  const parsed = z
    .object({
      id: z.string().min(1),
      university: z.string().min(1).max(200),
      program: z.string().max(300),
      study_level: z.string().max(80),
      country: z.string().max(120),
      city: z.string().max(120).optional(),
      scope: z.enum(["course", "university"]).optional(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid interest." };
  }

  const scope = parsed.data.scope ?? (parsed.data.program ? "course" : "university");
  const programmeId =
    scope === "university"
      ? universityInterestId(parsed.data.university)
      : parsed.data.id;

  const supabase = await createClient();
  const now = new Date().toISOString();
  const { data: existing } = await supabase
    .from("programme_shortlist")
    .select("id, is_expressed")
    .eq("user_id", actor.id)
    .eq("programme_id", programmeId)
    .maybeSingle();

  if (existing?.is_expressed) {
    return { ok: true, message: "Already marked as Expressed Interest." };
  }

  if (existing) {
    const { error } = await supabase
      .from("programme_shortlist")
      .update({
        is_expressed: true,
        expressed_at: now,
        interest_scope: scope,
        university: parsed.data.university,
        program: parsed.data.program,
        study_level: parsed.data.study_level,
        country: parsed.data.country,
        city: parsed.data.city ?? "",
      })
      .eq("id", existing.id);
    if (error) return { ok: false, message: "Could not save Express Interest." };
  } else {
    const { error } = await supabase.from("programme_shortlist").insert({
      user_id: actor.id,
      programme_id: programmeId,
      university: parsed.data.university,
      program: parsed.data.program,
      study_level: parsed.data.study_level,
      country: parsed.data.country,
      city: parsed.data.city ?? "",
      snapshot: parsed.data,
      is_favourite: false,
      is_expressed: true,
      expressed_at: now,
      interest_scope: scope,
    });
    if (error) {
      if (error.code === "23505") {
        await supabase
          .from("programme_shortlist")
          .update({
            is_expressed: true,
            expressed_at: now,
            interest_scope: scope,
          })
          .eq("user_id", actor.id)
          .eq("programme_id", programmeId);
      } else {
        return { ok: false, message: "Could not save Express Interest." };
      }
    }
  }

  await recordExpressedInterest({
    studentUserId: actor.id,
    studentName: actor.fullName,
    item: {
      university: parsed.data.university,
      program: parsed.data.program,
      country: parsed.data.country,
      study_level: parsed.data.study_level,
      scope,
    },
  });

  revalidateInterestPaths();
  return {
    ok: true,
    message: "Express Interest submitted. Your lead profile was updated for staff.",
  };
}

export async function removeExpressedInterestAction(input: {
  programmeId: string;
}): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const actor = await requireAnyRole(["student"]);
  const programmeId = String(input.programmeId ?? "").trim();
  if (!programmeId) return { ok: false, message: "Interest required." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("programme_shortlist")
    .select("*")
    .eq("user_id", actor.id)
    .eq("programme_id", programmeId)
    .maybeSingle();

  if (!existing) return { ok: false, message: "Interest not found." };

  const row = mapShortlistRow(existing as Record<string, unknown>);
  if (row.is_favourite) {
    const { error } = await supabase
      .from("programme_shortlist")
      .update({ is_expressed: false, expressed_at: null })
      .eq("id", row.id);
    if (error) return { ok: false, message: "Could not remove expressed interest." };
  } else {
    const { error } = await supabase.from("programme_shortlist").delete().eq("id", row.id);
    if (error) return { ok: false, message: "Could not remove expressed interest." };
  }

  await recordExpressedInterest({
    studentUserId: actor.id,
    studentName: actor.fullName,
    removed: true,
    item: {
      university: row.university,
      program: row.program,
      country: row.country,
      study_level: row.study_level,
      scope: row.interest_scope,
    },
  });

  revalidateInterestPaths();
  return { ok: true, message: "Expressed interest removed." };
}

export async function trackProgrammeDetailViewAction(input: {
  id: string;
  university: string;
  program: string;
  country: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const actor = await requireAnyRole(["student"]);
  const parsed = z
    .object({
      id: z.string().min(1),
      university: z.string().min(1),
      program: z.string().min(1),
      country: z.string(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid programme." };

  const supabase = await createClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: lead } = await supabase
    .from("leads")
    .select("id")
    .eq("student_user_id", actor.id)
    .maybeSingle();
  if (!lead) return { ok: true };

  const marker = `viewed details for: ${parsed.data.program} at ${parsed.data.university}`;
  const { data: recent } = await supabase
    .from("lead_followups")
    .select("id, notes")
    .eq("lead_id", lead.id)
    .eq("outcome", "student_detail_viewed")
    .gte("created_at", since)
    .limit(20);

  const already = (recent ?? []).some((row) =>
    String(row.notes ?? "")
      .toLowerCase()
      .includes(marker.toLowerCase()),
  );
  if (already) return { ok: true };

  await recordDetailViewActivity({
    studentUserId: actor.id,
    studentName: actor.fullName,
    university: parsed.data.university,
    program: parsed.data.program,
    country: parsed.data.country,
  });

  return { ok: true };
}

const logoSeedSchema = z.object({
  name: z.string().trim().min(2).max(160),
  country: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  website: z.string().trim().max(300).optional().default(""),
});

export async function ensureUniversityLogosAction(input: unknown): Promise<
  { ok: true; logos: Record<string, string>; covers: Record<string, string> } | { ok: false }
> {
  await requireAnyRole(["staff", "hr_manager", "admin", "student"]);
  const parsed = z.array(logoSeedSchema).max(4).safeParse(input);
  if (!parsed.success) return { ok: false };
  const images = await ensureUniversityLogos(parsed.data);
  return { ok: true, logos: images.logos, covers: images.covers };
}

function revalidateInterestPaths() {
  revalidatePath("/staff/course-finder");
  revalidatePath("/hr/course-finder");
  revalidatePath("/admin/course-finder");
  revalidatePath("/student/course-finder");
  revalidatePath("/student/interests");
  revalidatePath("/student/dashboard");
  revalidatePath("/staff/leads/centre");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/staff/leads");
  revalidatePath("/admin/leads");
}
