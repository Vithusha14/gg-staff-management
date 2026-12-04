"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

const redFlagsPath = "/admin/leads/red-flags";

function finishAction(result: "flagged" | "cleared" | "failed" | "invalid"): never {
  revalidatePath(redFlagsPath);
  revalidatePath("/admin/leads");
  redirect(`${redFlagsPath}?${result === "flagged" || result === "cleared" ? "notice" : "error"}=${result}`);
}

export async function createLeadFlagAction(formData: FormData) {
  const profile = await requireRole("admin");
  const parsed = z.object({
    lead_id: z.string().uuid(),
    reason: z.string().trim().min(1).max(2000),
  }).safeParse({
    lead_id: formData.get("lead_id"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) finishAction("invalid");

  const supabase = await createClient();
  const { error } = await supabase.from("lead_flags").insert({
    lead_id: parsed.data.lead_id,
    reason: parsed.data.reason,
    flagged_by: profile.id,
  });
  if (error) {
    console.error("Lead flag creation failed.", error.code ?? "unknown");
    finishAction("failed");
  }
  finishAction("flagged");
}

export async function clearLeadFlagAction(formData: FormData) {
  await requireRole("admin");
  const parsed = z.string().uuid().safeParse(formData.get("flag_id"));
  if (!parsed.success) finishAction("invalid");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_flags")
    .update({ is_active: false })
    .eq("id", parsed.data)
    .eq("is_active", true)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("Lead flag clear failed.", error?.code ?? "not_active");
    finishAction("failed");
  }
  finishAction("cleared");
}
