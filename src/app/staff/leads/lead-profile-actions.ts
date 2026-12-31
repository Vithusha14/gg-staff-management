"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { PIPELINE_STAGES } from "@/lib/leads/pipeline-stages";

export type LeadProfileResult = { ok: true; message: string } | { ok: false; message: string };

export type LeadProfileInput = {
  leadId: string;
  phone: string;
  email: string;
  destination: string;
  course: string;
  studyLevel: string;
  englishTest: string;
  source: string;
  university: string;
  intake: string;
  budget: string;
  score: string;
  pipelineStage: string;
  nextAction: string;
  notes: string;
};

const schema = z.object({
  leadId: z.string().uuid(),
  phone: z
    .string()
    .trim()
    .max(40)
    .refine((v) => !v || (/^[+()\d\s.-]+$/.test(v) && v.replace(/\D/g, "").length >= 7), "Enter a valid phone number."),
  email: z.union([z.string().trim().email("Enter a valid email.").max(254), z.literal("")]),
  destination: z.string().trim().max(100),
  course: z.string().trim().max(160),
  studyLevel: z.string().trim().max(100),
  englishTest: z.string().trim().max(100),
  source: z.string().trim().max(100),
  university: z.string().trim().max(160),
  intake: z.string().trim().max(100),
  budget: z.string().trim().max(100),
  score: z.string().trim().refine((v) => v === "" || (/^\d{1,3}$/.test(v) && Number(v) <= 100), "Score must be 0 to 100."),
  pipelineStage: z.enum(PIPELINE_STAGES.map((s) => s.value) as [string, ...string[]]),
  nextAction: z.string().trim().max(200),
  notes: z.string().trim().max(5000),
});

function refresh(leadId: string) {
  revalidatePath(`/staff/leads/${leadId}`);
  revalidatePath("/staff/leads");
  revalidatePath("/staff/leads/centre");
  revalidatePath("/staff/leads/red-flags");
  revalidatePath("/staff/follow-ups");
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/red-flags");
  revalidatePath("/hr/leads");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/hr/leads/red-flags");
  revalidatePath(`/hr/leads/${leadId}`);
  revalidatePath(`/admin/leads/${leadId}`);
}

export async function saveStaffLeadAction(input: LeadProfileInput): Promise<LeadProfileResult> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Review the lead details." };
  }
  const d = parsed.data;
  const supabase = await createClient();

  if (actor.role === "staff") {
    const { error } = await supabase.rpc("staff_update_lead", {
      p_lead_id: d.leadId,
      p_phone: d.phone,
      p_email: d.email,
      p_destination: d.destination,
      p_course: d.course,
      p_study_level: d.studyLevel,
      p_english_test: d.englishTest,
      p_source: d.source,
      p_university: d.university,
      p_intake: d.intake,
      p_budget: d.budget,
      p_score: d.score === "" ? null : Number(d.score),
      p_pipeline_stage: d.pipelineStage,
      p_next_action: d.nextAction,
      p_notes: d.notes,
    });
    if (error) {
      console.error("Staff lead update failed.", error.code ?? "unknown", error.message);
      return {
        ok: false,
        message:
          error.code === "23505"
            ? "Another lead already uses this email or phone number."
            : error.code === "42501"
              ? /not assigned/i.test(error.message)
                ? "This lead is not assigned to you."
                : "This lead could not be saved with the current account permissions."
              : "The lead could not be saved. Please try again.",
      };
    }
  } else {
    const { error } = await supabase
      .from("leads")
      .update({
        student_phone: d.phone || null,
        student_email: d.email || null,
        destination: d.destination || null,
        course_interest: d.course || null,
        study_level: d.studyLevel || null,
        english_test: d.englishTest || null,
        source: d.source || null,
        university: d.university || null,
        intake: d.intake || null,
        budget: d.budget || null,
        score: d.score === "" ? null : Number(d.score),
        pipeline_stage: d.pipelineStage,
        next_action: d.nextAction || null,
        notes: d.notes || null,
      })
      .eq("id", d.leadId);
    if (error) {
      console.error("Lead profile update failed.", error.code ?? "unknown", error.message);
      return {
        ok: false,
        message:
          error.code === "23505"
            ? "Another lead already uses this email or phone number."
            : "The lead could not be saved. Please try again.",
      };
    }
  }

  const { data: linked } = await supabase
    .from("leads")
    .select("student_user_id, student_name, pipeline_stage")
    .eq("id", d.leadId)
    .maybeSingle();

  if (linked?.student_user_id) {
    await supabase.from("notifications").insert({
      user_id: linked.student_user_id,
      created_by: actor.id,
      notification_type: "student_portal",
      title: "Application update",
      body: `Your application progress was updated${
        linked.pipeline_stage ? ` to “${String(linked.pipeline_stage).replace(/_/g, " ")}”` : ""
      }.`,
    });
  }

  refresh(d.leadId);
  return { ok: true, message: "Saved successfully." };
}

export async function flagLeadAction(leadId: string, reason: string): Promise<LeadProfileResult> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);
  if (!z.string().uuid().safeParse(leadId).success) return { ok: false, message: "Invalid lead." };
  const clean = reason.trim().slice(0, 500);
  if (!clean) return { ok: false, message: "Add a reason so Admin and HR know why this lead is important." };

  const supabase = await createClient();

  // Profile flag columns (Lead Centre + Red Flags fallback)
  const { error } = await supabase.rpc("staff_flag_lead", {
    p_lead_id: leadId,
    p_reason: clean,
    p_flag: true,
  });
  if (error) {
    console.error("Lead flag failed.", error.code ?? "unknown", error.message);
    return {
      ok: false,
      message:
        error.code === "42501"
          ? /not assigned|not available/i.test(error.message)
            ? "You can only flag leads assigned to you (or use HR/Admin)."
            : "The lead could not be marked as important."
          : "The lead could not be marked as important.",
    };
  }

  // Optional history table - success does not depend on it
  void supabase.from("lead_flags").insert({
    lead_id: leadId,
    reason: clean,
    flagged_by: actor.id,
    is_active: true,
  });

  refresh(leadId);
  return {
    ok: true,
    message: "Marked as important. It now appears on Red Flags for Staff, HR and Admin.",
  };
}