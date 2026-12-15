"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type Phase5ActionState = {
  status?: "success" | "error";
  message?: string;
};

function revalidateMasters() {
  revalidatePath("/admin/universities");
  revalidatePath("/admin/courses");
  revalidatePath("/admin/application-portals");
  revalidatePath("/admin/student-applications");
  revalidatePath("/admin/finance");
  revalidatePath("/admin/finance/commission");
  revalidatePath("/admin/finance/revenue");
  revalidatePath("/admin/finance/approvals");
  revalidatePath("/admin/finance/payroll");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/course-finder");
  revalidatePath("/portal/coo/commission");
  revalidatePath("/portal/coo/payroll");
}

function emptyToNull(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "").trim();
  return s.length ? s : null;
}

function numOrNull(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const APPLICATION_STATUSES = [
  "draft",
  "application_sent",
  "pending_docs",
  "conditional_offer",
  "unconditional_offer",
  "deposit_paid",
  "cas_issued",
  "visa_applied",
  "visa_granted",
  "visa_refused",
  "enrolled",
  "rejected",
  "not_meeting_entry",
  "not_eligible_ielts_waiver",
  "programme_closed",
  "withdrawn",
  "deferred",
] as const;

function nextApplicationNumber(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = Math.floor(Math.random() * 9000 + 1000);
  return `APP-${y}${m}${day}-${rand}`;
}

export async function createUniversityAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  const profile = await requireRole("admin");
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(300),
      short_code: z.string().trim().max(40).optional().nullable(),
      country: z.string().trim().max(100).optional().nullable(),
      city: z.string().trim().max(100).optional().nullable(),
      campuses: z.string().trim().max(500).optional().nullable(),
      institution_type: z.string().trim().max(80).optional().nullable(),
      ranking: z.string().trim().max(120).optional().nullable(),
      website: z.string().trim().max(500).optional().nullable(),
      status: z.enum(["active", "paused", "closed"]),
      direct_partner: z.boolean(),
      partner_contact: z.string().trim().max(300).optional().nullable(),
      ielts_waiver_policy: z.string().trim().max(2000).optional().nullable(),
      moi_acceptance: z.string().trim().max(2000).optional().nullable(),
      english_test_requirements: z.string().trim().max(2000).optional().nullable(),
      available_intakes: z.string().trim().max(500).optional().nullable(),
      application_deadlines: z.string().trim().max(1000).optional().nullable(),
      commission_rate: z.number().nullable(),
      commission_terms: z.string().trim().max(2000).optional().nullable(),
      payment_terms: z.string().trim().max(2000).optional().nullable(),
    })
    .safeParse({
      name: formData.get("name"),
      short_code: emptyToNull(formData.get("short_code")),
      country: emptyToNull(formData.get("country")),
      city: emptyToNull(formData.get("city")),
      campuses: emptyToNull(formData.get("campuses")),
      institution_type: emptyToNull(formData.get("institution_type")),
      ranking: emptyToNull(formData.get("ranking")),
      website: emptyToNull(formData.get("website")),
      status: formData.get("status") || "active",
      direct_partner: formData.get("direct_partner") === "on",
      partner_contact: emptyToNull(formData.get("partner_contact")),
      ielts_waiver_policy: emptyToNull(formData.get("ielts_waiver_policy")),
      moi_acceptance: emptyToNull(formData.get("moi_acceptance")),
      english_test_requirements: emptyToNull(formData.get("english_test_requirements")),
      available_intakes: emptyToNull(formData.get("available_intakes")),
      application_deadlines: emptyToNull(formData.get("application_deadlines")),
      commission_rate: numOrNull(formData.get("commission_rate")),
      commission_terms: emptyToNull(formData.get("commission_terms")),
      payment_terms: emptyToNull(formData.get("payment_terms")),
    });
  if (!parsed.success) return { status: "error", message: "Check university fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("universities").insert({
    ...parsed.data,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "University saved." };
}

