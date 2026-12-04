"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/server";
import type { CounsellingFormState } from "@/lib/counselling/types";
import { createClient } from "@/lib/supabase/server";

const recordSchema = z.object({
  id: z.string().uuid().optional(),
  lead_id: z.union([z.string().uuid(), z.literal("")]),
  admission_id: z.union([z.string().uuid(), z.literal("")]),
  counsellor_id: z.union([z.string().uuid(), z.literal("")]).transform((value) => value || null),
  session_at: z.string().min(1),
  timezone_offset: z.coerce.number().int().min(-840).max(840),
  duration_minutes: z.union([z.literal(""), z.coerce.number().int().min(1).max(1440)]),
  summary: z.string().trim().min(1).max(10000),
  outcome: z.string().trim().max(5000),
  private_notes: z.string().trim().max(10000),
}).refine((value) => Boolean(value.lead_id) !== Boolean(value.admission_id), {
  message: "Choose exactly one related lead or admission.",
});

function formString(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

function parseLocalDateTime(value: string, timezoneOffset: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute
  ) {
    return null;
  }
  date.setUTCMinutes(date.getUTCMinutes() + timezoneOffset);
  return date;
}

export async function saveCounsellingRecordAction(
  _previousState: CounsellingFormState,
  formData: FormData,
): Promise<CounsellingFormState> {
  const actor = await requireRole("admin");
  const id = formString(formData, "id");
  const parsed = recordSchema.safeParse({
    id: id || undefined,
    lead_id: formString(formData, "lead_id"),
    admission_id: formString(formData, "admission_id"),
    counsellor_id: formString(formData, "counsellor_id"),
    session_at: formString(formData, "session_at"),
    timezone_offset: formString(formData, "timezone_offset"),
    duration_minutes: formString(formData, "duration_minutes"),
    summary: formString(formData, "summary"),
    outcome: formString(formData, "outcome"),
    private_notes: formString(formData, "private_notes"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Review the session details." };
  }
  const sessionDate = parseLocalDateTime(
    parsed.data.session_at,
    parsed.data.timezone_offset,
  );
  if (!sessionDate) {
    return { status: "error", message: "Enter a valid session date and time." };
  }

  const supabase = await createClient();
  if (parsed.data.lead_id) {
    const { data, error } = await supabase.from("leads").select("id").eq("id", parsed.data.lead_id).maybeSingle();
    if (error || !data) return { status: "error", message: "Choose an existing lead record." };
  }
  if (parsed.data.admission_id) {
    const { data, error } = await supabase.from("admissions").select("id").eq("id", parsed.data.admission_id).maybeSingle();
    if (error || !data) return { status: "error", message: "Choose an existing admission record." };
  }
  if (parsed.data.counsellor_id) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", parsed.data.counsellor_id)
      .eq("role", "staff")
      .eq("employment_status", "active")
      .maybeSingle();
    if (error || !data) return { status: "error", message: "Choose an active staff counsellor." };
  }
  const values = {
    lead_id: parsed.data.lead_id || null,
    admission_id: parsed.data.admission_id || null,
    counsellor_id: parsed.data.counsellor_id,
    session_at: sessionDate.toISOString(),
    duration_minutes: parsed.data.duration_minutes === "" ? null : parsed.data.duration_minutes,
    summary: parsed.data.summary,
    outcome: parsed.data.outcome || null,
    private_notes: parsed.data.private_notes || null,
  };
  const result = parsed.data.id
    ? await supabase.from("counselling_records").update(values).eq("id", parsed.data.id).select("id").maybeSingle()
    : await supabase.from("counselling_records").insert({ ...values, created_by: actor.id }).select("id").maybeSingle();
  if (result.error || !result.data) {
    console.error("Counselling record save failed.", result.error?.code ?? "not_saved");
    return { status: "error", message: "The counselling session could not be saved." };
  }
  revalidatePath("/admin/counselling");
  revalidatePath(`/admin/counselling/${result.data.id}`);
  revalidatePath("/admin/reports");
  return { status: "success", message: "Counselling session saved." };
}
