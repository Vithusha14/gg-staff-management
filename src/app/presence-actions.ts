"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import {
  WORK_STATUSES,
  type PresenceResult,
  type WorkStatus,
} from "@/lib/presence/types";
import { createClient } from "@/lib/supabase/server";

function refreshPresence() {
  revalidatePath("/staff", "layout");
  revalidatePath("/admin/staff/dashboard");
  revalidatePath("/admin/staff/activity");
  revalidatePath("/hr/dashboard");
  revalidatePath("/hr/staff");
}

export async function setWorkStatusAction(
  status: WorkStatus,
  opts?: { branch?: string; note?: string },
): Promise<PresenceResult> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const parsed = z
    .object({
      status: z.enum(WORK_STATUSES),
      branch: z.string().trim().max(80).optional(),
      note: z.string().trim().max(200).optional(),
    })
    .safeParse({ status, branch: opts?.branch, note: opts?.note });

  if (!parsed.success) {
    return { ok: false, message: "Invalid status." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_presence")
    .upsert(
      {
        user_id: actor.id,
        work_status: parsed.data.status,
        branch: parsed.data.branch || "Colombo",
        note: parsed.data.note || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    )
    .select("work_status, branch")
    .single();

  if (error || !data) {
    return {
      ok: false,
      message: error?.message?.includes("relation")
        ? "Presence table missing. Run staff_presence SQL in Supabase."
        : error?.message || "Could not update status.",
    };
  }

  refreshPresence();
  return {
    ok: true,
    message: `Status set to ${parsed.data.status.replace(/_/g, " ")}.`,
    status: data.work_status as WorkStatus,
    branch: String(data.branch),
  };
}

export async function getMyPresenceAction(): Promise<{
  status: WorkStatus;
  branch: string;
} | null> {
  const actor = await requireAnyRole(["admin", "hr_manager", "staff"]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("staff_presence")
    .select("work_status, branch")
    .eq("user_id", actor.id)
    .maybeSingle();
  if (!data) return { status: "available", branch: "Colombo" };
  return {
    status: data.work_status as WorkStatus,
    branch: String(data.branch || "Colombo"),
  };
}

export async function checkOutTodayAction(): Promise<PresenceResult> {
  const actor = await requireAnyRole(["staff"]);
  const supabase = await createClient();
  const workDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });

  const statusRes = await setWorkStatusAction("checked_out");
  if (!statusRes.ok) return statusRes;

  const { data: att } = await supabase
    .from("attendance")
    .select("id, check_out_at")
    .eq("employee_id", actor.id)
    .eq("work_date", workDate)
    .maybeSingle();

  if (att?.id && !att.check_out_at) {
    const { error } = await supabase
      .from("attendance")
      .update({ check_out_at: new Date().toISOString() })
      .eq("id", att.id)
      .eq("employee_id", actor.id)
      .is("check_out_at", null);
    if (error) {
      return {
        ok: true,
        message: "Status set to checked out. Attendance check-out needs dashboard confirmation.",
        status: "checked_out",
        branch: statusRes.branch,
      };
    }
  }

  refreshPresence();
  return {
    ok: true,
    message: "Checked out. Admin can see your status.",
    status: "checked_out",
    branch: statusRes.branch,
  };
}