export async function updateUniversityAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "").trim();
  if (!z.string().uuid().safeParse(id).success) {
    return { status: "error", message: "Invalid university." };
  }
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(300),
      short_code: z.string().trim().max(40).optional().nullable(),
      country: z.string().trim().max(100).optional().nullable(),
      city: z.string().trim().max(100).optional().nullable(),
      campuses: z.string().trim().max(500).optional().nullable(),
      institution_type: z.string().trim().max(80).optional().nullable(),
      ranking: z.string().trim().max(120).optional().nullable(),
      website: z.string().trim().max(500).optional().nullable(),
      status: z.enum(["active", "paused", "closed"]),
      direct_partner: z.boolean(),
      partner_contact: z.string().trim().max(300).optional().nullable(),
      ielts_waiver_policy: z.string().trim().max(2000).optional().nullable(),
      moi_acceptance: z.string().trim().max(2000).optional().nullable(),
      english_test_requirements: z.string().trim().max(2000).optional().nullable(),
      available_intakes: z.string().trim().max(500).optional().nullable(),
      application_deadlines: z.string().trim().max(1000).optional().nullable(),
      commission_rate: z.number().nullable(),
      commission_terms: z.string().trim().max(2000).optional().nullable(),
      payment_terms: z.string().trim().max(2000).optional().nullable(),
    })
    .safeParse({
      name: formData.get("name"),
      short_code: emptyToNull(formData.get("short_code")),
      country: emptyToNull(formData.get("country")),
      city: emptyToNull(formData.get("city")),
      campuses: emptyToNull(formData.get("campuses")),
      institution_type: emptyToNull(formData.get("institution_type")),
      ranking: emptyToNull(formData.get("ranking")),
      website: emptyToNull(formData.get("website")),
      status: formData.get("status") || "active",
      direct_partner: formData.get("direct_partner") === "on",
      partner_contact: emptyToNull(formData.get("partner_contact")),
      ielts_waiver_policy: emptyToNull(formData.get("ielts_waiver_policy")),
      moi_acceptance: emptyToNull(formData.get("moi_acceptance")),
      english_test_requirements: emptyToNull(formData.get("english_test_requirements")),
      available_intakes: emptyToNull(formData.get("available_intakes")),
      application_deadlines: emptyToNull(formData.get("application_deadlines")),
      commission_rate: numOrNull(formData.get("commission_rate")),
      commission_terms: emptyToNull(formData.get("commission_terms")),
      payment_terms: emptyToNull(formData.get("payment_terms")),
    });
  if (!parsed.success) return { status: "error", message: "Check university fields." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("universities")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  revalidatePath(`/admin/universities/${id}`);
  return { status: "success", message: "University updated." };
}

export async function createCourseAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  await requireRole("admin");
  const parsed = z
    .object({
      university_id: z.string().uuid(),
      course_name: z.string().trim().min(1).max(400),
      level: z.enum([
        "Foundation",
        "Year1",
        "Year2",
        "Top-up",
        "UG",
        "PG",
        "MBA",
        "Masters",
        "PhD",
        "Other",
      ]),
      subject_area: z.string().trim().max(200).optional().nullable(),
      duration: z.string().trim().max(80).optional().nullable(),
      study_mode: z.string().trim().max(80).optional().nullable(),
      campus: z.string().trim().max(120).optional().nullable(),
      intakes: z.string().trim().max(200).optional().nullable(),
      tuition_fee: z.number().nullable(),
      currency: z.string().trim().max(10).default("GBP"),
      deposit: z.number().nullable(),
      scholarship: z.string().trim().max(1000).optional().nullable(),
      academic_entry_requirements: z.string().trim().max(4000).optional().nullable(),
      english_requirements: z.string().trim().max(2000).optional().nullable(),
      work_experience_requirements: z.string().trim().max(2000).optional().nullable(),
      gap_year_requirements: z.string().trim().max(2000).optional().nullable(),
      intake_status: z.enum(["open", "closed"]),
      application_portal_id: z.string().uuid().optional().nullable(),
      website: z.string().trim().max(500).optional().nullable(),
      ranking: z.string().trim().max(120).optional().nullable(),
      programme_key: z.string().trim().max(120).optional().nullable(),
    })
    .safeParse({
      university_id: formData.get("university_id"),
      course_name: formData.get("course_name"),
      level: formData.get("level") || "UG",
      subject_area: emptyToNull(formData.get("subject_area")),
      duration: emptyToNull(formData.get("duration")),
      study_mode: emptyToNull(formData.get("study_mode")),
      campus: emptyToNull(formData.get("campus")),
      intakes: emptyToNull(formData.get("intakes")),
      tuition_fee: numOrNull(formData.get("tuition_fee")),
      currency: emptyToNull(formData.get("currency")) || "GBP",
      deposit: numOrNull(formData.get("deposit")),
      scholarship: emptyToNull(formData.get("scholarship")),
      academic_entry_requirements: emptyToNull(formData.get("academic_entry_requirements")),
      english_requirements: emptyToNull(formData.get("english_requirements")),
      work_experience_requirements: emptyToNull(
        formData.get("work_experience_requirements"),
      ),
      gap_year_requirements: emptyToNull(formData.get("gap_year_requirements")),
      intake_status: formData.get("intake_status") || "open",
      application_portal_id: emptyToNull(formData.get("application_portal_id")),
      website: emptyToNull(formData.get("website")),
      ranking: emptyToNull(formData.get("ranking")),
      programme_key: emptyToNull(formData.get("programme_key")),
    });
  if (!parsed.success) return { status: "error", message: "Check course fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("courses").insert(parsed.data);
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Course saved." };
}

