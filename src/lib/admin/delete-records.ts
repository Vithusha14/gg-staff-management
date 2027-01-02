import "server-only";

import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/server";
import { hasDelegationContext } from "@/lib/supabase/impersonation";
import { createClient } from "@/lib/supabase/server";

export type AdminDeleteResult =
  | { status: "success"; message: string }
  | { status: "error"; message: string; httpStatus: number };

function deleteSetupMessage(message: string | undefined) {
  return /admin_delete_(lead|staff)|gg_purge_row|schema cache|does not exist/i.test(
    message ?? "",
  )
    ? "Delete is not ready yet. Run supabase/scripts/admin_delete_leads_and_staff.sql in the Supabase SQL editor, then try again."
    : null;
}

async function requireAdminDelete(kind: "lead" | "staff"): Promise<AdminDeleteResult | null> {
  if (await hasDelegationContext()) {
    return {
      status: "error",
      message:
        kind === "lead"
          ? "Lead delete is unavailable during impersonation."
          : "Staff delete is unavailable during impersonation.",
      httpStatus: 403,
    };
  }

  const current = await getCurrentProfile();
  if (current.status !== "authenticated") {
    return { status: "error", message: "Sign in again.", httpStatus: 401 };
  }
  if (current.profile.mustChangePassword) {
    return { status: "error", message: "Change your password first.", httpStatus: 403 };
  }
  if (current.profile.role !== "admin") {
    return { status: "error", message: "Only an admin can delete this record.", httpStatus: 403 };
  }
  return null;
}

export async function deleteLeadAsAdmin(leadId: string): Promise<AdminDeleteResult> {
  const denied = await requireAdminDelete("lead");
  if (denied) return denied;

  const parsed = z.string().uuid().safeParse(leadId);
  if (!parsed.success) {
    return { status: "error", message: "Invalid lead.", httpStatus: 400 };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_delete_lead", {
    p_lead_id: parsed.data,
  });

  if (error) {
    console.error("Admin lead delete failed.", {
      code: error.code,
      message: error.message,
    });
    return {
      status: "error",
      message:
        deleteSetupMessage(error.message) ??
        error.message ??
        "Could not delete this lead.",
      httpStatus: 500,
    };
  }

  const name =
    data && typeof data === "object" && "name" in data && typeof data.name === "string"
      ? data.name
      : "Lead";

  return { status: "success", message: `“${name}” was deleted.` };
}

export async function deleteStaffAsAdmin(staffId: string): Promise<AdminDeleteResult> {
  const denied = await requireAdminDelete("staff");
  if (denied) return denied;

  const parsed = z.string().uuid().safeParse(staffId);
  if (!parsed.success) {
    return { status: "error", message: "Invalid staff account.", httpStatus: 400 };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_delete_staff", {
    p_staff_id: parsed.data,
  });

  if (error) {
    console.error("Admin staff delete failed.", {
      code: error.code,
      message: error.message,
    });
    return {
      status: "error",
      message:
        deleteSetupMessage(error.message) ??
        error.message ??
        "Could not delete this staff account.",
      httpStatus: 500,
    };
  }

  const name =
    data && typeof data === "object" && "name" in data && typeof data.name === "string"
      ? data.name
      : "Staff member";

  return { status: "success", message: `“${name}” was deleted.` };
}
