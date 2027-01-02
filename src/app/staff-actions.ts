"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAnyRole, requireRole } from "@/lib/auth/server";
import {
  buildStaffAuthEmail,
  logStaffAccountEvent,
  normalizeUsername,
} from "@/lib/auth/staff-username";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hasDelegationContext, readDelegationStatusForRequest } from "@/lib/supabase/impersonation";
import {
  FOLLOWUP_TYPES,
  LEAD_STATUSES,
  type LeadActionState,
} from "@/lib/leads/types";
import { parseCsv } from "@/lib/leads/csv";
import { isLeadWorkflowReady } from "@/lib/leads/server";
import { canCreateLead } from "@/lib/positions/paths";
import {
  STAFF_EMPLOYMENT_STATUSES,
  type StaffFormState,
} from "@/lib/staff/types";

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((value) => value || null);

const optionalPhone = z
  .string()
  .trim()
  .max(40)
  .refine(
    (value) =>
      !value ||
      (/^[+()\d\s.-]+$/.test(value) && value.replace(/\D/g, "").length >= 7),
    "Enter a valid phone number.",
  )
  .transform((value) => value || null);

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
    return Boolean(
      match &&
        validDateParts(
          Number(match[1]),
          Number(match[2]),
          Number(match[3]),
        ),
    );
  }, "Enter a valid joining date.")
  .transform((value) => value || null);

const positionCodeField = z.preprocess(
  (v) => {
    const s = String(v ?? "").trim();
    return s.length > 0 ? s : null;
  },
  z.enum([
    "founder_ceo",
    "coo",
    "head_bd_visa",
    "head_admissions_hr",
    "admissions_executive",
    "student_counsellor",
    "jr_counsellor_tiktok",
    "bd_executive",
    "marketing_social_lead",
    "comms_coordinator",
    "front_desk",
    "software_engineer",
  ]).nullable(),
);

const employeePasswordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters.")
  .max(72, "Password must be at most 72 characters.")
  .regex(/[A-Z]/, "Include at least one uppercase letter.")
  .regex(/[a-z]/, "Include at least one lowercase letter.")
  .regex(/[0-9]/, "Include at least one number.");

const employeeAccountSchema = z.object({
  first_name: z.string().trim().min(1, "Enter a first name.").max(80),
  last_name: z.string().trim().min(1, "Enter a last name.").max(80),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .max(32, "Username must be at most 32 characters.")
    .regex(
      /^[a-zA-Z][a-zA-Z0-9._-]*$/,
      "Username must start with a letter and use only letters, numbers, . _ -",
    ),
  password: employeePasswordSchema,
  work_email: z
    .string()
    .trim()
    .max(254)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null))
    .refine((v) => v == null || z.string().email().safeParse(v).success, {
      message: "Enter a valid work email.",
    }),
  phone: optionalText(40),
  department: optionalText(100),
  job_title: optionalText(100),
  position_code: positionCodeField,
  hired_on: optionalDate,
  employment_status: z.enum(STAFF_EMPLOYMENT_STATUSES),
});

const updateSchema = z.object({
  id: z.string().uuid("Invalid staff profile."),
  first_name: z.string().trim().min(1, "Enter a first name.").max(80),
  last_name: z.string().trim().min(1, "Enter a last name.").max(80),
  work_email: z
    .string()
    .trim()
    .max(254)
    .optional()
    .nullable()
    .transform((v) => (v && v.length ? v : null))
    .refine((v) => v == null || z.string().email().safeParse(v).success, {
      message: "Enter a valid work email.",
    }),
  phone: optionalText(40),
  address: optionalText(240),
  department: optionalText(100),
  job_title: optionalText(100),
  position_code: positionCodeField,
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
        "username",
        "password",
        "work_email",
        "phone",
        "department",
        "job_title",
        "position_code",
        "hired_on",
        "employment_status",
      ].includes(key)
    ) {
      fieldErrors[key as keyof typeof fieldErrors] = issue.message;
    }
  }

  return fieldErrors;
}

async function rollbackNewAuthUser(userId: string) {
  const adminClient = createAdminClient();
  if (!adminClient) return;

  const { error: profileDeleteError } = await adminClient
    .from("profiles")
    .delete()
    .eq("id", userId);

  if (profileDeleteError) {
    console.error(
      "New account profile cleanup failed.",
      profileDeleteError.code ?? "unknown",
    );
  }

  const { error: authDeleteError } =
    await adminClient.auth.admin.deleteUser(userId);

  if (authDeleteError) {
    console.error(
      "New Auth account cleanup failed.",
      authDeleteError.code ?? "unknown",
    );
  }
}

