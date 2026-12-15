"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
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
  const receipt = formData.get("receipt");
  const file = receipt instanceof File && receipt.size > 0 ? receipt : null;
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
  const receiptTypes = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  } as const;
  if (file && (!Object.prototype.hasOwnProperty.call(receiptTypes, file.type) || file.size > 10 * 1024 * 1024)) {
    return { status: "error", message: "Receipts must be PDF, JPEG, PNG, or WebP files up to 10 MB." };
  }
  if (file) {
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const startsWith = (bytes: number[]) => bytes.every((byte, index) => header[index] === byte);
    const isPdf = file.type === "application/pdf" && startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const isJpeg = file.type === "image/jpeg" && startsWith([0xff, 0xd8, 0xff]);
    const isPng = file.type === "image/png" && startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const isWebp =
      file.type === "image/webp" &&
      startsWith([0x52, 0x49, 0x46, 0x46]) &&
      header[8] === 0x57 &&
      header[9] === 0x45 &&
      header[10] === 0x42 &&
      header[11] === 0x50;
    if (!(isPdf || isJpeg || isPng || isWebp)) {
      return { status: "error", message: "The receipt contents do not match an allowed file type." };
    }
  }

  const supabase = await createClient();
  const claimId = crypto.randomUUID();
  const extension = file ? receiptTypes[file.type as keyof typeof receiptTypes] : null;
  const receiptPath = file ? `${profile.id}/${claimId}/${crypto.randomUUID()}.${extension}` : null;
  const displayName = file
    ? file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").slice(0, 160) || `receipt.${extension}`
    : null;
  const { error } = await supabase.from("petty_cash").insert({
    id: claimId,
    employee_id: profile.id,
    amount: parsed.data.amount,
    currency: "LKR",
    description: parsed.data.description,
    receipt_path: receiptPath,
    receipt_file_name: displayName,
    receipt_mime_type: file?.type ?? null,
    receipt_file_size_bytes: file?.size ?? null,
  });

  if (error) {
    console.error("Petty-cash request creation failed.", error.code ?? "unknown");
    return { status: "error", message: "The claim could not be submitted." };
  }
  if (file && receiptPath) {
    const { error: uploadError } = await supabase.storage
      .from("petty-cash-receipts")
      .upload(receiptPath, file, {
        contentType: file.type,
        upsert: false,
      });
    if (uploadError) {
      console.error("Petty-cash receipt upload failed.", uploadError.name ?? "upload_failed");
      revalidateClaims();
      return {
        status: "error",
        message: `Claim ${claimId.slice(0, 8)} was saved, but its receipt upload failed. Contact an Admin to resolve the incomplete attachment.`,
      };
    }
  }
  revalidateClaims();
  return {
    status: "success",
    message: file ? "Claim and private receipt submitted for Admin review." : "Claim submitted for Admin review.",
  };
}

export async function reviewPettyCashRequestAction(
  _previousState: PettyCashActionState,
  formData: FormData,
): Promise<PettyCashActionState> {
  await requireAnyRole(["admin", "hr_manager"]);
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
