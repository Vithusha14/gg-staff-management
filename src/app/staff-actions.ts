"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  FOLLOWUP_TYPES,
  LEAD_STATUSES,
  type LeadActionState,
} from "@/lib/leads/types";
import { isLeadWorkflowReady } from "@/lib/leads/server";
import {
  STAFF_EMPLOYMENT_STATUSES,
  type StaffFormState,
} from "@/lib/staff/types";

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((value) => value || null);

function validDateParts(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const optionalDate = z
  .string()
  .trim()
  .refine((value) => {
    if (!value) return true;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return Boolean(match && validDateParts(Number(match[1]), Number(match[2]), Number(match[3])));
  }, "Enter a valid joining date.")
  .transform((value) => value || null);

const invitationSchema = z.object({
  first_name: z.string().trim().min(1, "Enter a first name.").max(80),
  last_name: z.string().trim().min(1, "Enter a last name.").max(80),
  work_email: z.string().trim().email("Enter a valid work email.").max(254),
  phone: optionalText(40),
  department: optionalText(100),
  job_title: optionalText(100),
  hired_on: optionalDate,
});

const updateSchema = z.object({
  id: z.string().uuid("Invalid staff profile."),
  first_name: z.string().trim().min(1, "Enter a first name.").max(80),
  last_name: z.string().trim().min(1, "Enter a last name.").max(80),
  phone: optionalText(40),
  department: optionalText(100),
  job_title: optionalText(100),
  hired_on: optionalDate,
  employment_status: z.enum(STAFF_EMPLOYMENT_STATUSES),
});

function getFieldErrors(error: z.ZodError): StaffFormState["fieldErrors"] {
  const fieldErrors: NonNullable<StaffFormState["fieldErrors"]> = {};

  for (const issue of error.issues) {
    const key = issue.path[0];
    if (
      typeof key === "string" &&
      key in fieldErrors === false &&
      [
        "first_name",
        "last_name",
        "work_email",
        "phone",
        "department",
        "job_title",
        "hired_on",
        "employment_status",
      ].includes(key)
    ) {
      fieldErrors[key as keyof typeof fieldErrors] = issue.message;
    }
  }

  return fieldErrors;
}

export async function inviteStaffAction(
  _previousState: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  await requireAnyRole(["admin", "hr_manager"]);

  const parsed = invitationSchema.safeParse({
    first_name: formData.get("first_name"),
    last_name: formData.get("last_name"),
    work_email: formData.get("work_email"),
    phone: formData.get("phone") ?? "",
    department: formData.get("department") ?? "",
    job_title: formData.get("job_title") ?? "",
    hired_on: formData.get("hired_on") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Review the highlighted fields.",
      fieldErrors: getFieldErrors(parsed.error),
    };
  }

  const adminClient = createAdminClient();
  if (!adminClient) {
    console.error("Staff invitation is unavailable: server-only service key is missing.");
    return {
      status: "error",
      message:
        "Staff invitations are not configured. Add SUPABASE_SERVICE_ROLE_KEY to the server environment (never NEXT_PUBLIC) and restart the app.",
    };
  }

  const appBaseUrl = getAppBaseUrl();
  if (!appBaseUrl) {
    return {
      status: "error",
      message:
        "Invitations are unavailable because NEXT_PUBLIC_SITE_URL is not configured correctly.",
    };
  }

  const email = parsed.data.work_email.toLowerCase();
  const redirectTo = new URL("/auth/callback?next=/reset-password", appBaseUrl);
  const { data: invited, error: inviteError } =
    await adminClient.auth.admin.inviteUserByEmail(email, {
      data: {
        first_name: parsed.data.first_name,
        last_name: parsed.data.last_name,
      },
      redirectTo: redirectTo.toString(),
    });

  if (inviteError || !invited.user) {
    console.error(
      "Supabase staff invitation failed.",
      inviteError?.code ?? "invited_user_missing",
    );
    return {
      status: "error",
      message:
        "The staff invitation could not be created. Check the email address and try again.",
    };
  }

  const supabase = await createClient();
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .update({
      work_email: email,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      phone: parsed.data.phone,
      department: parsed.data.department,
      job_title: parsed.data.job_title,
      hired_on: parsed.data.hired_on,
    })
    .eq("id", invited.user.id)
    .eq("role", "staff")
    .select("id")
    .maybeSingle();

  if (profileError || !profile) {
    console.error(
      "Invited staff profile update failed.",
      profileError?.code ?? "profile_not_updated",
    );
    revalidatePath("/admin/staff");
    revalidatePath("/hr/staff");
    return {
      status: "error",
      message:
        "The invite was sent, but the staff profile details could not be saved. Ask an administrator to review this new account.",
    };
  }

  revalidatePath("/admin/staff");
  revalidatePath("/admin/dashboard");
  revalidatePath("/hr/staff");
  revalidatePath("/hr/dashboard");

  return {
    status: "success",
    message: "Staff invitation sent. The account receives the default staff role.",
  };
}

export async function updateStaffProfileAction(
  _previousState: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  const actor = await requireAnyRole(["admin", "hr_manager"]);
  const parsed = updateSchema.safeParse({
    id: formData.get("id"),
    first_name: formData.get("first_name"),
    last_name: formData.get("last_name"),
    phone: formData.get("phone") ?? "",
    department: formData.get("department") ?? "",
    job_title: formData.get("job_title") ?? "",
    hired_on: formData.get("hired_on") ?? "",
    employment_status: formData.get("employment_status"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Review the highlighted fields.",
      fieldErrors: getFieldErrors(parsed.error),
    };
  }

  if (parsed.data.id === actor.id) {
    return {
      status: "error",
      message:
        "Use your own profile settings for self-service changes. Staff management cannot change your employment fields.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      phone: parsed.data.phone,
      department: parsed.data.department,
      job_title: parsed.data.job_title,
      hired_on: parsed.data.hired_on,
      employment_status: parsed.data.employment_status,
    })
    .eq("id", parsed.data.id)
    .neq("role", "admin")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Staff profile update failed.", error?.code ?? "profile_not_updated");
    return {
      status: "error",
      message:
        "The profile could not be updated. It may be unavailable to your role or no longer exist.",
    };
  }

  revalidatePath("/admin/staff");
  revalidatePath(`/admin/staff/${parsed.data.id}`);
  revalidatePath("/hr/staff");
  revalidatePath(`/hr/staff/${parsed.data.id}`);
  revalidatePath("/admin/dashboard");
  revalidatePath("/hr/dashboard");

  return {
    status: "success",
    message: "Staff profile updated.",
  };
}

const leadSchema = z.object({
  id: z.string().uuid().optional(),
  student_name: z.string().trim().min(1, "Enter the student's name.").max(160),
  student_email: z.union([z.string().trim().email(), z.literal("")]).transform(
    (value) => value || null,
  ),
  student_phone: optionalText(40),
  course_interest: optionalText(160),
  source: optionalText(100),
  status: z.enum(LEAD_STATUSES),
  notes: optionalText(5000),
  assigned_to: z.union([z.string().uuid(), z.literal("")]).transform(
    (value) => value || null,
  ),
});

export async function saveLeadAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager"]);
  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message: "Lead workflows are unavailable until the database migration is applied.",
    };
  }
  const parsed = leadSchema.safeParse({
    id: formData.get("id") || undefined,
    student_name: formData.get("student_name"),
    student_email: formData.get("student_email") ?? "",
    student_phone: formData.get("student_phone") ?? "",
    course_interest: formData.get("course_interest") ?? "",
    source: formData.get("source") ?? "",
    status: formData.get("status"),
    notes: formData.get("notes") ?? "",
    assigned_to: formData.get("assigned_to") ?? "",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { status: "error", message: "Review the highlighted fields.", fieldErrors };
  }

  const supabase = await createClient();
  const values = {
    student_name: parsed.data.student_name,
    student_email: parsed.data.student_email,
    student_phone: parsed.data.student_phone,
    course_interest: parsed.data.course_interest,
    source: parsed.data.source,
    status: parsed.data.status,
    notes: parsed.data.notes,
    assigned_to: parsed.data.assigned_to,
  };

  if (parsed.data.id) {
    const { data, error } = await supabase
      .from("leads")
      .update(values)
      .eq("id", parsed.data.id)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      console.error("Lead update failed.", error?.code ?? "lead_not_updated");
      return {
        status: "error",
        message:
          "The lead could not be updated. Check access and assignment rules, then try again.",
      };
    }
    revalidateLeadPaths(actor.role, parsed.data.id);
    return { status: "success", message: "Lead details updated." };
  }

  const { data, error } = await supabase
    .from("leads")
    .insert({ ...values, created_by: actor.id })
    .select("id")
    .single();
  if (error || !data) {
    console.error("Lead creation failed.", error?.code ?? "lead_not_created");
    return {
      status: "error",
      message:
        "The lead could not be created. Confirm the assignment is valid and try again.",
    };
  }

  revalidateLeadPaths(actor.role, data.id);
  redirect(actor.role === "admin" ? "/admin/leads" : "/hr/leads");
}