export async function createStaffAccountAction(
  _previousState: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  if (await hasDelegationContext()) return { status: "error", message: "Account provisioning is unavailable during impersonation." };
  const actor = await requireRole("admin");

  const parsed = employeeAccountSchema.safeParse({
    first_name: formData.get("first_name"),
    last_name: formData.get("last_name"),
    username: formData.get("username"),
    password: formData.get("password"),
    work_email: formData.get("work_email") || null,
    phone: formData.get("phone") ?? "",
    department: formData.get("department") ?? "",
    job_title: formData.get("job_title") ?? "",
    position_code: formData.get("position_code") ?? "",
    hired_on: formData.get("hired_on") ?? "",
    employment_status: formData.get("employment_status") || "active",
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
    console.error(
      "Staff account creation is unavailable: server-only service key is missing.",
    );

    return {
      status: "error",
      message:
        "Direct Staff account creation is not configured. Add SUPABASE_SERVICE_ROLE_KEY to the server environment (never NEXT_PUBLIC) and restart the app.",
    };
  }

  const username = normalizeUsername(parsed.data.username);
  const authEmail = buildStaffAuthEmail(username);
  const workEmail = parsed.data.work_email
    ? parsed.data.work_email.toLowerCase()
    : null;
  const password = parsed.data.password;

  const { data: existingUsername } = await adminClient
    .from("profiles")
    .select("id")
    .ilike("username", username)
    .limit(1)
    .maybeSingle();

  if (existingUsername) {
    return {
      status: "error",
      fieldErrors: { username: "This username is already taken." },
      message: "Review the highlighted field.",
    };
  }

  if (workEmail) {
    const { data: existingEmail, error: existingEmailError } = await adminClient
      .from("profiles")
      .select("id")
      .ilike("work_email", workEmail)
      .limit(1)
      .maybeSingle();

    if (existingEmailError) {
      console.error("Staff duplicate-email check failed.", existingEmailError.code);
      return {
        status: "error",
        message:
          "We couldn't verify whether this email is already in use. Try again.",
      };
    }

    if (existingEmail) {
      return {
        status: "error",
        fieldErrors: {
          work_email: "An account with this work email already exists.",
        },
        message: "Review the highlighted field.",
      };
    }
  }

  const { data: created, error: createError } =
    await adminClient.auth.admin.createUser({
      email: authEmail,
      password,
      email_confirm: true,
      app_metadata: {
        require_password_change: false,
        login_username: username,
      },
      user_metadata: {
        first_name: parsed.data.first_name,
        last_name: parsed.data.last_name,
        username,
      },
    });

  if (createError || !created.user) {
    console.error("Supabase Staff account creation failed.", {
      code: createError?.code,
      message: createError?.message,
    });

    return {
      status: "error",
      message:
        "The Staff account could not be created. Check the username and try again.",
    };
  }

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .update({
      username,
      work_email: workEmail,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      phone: parsed.data.phone,
      department: parsed.data.department,
      job_title: parsed.data.job_title,
      position_code: parsed.data.position_code,
      hired_on: parsed.data.hired_on,
      employment_status: parsed.data.employment_status,
    })
    .eq("id", created.user.id)
    .eq("role", "staff")
    .select("id")
    .maybeSingle();

  if (profileError || !profile) {
    console.error("New Staff profile update failed.", {
      code: profileError?.code,
      message: profileError?.message,
    });
    await rollbackNewAuthUser(created.user.id);
    return {
      status: "error",
      message:
        "The Auth account was created but the profile could not be completed. Cleanup was attempted; contact an administrator before retrying.",
    };
  }

  const { error: identityError } = await adminClient
    .from("staff_auth_identities")
    .insert({
      user_id: created.user.id,
      auth_email: authEmail,
    });

  if (identityError) {
    console.error("Staff auth identity insert failed.", {
      code: identityError.code,
      message: identityError.message,
    });
    await rollbackNewAuthUser(created.user.id);
    const missing =
      /does not exist|42P01|staff_auth_identities/i.test(
        identityError.message ?? "",
      ) || identityError.code === "42P01";
    const checkFail = /check constraint|23514/i.test(identityError.message ?? "");
    return {
      status: "error",
      message: missing
        ? "Account identity mapping failed. Apply migrations 20261215200000_staff_username_auth_flow.sql and 20261215201000_fix_staff_auth_identity_check.sql in Supabase, then retry."
        : checkFail
          ? "Account identity mapping failed a database check. Apply 20261215201000_fix_staff_auth_identity_check.sql in Supabase, then retry."
          : `Account identity mapping failed: ${identityError.message}`,
    };
  }

  await logStaffAccountEvent({
    actorId: actor.id,
    subjectUserId: created.user.id,
    eventType: "account_created",
    metadata: {
      username,
      position_code: parsed.data.position_code,
      employment_status: parsed.data.employment_status,
    },
  });

  revalidatePath("/admin/staff");
  revalidatePath("/admin/dashboard");
  revalidatePath("/hr/staff");
  revalidatePath("/hr/dashboard");

  return {
    status: "success",
    message:
      "Staff account created. Share the username and password privately. The employee can sign in with these credentials.",
    temporaryPassword: password,
    createdUsername: username,
  };
}

const hrInviteSchema = z.object({
  first_name: z.string().trim().min(1, "Enter a first name.").max(80),
  last_name: z.string().trim().min(1, "Enter a last name.").max(80),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .max(32, "Username must be at most 32 characters.")
    .regex(
      /^[a-zA-Z][a-zA-Z0-9._-]*$/,
      "Username must start with a letter and use only letters, numbers, . _ -",
    ),
  password: employeePasswordSchema,
  work_email: z.string().trim().email("Enter a valid work email.").max(254),
  phone: optionalText(40),
  department: optionalText(100),
  job_title: optionalText(100),
  position_code: positionCodeField,
  hired_on: optionalDate,
});

export async function inviteHrManagerAction(
  _previousState: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  if (await hasDelegationContext()) return { status: "error", message: "Account provisioning is unavailable during impersonation." };
  const actor = await requireRole("admin");

  const parsed = hrInviteSchema.safeParse({
    first_name: formData.get("first_name"),
    last_name: formData.get("last_name"),
    username: formData.get("username"),
    password: formData.get("password"),
    work_email: formData.get("work_email"),
    phone: formData.get("phone") ?? "",
    department: formData.get("department") ?? "",
    job_title: formData.get("job_title") ?? "",
    position_code: formData.get("position_code") ?? "",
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
    console.error(
      "HR Manager invitation is unavailable: server-only service key is missing.",
    );

    return {
      status: "error",
      message:
        "HR Manager invitations require the server-only SUPABASE_SERVICE_ROLE_KEY. Configure it and restart the app.",
    };
  }

  const email = parsed.data.work_email.toLowerCase();
  const username = normalizeUsername(parsed.data.username);
  const authEmail = buildStaffAuthEmail(username);

  const { data: existingUsername } = await adminClient
    .from("profiles")
    .select("id")
    .ilike("username", username)
    .limit(1)
    .maybeSingle();

  if (existingUsername) {
    return {
      status: "error",
      fieldErrors: { username: "This username is already taken." },
      message: "Review the highlighted field.",
    };
  }

  const {
    data: existingProfile,
    error: existingProfileError,
  } = await adminClient
    .from("profiles")
    .select("id")
    .ilike("work_email", email)
    .limit(1)
    .maybeSingle();

  if (existingProfileError) {
    console.error("HR Manager duplicate-email check failed.", {
      code: existingProfileError.code,
      message: existingProfileError.message,
      details: existingProfileError.details,
      hint: existingProfileError.hint,
    });

    return {
      status: "error",
      message:
        "We couldn't verify whether this email is already in use. Check the server terminal for details and try again.",
    };
  }

  if (existingProfile) {
    return {
      status: "error",
      fieldErrors: {
        work_email: "An account with this email already exists.",
      },
      message: "Review the highlighted field.",
    };
  }

  const { data: created, error: createError } =
    await adminClient.auth.admin.createUser({
      email: authEmail,
      password: parsed.data.password,
      email_confirm: true,
      app_metadata: {
        require_password_change: false,
        login_username: username,
      },
      user_metadata: {
        first_name: parsed.data.first_name,
        last_name: parsed.data.last_name,
        username,
      },
    });

  if (createError || !created.user) {
    console.error("Supabase HR Manager account creation failed.", {
      code: createError?.code,
      message: createError?.message,
    });

    return {
      status: "error",
      message:
        "The HR Manager account could not be created. Check the username and try again.",
    };
  }

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .update({
      role: "hr_manager",
      username,
      work_email: email,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      phone: parsed.data.phone,
      department: parsed.data.department,
      job_title: parsed.data.job_title,
      position_code: parsed.data.position_code,
      hired_on: parsed.data.hired_on,
    })
    .eq("id", created.user.id)
    .eq("role", "staff")
    .select("id")
    .maybeSingle();

  if (profileError || !profile) {
    console.error("HR Manager profile update failed.", {
      code: profileError?.code,
      message: profileError?.message,
      details: profileError?.details,
      hint: profileError?.hint,
    });

    await rollbackNewAuthUser(created.user.id);

    return {
      status: "error",
      message:
        "The Auth account was created but the HR Manager profile could not be completed. Cleanup was attempted; contact an administrator before retrying.",
    };
  }

  const { error: identityError } = await adminClient
    .from("staff_auth_identities")
    .insert({
      user_id: created.user.id,
      auth_email: authEmail,
    });

  if (identityError) {
    console.error("HR Manager auth identity insert failed.", identityError.code ?? "unknown");
    await rollbackNewAuthUser(created.user.id);
    return {
      status: "error",
      message: "Account identity mapping failed. Contact an administrator before retrying.",
    };
  }

  await logStaffAccountEvent({
    actorId: actor.id,
    subjectUserId: created.user.id,
    eventType: "account_created",
    metadata: { username, role: "hr_manager" },
  });

  revalidatePath("/admin/hr");
  revalidatePath("/admin/staff");
  revalidatePath("/admin/dashboard");

  return {
    status: "success",
    message:
      "HR Manager account created. Share the username and password privately. They can sign in with these credentials.",
    temporaryPassword: parsed.data.password,
    createdUsername: username,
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
    work_email: formData.get("work_email") || null,
    phone: formData.get("phone") ?? "",
    address: formData.get("address") ?? "",
    department: formData.get("department") ?? "",
    job_title: formData.get("job_title") ?? "",
    position_code: formData.get("position_code") ?? "",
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
  const { data: before } = await supabase
    .from("profiles")
    .select("position_code, employment_status, work_email")
    .eq("id", parsed.data.id)
    .neq("role", "admin")
    .maybeSingle();

  const { data, error } = await supabase
    .from("profiles")
    .update({
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      work_email: parsed.data.work_email,
      phone: parsed.data.phone,
      address: parsed.data.address,
      department: parsed.data.department,
      job_title: parsed.data.job_title,
      position_code: parsed.data.position_code,
      hired_on: parsed.data.hired_on,
      employment_status: parsed.data.employment_status,
    })
    .eq("id", parsed.data.id)
    .neq("role", "admin")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Staff profile update failed.", {
      code: error?.code,
      message: error?.message,
      details: error?.details,
      hint: error?.hint,
    });

    return {
      status: "error",
      message:
        "The profile could not be updated. It may be unavailable to your role or no longer exist.",
    };
  }

  if (before?.position_code !== parsed.data.position_code) {
    const delegation = await readDelegationStatusForRequest();
    await logStaffAccountEvent({
      actorId: delegation.active ? delegation.actorId ?? actor.id : actor.id,
      subjectUserId: parsed.data.id,
      eventType: "position_changed",
      metadata: {
        from: before?.position_code ?? null,
        to: parsed.data.position_code,
      },
    });
  }

  if (
    before?.employment_status !== parsed.data.employment_status &&
    (parsed.data.employment_status === "inactive" ||
      parsed.data.employment_status === "terminated")
  ) {
    const delegation = await readDelegationStatusForRequest();
    await logStaffAccountEvent({
      actorId: delegation.active ? delegation.actorId ?? actor.id : actor.id,
      subjectUserId: parsed.data.id,
      eventType: "account_deactivated",
      metadata: { status: parsed.data.employment_status },
    });
  } else if (
    before?.employment_status !== parsed.data.employment_status &&
    parsed.data.employment_status === "active"
  ) {
    const delegation = await readDelegationStatusForRequest();
    await logStaffAccountEvent({
      actorId: delegation.active ? delegation.actorId ?? actor.id : actor.id,
      subjectUserId: parsed.data.id,
      eventType: "account_activated",
      metadata: { status: parsed.data.employment_status },
    });
  }

  if ((before?.work_email ?? null) !== (parsed.data.work_email ?? null)) {
    const delegation = await readDelegationStatusForRequest();
    await logStaffAccountEvent({
      actorId: delegation.active ? delegation.actorId ?? actor.id : actor.id,
      subjectUserId: parsed.data.id,
      eventType: "work_email_updated",
      metadata: {},
    });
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

export async function resetStaffTemporaryPasswordAction(
  _previousState: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  if (await hasDelegationContext()) return { status: "error", message: "Password administration is unavailable during impersonation." };
  const actor = await requireRole("admin");
  const id = String(formData.get("id") ?? "").trim();
  const provided = String(formData.get("password") ?? "").trim();

  if (!z.string().uuid().safeParse(id).success) {
    return { status: "error", message: "Invalid staff profile." };
  }
  if (id === actor.id) {
    return { status: "error", message: "You cannot reset your own password here." };
  }

  const passwordParse = employeePasswordSchema.safeParse(provided);

  if (!passwordParse.success) {
    return {
      status: "error",
      message: "Enter a password with at least 12 characters, including uppercase, lowercase, and a number.",
      fieldErrors: { password: passwordParse.error.issues[0]?.message },
    };
  }

  const temporaryPassword = passwordParse.data;
  const adminClient = createAdminClient();
  if (!adminClient) {
    return {
      status: "error",
      message:
        "Password reset requires SUPABASE_SERVICE_ROLE_KEY on the server.",
    };
  }

  const { data: profile } = await adminClient
    .from("profiles")
    .select("id, role")
    .eq("id", id)
    .neq("role", "admin")
    .maybeSingle();

  if (!profile) {
    return { status: "error", message: "Staff profile not found." };
  }

  const { data: userData, error: getError } =
    await adminClient.auth.admin.getUserById(id);
  if (getError || !userData.user) {
    return { status: "error", message: "Auth user could not be loaded." };
  }

  const { error } = await adminClient.auth.admin.updateUserById(id, {
    password: temporaryPassword,
    app_metadata: {
      ...userData.user.app_metadata,
      require_password_change: false,
    },
  });

  if (error) {
    console.error("Admin password reset failed.", error.code ?? "unknown");
    return { status: "error", message: "The password could not be updated." };
  }

  await logStaffAccountEvent({
    actorId: actor.id,
    subjectUserId: id,
    eventType: "password_reset",
    metadata: { forced_change: false },
  });

  const { completePendingPasswordRequests } = await import("@/app/password-request-actions");
  await completePendingPasswordRequests({
    employeeId: id,
    adminId: actor.id,
  });

  revalidatePath(`/admin/staff/${id}`);
  revalidatePath("/admin/staff/password-requests");
  revalidatePath("/admin/notifications");
  revalidatePath("/staff/notifications");
  revalidatePath("/hr/notifications");
  revalidatePath(`/hr/staff/${id}`);

  return {
    status: "success",
    message:
      "Password updated. Share the new password privately. It is shown once below.",
    temporaryPassword,
  };
}

const staffRoleSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["staff", "hr_manager"]),
});

