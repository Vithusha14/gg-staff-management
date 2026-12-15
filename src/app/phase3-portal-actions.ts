"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export type Phase3ActionState = {
  status?: "success" | "error";
  message?: string;
};

const contentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  format: z.enum(["post", "video", "reel", "graphic", "story", "other"]),
  platform: z.enum([
    "instagram",
    "tiktok",
    "facebook",
    "linkedin",
    "whatsapp",
    "youtube",
    "other",
  ]),
  status: z.enum([
    "idea",
    "in_production",
    "review",
    "scheduled",
    "published",
    "archived",
  ]),
  link: z.string().trim().max(500).optional().nullable(),
  performance_notes: z.string().trim().max(2000).optional().nullable(),
});

export async function createMarketingContentAction(
  _prev: Phase3ActionState,
  formData: FormData,
): Promise<Phase3ActionState> {
  const profile = await requirePosition([
    "marketing_social_lead",
    "jr_counsellor_tiktok",
    "coo",
  ]);
  const parsed = contentSchema.safeParse({
    title: formData.get("title"),
    format: formData.get("format") || "post",
    platform: formData.get("platform") || "instagram",
    status: formData.get("status") || "idea",
    link: formData.get("link") || null,
    performance_notes: formData.get("performance_notes") || null,
  });
  if (!parsed.success) return { status: "error", message: "Check content fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("marketing_content").insert({
    ...parsed.data,
    link: parsed.data.link || null,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/marketing/content");
  revalidatePath("/portal/jr-counsellor/content");
  revalidatePath("/portal/marketing");
  return { status: "success", message: "Content item saved." };
}

const campaignSchema = z.object({
  name: z.string().trim().min(1).max(200),
  action_summary: z.string().trim().max(2000).optional().nullable(),
  spend: z.coerce.number().min(0),
  result_summary: z.string().trim().max(2000).optional().nullable(),
  leads_count: z.coerce.number().int().min(0),
  status: z.enum(["planned", "active", "paused", "completed"]),
});

export async function createMarketingCampaignAction(
  _prev: Phase3ActionState,
  formData: FormData,
): Promise<Phase3ActionState> {
  const profile = await requirePosition(["marketing_social_lead", "coo"]);
  const parsed = campaignSchema.safeParse({
    name: formData.get("name"),
    action_summary: formData.get("action_summary") || null,
    spend: formData.get("spend") || 0,
    result_summary: formData.get("result_summary") || null,
    leads_count: formData.get("leads_count") || 0,
    status: formData.get("status") || "active",
  });
  if (!parsed.success) return { status: "error", message: "Check campaign fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("marketing_campaigns").insert({
    ...parsed.data,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/marketing/campaigns");
  revalidatePath("/portal/marketing");
  return { status: "success", message: "Campaign saved." };
}

const visitorSchema = z.object({
  visitor_name: z.string().trim().min(1).max(200),
  category: z.enum(["student", "parent", "partner", "vendor", "other"]),
  purpose: z.string().trim().max(500).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function createVisitorAction(
  _prev: Phase3ActionState,
  formData: FormData,
): Promise<Phase3ActionState> {
  const profile = await requirePosition(["front_desk", "comms_coordinator", "coo"]);
  const parsed = visitorSchema.safeParse({
    visitor_name: formData.get("visitor_name"),
    category: formData.get("category") || "student",
    purpose: formData.get("purpose") || null,
    phone: formData.get("phone") || null,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) return { status: "error", message: "Check visitor fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("office_visitors").insert({
    ...parsed.data,
    created_by: profile.id,
    hosted_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/front-desk/visitors");
  revalidatePath("/portal/front-desk");
  revalidatePath("/portal/front-desk/history");
  return { status: "success", message: "Visitor checked in." };
}

export async function checkoutVisitorAction(
  _prev: Phase3ActionState,
  formData: FormData,
): Promise<Phase3ActionState> {
  await requirePosition(["front_desk", "comms_coordinator", "coo"]);
  const id = String(formData.get("id") ?? "");
  if (!id) return { status: "error", message: "Missing visitor id." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("office_visitors")
    .update({ time_out: new Date().toISOString() })
    .eq("id", id)
    .is("time_out", null);
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/front-desk/visitors");
  revalidatePath("/portal/front-desk");
  return { status: "success", message: "Visitor checked out." };
}

const appointmentSchema = z.object({
  visitor_name: z.string().trim().min(1).max(200),
  category: z.enum(["student", "parent", "partner", "vendor", "other"]),
  scheduled_at: z.string().min(1),
  duration_minutes: z.coerce.number().int().min(15).max(480),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function createAppointmentAction(
  _prev: Phase3ActionState,
  formData: FormData,
): Promise<Phase3ActionState> {
  const profile = await requirePosition([
    "front_desk",
    "student_counsellor",
    "jr_counsellor_tiktok",
    "comms_coordinator",
  ]);
  const parsed = appointmentSchema.safeParse({
    visitor_name: formData.get("visitor_name"),
    category: formData.get("category") || "student",
    scheduled_at: formData.get("scheduled_at"),
    duration_minutes: formData.get("duration_minutes") || 30,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) return { status: "error", message: "Check appointment fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("office_appointments").insert({
    ...parsed.data,
    assigned_to: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/front-desk/appointments");
  revalidatePath("/portal/counsellor/appointments");
  return { status: "success", message: "Appointment booked." };
}

const docSchema = z.object({
  title: z.string().trim().min(1).max(200),
  confidentiality: z.enum(["public", "restricted", "strictly_confidential"]),
  description: z.string().trim().max(2000).optional().nullable(),
});

export async function createDocumentRegistryAction(
  _prev: Phase3ActionState,
  formData: FormData,
): Promise<Phase3ActionState> {
  const profile = await requirePosition(["comms_coordinator", "head_admissions_hr", "coo"]);
  const parsed = docSchema.safeParse({
    title: formData.get("title"),
    confidentiality: formData.get("confidentiality") || "restricted",
    description: formData.get("description") || null,
  });
  if (!parsed.success) return { status: "error", message: "Check document fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("company_document_registry").insert({
    ...parsed.data,
    owner_id: profile.id,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/portal/comms-coordinator/documents");
  return { status: "success", message: "Document registered." };
}
