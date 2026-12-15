import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ShortlistInterest = {
  id: string;
  programme_id: string;
  university: string;
  program: string;
  study_level: string;
  country: string;
  city: string;
  created_at: string;
  is_favourite: boolean;
  is_expressed: boolean;
  expressed_at: string | null;
  interest_scope: "course" | "university";
};

export type InterestActivityKind =
  | "favourite_added"
  | "favourite_removed"
  | "expressed"
  | "expressed_removed"
  | "detail_viewed"
  | "interest_changed";

const OUTCOME_BY_KIND: Record<InterestActivityKind, string> = {
  favourite_added: "student_favourite_added",
  favourite_removed: "student_favourite_removed",
  expressed: "student_interest_expressed",
  expressed_removed: "student_interest_expressed_removed",
  detail_viewed: "student_detail_viewed",
  interest_changed: "student_interest_changed",
};

export { universityInterestId } from "@/lib/student/interest-ids";

function summarizeInterests(rows: ShortlistInterest[]) {
  const courses = rows.map((r) => r.program.trim()).filter(Boolean);
  const universities = [
    ...new Set(rows.map((r) => r.university.trim()).filter(Boolean)),
  ];
  const countries = [
    ...new Set(rows.map((r) => r.country.trim()).filter(Boolean)),
  ];

  const courseInterest =
    courses.length === 0
      ? universities.length
        ? universities.slice(0, 3).join("; ")
        : null
      : courses.length <= 3
        ? courses.join("; ")
        : `${courses.slice(0, 3).join("; ")} (+${courses.length - 3} more)`;

  const destination =
    countries.length === 0
      ? null
      : countries.length <= 4
        ? countries.join(", ")
        : `${countries.slice(0, 4).join(", ")} (+${countries.length - 4} more)`;

  return {
    courseInterest,
    destination,
    universities,
    courses,
    countries,
    count: rows.length,
  };
}

type DbClient =
  | NonNullable<ReturnType<typeof createAdminClient>>
  | Awaited<ReturnType<typeof createClient>>;

async function loadShortlist(
  writer: DbClient,
  studentUserId: string,
): Promise<ShortlistInterest[]> {
  const { data, error } = await writer
    .from("programme_shortlist")
    .select(
      "id, programme_id, university, program, study_level, country, city, created_at, is_favourite, is_expressed, expressed_at, interest_scope",
    )
    .eq("user_id", studentUserId)
    .order("created_at", { ascending: false });

  if (error) {
    // Older DBs without new columns — fall back.
    const legacy = await writer
      .from("programme_shortlist")
      .select(
        "id, programme_id, university, program, study_level, country, city, created_at",
      )
      .eq("user_id", studentUserId)
      .order("created_at", { ascending: false });
    if (legacy.error) throw new Error(legacy.error.message);
    return (legacy.data ?? []).map((row) => ({
      id: String(row.id),
      programme_id: String(row.programme_id),
      university: String(row.university ?? ""),
      program: String(row.program ?? ""),
      study_level: String(row.study_level ?? ""),
      country: String(row.country ?? ""),
      city: String(row.city ?? ""),
      created_at: String(row.created_at),
      is_favourite: true,
      is_expressed: false,
      expressed_at: null,
      interest_scope: "course" as const,
    }));
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    programme_id: String(row.programme_id),
    university: String(row.university ?? ""),
    program: String(row.program ?? ""),
    study_level: String(row.study_level ?? ""),
    country: String(row.country ?? ""),
    city: String(row.city ?? ""),
    created_at: String(row.created_at),
    is_favourite: row.is_favourite !== false,
    is_expressed: row.is_expressed === true,
    expressed_at: row.expressed_at == null ? null : String(row.expressed_at),
    interest_scope:
      row.interest_scope === "university" ? "university" : "course",
  }));
}

async function notifyStakeholders(input: {
  writer: DbClient;
  assignedTo: string | null;
  actorId: string;
  title: string;
  body: string;
}) {
  const recipients = new Set<string>();
  if (input.assignedTo) recipients.add(input.assignedTo);

  const { data: managers } = await input.writer
    .from("profiles")
    .select("id, role")
    .in("role", ["hr_manager", "admin"]);

  for (const row of managers ?? []) {
    if (row.id) recipients.add(String(row.id));
  }

  recipients.delete(input.actorId);

  for (const userId of recipients) {
    await input.writer.from("notifications").insert({
      user_id: userId,
      created_by: input.actorId,
      notification_type: "student_portal",
      title: input.title,
      body: input.body,
    });
  }
}