export async function updateManagedStaffRoleAction(
  _previousState: StaffFormState,
  formData: FormData,
): Promise<StaffFormState> {
  const actor = await requireRole("admin");

  const parsed = staffRoleSchema.safeParse({
    id: formData.get("id"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a valid Staff or HR Manager role.",
    };
  }

  if (parsed.data.id === actor.id) {
    return {
      status: "error",
      message: "You cannot change your own role.",
    };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("profiles")
    .update({ role: parsed.data.role })
    .eq("id", parsed.data.id)
    .in("role", ["staff", "hr_manager"])
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Managed staff role update failed.", {
      code: error?.code,
      message: error?.message,
    });

    return {
      status: "error",
      message:
        "The role could not be updated. Admin accounts cannot be changed here.",
    };
  }

  revalidatePath("/admin/staff");
  revalidatePath(`/admin/staff/${parsed.data.id}`);
  revalidatePath("/admin/hr");
  revalidatePath("/hr/staff");
  revalidatePath("/admin/dashboard");
  revalidatePath("/hr/dashboard");

  return {
    status: "success",
    message: `Profile role updated to ${
      parsed.data.role === "hr_manager" ? "HR Manager" : "Staff"
    }.`,
  };
}

export async function updateLeadAssignmentAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  await requireAnyRole(["admin", "hr_manager"]);

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
    };
  }

  const parsed = z
    .object({
      id: z.string().uuid(),
      assigned_to: z.union([z.string().uuid(), z.literal("")]),
    })
    .safeParse({
      id: formData.get("id"),
      assigned_to: formData.get("assigned_to"),
    });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Choose a valid lead and staff assignment.",
    };
  }

  const supabase = await createClient();

  if (parsed.data.assigned_to) {
    const { data: assignee, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", parsed.data.assigned_to)
      .eq("role", "staff")
      .eq("employment_status", "active")
      .maybeSingle();

    if (error || !assignee) {
      console.error("Lead assignment validation failed.", {
        code: error?.code,
        message: error?.message,
      });

      return {
        status: "error",
        message: "Only active Staff can be assigned.",
      };
    }
  }

  const { data, error } = await supabase
    .from("leads")
    .update({ assigned_to: parsed.data.assigned_to || null })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Lead reassignment failed.", {
      code: error?.code,
      message: error?.message,
    });

    return {
      status: "error",
      message: error?.message || "Lead assignment could not be saved.",
    };
  }

  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/distribution");
  revalidatePath("/admin/leads/unassigned");
  revalidatePath("/admin/leads/red-flags");
  revalidatePath("/admin/leads/new-portal");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/dashboard");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/hr/leads/new-portal");
  revalidatePath("/staff/leads");
  revalidatePath("/staff/leads/centre");

  return {
    status: "success",
    message: "Lead assignment saved.",
  };
}

