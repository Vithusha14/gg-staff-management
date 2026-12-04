"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

const distributionPath = "/admin/leads/distribution";

function finishAction(result: "saved" | "ran" | "failed" | "invalid"): never {
  revalidatePath(distributionPath);
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/unassigned");
  revalidatePath("/admin/leads/dashboard");
  redirect(`${distributionPath}?${result === "saved" || result === "ran" ? "notice" : "error"}=${result}`);
}

function listValue(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return [];
  return [...new Set(value.split(/[\n,]/).map((part) => part.trim()).filter(Boolean))];
}

export async function saveLeadDistributionSettingsAction(formData: FormData) {
  const profile = await requireRole("admin");
  const parsed = z.object({
    auto_enabled: z.boolean(),
    assignment_method: z.enum(["round_robin", "fewest_open"]),
    max_open_leads: z.coerce.number().int().min(1).max(1000),
    quiet_enabled: z.boolean(),
    quiet_after_hours: z.coerce.number().int().min(1).max(720),
    quiet_max_reassignments: z.coerce.number().int().min(0).max(20),
  }).safeParse({
    auto_enabled: formData.get("auto_enabled") === "on",
    assignment_method: formData.get("assignment_method"),
    max_open_leads: formData.get("max_open_leads"),
    quiet_enabled: formData.get("quiet_enabled") === "on",
    quiet_after_hours: formData.get("quiet_after_hours"),
    quiet_max_reassignments: formData.get("quiet_max_reassignments"),
  });
  if (!parsed.success) finishAction("invalid");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_distribution_settings")
    .update({ ...parsed.data, updated_by: profile.id, updated_at: new Date().toISOString() })
    .eq("singleton", true)
    .select("singleton")
    .maybeSingle();
  if (error || !data) {
    console.error("Lead distribution settings update failed.", error?.code ?? "not_updated");
    finishAction("failed");
  }
  finishAction("saved");
}

export async function saveLeadDistributionPoolAction(formData: FormData) {
  const profile = await requireRole("admin");
  const parsed = z.object({
    staff_id: z.string().uuid(),
    enabled: z.boolean(),
    max_open_leads: z.union([z.literal(""), z.coerce.number().int().min(1).max(1000)]),
  }).safeParse({
    staff_id: formData.get("staff_id"),
    enabled: formData.get("enabled") === "on",
    max_open_leads: formData.get("max_open_leads") ?? "",
  });
  if (!parsed.success) finishAction("invalid");

  const supabase = await createClient();
  const { data: staff, error: staffError } = await supabase
    .from("profiles")
    .select("id, role, employment_status")
    .eq("id", parsed.data.staff_id)
    .eq("role", "staff")
    .maybeSingle();
  if (
    staffError ||
    !staff ||
    (parsed.data.enabled && staff.employment_status !== "active")
  ) {
    console.error("Lead distribution staff validation failed.", staffError?.code ?? "ineligible");
    finishAction("invalid");
  }

  const destinations = listValue(formData.get("destinations"));
  const courses = listValue(formData.get("courses"));
  const sources = listValue(formData.get("sources"));
  const specializationSchema = z.array(z.string().min(1).max(120)).max(100);
  if ([destinations, courses, sources].some((values) => !specializationSchema.safeParse(values).success)) {
    finishAction("invalid");
  }
  const { error } = await supabase.from("lead_distribution_pool").upsert({
    staff_id: parsed.data.staff_id,
    enabled: parsed.data.enabled,
    max_open_leads: parsed.data.max_open_leads === "" ? null : parsed.data.max_open_leads,
    destinations,
    courses,
    sources,
    updated_by: profile.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: "staff_id" });
  if (error) {
    console.error("Lead distribution pool update failed.", error.code ?? "unknown");
    finishAction("failed");
  }
  finishAction("saved");
}

export async function saveLeadDistributionRuleAction(formData: FormData) {
  const profile = await requireRole("admin");
  const rawId = formData.get("rule_id");
  const parsed = z.object({
    id: z.union([z.string().uuid(), z.literal("")]),
    name: z.string().trim().min(1).max(100),
    sort_order: z.coerce.number().int().min(0).max(10000),
    enabled: z.boolean(),
    match_source: z.string().trim().max(100),
    match_course: z.string().trim().max(120),
    match_destination: z.string().trim().max(100),
  }).safeParse({
    id: rawId ?? "",
    name: formData.get("name"),
    sort_order: formData.get("sort_order"),
    enabled: formData.get("enabled") === "on",
    match_source: formData.get("match_source") ?? "",
    match_course: formData.get("match_course") ?? "",
    match_destination: formData.get("match_destination") ?? "",
  });
  const targetStaffIds = formData.getAll("target_staff_ids")
    .filter((value): value is string => typeof value === "string");
  const parsedTargets = z.array(z.string().uuid()).min(1).max(100).safeParse(targetStaffIds);
  if (!parsed.success || !parsedTargets.success) finishAction("invalid");

  const supabase = await createClient();
  const { data: targetStaff, error: targetStaffError } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "staff")
    .in("id", parsedTargets.data);
  if (targetStaffError || targetStaff?.length !== parsedTargets.data.length) {
    console.error("Lead distribution rule targets validation failed.", targetStaffError?.code ?? "ineligible");
    finishAction("invalid");
  }

  const { error } = await supabase.from("lead_distribution_rules").upsert({
    ...(parsed.data.id ? { id: parsed.data.id } : {}),
    name: parsed.data.name,
    sort_order: parsed.data.sort_order,
    enabled: parsed.data.enabled,
    match_source: parsed.data.match_source || null,
    match_course: parsed.data.match_course || null,
    match_destination: parsed.data.match_destination || null,
    target_staff_ids: parsedTargets.data,
    created_by: profile.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) {
    console.error("Lead distribution rule update failed.", error.code ?? "unknown");
    finishAction("failed");
  }
  finishAction("saved");
}

export async function deleteLeadDistributionRuleAction(formData: FormData) {
  await requireRole("admin");
  const parsed = z.string().uuid().safeParse(formData.get("rule_id"));
  if (!parsed.success) finishAction("invalid");

  const supabase = await createClient();
  const { error } = await supabase.from("lead_distribution_rules").delete().eq("id", parsed.data);
  if (error) {
    console.error("Lead distribution rule delete failed.", error.code ?? "unknown");
    finishAction("failed");
  }
  finishAction("saved");
}

export async function runLeadDistributionAction(formData: FormData) {
  await requireRole("admin");
  const supabase = await createClient();
  const quietOnly = formData.get("quiet_only") === "true";
  const { error } = await supabase.rpc("distribute_leads", {
    _lead_ids: null,
    _dry_run: false,
    _quiet_only: quietOnly,
  });
  if (error) {
    console.error("Lead distribution run failed.", error.code ?? "unknown");
    finishAction("failed");
  }
  finishAction("ran");
}