/**
 * Favourite like/unlike: activity only (no lead field overwrite, no notifications).
 */
export async function recordFavouriteActivity(input: {
  studentUserId: string;
  studentName: string;
  change: {
    type: "added" | "removed";
    university: string;
    program: string;
    country: string;
    scope: "course" | "university";
  };
}): Promise<{ ok: true } | { ok: false; message: string }> {
  return recordInterestEvent({
    studentUserId: input.studentUserId,
    studentName: input.studentName,
    kind:
      input.change.type === "added" ? "favourite_added" : "favourite_removed",
    item: input.change,
    updateLeadFromExpressed: false,
    notify: false,
  });
}

/**
 * Express Interest: update lead university/course/country/type/date + notify staff/HR/admin.
 */
export async function recordExpressedInterest(input: {
  studentUserId: string;
  studentName: string;
  item: {
    university: string;
    program: string;
    country: string;
    study_level?: string;
    scope: "course" | "university";
  };
  removed?: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  return recordInterestEvent({
    studentUserId: input.studentUserId,
    studentName: input.studentName,
    kind: input.removed ? "expressed_removed" : "expressed",
    item: {
      university: input.item.university,
      program: input.item.program,
      country: input.item.country,
      study_level: input.item.study_level,
      scope: input.item.scope,
    },
    updateLeadFromExpressed: true,
    notify: true,
  });
}

/**
 * Detail view — activity only, deduped by caller; never notifies.
 */
export async function recordDetailViewActivity(input: {
  studentUserId: string;
  studentName: string;
  university: string;
  program: string;
  country: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  return recordInterestEvent({
    studentUserId: input.studentUserId,
    studentName: input.studentName,
    kind: "detail_viewed",
    item: {
      university: input.university,
      program: input.program,
      country: input.country,
      scope: "course",
    },
    updateLeadFromExpressed: false,
    notify: false,
  });
}

/** @deprecated Prefer recordFavouriteActivity / recordExpressedInterest */
export async function syncStudentInterestsToLead(input: {
  studentUserId: string;
  studentName: string;
  change:
    | { type: "added"; university: string; program: string; country: string }
    | { type: "removed"; university: string; program: string; country: string };
}): Promise<{ ok: true } | { ok: false; message: string }> {
  return recordFavouriteActivity({
    studentUserId: input.studentUserId,
    studentName: input.studentName,
    change: {
      type: input.change.type,
      university: input.change.university,
      program: input.change.program,
      country: input.change.country,
      scope: "course",
    },
  });
}

async function recordInterestEvent(input: {
  studentUserId: string;
  studentName: string;
  kind: InterestActivityKind;
  item: {
    university: string;
    program: string;
    country: string;
    study_level?: string;
    scope: "course" | "university";
  };
  updateLeadFromExpressed: boolean;
  notify: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createClient();
  const admin = createAdminClient();
  const writer = admin ?? supabase;

  const { data: lead, error: leadError } = await writer
    .from("leads")
    .select(
      "id, assigned_to, course_interest, destination, university, student_name, student_interest_type, student_interest_submitted_at, study_level",
    )
    .eq("student_user_id", input.studentUserId)
    .maybeSingle();

  if (leadError) {
    console.error("interest event lead lookup failed", leadError.message);
    return { ok: false, message: leadError.message };
  }
  if (!lead) {
    return { ok: true };
  }

  let rows: ShortlistInterest[] = [];
  try {
    rows = await loadShortlist(writer, input.studentUserId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Shortlist load failed";
    console.error("interest event shortlist failed", message);
    return { ok: false, message };
  }

  const expressed = rows.filter((r) => r.is_expressed);
  const favourites = rows.filter((r) => r.is_favourite);
  const previousCourse = lead.course_interest ?? null;
  const previousDestination = lead.destination ?? null;
  const previousUniversity = (lead.university as string | null) ?? null;
  const previousType = (lead.student_interest_type as string | null) ?? null;

  const primary = expressed[0] ?? null;
  const expressedSummary = summarizeInterests(expressed);

  const nextCourse = primary
    ? primary.program || primary.university || expressedSummary.courseInterest
    : null;
  const nextDestination = primary
    ? primary.country || expressedSummary.destination
    : expressedSummary.destination;
  const nextUniversity = primary ? primary.university : null;
  const nextStudyLevel = primary?.study_level || null;
  const nextType = primary
    ? primary.interest_scope === "university"
      ? "university"
      : "course"
    : null;
  const nextSubmittedAt = primary?.expressed_at ?? null;

  const fieldsChanged =
    input.updateLeadFromExpressed &&
    (previousCourse !== (nextCourse || null) ||
      previousDestination !== (nextDestination || null) ||
      previousUniversity !== (nextUniversity || null) ||
      previousType !== nextType);

  if (input.updateLeadFromExpressed && (fieldsChanged || input.kind === "expressed")) {
    const submittedAt = nextSubmittedAt || new Date().toISOString();
    if (admin) {
      const { error: updateError } = await admin
        .from("leads")
        .update({
          course_interest: nextCourse || null,
          destination: nextDestination || null,
          university: nextUniversity || null,
          study_level: nextStudyLevel,
          student_interest_type: nextType,
          student_interest_submitted_at: expressed.length ? submittedAt : null,
        })
        .eq("id", lead.id);
      if (updateError) {
        console.error("expressed interest lead update failed", updateError.message);
        return { ok: false, message: updateError.message };
      }
    } else {
      const { error: rpcError } = await supabase.rpc(
        "apply_student_expressed_interest",
        {
          p_course_interest: nextCourse,
          p_destination: nextDestination,
          p_university: nextUniversity,
          p_study_level: nextStudyLevel,
          p_interest_type: nextType,
          p_submitted_at: expressed.length ? submittedAt : null,
        },
      );
      if (rpcError) {
        // Fallback to summary RPC if new function not migrated yet.
        const { error: summaryError } = await supabase.rpc(
          "apply_student_interest_summary",
          {
            p_course_interest: nextCourse,
            p_destination: nextDestination,
          },
        );
        if (summaryError) {
          console.error("expressed interest rpc failed", rpcError.message);
          return { ok: false, message: rpcError.message };
        }
      }
    }
  }

  const itemLabel =
    input.item.scope === "university"
      ? `University: ${input.item.university}${
          input.item.country ? ` (${input.item.country})` : ""
        }`
      : `${input.item.program || "Programme"} at ${input.item.university}${
          input.item.country ? ` (${input.item.country})` : ""
        }`;

  const actionPhrase =
    input.kind === "favourite_added"
      ? "liked / favourited"
      : input.kind === "favourite_removed"
        ? "removed favourite"
        : input.kind === "expressed"
          ? "expressed interest in"
          : input.kind === "expressed_removed"
            ? "removed expressed interest in"
            : input.kind === "detail_viewed"
              ? "viewed details for"
              : "updated interest for";

  const notes = [
    `Student ${actionPhrase}: ${itemLabel}.`,
    `Interest type: ${input.item.scope}.`,
    `Previous university: ${previousUniversity || "—"}.`,
    `New university: ${(input.updateLeadFromExpressed ? nextUniversity : previousUniversity) || "—"}.`,
    `Previous course interest: ${previousCourse || "—"}.`,
    `New course interest: ${(input.updateLeadFromExpressed ? nextCourse : previousCourse) || "—"}.`,
    `Previous destination: ${previousDestination || "—"}.`,
    `New destination: ${(input.updateLeadFromExpressed ? nextDestination : previousDestination) || "—"}.`,
    `Favourites: ${favourites.length}. Expressed interests: ${expressed.length}.`,
  ].join("\n");

  const { error: followError } = await writer.from("lead_followups").insert({
    lead_id: lead.id,
    author_id: input.studentUserId,
    interaction_type: "note",
    notes,
    outcome: OUTCOME_BY_KIND[input.kind],
  });

  if (followError) {
    console.error("interest activity followup failed", followError.message);
  }

  if (input.notify) {
    await notifyStakeholders({
      writer,
      assignedTo: lead.assigned_to,
      actorId: input.studentUserId,
      title:
        input.kind === "expressed"
          ? "Student expressed interest"
          : "Student interest updated",
      body: `${input.studentName || lead.student_name} ${actionPhrase} ${itemLabel}.`,
    });
  }

  return { ok: true };
}

export function mapShortlistRow(row: Record<string, unknown>): ShortlistInterest {
  return {
    id: String(row.id),
    programme_id: String(row.programme_id),
    university: String(row.university ?? ""),
    program: String(row.program ?? ""),
    study_level: String(row.study_level ?? ""),
    country: String(row.country ?? ""),
    city: String(row.city ?? ""),
    created_at: String(row.created_at),
    is_favourite: row.is_favourite !== false,
    is_expressed: row.is_expressed === true,
    expressed_at: row.expressed_at == null ? null : String(row.expressed_at),
    interest_scope: row.interest_scope === "university" ? "university" : "course",
  };
}