/** Direct assign helper for Lead Centre (HR/Admin). */
export async function assignLeadToStaffAction(
  leadId: string,
  staffId: string,
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const form = new FormData();
  form.set("id", leadId);
  form.set("assigned_to", staffId);
  const result = await updateLeadAssignmentAction({}, form);
  if (result.status === "success") {
    return { ok: true, message: result.message ?? "Lead assigned." };
  }
  return { ok: false, message: result.message ?? "Could not assign lead." };
}

export async function updateLeadStatusAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  await requireRole("admin");

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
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
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Lead status update failed.", {
      code: error?.code,
      message: error?.message,
    });

    return {
      status: "error",
      message: "Lead status could not be updated.",
    };
  }

  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/red-flags");
  revalidatePath("/admin/dashboard");

  return {
    status: "success",
    message: "Lead status updated.",
  };
}

export async function importLeadsAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const actor = await requireRole("admin");

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
    };
  }

  const value = formData.get("file");

  if (
    !(value instanceof File) ||
    value.size === 0 ||
    value.size > 5 * 1024 * 1024
  ) {
    return {
      status: "error",
      message: "Choose a CSV file no larger than 5 MB.",
    };
  }

  const parsedRows = parseCsv(
    (await value.text()).replace(/^\uFEFF/, ""),
  );

  if (!parsedRows || parsedRows.length < 2 || parsedRows.length > 1001) {
    return {
      status: "error",
      message:
        "CSV must have valid quoting and contain 1 to 1,000 data rows.",
    };
  }

  const headers = parsedRows[0].map((header) =>
    header.trim().toLowerCase(),
  );

  const allowedHeaders = [
    "student_name",
    "student_email",
    "student_phone",
    "course_interest",
    "source",
    "status",
    "notes",
  ];

  if (
    new Set(headers).size !== headers.length ||
    headers.some((header) => !allowedHeaders.includes(header)) ||
    !headers.includes("student_name")
  ) {
    return {
      status: "error",
      message: `Use unique headers from: ${allowedHeaders.join(", ")}. student_name is required.`,
    };
  }

  const column = (name: string) => headers.indexOf(name);
  const emailSet = new Set<string>();
  const phoneSet = new Set<string>();
  const rowNumbers: number[] = [];

  const leads: {
    student_name: string;
    student_email: string | null;
    student_phone: string | null;
    course_interest: string | null;
    source: string | null;
    status: (typeof LEAD_STATUSES)[number];
    notes: string | null;
    created_by: string;
    assigned_to: null;
  }[] = [];

  for (const [index, row] of parsedRows.slice(1).entries()) {
    if (row.length !== headers.length) {
      return {
        status: "error",
        message: `CSV row ${index + 2} has an unexpected number of columns.`,
      };
    }

    const optional = (name: string) =>
      column(name) < 0 ? "" : row[column(name)] ?? "";

    const input = {
      student_name: row[column("student_name")]?.trim() ?? "",
      student_email: optional("student_email").trim(),
      student_phone: optional("student_phone").trim(),
      course_interest: optional("course_interest").trim(),
      source: optional("source").trim(),
      status: optional("status").trim() || "new",
      notes: optional("notes").trim(),
    };

    const result = z
      .object({
        student_name: z.string().min(1).max(160),
        student_email: z.union([
          z.string().email().max(254),
          z.literal(""),
        ]),
        student_phone: z.string().max(40).refine(
          (phone) =>
            !phone ||
            (/^[+()\d\s.-]+$/.test(phone) &&
              phone.replace(/\D/g, "").length >= 7),
          "Enter a valid phone number.",
        ),
        course_interest: z.string().max(160),
        source: z.string().max(100),
        status: z.enum(LEAD_STATUSES),
        notes: z.string().max(5000),
      })
      .safeParse(input);

    if (!result.success) {
      return {
        status: "error",
        message: `CSV row ${index + 2} contains invalid lead data.`,
      };
    }

    const normalizedEmail = result.data.student_email.toLowerCase();

    if (normalizedEmail && emailSet.has(normalizedEmail)) {
      return {
        status: "error",
        message: `CSV contains a repeated email at row ${index + 2}.`,
      };
    }

    if (normalizedEmail) emailSet.add(normalizedEmail);

    const normalizedPhone = result.data.student_phone.replace(
      /[^\d+]/g,
      "",
    );

    if (normalizedPhone && phoneSet.has(normalizedPhone)) {
      return {
        status: "error",
        message: `CSV contains a repeated phone number at row ${index + 2}.`,
      };
    }

    if (normalizedPhone) phoneSet.add(normalizedPhone);

    leads.push({
      student_name: result.data.student_name,
      student_email: normalizedEmail || null,
      student_phone: result.data.student_phone || null,
      course_interest: result.data.course_interest || null,
      source: result.data.source || null,
      status: result.data.status,
      notes: result.data.notes || null,
      created_by: actor.id,
      assigned_to: null,
    });

    rowNumbers.push(index + 2);
  }

  if (leads.length === 0) {
    return {
      status: "error",
      message: "The CSV contains no lead rows.",
    };
  }

  const supabase = await createClient();

  const importEmails = [
    ...new Set(
      leads.flatMap((lead) =>
        lead.student_email ? [lead.student_email] : [],
      ),
    ),
  ];

  if (importEmails.length) {
    const { data: existing, error } = await supabase
      .from("leads")
      .select("student_email")
      .in("student_email", importEmails);

    if (error) {
      console.error("Lead import duplicate check failed.", {
        code: error.code,
        message: error.message,
      });

      return {
        status: "error",
        message:
          "Existing lead duplicates could not be checked. No rows were imported.",
      };
    }

    const existingEmails = new Set(
      (existing ?? []).map((lead) =>
        lead.student_email?.toLowerCase(),
      ),
    );

    const duplicateIndex = leads.findIndex(
      (lead) =>
        lead.student_email &&
        existingEmails.has(lead.student_email),
    );

    if (duplicateIndex >= 0) {
      return {
        status: "error",
        message: `CSV row ${rowNumbers[duplicateIndex]} matches an existing lead email. No rows were imported.`,
      };
    }
  }

  const importPhones = [
    ...new Set(
      leads.flatMap((lead) =>
        lead.student_phone ? [lead.student_phone] : [],
      ),
    ),
  ];

  if (importPhones.length) {
    const { data: existing, error } = await supabase
      .from("leads")
      .select("student_phone")
      .in("student_phone", importPhones);

    if (error) {
      console.error("Lead import phone duplicate check failed.", {
        code: error.code,
        message: error.message,
      });

      return {
        status: "error",
        message:
          "Existing lead duplicates could not be checked. No rows were imported.",
      };
    }

    const existingPhones = new Set(
      (existing ?? []).map((lead) => lead.student_phone),
    );

    const duplicateIndex = leads.findIndex(
      (lead) =>
        lead.student_phone &&
        existingPhones.has(lead.student_phone),
    );

    if (duplicateIndex >= 0) {
      return {
        status: "error",
        message: `CSV row ${rowNumbers[duplicateIndex]} matches an existing lead phone. No rows were imported.`,
      };
    }
  }

  const { error } = await supabase.from("leads").insert(leads);

  if (error) {
    console.error("Lead CSV import failed.", {
      code: error.code,
      message: error.message,
    });

    return {
      status: "error",
      message:
        "No leads were imported. Check your access and the CSV data.",
    };
  }

  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/distribution");
  revalidatePath("/admin/dashboard");

  return {
    status: "success",
    message: `${leads.length} leads imported. Automatic assignment runs only when enabled and a counselor is eligible.`,
  };
}

