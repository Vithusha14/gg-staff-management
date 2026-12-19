"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/server";
import { logStaffAccountEvent } from "@/lib/auth/staff-username";
import { getHomePath } from "@/lib/positions/paths";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAppBaseUrl } from "@/lib/supabase/env";
import type { PasswordActionState } from "@/lib/auth/types";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

const emailSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

const passwordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Use a password with at least 8 characters.")
      .max(72, "Use a password with no more than 72 characters."),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

const firstLoginPasswordSchema = z
  .object({
    password: z
      .string()
      .min(12, "Use a password with at least 12 characters.")
      .max(72, "Use a password with no more than 72 characters.")
      .regex(/[A-Z]/, "Include at least one uppercase letter.")
      .regex(/[a-z]/, "Include at least one lowercase letter.")
      .regex(/[0-9]/, "Include at least one number."),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export async function requestPasswordRecoveryAction(
  _previousState: PasswordActionState,
  formData: FormData,
): Promise<PasswordActionState> {
  if (await hasDelegationContext()) {
    return { status: "error", message: "Password recovery is unavailable during impersonation." };
  }
  const parsedEmail = emailSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsedEmail.success) {
    return {
      status: "error",
      fieldErrors: {
        email: parsedEmail.error.issues[0]?.message,
      },
    };
  }

  const appBaseUrl = getAppBaseUrl();

  if (!appBaseUrl) {
    console.error("Password recovery requires a valid NEXT_PUBLIC_SITE_URL.");
    return {
      status: "error",
      message: "Password recovery is temporarily unavailable. Please contact your administrator.",
    };
  }

  const recoveryEmail = parsedEmail.data.email.toLowerCase();
  const adminClient = createAdminClient();
  if (adminClient) {
    const [{ data: profile }, { data: identity }] = await Promise.all([
      adminClient
        .from("profiles")
        .select("id, role")
        .ilike("work_email", recoveryEmail)
        .maybeSingle(),
      adminClient
        .from("staff_auth_identities")
        .select("user_id")
        .eq("auth_email", recoveryEmail)
        .maybeSingle(),
    ]);
    const identityRole = identity?.user_id
      ? (
          await adminClient
            .from("profiles")
            .select("role")
            .eq("id", identity.user_id)
            .maybeSingle()
        ).data?.role
      : null;
    const employeeManaged =
      recoveryEmail.endsWith("@auth.gg.internal") ||
      profile?.role === "staff" ||
      profile?.role === "hr_manager" ||
      identityRole === "staff" ||
      identityRole === "hr_manager";
    if (employeeManaged) {
      return {
        status: "error",
        message: "Employee passwords are managed by Admin. Sign in and use Request Password Change, or contact Admin.",
      };
    }
  }

  const redirectTo = new URL("/auth/callback?next=/reset-password", appBaseUrl);
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsedEmail.data.email,
    { redirectTo: redirectTo.toString() },
  );

  if (error) {
    console.error("Supabase password recovery request failed.", error.code ?? "unknown");
    return {
      status: "error",
      message: "We couldn't send a recovery email right now. Please try again shortly.",
    };
  }

  return {
    status: "success",
    message:
      "If an account exists for that email, a password recovery link will be sent shortly.",
  };
}

