"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { FOLLOWUP_TYPES } from "@/lib/leads/types";

export type FollowupEditInput = {
  id: string;
  type: string;
  notes: string;
  outcome: string;
  nextDate: string; // YYYY-MM-DD, Colombo date ("" = clear)
  nextTime: string; // HH:MM
};

export type FollowupEditResult =
  | { ok: true; message: string; nextIso: string | null }
  | { ok: false; message: string };

const schema = z.object({
  id: z.string().uuid(),
  type: z.enum(FOLLOWUP_TYPES),
  notes: z.string().trim().min(1, "Enter a follow-up note.").max(5000),
  outcome: z.string().trim().max(1000),
  nextDate: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Choose a valid date."),
  nextTime: z.string().trim().regex(/^(\d{2}:\d{2})?$/, "Choose a valid time."),
});

export async function updateFollowupAction(input: FollowupEditInput): Promise<FollowupEditResult> {
  await requireRole("admin");
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Review the follow-up details." };
  }
  const d = parsed.data;

  let nextIso: string | null = null;
  if (d.nextDate) {
    const date = new Date(`${d.nextDate}T${d.nextTime || "09:00"}:00+05:30`);
    if (Number.isNaN(date.getTime())) return { ok: false, message: "Enter a valid follow-up date and time." };
    nextIso = date.toISOString();
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_followups")
    .update({
      interaction_type: d.type,
      notes: d.notes,
      outcome: d.outcome || null,
      next_followup_at: nextIso,
    })
    .eq("id", d.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Follow-up update failed.", error?.code ?? "not_updated", error?.message);
    return {
      ok: false,
      message: "The follow-up could not be updated. Check that your role is allowed to edit follow-ups.",
    };
  }

  revalidatePath("/admin/leads/follow-ups");
  revalidatePath("/admin/leads/pipeline");
  revalidatePath("/staff/follow-ups");
  return { ok: true, message: "Follow-up updated.", nextIso };
}