const leadSchema = z.object({
  id: z.string().uuid().optional(),
  student_name: z
    .string()
    .trim()
    .min(1, "Enter the student's name.")
    .max(160),
  student_email: z
    .union([z.string().trim().email().max(254), z.literal("")])
    .transform((value) => value || null),
  student_phone: optionalPhone,
  course_interest: optionalText(160),
  source: optionalText(100),
  destination: optionalText(160),
  lead_category: z
    .union([z.enum(["organic", "inorganic"]), z.literal("")])
    .transform((value) => value || null),
  status: z.enum(LEAD_STATUSES),
  notes: optionalText(5000),
  assigned_to: z
    .union([z.string().uuid(), z.literal("")])
    .transform((value) => value || null),
});

export async function saveLeadAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["admin", "staff", "hr_manager"]);
  const isStaff = actor.role === "staff";
  const isHr = actor.role === "hr_manager";

  const returnTo = String(formData.get("return_to") ?? "");

  const redirectPath = isStaff
    ? returnTo.startsWith("/staff/leads")
      ? returnTo
      : "/staff/leads/centre"
    : isHr
      ? returnTo.startsWith("/hr/leads")
        ? returnTo
        : "/hr/leads/centre"
      : returnTo === "/admin/leads/centre"
        ? "/admin/leads/centre"
        : "/admin/leads";

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
    };
  }

  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const combinedName = [firstName, lastName].filter(Boolean).join(" ").trim();
  const studentNameRaw = String(formData.get("student_name") ?? "").trim();
  const studentName = combinedName || studentNameRaw;

  const parsed = leadSchema.safeParse({
    id: formData.get("id") || undefined,
    student_name: studentName,
    student_email: formData.get("student_email") ?? "",
    student_phone: formData.get("student_phone") ?? "",
    course_interest: formData.get("course_interest") ?? "",
    source: formData.get("source") ?? "",
    destination: formData.get("destination") ?? "",
    lead_category: formData.get("lead_category") ?? "",
    status: formData.get("status") || "new",
    notes: formData.get("notes") ?? "",
    // Staff-created leads are always assigned to the creating counsellor.
    assigned_to: isStaff ? actor.id : (formData.get("assigned_to") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};

    for (const issue of parsed.error.issues) {
      const key = issue.path[0];

      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }

    return {
      status: "error",
      message: "Review the highlighted fields.",
      fieldErrors,
    };
  }

  const supabase = await createClient();

  const values: Record<string, string | null> = {
    student_name: parsed.data.student_name,
    student_email: parsed.data.student_email?.toLowerCase() ?? null,
    student_phone: parsed.data.student_phone,
    course_interest: parsed.data.course_interest,
    // Keep Organic filter working even before lead_category migration.
    source:
      parsed.data.source ||
      parsed.data.lead_category ||
      null,
    destination: parsed.data.destination,
    status: parsed.data.status,
    notes: parsed.data.notes,
    assigned_to: parsed.data.assigned_to,
  };
  if (parsed.data.lead_category) {
    values.lead_category = parsed.data.lead_category;
  }

  if (values.student_email) {
    let duplicateQuery = supabase
      .from("leads")
      .select("id")
      .ilike("student_email", values.student_email);

    if (parsed.data.id) {
      duplicateQuery = duplicateQuery.neq("id", parsed.data.id);
    }

    const { data: duplicate, error } = await duplicateQuery
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Lead email duplicate check failed.", {
        code: error.code,
        message: error.message,
      });

      return {
        status: "error",
        message: "Existing lead duplicates could not be checked.",
      };
    }

    if (duplicate) {
      return {
        status: "error",
        message: "A lead with this email already exists.",
        fieldErrors: {
          student_email: "This email is already used by another lead.",
        },
      };
    }
  }

  if (values.student_phone) {
    let duplicateQuery = supabase
      .from("leads")
      .select("id")
      .eq("student_phone", values.student_phone);

    if (parsed.data.id) {
      duplicateQuery = duplicateQuery.neq("id", parsed.data.id);
    }

    const { data: duplicate, error } = await duplicateQuery
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Lead phone duplicate check failed.", {
        code: error.code,
        message: error.message,
      });

      return {
        status: "error",
        message: "Existing lead duplicates could not be checked.",
      };
    }

    if (duplicate) {
      return {
        status: "error",
        message: "A lead with this phone number already exists.",
        fieldErrors: {
          student_phone: "This phone number is already used by another lead.",
        },
      };
    }
  }

  const withoutCategory = { ...values };
  delete withoutCategory.lead_category;

  if (parsed.data.id) {
    let updateQuery = supabase
      .from("leads")
      .update(values)
      .eq("id", parsed.data.id);
    if (isStaff) {
      updateQuery = updateQuery.eq("assigned_to", actor.id);
    }
    let { data, error } = await updateQuery.select("id").maybeSingle();

    if (
      error &&
      /lead_category|schema cache|column/i.test(error.message ?? "")
    ) {
      let retry = supabase
        .from("leads")
        .update(withoutCategory)
        .eq("id", parsed.data.id);
      if (isStaff) {
        retry = retry.eq("assigned_to", actor.id);
      }
      ({ data, error } = await retry.select("id").maybeSingle());
    }

    if (error || !data) {
      console.error("Lead update failed.", {
        code: error?.code,
        message: error?.message,
      });

      return {
        status: "error",
        message:
          "The lead could not be updated. Check access and assignment rules, then try again.",
      };
    }

    revalidateLeadPaths(
      isStaff ? "staff" : isHr ? "hr_manager" : "admin",
      parsed.data.id,
    );

    return {
      status: "success",
      message: "Lead details updated.",
    };
  }

  if (isStaff && !canCreateLead(actor)) {
    return {
      status: "error",
      message: "Only a Student Counsellor or Front Desk can create a lead.",
    };
  }

  const insertRow = {
    ...values,
    assigned_to: isStaff ? actor.id : values.assigned_to,
    created_by: actor.id,
  };
  const insertRowWithoutCategory = {
    ...withoutCategory,
    assigned_to: isStaff ? actor.id : withoutCategory.assigned_to,
    created_by: actor.id,
  };

  let { data, error } = await supabase
    .from("leads")
    .insert(insertRow)
    .select("id")
    .single();

  if (
    error &&
    /lead_category|schema cache|column/i.test(error.message ?? "")
  ) {
    ({ data, error } = await supabase
      .from("leads")
      .insert(insertRowWithoutCategory)
      .select("id")
      .single());
  }

  if (error || !data) {
    console.error("Lead creation failed.", {
      code: error?.code,
      message: error?.message,
    });

    return {
      status: "error",
      message:
        "The lead could not be created. Confirm the assignment is valid and try again.",
    };
  }

  revalidateLeadPaths(
    isStaff ? "staff" : isHr ? "hr_manager" : "admin",
    data.id,
  );
  redirect(redirectPath);
}

