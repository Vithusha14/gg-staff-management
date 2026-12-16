"use server";

import { dbErrorMessage } from "@/lib/db-errors";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePosition } from "@/lib/positions/access";
import {
  APPLICATION_STATUSES,
  INTERVIEW_CHECKLIST,
  INTERVIEW_OUTCOMES,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  SOP_SECTIONS,
  SOP_STATUSES,
} from "@/lib/admissions/application-status";
import { createClient } from "@/lib/supabase/server";

export type AdmissionsActionState = {
  status?: "success" | "error";
  message?: string;
};

const APPLICATION_POSITIONS = ["admissions_executive", "head_admissions_hr"] as const;
const SOP_POSITIONS = [
  "admissions_executive",
  "head_admissions_hr",
  "student_counsellor",
  "jr_counsellor_tiktok",
] as const;
const INTERVIEW_POSITIONS = [
  "admissions_executive",
  "head_admissions_hr",
  "student_counsellor",
  "jr_counsellor_tiktok",
] as const;

const PORTAL_PATHS = [
  "/portal/admissions-executive",
  "/portal/admissions-executive/applications",
  "/portal/admissions-executive/submitted",
  "/portal/admissions-executive/offers",
  "/portal/admissions-executive/blocked",
  "/portal/admissions-executive/payments",
  "/portal/admissions-executive/sop",
  "/portal/admissions-executive/interview-prep",
  "/portal/admissions-executive/reports",
  "/portal/admissions-hr",
  "/portal/admissions-hr/applications",
  "/portal/admissions-hr/blocked",
  "/portal/admissions-hr/payments",
  "/portal/admissions-hr/sop",
  "/portal/counsellor",
  "/portal/counsellor/applications",
  "/portal/counsellor/sop",
  "/portal/counsellor/interview-prep",
  "/admin/student-applications",
  "/admin/dashboard",
];

function revalidateAll() {
  for (const path of PORTAL_PATHS) revalidatePath(path);
}

