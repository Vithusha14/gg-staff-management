"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

function redFlagsPathFor(role: "admin" | "hr_manager" | "staff") {
  if (role === "hr_manager") return "/hr/leads/red-flags";
  if (role === "staff") return "/staff/leads/red-flags";
  return "/admin/leads/red-flags";
}

function refreshAllFlags() {
  revalidatePath("/admin/leads/red-flags");
  revalidatePath("/hr/leads/red-flags");
  revalidatePath("/staff/leads/red-flags");
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/staff/leads/centre");
}

function finishAction(
  role: "admin" | "hr_manager" | "staff",
  result: "flagged" | "cleared" | "failed" | "invalid",
): never {
  refreshAllFlags();
  const path = redFlagsPathFor(role);
  redirect(
    `${path}?${result === "flagged" || result === "cleared" ? "notice" : "error"}=${result}`,
  );
}

export async function createLeadFlagAction(formData: FormData) {
  const profile = await requireAnyRole(["admin", "hr_manager"]);
  const parsed = z
    .object({
      lead_id: z.string().uuid(),
      reason: z.string().trim().min(1).max(2000),
    })
    .safeParse({
      lead_id: formData.get("lead_id"),
      reason: formData.get("reason"),
    });
  if (!parsed.success) finishAction(profile.role, "invalid");

  const supabase = await createClient();

  // Primary: profile columns used by Lead Centre + Red Flags list
  const { error: rpcError } = await supabase.rpc("staff_flag_lead", {
    p_lead_id: parsed.data.lead_id,
    p_reason: parsed.data.reason,
    p_flag: true,
  });
  if (rpcError) {
    console.error("Lead flag RPC failed.", rpcError.code ?? "unknown", rpcError.message);
    finishAction(profile.role, "failed");
  }

  // Optional: lead_flags history table (ignore if missing / RLS blocks)
  const { data: existingActive } = await supabase
    .from("lead_flags")
    .select("id")
    .eq("lead_id", parsed.data.lead_id)
    .eq("is_active", true)
    .maybeSingle();
  if (!existingActive) {
    await supabase.from("lead_flags").insert({
      lead_id: parsed.data.lead_id,
      reason: parsed.data.reason,
      flagged_by: profile.id,
    });
  }

  finishAction(profile.role, "flagged");
}

export async function clearLeadFlagAction(formData: FormData) {
  const profile = await requireAnyRole(["admin", "hr_manager"]);
  const flagIdRaw = String(formData.get("flag_id") ?? "");
  const leadIdFromForm = z.string().uuid().safeParse(formData.get("lead_id"));
  const profileLeadId = flagIdRaw.startsWith("profile:")
    ? z.string().uuid().safeParse(flagIdRaw.slice("profile:".length))
    : null;
  const flagUuid = z.string().uuid().safeParse(flagIdRaw);

  const leadId =
    (profileLeadId?.success ? profileLeadId.data : null) ||
    (leadIdFromForm.success ? leadIdFromForm.data : null);

  const supabase = await createClient();

  // Clear optional lead_flags row when we have a real UUID
  if (flagUuid.success) {
    await supabase
      .from("lead_flags")
      .update({
        is_active: false,
        cleared_by: profile.id,
        cleared_at: new Date().toISOString(),
      })
      .eq("id", flagUuid.data)
      .eq("is_active", true);
  }

  // Always clear profile flag columns (source of truth for Lead Centre)
  let clearLeadId = leadId;
  if (!clearLeadId && flagUuid.success) {
    const { data } = await supabase
      .from("lead_flags")
      .select("lead_id")
      .eq("id", flagUuid.data)
      .maybeSingle();
    clearLeadId = data?.lead_id ?? null;
  }

  if (!clearLeadId) finishAction(profile.role, "invalid");

  const { error: rpcError } = await supabase.rpc("staff_flag_lead", {
    p_lead_id: clearLeadId,
    p_reason: "",
    p_flag: false,
  });
  if (rpcError) {
    console.error("Lead flag clear RPC failed.", rpcError.code ?? "unknown", rpcError.message);
    finishAction(profile.role, "failed");
  }

  finishAction(profile.role, "cleared");
}