function revalidateLeadPaths(
  role: "admin" | "staff" | "hr_manager" | "student",
  leadId: string,
) {
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/dashboard");
  revalidatePath("/admin/leads/distribution");
  revalidatePath("/admin/leads/red-flags");
  revalidatePath("/admin/leads/pipeline");
  revalidatePath("/admin/leads/follow-ups");
  revalidatePath("/hr/leads");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/staff/leads");
  revalidatePath("/staff/leads/centre");
  revalidatePath("/staff/follow-ups");
  revalidatePath("/staff/reminders");
  const detailRole =
    role === "hr_manager" ? "hr" : role === "staff" ? "staff" : "admin";
  revalidatePath(`/${detailRole}/leads/${leadId}`);
}

export async function updateAssignedLeadStatusAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["staff", "hr_manager", "admin"]);

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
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
  let query = supabase
    .from("leads")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);

  if (actor.role === "staff") {
    query = query.eq("assigned_to", actor.id);
  }

  const { data, error } = await query.select("id").maybeSingle();

  if (error || !data) {
    console.error("Assigned lead status update failed.", {
      code: error?.code,
      message: error?.message,
    });

    return {
      status: "error",
      message:
        actor.role === "staff"
          ? "The lead status could not be updated. Confirm that it is still assigned to you."
          : "The lead status could not be updated.",
    };
  }

  revalidateLeadPaths(actor.role, parsed.data.id);

  return {
    status: "success",
    message: "Lead status updated.",
  };
}

