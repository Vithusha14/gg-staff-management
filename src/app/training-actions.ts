"use server";

import { dbErrorMessage } from "@/lib/db-errors";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { POSITION_CODES } from "@/lib/positions/catalog";
import { TRAINING_CATEGORIES } from "@/lib/training/constants";
import { createClient } from "@/lib/supabase/server";

export type TrainingActionState = {
  status?: "success" | "error";
  message?: string;
};

function revalidateTraining() {
  for (const path of ["/staff/training", "/hr/training", "/admin/training"]) revalidatePath(path);
}

function opt(formData: FormData, key: string): string | null {
  const raw = formData.get(key);
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

/** HR Manager / Admin only. */
export async function createTrainingModuleAction(
  _prev: TrainingActionState,
  formData: FormData,
): Promise<TrainingActionState> {
  const profile = await requireAnyRole(["admin", "hr_manager"]);
  const audience = formData
    .getAll("audience_positions")
    .map(String)
    .filter((code) => (POSITION_CODES as readonly string[]).includes(code));
  const duration = Number(formData.get("duration_minutes") || 0);

  const url = opt(formData, "content_url");
  if (url && !/^https?:\/\//i.test(url)) {
    return { status: "error", message: "Content link must start with http(s)://" };
  }

  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      description: z.string().trim().max(4000).nullable(),
      category: z.enum(TRAINING_CATEGORIES),
      duration_minutes: z.number().int().positive().max(100000).nullable(),
      due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    })
    .safeParse({
      title: formData.get("title"),
      description: opt(formData, "description"),
      category: formData.get("category") || "onboarding",
      duration_minutes: duration > 0 ? Math.round(duration) : null,
      due_date: opt(formData, "due_date"),
    });
  if (!parsed.success) return { status: "error", message: "Check training fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("training_modules").insert({
    ...parsed.data,
    content_url: url,
    is_mandatory: formData.get("is_mandatory") === "on",
    audience_positions: audience,
    created_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateTraining();
  return { status: "success", message: "Training module created." };
}

export async function setTrainingModuleActiveAction(
  _prev: TrainingActionState,
  formData: FormData,
): Promise<TrainingActionState> {
  await requireAnyRole(["admin", "hr_manager"]);
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return { status: "error", message: "Missing module." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("training_modules")
    .update({ is_active: formData.get("is_active") === "true" })
    .eq("id", id);
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateTraining();
  return { status: "success", message: "Module updated." };
}

/** Any signed-in employee records progress for themselves only. */
export async function updateTrainingProgressAction(
  _prev: TrainingActionState,
  formData: FormData,
): Promise<TrainingActionState> {
  const profile = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const moduleId = String(formData.get("module_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (
    !z.string().uuid().safeParse(moduleId).success ||
    !["not_started", "in_progress", "completed"].includes(status)
  ) {
    return { status: "error", message: "Invalid progress update." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("training_progress").upsert(
    {
      module_id: moduleId,
      profile_id: profile.id,
      status,
      completed_at: status === "completed" ? new Date().toISOString() : null,
      notes: opt(formData, "notes"),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "module_id,profile_id" },
  );
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidateTraining();
  return { status: "success", message: "Progress saved." };
}
