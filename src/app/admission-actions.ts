"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import { ADMISSION_STATUSES, type AdmissionFormState } from "@/lib/admissions/types";
import { createClient } from "@/lib/supabase/server";

const admissionSchema = z.object({
  id: z.string().uuid().optional(),
  application_number: z.string().trim().min(1).max(80),
  lead_id: z.union([z.string().uuid(), z.literal("")]).transform((value) => value || null),
  student_name: z.string().trim().min(1).max(200),
  student_email: z.union([z.string().trim().email(), z.literal("")]).transform((value) => value || null),
  student_phone: z.string().trim().max(40).transform((value) => value || null),
  program: z.string().trim().min(1).max(200),
  status: z.enum(ADMISSION_STATUSES),
  managed_by: z.union([z.string().uuid(), z.literal("")]).transform((value) => value || null),
});

function value(formData: FormData, key: string) {
  const field = formData.get(key);
  return typeof field === "string" ? field : "";
}

export async function saveAdmissionAction(
  _previousState: AdmissionFormState,
  formData: FormData,
): Promise<AdmissionFormState> {
  await requireRole("admin");
  const idValue = value(formData, "id");
  const parsed = admissionSchema.safeParse({
    id: idValue || undefined,
    application_number: value(formData, "application_number"),
    lead_id: value(formData, "lead_id"),
    student_name: value(formData, "student_name"),
    student_email: value(formData, "student_email"),
    student_phone: value(formData, "student_phone"),
    program: value(formData, "program"),
    status: value(formData, "status"),
    managed_by: value(formData, "managed_by"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Review the admission details.",
    };
  }

  const supabase = await createClient();
  if (parsed.data.lead_id) {
    const { data: lead, error } = await supabase
      .from("leads")
      .select("id")
      .eq("id", parsed.data.lead_id)
      .maybeSingle();
    if (error || !lead) {
      console.error("Admission lead validation failed.", error?.code ?? "not_found");
      return { status: "error", message: "Choose an existing lead record." };
    }
  }
  if (parsed.data.managed_by) {
    const { data: staff, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", parsed.data.managed_by)
      .eq("role", "staff")
      .eq("employment_status", "active")
      .maybeSingle();
    if (error || !staff) {
      console.error("Admission manager validation failed.", error?.code ?? "not_found");
      return { status: "error", message: "Choose an active staff member." };
    }
  }

  const values = {
    application_number: parsed.data.application_number,
    lead_id: parsed.data.lead_id,
    student_name: parsed.data.student_name,
    student_email: parsed.data.student_email,
    student_phone: parsed.data.student_phone,
    program: parsed.data.program,
    status: parsed.data.status,
    managed_by: parsed.data.managed_by,
  };
  const result = parsed.data.id
    ? await supabase
        .from("admissions")
        .update(values)
        .eq("id", parsed.data.id)
        .select("id")
        .maybeSingle()
    : await supabase
        .from("admissions")
        .insert(values)
        .select("id")
        .maybeSingle();

  if (result.error || !result.data) {
    console.error("Admission save failed.", result.error?.code ?? "not_saved");
    return {
      status: "error",
      message:
        result.error?.code === "23505"
          ? "That application number is already in use."
          : "The admission record could not be saved.",
    };
  }

  revalidatePath("/admin/admissions");
  revalidatePath(`/admin/admissions/${result.data.id}`);
  revalidatePath("/admin/reports");
  return { status: "success", message: "Admission record saved." };
}