export async function requestLeadRemovalAction(
  leadId: string,
  reason?: string | null,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["staff"]);

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
    };
  }

  const parsed = z.string().uuid().safeParse(leadId);
  if (!parsed.success) {
    return { status: "error", message: "Invalid lead." };
  }

  const trimmedReason =
    reason?.trim().slice(0, 2000) || null;

  const supabase = await createClient();

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id")
    .eq("id", parsed.data)
    .eq("assigned_to", actor.id)
    .maybeSingle();

  if (leadError || !lead) {
    return {
      status: "error",
      message: "This lead is not assigned to you.",
    };
  }

  const { data: existing } = await supabase
    .from("lead_removal_requests")
    .select("id")
    .eq("lead_id", parsed.data)
    .eq("status", "pending")
    .maybeSingle();

  if (existing) {
    return {
      status: "success",
      message: "A removal request for this lead is already waiting for HR/Admin.",
    };
  }

  const { data: leadMeta } = await supabase
    .from("leads")
    .select("student_name")
    .eq("id", parsed.data)
    .maybeSingle();

  const { error } = await supabase.from("lead_removal_requests").insert({
    lead_id: parsed.data,
    requested_by: actor.id,
    reason: trimmedReason,
    status: "pending",
  });

  if (error) {
    console.error("Lead removal request failed.", {
      code: error.code,
      message: error.message,
    });
    return {
      status: "error",
      message: error.message?.includes("lead_removal_requests")
        ? "Removal requests are unavailable until the latest database migration is applied."
        : "Could not submit your removal request. Try again or contact Admin.",
    };
  }

  const studentName =
    (leadMeta as { student_name?: string } | null)?.student_name?.trim() ||
    "a lead";
  const requesterName = actor.fullName || "Staff";

  try {
    const { data: reviewers } = await supabase
      .from("profiles")
      .select("id, role")
      .in("role", ["admin", "hr_manager"])
      .eq("employment_status", "active");

    const title = `Lead removal request: ${studentName}`;
    const body = [
      `${requesterName} asked to remove “${studentName}” from their Lead Centre.`,
      trimmedReason ? `Reason: ${trimmedReason}` : null,
      "Open Lead Removal Requests to approve or reject.",
    ].filter(Boolean).join("\n");

    for (const reviewer of reviewers ?? []) {
      await supabase.from("notifications").insert({
        user_id: reviewer.id,
        created_by: actor.id,
        notification_type: "lead_removal_request",
        title,
        body,
      });
    }
  } catch (notifyError) {
    console.error("Removal notification failed.", notifyError);
  }

  revalidateLeadPaths("staff", parsed.data);
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/dashboard");
  revalidatePath("/admin/leads/removal-requests");
  revalidatePath("/admin/notifications");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/hr/leads/removal-requests");
  revalidatePath("/hr/notifications");

  return {
    status: "success",
    message:
      "Removal request sent to HR and Admin. The lead stays on your list until it is approved.",
  };
}

export async function reviewLeadRemovalAction(
  requestId: string,
  decision: "approved" | "rejected",
): Promise<LeadActionState> {
  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
    };
  }

  const parsed = z
    .object({
      id: z.string().uuid(),
      decision: z.enum(["approved", "rejected"]),
    })
    .safeParse({ id: requestId, decision });

  if (!parsed.success) {
    return { status: "error", message: "Invalid removal request." };
  }

  const actor = await requireAnyRole(["admin", "hr_manager"]);
  const supabase = await createClient();

  // Load request (user client first, then service role if grants allow)
  let requestRow: {
    id: string;
    lead_id: string;
    requested_by: string;
  } | null = null;

  {
    const loaded = await supabase
      .from("lead_removal_requests")
      .select("id, lead_id, status, requested_by")
      .eq("id", parsed.data.id)
      .eq("status", "pending")
      .maybeSingle();
    if (!loaded.error && loaded.data) {
      requestRow = {
        id: String(loaded.data.id),
        lead_id: String(loaded.data.lead_id),
        requested_by: String(loaded.data.requested_by),
      };
    }
  }

  if (!requestRow) {
    return {
      status: "error",
      message: "This request is no longer pending.",
    };
  }

  // Prefer security-definer RPC so HR can approve even with older RLS.
  const rpc = await supabase.rpc("review_lead_removal_request", {
    p_request_id: parsed.data.id,
    p_decision: parsed.data.decision,
  });

  let leadId = requestRow.lead_id;
  if (rpc.error) {
    const { data: updated, error: updateError } = await supabase
      .from("lead_removal_requests")
      .update({
        status: parsed.data.decision,
        reviewed_by: actor.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.id)
      .eq("status", "pending")
      .select("id, lead_id, requested_by")
      .maybeSingle();

    if (updateError || !updated) {
      console.error("Lead removal review failed.", {
        rpc: rpc.error.message,
        code: updateError?.code,
        message: updateError?.message,
      });
      return {
        status: "error",
        message:
          /function.*review_lead_removal_request|schema cache|does not exist/i.test(
            rpc.error.message,
          )
            ? "Review helper missing. Run migration 20261214130000_hr_lead_removal_reviewers.sql, then try again."
            : "This request could not be updated.",
      };
    }

    leadId = String(updated.lead_id);

    if (parsed.data.decision === "approved") {
      const { data: released, error: releaseError } = await supabase
        .from("leads")
        .update({ assigned_to: null })
        .eq("id", leadId)
        .select("id")
        .maybeSingle();

      if (releaseError || !released) {
        console.error("Lead unassign after removal approval failed.", {
          code: releaseError?.code,
          message: releaseError?.message,
        });
        return {
          status: "error",
          message:
            "Request was marked approved but the lead could not be unassigned. Check assignment rules.",
        };
      }
    }
  } else if (typeof rpc.data === "string") {
    leadId = rpc.data;
  }

  const reviewerLabel = actor.role === "hr_manager" ? "HR" : "Admin";

  try {
      const { data: leadMeta } = await supabase
        .from("leads")
        .select("student_name")
        .eq("id", leadId)
        .maybeSingle();
      const studentName = (leadMeta as { student_name?: string } | null)?.student_name?.trim() || "your lead";
      await supabase.from("notifications").insert({
        user_id: requestRow.requested_by,
        created_by: actor.id,
        notification_type: "lead_removal_decision",
        title:
          parsed.data.decision === "approved"
            ? `Removal approved: ${studentName}`
            : `Removal rejected: ${studentName}`,
        body:
          parsed.data.decision === "approved"
            ? `${reviewerLabel} approved your request. “${studentName}” is no longer assigned to you.`
            : `${reviewerLabel} rejected your request. “${studentName}” stays on your list.`,
      });
  } catch (notifyError) {
    console.error("Staff removal decision notification failed.", notifyError);
  }

  revalidateLeadPaths("admin", leadId);
  revalidateLeadPaths("hr_manager", leadId);
  revalidateLeadPaths("staff", leadId);
  revalidatePath("/admin/leads/centre");
  revalidatePath("/admin/leads/dashboard");
  revalidatePath("/admin/leads/removal-requests");
  revalidatePath("/admin/notifications");
  revalidatePath("/hr/leads/centre");
  revalidatePath("/hr/leads/removal-requests");
  revalidatePath("/hr/notifications");

  return {
    status: "success",
    message:
      parsed.data.decision === "approved"
        ? "Removal approved. The lead is now unassigned."
        : "Removal request rejected. The assignment is unchanged.",
  };
}