function opt(formData: FormData, key: string): string | null {
  const raw = formData.get(key);
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

function optUuid(formData: FormData, key: string): string | null {
  const value = opt(formData, key);
  return value && z.string().uuid().safeParse(value).success ? value : null;
}

function applicationNumber(): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `APP-${stamp}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

function statusFlags(status: string) {
  const flags: Record<string, boolean> = {};
  if (["deposit_paid", "cas_issued", "visa_applied", "visa_granted", "enrolled"].includes(status)) {
    flags.deposit_paid = true;
  }
  if (["cas_issued", "visa_applied", "visa_granted", "enrolled"].includes(status)) {
    flags.cas_issued = true;
  }
  if (status === "enrolled") flags.fee_paid = true;
  return flags;
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------
export async function createApplicationAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  const profile = await requirePosition(APPLICATION_POSITIONS);
  const parsed = z
    .object({
      student_name: z.string().trim().min(1).max(200),
      university_name: z.string().trim().max(300).nullable(),
      course_name: z.string().trim().max(400).nullable(),
      intake: z.string().trim().max(80).nullable(),
      submission_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      application_status: z.enum(APPLICATION_STATUSES),
      notes: z.string().trim().max(4000).nullable(),
    })
    .safeParse({
      student_name: formData.get("student_name"),
      university_name: opt(formData, "university_name"),
      course_name: opt(formData, "course_name"),
      intake: opt(formData, "intake"),
      submission_date: opt(formData, "submission_date"),
      application_status: formData.get("application_status") || "draft",
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check application fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("student_applications").insert({
    ...parsed.data,
    ...statusFlags(parsed.data.application_status),
    lead_id: optUuid(formData, "lead_id"),
    application_number: applicationNumber(),
    assigned_executive: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateAll();
  return { status: "success", message: "Application created." };
}

export async function updateApplicationAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  await requirePosition(APPLICATION_POSITIONS);
  const id = optUuid(formData, "id");
  if (!id) return { status: "error", message: "Missing application." };

  const parsed = z
    .object({
      application_status: z.enum(APPLICATION_STATUSES),
      offer_type: z.string().trim().max(120).nullable(),
      notes: z.string().trim().max(4000).nullable(),
    })
    .safeParse({
      application_status: formData.get("application_status"),
      offer_type: opt(formData, "offer_type"),
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check status and notes." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("student_applications")
    .update({
      ...parsed.data,
      ...statusFlags(parsed.data.application_status),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateAll();
  return { status: "success", message: "Application updated." };
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export async function createPaymentAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  const profile = await requirePosition(["admissions_executive", "head_admissions_hr", "coo"]);
  const amount = Number(formData.get("amount"));
  const parsed = z
    .object({
      student_name: z.string().trim().min(1).max(200),
      payment_type: z.enum(PAYMENT_TYPES),
      amount: z.number().min(0).max(1_000_000_000),
      currency: z.string().trim().min(2).max(10),
      status: z.enum(PAYMENT_STATUSES),
      due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      reference: z.string().trim().max(200).nullable(),
      notes: z.string().trim().max(2000).nullable(),
    })
    .safeParse({
      student_name: formData.get("student_name"),
      payment_type: formData.get("payment_type") || "application_fee",
      amount: Number.isFinite(amount) ? amount : -1,
      currency: opt(formData, "currency") ?? "LKR",
      status: formData.get("status") || "pending",
      due_date: opt(formData, "due_date"),
      reference: opt(formData, "reference"),
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check payment fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("application_payments").insert({
    ...parsed.data,
    application_id: optUuid(formData, "application_id"),
    paid_at: parsed.data.status === "received" ? new Date().toISOString() : null,
    recorded_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateAll();
  return { status: "success", message: "Payment recorded." };
}

export async function updatePaymentStatusAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  await requirePosition(["admissions_executive", "head_admissions_hr", "coo"]);
  const id = optUuid(formData, "id");
  const status = String(formData.get("status") ?? "");
  if (!id || !PAYMENT_STATUSES.includes(status as (typeof PAYMENT_STATUSES)[number])) {
    return { status: "error", message: "Invalid payment update." };
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("application_payments")
    .update({
      status,
      paid_at: status === "received" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateAll();
  return { status: "success", message: "Payment updated." };
}

// ---------------------------------------------------------------------------
// SOP builder
// ---------------------------------------------------------------------------
export async function saveSopDraftAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  const profile = await requirePosition(SOP_POSITIONS);
  const id = optUuid(formData, "id");
  const parsed = z
    .object({
      student_name: z.string().trim().min(1).max(200),
      target_university: z.string().trim().max(300).nullable(),
      course_name: z.string().trim().max(400).nullable(),
      status: z.enum(SOP_STATUSES),
      reviewer_notes: z.string().trim().max(3000).nullable(),
    })
    .safeParse({
      student_name: formData.get("student_name"),
      target_university: opt(formData, "target_university"),
      course_name: opt(formData, "course_name"),
      status: formData.get("status") || "draft",
      reviewer_notes: opt(formData, "reviewer_notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check SOP fields." };

  const sections: Record<string, string> = {};
  for (const section of SOP_SECTIONS) {
    const text = String(formData.get(section.key) ?? "").trim().slice(0, 6000);
    if (text) sections[section.key] = text;
  }

  const supabase = await createClient();
  const values = { ...parsed.data, sections, updated_by: profile.id };
  const result = id
    ? await supabase.from("sop_drafts").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id)
    : await supabase.from("sop_drafts").insert({ ...values, created_by: profile.id });
  if (result.error) return { status: "error", message: dbErrorMessage(result.error.message) };
  revalidateAll();
  return { status: "success", message: id ? "SOP updated." : "SOP draft saved." };
}

export async function deleteSopDraftAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  await requirePosition(["admissions_executive", "head_admissions_hr"]);
  const id = optUuid(formData, "id");
  if (!id) return { status: "error", message: "Missing SOP." };
  const supabase = await createClient();
  const { error } = await supabase.from("sop_drafts").delete().eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateAll();
  return { status: "success", message: "SOP deleted." };
}

// ---------------------------------------------------------------------------
// Interview preparation
// ---------------------------------------------------------------------------
export async function saveInterviewPrepAction(
  _prev: AdmissionsActionState,
  formData: FormData,
): Promise<AdmissionsActionState> {
  const profile = await requirePosition(INTERVIEW_POSITIONS);
  const id = optUuid(formData, "id");
  const parsed = z
    .object({
      student_name: z.string().trim().min(1).max(200),
      university_name: z.string().trim().max(300).nullable(),
      platform: z.string().trim().max(120).nullable(),
      interview_at: z.string().max(40).nullable(),
      outcome: z.enum(INTERVIEW_OUTCOMES),
      notes: z.string().trim().max(3000).nullable(),
    })
    .safeParse({
      student_name: formData.get("student_name"),
      university_name: opt(formData, "university_name"),
      platform: opt(formData, "platform"),
      interview_at: opt(formData, "interview_at"),
      outcome: formData.get("outcome") || "pending",
      notes: opt(formData, "notes"),
    });
  if (!parsed.success) return { status: "error", message: "Check interview fields." };

  const checklist: Record<string, boolean> = {};
  for (const item of INTERVIEW_CHECKLIST) {
    checklist[item.key] = formData.get(`check_${item.key}`) === "on";
  }

  const interviewAt = parsed.data.interview_at
    ? new Date(`${parsed.data.interview_at}:00+05:30`).toISOString()
    : null;

  const supabase = await createClient();
  const values = {
    student_name: parsed.data.student_name,
    university_name: parsed.data.university_name,
    platform: parsed.data.platform,
    interview_at: interviewAt,
    outcome: parsed.data.outcome,
    notes: parsed.data.notes,
    mock_done: formData.get("mock_done") === "on",
    checklist,
  };
  const result = id
    ? await supabase.from("interview_preps").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id)
    : await supabase.from("interview_preps").insert({ ...values, created_by: profile.id });
  if (result.error) return { status: "error", message: dbErrorMessage(result.error.message) };
  revalidateAll();
  return { status: "success", message: id ? "Interview prep updated." : "Interview prep saved." };
}