export async function createApplicationPortalAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  await requireRole("admin");
  const parsed = z
    .object({
      portal_code: z.string().trim().min(1).max(40),
      full_name: z.string().trim().min(1).max(200),
      login_url: z.string().trim().max(500).optional().nullable(),
      contact: z.string().trim().max(300).optional().nullable(),
      commission_share: z.number().nullable(),
    })
    .safeParse({
      portal_code: String(formData.get("portal_code") ?? "")
        .trim()
        .toUpperCase(),
      full_name: formData.get("full_name"),
      login_url: emptyToNull(formData.get("login_url")),
      contact: emptyToNull(formData.get("contact")),
      commission_share: numOrNull(formData.get("commission_share")),
    });
  if (!parsed.success) return { status: "error", message: "Check portal fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("application_portals").insert(parsed.data);
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Portal saved." };
}

export async function createStudentApplicationAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  const profile = await requireRole("admin");
  const parsed = z
    .object({
      student_name: z.string().trim().min(1).max(200),
      university_id: z.string().uuid().optional().nullable(),
      course_id: z.string().uuid().optional().nullable(),
      portal_id: z.string().uuid().optional().nullable(),
      university_name: z.string().trim().max(300).optional().nullable(),
      course_name: z.string().trim().max(400).optional().nullable(),
      intake: z.string().trim().max(80).optional().nullable(),
      submission_date: z.string().trim().max(20).optional().nullable(),
      application_status: z.enum(APPLICATION_STATUSES),
      notes: z.string().trim().max(4000).optional().nullable(),
      lead_id: z.string().uuid().optional().nullable(),
    })
    .safeParse({
      student_name: formData.get("student_name"),
      university_id: emptyToNull(formData.get("university_id")),
      course_id: emptyToNull(formData.get("course_id")),
      portal_id: emptyToNull(formData.get("portal_id")),
      university_name: emptyToNull(formData.get("university_name")),
      course_name: emptyToNull(formData.get("course_name")),
      intake: emptyToNull(formData.get("intake")),
      submission_date: emptyToNull(formData.get("submission_date")),
      application_status: formData.get("application_status") || "draft",
      notes: emptyToNull(formData.get("notes")),
      lead_id: emptyToNull(formData.get("lead_id")),
    });
  if (!parsed.success) return { status: "error", message: "Check application fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("student_applications").insert({
    ...parsed.data,
    application_number: nextApplicationNumber(),
    assigned_executive: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Application created." };
}

export async function updateStudentApplicationStatusAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "").trim();
  const status = String(formData.get("application_status") ?? "").trim();
  if (!z.string().uuid().safeParse(id).success) {
    return { status: "error", message: "Invalid application." };
  }
  if (!APPLICATION_STATUSES.includes(status as (typeof APPLICATION_STATUSES)[number])) {
    return { status: "error", message: "Invalid status." };
  }

  const flags: Record<string, boolean> = {};
  if (status === "deposit_paid" || status === "cas_issued" || status === "enrolled") {
    flags.deposit_paid = true;
  }
  if (status === "cas_issued" || status === "visa_applied" || status === "visa_granted" || status === "enrolled") {
    flags.cas_issued = true;
  }
  if (status === "enrolled") flags.fee_paid = true;

  const supabase = await createClient();
  const { error } = await supabase
    .from("student_applications")
    .update({
      application_status: status,
      ...flags,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Status updated." };
}

export async function createCommissionEntryAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  const profile = await requireRole("admin");
  const parsed = z
    .object({
      application_id: z.string().uuid().optional().nullable(),
      university_id: z.string().uuid().optional().nullable(),
      portal_id: z.string().uuid().optional().nullable(),
      student_name: z.string().trim().max(200).optional().nullable(),
      expected_amount: z.number().min(0),
      received_amount: z.number().min(0),
      currency: z.string().trim().max(10).default("LKR"),
      status: z.enum(["expected", "invoiced", "received", "disputed", "written_off"]),
      notes: z.string().trim().max(2000).optional().nullable(),
    })
    .safeParse({
      application_id: emptyToNull(formData.get("application_id")),
      university_id: emptyToNull(formData.get("university_id")),
      portal_id: emptyToNull(formData.get("portal_id")),
      student_name: emptyToNull(formData.get("student_name")),
      expected_amount: numOrNull(formData.get("expected_amount")) ?? 0,
      received_amount: numOrNull(formData.get("received_amount")) ?? 0,
      currency: emptyToNull(formData.get("currency")) || "LKR",
      status: formData.get("status") || "expected",
      notes: emptyToNull(formData.get("notes")),
    });
  if (!parsed.success) return { status: "error", message: "Check commission fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("commission_entries").insert({
    ...parsed.data,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Commission entry saved." };
}

export async function createRevenueEntryAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  const profile = await requireRole("admin");
  const parsed = z
    .object({
      entry_date: z.string().trim().min(1).max(20),
      category: z.string().trim().min(1).max(80),
      description: z.string().trim().max(2000).optional().nullable(),
      amount: z.number().min(0),
      currency: z.string().trim().max(10).default("LKR"),
    })
    .safeParse({
      entry_date: formData.get("entry_date") || new Date().toISOString().slice(0, 10),
      category: formData.get("category") || "other",
      description: emptyToNull(formData.get("description")),
      amount: numOrNull(formData.get("amount")) ?? -1,
      currency: emptyToNull(formData.get("currency")) || "LKR",
    });
  if (!parsed.success) return { status: "error", message: "Check revenue fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("finance_revenue_entries").insert({
    ...parsed.data,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Revenue entry saved." };
}

export async function createCeoApprovalAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  const profile = await requireRole("admin");
  const parsed = z
    .object({
      request_type: z.enum(["discount", "refund", "expense", "other"]),
      title: z.string().trim().min(1).max(200),
      amount: z.number().nullable(),
      currency: z.string().trim().max(10).default("LKR"),
      notes: z.string().trim().max(2000).optional().nullable(),
    })
    .safeParse({
      request_type: formData.get("request_type") || "discount",
      title: formData.get("title"),
      amount: numOrNull(formData.get("amount")),
      currency: emptyToNull(formData.get("currency")) || "LKR",
      notes: emptyToNull(formData.get("notes")),
    });
  if (!parsed.success) return { status: "error", message: "Check approval fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("ceo_approval_requests").insert({
    ...parsed.data,
    requested_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: "Approval request logged." };
}

export async function reviewCeoApprovalAction(
  _prev: Phase5ActionState,
  formData: FormData,
): Promise<Phase5ActionState> {
  const profile = await requireRole("admin");
  const id = String(formData.get("id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  if (!z.string().uuid().safeParse(id).success) {
    return { status: "error", message: "Invalid request." };
  }
  if (decision !== "approved" && decision !== "rejected") {
    return { status: "error", message: "Invalid decision." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("ceo_approval_requests")
    .update({
      status: decision,
      reviewed_by: profile.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { status: "error", message: error.message };
  revalidateMasters();
  return { status: "success", message: `Request ${decision}.` };
}
