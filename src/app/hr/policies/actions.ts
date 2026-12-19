"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { SIGNABLE } from "./policy-content";
import { getCurrentProfile } from "@/lib/auth/server";

export type AckResult = { ok: boolean; message: string; codes?: string[] };

/**
 * Records that the signed-in user has read and accepted the given policies.
 * Only published (non-empty) signable policies are accepted, and the row is
 * always written for the current user (enforced again by RLS).
 */
export async function acknowledgePolicies(codes: string[]): Promise<AckResult> {
  if (!Array.isArray(codes) || codes.length === 0) {
    return { ok: false, message: "Select at least one policy to acknowledge." };
  }

  const valid = SIGNABLE.filter((p) => p.sections.length > 0 && codes.includes(p.code));
  if (valid.length === 0) {
    return { ok: false, message: "These policies are not available to acknowledge yet." };
  }

  const current = await getCurrentProfile();
  if (current.status !== "authenticated" || current.profile.role !== "hr_manager") {
    return { ok: false, message: "Your session has expired. Please sign in again." };
  }

  const supabase = await createClient();

  const { error } = await supabase.from("hr_policy_acknowledgements").upsert(
    valid.map((p) => ({
      user_id: current.profile.id,
      policy_code: p.code,
      policy_version: p.version,
    })),
    { onConflict: "user_id,policy_code,policy_version", ignoreDuplicates: true },
  );

  if (error) return { ok: false, message: `Could not save your acknowledgement: ${error.message}` };

  revalidatePath("/hr/policies");
  return {
    ok: true,
    message:
      valid.length === 1
        ? `${valid[0].title} acknowledged.`
        : `${valid.length} policies acknowledged.`,
    codes: valid.map((p) => p.code),
  };
}
