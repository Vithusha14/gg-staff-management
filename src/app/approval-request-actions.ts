"use server";

import { dbErrorMessage } from "@/lib/db-errors";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePosition } from "@/lib/positions/access";
import { createClient } from "@/lib/supabase/server";

export type ApprovalRequestState = {
  status?: "success" | "error";
  message?: string;
};

/** Leadership positions submit requests; only the Founder & CEO (Admin) can approve or reject. */
export async function createApprovalRequestAction(
  _prev: ApprovalRequestState,
  formData: FormData,
): Promise<ApprovalRequestState> {
  const profile = await requirePosition(["coo", "head_bd_visa", "head_admissions_hr"]);
  const rawAmount = String(formData.get("amount") ?? "").trim();
  const amount = rawAmount ? Number(rawAmount) : null;

  const parsed = z
    .object({
      request_type: z.enum(["discount", "refund", "expense", "other"]),
      title: z.string().trim().min(1).max(200),
      amount: z.number().min(0).max(1_000_000_000).nullable(),
      currency: z.string().trim().min(2).max(10),
      notes: z.string().trim().max(3000).nullable(),
    })
    .safeParse({
      request_type: formData.get("request_type") || "other",
      title: formData.get("title"),
      amount: amount !== null && Number.isFinite(amount) ? amount : null,
      currency: String(formData.get("currency") || "LKR"),
      notes: String(formData.get("notes") ?? "").trim() || null,
    });
  if (!parsed.success) return { status: "error", message: "Check request fields." };

  const supabase = await createClient();
  const { error } = await supabase.from("ceo_approval_requests").insert({
    ...parsed.data,
    status: "pending",
    requested_by: profile.id,
  });
  if (error) return { status: "error", message: dbErrorMessage(error.message) };
  revalidatePath("/portal/coo/approvals");
  revalidatePath("/admin/finance/approvals");
  revalidatePath("/admin/dashboard");
  return { status: "success", message: "Request sent to the Founder & CEO." };
}
