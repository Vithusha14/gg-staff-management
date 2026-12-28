"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type CommsResult =
  | { ok: true; message: string; id?: string }
  | { ok: false; message: string };

function refreshComms() {
  revalidatePath("/staff/documents");
  revalidatePath("/admin/documents");
  revalidatePath("/hr/documents");
  revalidatePath("/student/documents");
  revalidatePath("/student/dashboard");
}

export async function upsertDocumentChecklistAction(input: {
  leadId: string;
  country?: string;
  items: string[];
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      country: z.string().trim().max(100).optional(),
      items: z.array(z.string().trim().min(1).max(200)).min(1).max(40),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid checklist." };
  }

  const supabase = await createClient();
  const { data: checklist, error } = await supabase
    .from("document_checklists")
    .upsert(
      {
        lead_id: parsed.data.leadId,
        counsellor_id: actor.id,
        country: parsed.data.country || null,
        status: "collecting",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "lead_id" },
    )
    .select("id")
    .single();

  if (error || !checklist) {
    return {
      ok: false,
      message: error?.message?.includes("relation")
        ? "Documents tables missing. Run SQL setup first."
        : error?.message || "Checklist could not be saved.",
    };
  }

  await supabase.from("document_checklist_items").delete().eq("checklist_id", checklist.id);
  const rows = parsed.data.items.map((title, i) => ({
    checklist_id: checklist.id,
    title,
    status: "needed",
    sort_order: i,
  }));
  const itemsRes = await supabase.from("document_checklist_items").insert(rows);
  if (itemsRes.error) {
    return { ok: false, message: itemsRes.error.message };
  }

  refreshComms();
  return { ok: true, message: "Checklist saved.", id: checklist.id };
}

export async function updateChecklistItemStatusAction(
  itemId: string,
  status: "needed" | "received" | "verified" | "waived",
): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const supabase = await createClient();
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status,
    updated_at: now,
  };
  if (status === "received" || status === "verified") {
    patch.staff_viewed_at = now;
  }
  if (status === "verified") {
    patch.staff_verified_at = now;
  }
  const { data: item, error } = await supabase
    .from("document_checklist_items")
    .update(patch)
    .eq("id", itemId)
    .select("id, title, checklist_id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };

  if (item && (status === "received" || status === "verified")) {
    const { data: checklist } = await supabase
      .from("document_checklists")
      .select("lead_id")
      .eq("id", item.checklist_id)
      .maybeSingle();
    if (checklist?.lead_id) {
      const { data: lead } = await supabase
        .from("leads")
        .select("student_user_id, student_name")
        .eq("id", checklist.lead_id)
        .maybeSingle();
      if (lead?.student_user_id) {
        await supabase.from("notifications").insert({
          user_id: lead.student_user_id,
          created_by: actor.id,
          notification_type: "student_portal",
          title:
            status === "verified"
              ? "Document verified by counsellor"
              : "Document marked received",
          body: `${item.title} was ${status === "verified" ? "verified" : "marked received"} by your counsellor.`,
        });
      }
    }
  }

  refreshComms();
  return { ok: true, message: "Document status updated." };
}

export async function createAgreementAction(input: {
  leadId?: string;
  title: string;
  signerName?: string;
  signerEmail?: string;
  notes?: string;
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid().optional().or(z.literal("")),
      title: z.string().trim().min(1).max(200),
      signerName: z.string().trim().max(120).optional(),
      signerEmail: z.union([z.string().email(), z.literal("")]).optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid agreement." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_agreements")
    .insert({
      lead_id: parsed.data.leadId || null,
      title: parsed.data.title,
      signer_name: parsed.data.signerName || null,
      signer_email: parsed.data.signerEmail || null,
      notes: parsed.data.notes || null,
      created_by: actor.id,
      status: "sent",
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, message: error?.message || "Agreement could not be saved." };
  }
  refreshComms();
  return { ok: true, message: "Agreement saved.", id: data.id };
}

export async function logInterviewAction(input: {
  leadId?: string;
  kind: "advisor" | "mock";
  scheduledAt?: string;
  outcome?: string;
  notes?: string;
}): Promise<CommsResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      leadId: z.string().uuid().optional().or(z.literal("")),
      kind: z.enum(["advisor", "mock"]),
      scheduledAt: z.string().optional(),
      outcome: z.string().trim().max(500).optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid interview." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_interviews")
    .insert({
      lead_id: parsed.data.leadId || null,
      advisor_id: actor.id,
      kind: parsed.data.kind,
      scheduled_at: parsed.data.scheduledAt
        ? new Date(parsed.data.scheduledAt).toISOString()
        : null,
      outcome: parsed.data.outcome || null,
      notes: parsed.data.notes || null,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, message: error?.message || "Interview could not be saved." };
  }
  refreshComms();
  return { ok: true, message: "Interview logged.", id: data.id };
}