function revalidateLeadPaths(
  role: "admin" | "hr_manager" | "staff",
  leadId: string,
) {
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/dashboard");
  revalidatePath("/admin/leads/distribution");
  revalidatePath("/admin/leads/red-flags");
  revalidatePath("/admin/leads/pipeline");
  revalidatePath("/admin/leads/follow-ups");
  revalidatePath("/hr/leads");
  revalidatePath("/hr/follow-ups");
  revalidatePath("/staff/leads");
  revalidatePath("/staff/follow-ups");
  revalidatePath(`/${role === "hr_manager" ? "hr" : role}/leads/${leadId}`);
}

export async function updateAssignedLeadStatusAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["staff"]);
  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message: "Lead workflows are unavailable until the database migration is applied.",
    };
  }
  const parsed = z
    .object({
      id: z.string().uuid(),
      status: z.enum(LEAD_STATUSES),
    })
    .safeParse({
      id: formData.get("id"),
      status: formData.get("status"),
    });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a valid lead status.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id)
    .eq("assigned_to", actor.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error(
      "Assigned lead status update failed.",
      error?.code ?? "lead_not_updated",
    );
    return {
      status: "error",
      message:
        "The lead status could not be updated. Confirm that it is still assigned to you.",
    };
  }

  revalidateLeadPaths("staff", parsed.data.id);
  return { status: "success", message: "Lead status updated." };
}

