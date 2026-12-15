"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export type BdActionState = {
  status?: "success" | "error";
  message?: string;
};

const partnerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  partner_type: z.enum(["agent", "university", "sub_agent", "other"]),
  country: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  contact_name: z.string().trim().max(120).optional().nullable(),
  contact_email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  contact_phone: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export async function createBdPartnerAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  const profile = await requirePosition(["head_bd_visa", "bd_executive"]);
  const parsed = partnerSchema.safeParse({
    name: formData.get("name"),
    partner_type: formData.get("partner_type") || "agent",
    country: formData.get("country") || null,
    city: formData.get("city") || null,
    contact_name: formData.get("contact_name") || null,
    contact_email: formData.get("contact_email") || null,
    contact_phone: formData.get("contact_phone") || null,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) {
    return { status: "error", message: "Check partner fields." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("bd_partners").insert({
    ...parsed.data,
    contact_email: parsed.data.contact_email || null,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/partners");
  revalidatePath("/portal/bd-visa");
  return { status: "success", message: "Partner saved." };
}

const visaSchema = z.object({
  student_name: z.string().trim().min(1).max(200),
  country: z.string().trim().max(100).optional().nullable(),
  cas_visa_stage: z.enum([
    "cas_pending",
    "cas_issued",
    "visa_applied",
    "visa_granted",
    "visa_refused",
    "withdrawn",
    "enrolled",
  ]),
  remarks: z.string().trim().max(4000).optional().nullable(),
  lead_id: z.string().uuid().optional().nullable(),
});

export async function createVisaCaseAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  const profile = await requirePosition(["head_bd_visa", "bd_executive"]);
  const leadRaw = String(formData.get("lead_id") ?? "").trim();
  const parsed = visaSchema.safeParse({
    student_name: formData.get("student_name"),
    country: formData.get("country") || null,
    cas_visa_stage: formData.get("cas_visa_stage") || "cas_pending",
    remarks: formData.get("remarks") || null,
    lead_id: leadRaw || null,
  });
  if (!parsed.success) {
    return { status: "error", message: "Check visa case fields." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("visa_cases").insert({
    ...parsed.data,
    assigned_to: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/visa");
  revalidatePath("/portal/bd-visa");
  return { status: "success", message: "Visa case created." };
}

export async function updateVisaStageAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  await requirePosition(["head_bd_visa", "bd_executive"]);
  const id = String(formData.get("id") ?? "");
  const stage = String(formData.get("cas_visa_stage") ?? "");
  if (!id || !stage) return { status: "error", message: "Missing stage update." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("visa_cases")
    .update({ cas_visa_stage: stage, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/visa");
  return { status: "success", message: "Stage updated." };
}

const logSchema = z.object({
  activity_summary: z.string().trim().min(1).max(4000),
  partners_contacted: z.coerce.number().int().min(0).max(999),
  leads_generated: z.coerce.number().int().min(0).max(999),
  field_visits: z.coerce.number().int().min(0).max(999),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export async function upsertBdDailyLogAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  const profile = await requirePosition(["head_bd_visa", "bd_executive"]);
  const parsed = logSchema.safeParse({
    activity_summary: formData.get("activity_summary"),
    partners_contacted: formData.get("partners_contacted") || 0,
    leads_generated: formData.get("leads_generated") || 0,
    field_visits: formData.get("field_visits") || 0,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) {
    return { status: "error", message: "Check daily log fields." };
  }

  const supabase = await createClient();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
  const { error } = await supabase.from("bd_daily_logs").upsert(
    {
      author_id: profile.id,
      log_date: today,
      ...parsed.data,
    },
    { onConflict: "author_id,log_date" },
  );
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/logs");
  revalidatePath("/portal/bd-visa");
  return { status: "success", message: "Daily BD log saved." };
}

const expenseSchema = z.object({
  category: z.string().trim().min(1).max(80),
  amount: z.coerce.number().min(0),
  description: z.string().trim().max(2000).optional().nullable(),
  commission_related: z.boolean(),
});

export async function createBdExpenseAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  const profile = await requirePosition(["head_bd_visa", "bd_executive", "coo"]);
  const parsed = expenseSchema.safeParse({
    category: formData.get("category") || "other",
    amount: formData.get("amount"),
    description: formData.get("description") || null,
    commission_related: formData.get("commission_related") === "on",
  });
  if (!parsed.success) {
    return { status: "error", message: "Check expense fields." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("bd_expenses").insert({
    author_id: profile.id,
    ...parsed.data,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/expenses");
  revalidatePath("/portal/coo/commission");
  return { status: "success", message: "Expense recorded." };
}

const partnerCommSchema = z.object({
  partner_id: z.string().uuid(),
  topic: z.string().trim().min(1).max(200),
  outcome: z.string().trim().max(500).optional().nullable(),
  action_item: z.string().trim().max(500).optional().nullable(),
});

export async function createCpStatusAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  const profile = await requirePosition(["head_bd_visa", "bd_executive"]);
  const partnerRaw = String(formData.get("partner_id") ?? "").trim();
  const student_name = String(formData.get("student_name") ?? "").trim();
  const cp_status = String(formData.get("cp_status") ?? "open").trim() || "open";
  const remarks = String(formData.get("remarks") ?? "").trim() || null;
  if (!student_name) {
    return { status: "error", message: "Student name is required." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("bd_cp_status").insert({
    student_name,
    cp_status,
    remarks,
    partner_id: partnerRaw || null,
    updated_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/cp-status");
  return { status: "success", message: "CP status saved." };
}

export async function createPartnerCommAction(
  _prev: BdActionState,
  formData: FormData,
): Promise<BdActionState> {
  const profile = await requirePosition(["head_bd_visa", "bd_executive"]);
  const parsed = partnerCommSchema.safeParse({
    partner_id: formData.get("partner_id"),
    topic: formData.get("topic"),
    outcome: formData.get("outcome") || null,
    action_item: formData.get("action_item") || null,
  });
  if (!parsed.success) {
    return { status: "error", message: "Check communication fields." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("bd_partner_communications").insert({
    ...parsed.data,
    author_id: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/bd-visa/partner-comms");
  return { status: "success", message: "Communication logged." };
}
