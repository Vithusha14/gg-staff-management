"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { POSITION_CODES, PERMISSION_MODULE_KEYS } from "@/lib/positions/catalog";
import { createClient } from "@/lib/supabase/server";

export type PositionActionState = {
  status?: "success" | "error";
  message?: string;
};

const permissionUpdateSchema = z.object({
  position_code: z.enum(POSITION_CODES),
  module_key: z.enum(PERMISSION_MODULE_KEYS),
  can_view: z.boolean(),
  can_create: z.boolean(),
  can_edit: z.boolean(),
  can_delete: z.boolean(),
  can_approve: z.boolean(),
  can_export: z.boolean(),
  can_manage: z.boolean(),
});

export async function updatePositionPermissionAction(
  _prev: PositionActionState,
  formData: FormData,
): Promise<PositionActionState> {
  await requireRole("admin");

  const parsed = permissionUpdateSchema.safeParse({
    position_code: formData.get("position_code"),
    module_key: formData.get("module_key"),
    can_view: formData.get("can_view") === "on" || formData.get("can_view") === "true",
    can_create: formData.get("can_create") === "on" || formData.get("can_create") === "true",
    can_edit: formData.get("can_edit") === "on" || formData.get("can_edit") === "true",
    can_delete: formData.get("can_delete") === "on" || formData.get("can_delete") === "true",
    can_approve: formData.get("can_approve") === "on" || formData.get("can_approve") === "true",
    can_export: formData.get("can_export") === "on" || formData.get("can_export") === "true",
    can_manage: formData.get("can_manage") === "on" || formData.get("can_manage") === "true",
  });

  if (!parsed.success) {
    return { status: "error", message: "Invalid permission payload." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("position_permissions").upsert(
    {
      position_code: parsed.data.position_code,
      module_key: parsed.data.module_key,
      can_view: parsed.data.can_view,
      can_create: parsed.data.can_create,
      can_edit: parsed.data.can_edit,
      can_delete: parsed.data.can_delete,
      can_approve: parsed.data.can_approve,
      can_export: parsed.data.can_export,
      can_manage: parsed.data.can_manage,
    },
    { onConflict: "position_code,module_key" },
  );

  if (error) {
    return { status: "error", message: error.message };
  }

  revalidatePath("/admin/positions");
  revalidatePath("/admin/positions/permissions");
  return { status: "success", message: "Permission updated." };
}

const assignSchema = z.object({
  user_id: z.string().uuid(),
  position_code: z.enum(POSITION_CODES).nullable(),
});

export async function assignProfilePositionAction(
  _prev: PositionActionState,
  formData: FormData,
): Promise<PositionActionState> {
  await requireRole("admin");

  const rawCode = String(formData.get("position_code") ?? "").trim();
  const parsed = assignSchema.safeParse({
    user_id: formData.get("user_id"),
    position_code: rawCode === "" ? null : rawCode,
  });

  if (!parsed.success) {
    return { status: "error", message: "Invalid user or position." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ position_code: parsed.data.position_code })
    .eq("id", parsed.data.user_id);

  if (error) {
    return { status: "error", message: error.message };
  }

  revalidatePath("/admin/staff");
  revalidatePath(`/admin/staff/${parsed.data.user_id}`);
  revalidatePath("/admin/positions");
  return { status: "success", message: "Position assigned." };
}

const ceoNotesSchema = z.object({
  lead_id: z.string().uuid(),
  ceo_notes: z.string().trim().max(8000),
});

export async function updateLeadCeoNotesAction(
  _prev: PositionActionState,
  formData: FormData,
): Promise<PositionActionState> {
  await requireRole("admin");

  const parsed = ceoNotesSchema.safeParse({
    lead_id: formData.get("lead_id"),
    ceo_notes: formData.get("ceo_notes") ?? "",
  });

  if (!parsed.success) {
    return { status: "error", message: "Invalid CEO notes." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({ ceo_notes: parsed.data.ceo_notes || null })
    .eq("id", parsed.data.lead_id);

  if (error) {
    return { status: "error", message: error.message };
  }

  revalidatePath(`/admin/leads/${parsed.data.lead_id}`);
  return { status: "success", message: "CEO notes saved." };
}
