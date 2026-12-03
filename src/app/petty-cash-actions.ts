"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export type PettyCashActionState = {
  status?: "success" | "error";
  message?: string;
};

const requestId = z.string().uuid();

function field(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function revalidateClaims() {
  revalidatePath("/staff/petty-cash");
  revalidatePath("/admin/petty-cash");
}

export async function createPettyCashRequestAction(
  _previousState: PettyCashActionState,
  formData: FormData,
): Promise<PettyCashActionState> {
  const profile = await requireRole("staff");
  const parsed = z
    .object({
      amount: z
        .string()
        .regex(/^\d+(?:\.\d{1,2})?$/, "Amount can have up to two decimal places.")
        .transform(Number)
        .pipe(z.number().finite().positive().max(9999999999.99)),
      description: z.string().trim().min(1, "Enter a description.").max(1000),
    })
    .safeParse({
      amount: field(formData, "amount"),
      description: field(formData, "description"),
    });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Enter a valid claim.",
    };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("petty_cash").insert({
    employee_id: profile.id,
    amount: parsed.data.amount,
    currency: "LKR",
    description: parsed.data.description,
  });

  if (error) {
    console.error("Petty-cash request creation failed.", error.code ?? "unknown");
    return { status: "error", message: "The claim could not be submitted." };
  }
  revalidateClaims();
  return { status: "success", message: "Claim submitted for Admin review." };
}

export async function reviewPettyCashRequestAction(
  _previousState: PettyCashActionState,
  formData: FormData,
): Promise<PettyCashActionState> {
  await requireRole("admin");
  const parsed = z
    .object({
      id: requestId,
      status: z.enum(["approved", "rejected"]),
      note: z.string().trim().max(2000),
    })
    .safeParse({
      id: field(formData, "id"),
      status: field(formData, "status"),
      note: field(formData, "note"),
    });

  if (!parsed.success) {
    return { status: "error", message: "Invalid claim review." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("petty_cash")
    .update({
      status: parsed.data.status,
      review_note: parsed.data.note || null,
    })
    .eq("id", parsed.data.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Petty-cash review failed.", error?.code ?? "not_updated");
    return { status: "error", message: "This claim could not be reviewed." };
  }
  revalidateClaims();
  return { status: "success", message: "Claim review saved." };
}