export async function updatePasswordAction(
  _previousState: PasswordActionState,
  formData: FormData,
): Promise<PasswordActionState> {
  if (await hasDelegationContext()) {
    return { status: "error", message: "Password changes are unavailable during impersonation." };
  }
  const current = await getCurrentProfile();
  if (current.status === "authenticated" && (current.profile.role === "staff" || current.profile.role === "hr_manager")) {
    return { status: "error", message: "Employee passwords can only be changed by Admin." };
  }
  const parsedPassword = passwordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsedPassword.success) {
    return {
      status: "error",
      fieldErrors: {
        password: parsedPassword.error.issues.find(
          (issue) => issue.path[0] === "password",
        )?.message,
        confirmPassword: parsedPassword.error.issues.find(
          (issue) => issue.path[0] === "confirmPassword",
        )?.message,
      },
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    if (userError) {
      console.error("Password recovery session verification failed.", userError.code ?? "unknown");
    }
    return {
      status: "error",
      message: "This recovery link is invalid or expired. Request a new link to continue.",
    };
  }

  const recoveryAdmin = createAdminClient();
  if (recoveryAdmin) {
    const { data: recoveryProfile } = await recoveryAdmin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (recoveryProfile?.role === "staff" || recoveryProfile?.role === "hr_manager") {
      return { status: "error", message: "Employee passwords can only be changed by Admin." };
    }
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsedPassword.data.password,
  });

  if (updateError) {
    console.error("Supabase password update failed.", updateError.code ?? "unknown");
    return {
      status: "error",
      message: "We couldn't update the password. Please request a new recovery link and try again.",
    };
  }

  const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });

  if (signOutError) {
    console.error("Sign-out after password update failed.", signOutError.code ?? "unknown");
    return {
      status: "success",
      message:
        "Your password was updated, but this recovery session could not be closed. Sign out before signing in again.",
    };
  }

  redirect("/login?reason=password-updated");
}

export async function updateTemporaryPasswordAction(
  _previousState: PasswordActionState,
  formData: FormData,
): Promise<PasswordActionState> {
  if (await hasDelegationContext()) {
    return { status: "error", message: "Password changes are unavailable during impersonation." };
  }
  const employeeCheck = await getCurrentProfile();
  if (employeeCheck.status === "authenticated" && (employeeCheck.profile.role === "staff" || employeeCheck.profile.role === "hr_manager")) {
    redirect(getHomePath(employeeCheck.profile));
  }
  const parsed = firstLoginPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: {
        password: parsed.error.issues.find((issue) => issue.path[0] === "password")?.message,
        confirmPassword: parsed.error.issues.find((issue) => issue.path[0] === "confirmPassword")?.message,
      },
    };
  }

  const profileResult = await getCurrentProfile();
  if (profileResult.status === "unauthenticated") redirect("/login");
  if (profileResult.status === "unavailable") redirect("/login?reason=account");
  if (profileResult.status === "error") redirect("/login?reason=verification");
  if (!profileResult.profile.mustChangePassword) {
    redirect(getHomePath(profileResult.profile));
  }

  const adminClient = createAdminClient();
  if (!adminClient) {
    console.error("First-login password change is unavailable: server-only service key is missing.");
    return {
      status: "error",
      message: "Password change is temporarily unavailable. Contact an administrator.",
    };
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    if (userError) console.error("First-login user verification failed.", userError.code ?? "unknown");
    return {
      status: "error",
      message: "Your session could not be verified. Sign in again to continue.",
    };
  }

  const { error: passwordError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (passwordError) {
    console.error("First-login password update failed.", passwordError.code ?? "unknown");
    return {
      status: "error",
      message: "The password could not be updated. Check the requirements and try again.",
    };
  }

  const { error: metadataError } = await adminClient.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...user.app_metadata,
      require_password_change: false,
    },
  });
  if (metadataError) {
    console.error("First-login requirement update failed.", metadataError.code ?? "unknown");
    return {
      status: "error",
      message: "Your password was changed, but the first-login requirement could not be cleared. Contact an administrator before continuing.",
    };
  }

  await logStaffAccountEvent({
    actorId: user.id,
    subjectUserId: user.id,
    eventType: "first_password_changed",
    metadata: {},
  });

  // Refresh JWT so require_password_change=false is visible to server guards.
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) {
    console.error("Session refresh after first password change failed.", refreshError.code ?? "unknown");
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?reason=first-password-updated");
  }

  const fresh = await getCurrentProfile();
  if (fresh.status === "authenticated" && !fresh.profile.mustChangePassword) {
    redirect(getHomePath(fresh.profile));
  }

  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?reason=first-password-updated");
}