/** HR/Admin: remove a lead from the assigned counsellor immediately (no request). */
export async function unassignLeadAction(
  leadId: string,
): Promise<LeadActionState> {
  const actor = await requireAnyRole(["admin", "hr_manager"]);

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
    };
  }

  const parsed = z.string().uuid().safeParse(leadId);
  if (!parsed.success) {
    return { status: "error", message: "Invalid lead." };
  }

  const supabase = await createClient();
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, student_name, assigned_to")
    .eq("id", parsed.data)
    .maybeSingle();

  if (leadError || !lead) {
    return { status: "error", message: "Lead not found." };
  }

  if (!lead.assigned_to) {
    return {
      status: "success",
      message: "This lead is already unassigned.",
    };
  }

  const previousAssignee = lead.assigned_to as string;

  const { data: released, error: releaseError } = await supabase
    .from("leads")
    .update({ assigned_to: null })
    .eq("id", parsed.data)
    .select("id")
    .maybeSingle();

  if (releaseError || !released) {
    console.error("Direct lead unassign failed.", {
      code: releaseError?.code,
      message: releaseError?.message,
    });
    return {
      status: "error",
      message: "Could not remove this lead assignment. Try again.",
    };
  }

  // Close any pending removal request for this lead.
  await supabase
    .from("lead_removal_requests")
    .update({
      status: "approved",
      reviewed_by: actor.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("lead_id", parsed.data)
    .eq("status", "pending");

  const studentName =
    (lead as { student_name?: string }).student_name?.trim() || "a lead";

  try {
    await supabase.from("notifications").insert({
        user_id: previousAssignee,
        created_by: actor.id,
        notification_type: "lead_removal_decision",
        title: `Lead removed: ${studentName}`,
        body: `${actor.role === "hr_manager" ? "HR" : "Admin"} removed “${studentName}” from your Lead Centre.`,
      });
  } catch (notifyError) {
    console.error("Unassign notification failed.", notifyError);
  }

  revalidateLeadPaths("admin", parsed.data);
  revalidateLeadPaths("hr_manager", parsed.data);
  revalidateLeadPaths("staff", parsed.data);
  revalidatePath("/admin/leads/removal-requests");
  revalidatePath("/hr/leads/removal-requests");
  revalidatePath("/hr/leads/centre");

  return {
    status: "success",
    message: `“${studentName}” is now unassigned.`,
  };
}

/** @deprecated Staff must use requestLeadRemovalAction; kept for legacy imports. */
export async function releaseMyLeadAction(
  leadId: string,
): Promise<LeadActionState> {
  return requestLeadRemovalAction(leadId);
}

function deleteSetupMessage(message: string | undefined) {
  return /admin_delete_(lead|staff)|gg_purge_row|schema cache|does not exist/i.test(
    message ?? "",
  )
    ? "Delete is not ready yet. Run supabase/scripts/admin_delete_leads_and_staff.sql in the Supabase SQL editor, then try again."
    : null;
}

/** Admin only: permanently delete one lead and its related records. */
export async function deleteLeadAction(
  leadId: string,
): Promise<LeadActionState> {
  if (await hasDelegationContext()) {
    return {
      status: "error",
      message: "Lead delete is unavailable during impersonation.",
    };
  }

  const actor = await requireRole("admin");
  const parsed = z.string().uuid().safeParse(leadId);
  if (!parsed.success) {
    return { status: "error", message: "Invalid lead." };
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
    };
  }

  const name =
    data && typeof data === "object" && "name" in data && typeof data.name === "string"
      ? data.name
      : "Lead";

  revalidateLeadPaths(actor.role, parsed.data);
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/unassigned");

  return {
    status: "success",
    message: `“${name}” was deleted.`,
  };
}

/** Admin only: permanently delete one staff or HR account. */
export async function deleteStaffAccountAction(
  staffId: string,
): Promise<{ status: "success" | "error"; message: string }> {
  if (await hasDelegationContext()) {
    return {
      status: "error",
      message: "Staff delete is unavailable during impersonation.",
    };
  }

  await requireRole("admin");
  const parsed = z.string().uuid().safeParse(staffId);
  if (!parsed.success) {
    return { status: "error", message: "Invalid staff account." };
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
    };
  }

  const name =
    data && typeof data === "object" && "name" in data && typeof data.name === "string"
      ? data.name
      : "Staff member";

  revalidatePath("/admin/staff");
  revalidatePath("/admin/hr/staff");
  revalidatePath(`/admin/staff/${parsed.data}`);
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/centre");

  return {
    status: "success",
    message: `“${name}” was deleted.`,
  };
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

      const match =
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);

      return Boolean(
        match &&
          validDateParts(
            Number(match[1]),
            Number(match[2]),
            Number(match[3]),
          ) &&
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
  const actor = await requireAnyRole(["admin", "staff", "hr_manager"]);

  if (!(await isLeadWorkflowReady())) {
    return {
      status: "error",
      message:
        "Lead workflows are unavailable until the database migration is applied.",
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

    return {
      status: "error",
      message: "Review the highlighted fields.",
      fieldErrors,
    };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("lead_followups")
    .insert({
      lead_id: parsed.data.lead_id,
      author_id: actor.id,
      interaction_type: parsed.data.interaction_type,
      notes: parsed.data.notes,
      outcome: parsed.data.outcome,
      next_followup_at: parsed.data.next_followup_at,
    })
    .select(
      "id, lead_id, author_id, interaction_type, notes, outcome, next_followup_at, created_at",
    )
    .single();

  if (error || !data) {
    console.error("Lead follow-up creation failed.", {
      code: error?.code,
      message: error?.message,
    });

    return {
      status: "error",
      message:
        error?.message?.includes("policy") || error?.code === "42501"
          ? "Could not save - confirm this lead is assigned to you."
          : "The follow-up could not be saved. Check that the lead is assigned to you and try again.",
    };
  }

  revalidateLeadPaths(actor.role, parsed.data.lead_id);

  return {
    status: "success",
    message: "Saved successfully.",
    followup: data,
  };
}

export async function completeLeadReminderAction(
  followupId: string,
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const actor = await requireRole("staff");
  if (!z.string().uuid().safeParse(followupId).success) {
    return { ok: false, message: "That reminder could not be found." };
  }

  const supabase = await createClient();
  const { data: followup } = await supabase
    .from("lead_followups")
    .select("id, lead_id, next_followup_at")
    .eq("id", followupId)
    .maybeSingle();
  if (!followup?.next_followup_at) {
    return { ok: false, message: "That reminder is already done." };
  }

  const { data: lead } = await supabase
    .from("leads")
    .select("id")
    .eq("id", followup.lead_id)
    .eq("assigned_to", actor.id)
    .maybeSingle();
  if (!lead) return { ok: false, message: "This reminder is not on one of your leads." };

  const { data: updated, error } = await supabase
    .from("lead_followups")
    .update({ next_followup_at: null })
    .eq("id", followupId)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    return { ok: false, message: "Could not mark that reminder done." };
  }

  revalidateLeadPaths("staff", String(followup.lead_id));
  return { ok: true, message: "Reminder done." };
}