const followupSchema = z.object({
  lead_id: z.string().uuid(),
  interaction_type: z.enum(FOLLOWUP_TYPES),
  notes: z.string().trim().min(1, "Enter a follow-up note.").max(5000),
  outcome: optionalText(1000),
  next_followup_at: z
    .string()
    .trim()
    .refine((value) => {
      if (!value) return true;
      const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
      return Boolean(
        match &&
          validDateParts(Number(match[1]), Number(match[2]), Number(match[3])) &&
          Number(match[4]) <= 23 &&
          Number(match[5]) <= 59,
      );
    }, {
      message: "Enter a valid follow-up date and time.",
    })
    .transform((value) =>
      value ? new Date(`${value}:00+05:30`).toISOString() : null,
    ),
});

export async function addLeadFollowupAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["admin", "staff"]);
  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message: "Lead workflows are unavailable until the database migration is applied.",
    };
  }
  const parsed = followupSchema.safeParse({
    lead_id: formData.get("lead_id"),
    interaction_type: formData.get("interaction_type"),
    notes: formData.get("notes"),
    outcome: formData.get("outcome") ?? "",
    next_followup_at: formData.get("next_followup_at") ?? "",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { status: "error", message: "Review the highlighted fields.", fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("lead_followups").insert({
    lead_id: parsed.data.lead_id,
    author_id: actor.id,
    interaction_type: parsed.data.interaction_type,
    notes: parsed.data.notes,
    outcome: parsed.data.outcome,
    next_followup_at: parsed.data.next_followup_at,
  });

  if (error) {
    console.error("Lead follow-up creation failed.", error.code ?? "unknown");
    return {
      status: "error",
      message:
        "The follow-up could not be saved. Check that the lead is assigned to you and try again.",
    };
  }

  revalidateLeadPaths(actor.role, parsed.data.lead_id);
  return { status: "success", message: "Follow-up saved." };
}
