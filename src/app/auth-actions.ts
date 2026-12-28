"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/server";
import {
  APP_ROLES,
  type LoginActionState,
  type LogoutActionState,
  type StudentSignupActionState,
} from "@/lib/auth/types";
import { getRoleLabel } from "@/lib/auth/roles.config";
import { getHomePath } from "@/lib/positions/paths";
import { resolveAuthEmailForLogin } from "@/lib/auth/staff-username";
import { createAdminClient } from "@/lib/supabase/admin";
import { createActorClient, createClient } from "@/lib/supabase/server";
import { hasDelegationContext } from "@/lib/supabase/impersonation";

const credentialsSchema = z.object({
  email: z.string().trim().min(1, "Enter your username or email.").max(254),
  password: z.string().min(1, "Enter your password."),
  role: z.enum(APP_ROLES),
  rememberMe: z.boolean(),
});

export async function loginAction(
  _previousState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  if (await hasDelegationContext()) {
    return { message: "Exit impersonation before changing the Admin login session." };
  }
  const credentials = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    role: formData.get("role"),
    rememberMe: formData.get("remember_me") === "on",
  });

  if (!credentials.success) {
    return {
      fieldErrors: {
        email: credentials.error.issues.find((issue) => issue.path[0] === "email")
          ?.message,
        password: credentials.error.issues.find(
          (issue) => issue.path[0] === "password",
        )?.message,
        role: credentials.error.issues.find((issue) => issue.path[0] === "role")
          ?.message,
      },
    };
  }

  const { rememberMe, role, password, email: identifier } = credentials.data;

  // Students continue to sign in with a real email address.
  if (role === "student" && !identifier.includes("@")) {
    return {
      fieldErrors: {
        email: "Students sign in with their email address.",
      },
    };
  }

  const resolved = await resolveAuthEmailForLogin(identifier);
  if (!resolved.ok) {
    return { message: resolved.message };
  }

  const supabase = await createClient({ rememberMe });
  const { error } = await supabase.auth.signInWithPassword({
    email: resolved.email,
    password,
  });

  if (error) {
    console.error("Supabase sign-in failed.", error.code ?? "unknown");
    if (error.code === "email_not_confirmed") {
      return {
        message: "Confirm your email address before signing in. Contact your administrator if you need help.",
      };
    }

    if (error.code === "user_banned") {
      return {
        message: "This account is currently disabled. Contact your administrator.",
      };
    }

    if (
      error.code === "invalid_credentials" ||
      error.code === "invalid_login_credentials"
    ) {
      return { message: "Username/email or password is incorrect. Please try again." };
    }

    return {
      message: "Sign-in could not be completed. Please try again shortly.",
    };
  }

  const profileResult = await getCurrentProfile();

  if (profileResult.status === "authenticated") {
    if (profileResult.profile.role !== role) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) {
        console.error("Supabase sign-out after role mismatch failed.", signOutError.code ?? "unknown");
      }
      return {
        message: `You don't have access as ${getRoleLabel(role)}.`,
      };
    }
    if (profileResult.profile.mustChangePassword) {
      redirect("/auth/change-password");
    }
    redirect(getHomePath(profileResult.profile));
  }

  const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });

  if (signOutError) {
    console.error("Supabase sign-out after denied login failed.", signOutError.code ?? "unknown");
  }

  if (profileResult.status === "error") {
    return {
      message: "We couldn't verify your portal access. Please try again shortly.",
    };
  }

  return {
    message: "This account cannot access the portal. Contact your administrator.",
  };
}

export async function logoutAction(): Promise<LogoutActionState> {
  if (await hasDelegationContext()) {
    return { message: "Exit impersonation before signing out of the Admin session." };
  }
  const supabase = await createClient();
  // Stop call alerts on this device. Older database setups may not have this yet.
  await supabase.rpc("chat_remove_push_subscription", { address: null }).then(() => undefined, () => undefined);
  const { error } = await supabase.auth.signOut({ scope: "local" });

  if (error) {
    console.error("Supabase sign-out failed.", error.code ?? "unknown");
    return { message: "Sign-out failed. Please try again." };
  }

  redirect("/login?reason=signed-out");
}

const studentSignupSchema = z
  .object({
    first_name: z.string().trim().min(1, "Enter your first name.").max(80),
    last_name: z.string().trim().min(1, "Enter your last name.").max(80),
    email: z.string().trim().email("Enter a valid email address.").max(254),
    phone: z.string().trim().max(40).optional(),
    course_interest: z.string().trim().max(200).optional(),
    destination: z.string().trim().max(120).optional(),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(72),
    confirm_password: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

async function ensureStudentLead(input: {
  userId: string;
  fullName: string;
  email: string;
  phone?: string;
  courseInterest?: string;
  destination?: string;
}) {
  const admin = createAdminClient();
  const client = admin ?? (await createClient());

  const { data: alreadyLinked } = await client
    .from("leads")
    .select("id")
    .eq("student_user_id", input.userId)
    .maybeSingle();
  if (alreadyLinked) return { ok: true as const, leadId: String(alreadyLinked.id) };

  const { data: byEmail } = await client
    .from("leads")
    .select("id, student_user_id")
    .ilike("student_email", input.email)
    .is("student_user_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (byEmail?.id) {
    const { error } = await client
      .from("leads")
      .update({
        student_user_id: input.userId,
        student_name: input.fullName,
        student_phone: input.phone || null,
        course_interest: input.courseInterest || null,
        destination: input.destination || null,
      })
      .eq("id", byEmail.id);
    if (error) {
      console.error("Link existing lead to student failed.", error.message);
      return { ok: false as const, message: "Account created but lead link failed." };
    }
    return { ok: true as const, leadId: String(byEmail.id) };
  }

  const { data: created, error } = await client
    .from("leads")
    .insert({
      student_name: input.fullName,
      student_email: input.email,
      student_phone: input.phone || null,
      course_interest: input.courseInterest || null,
      destination: input.destination || null,
      source: "student_portal",
      status: "new",
      pipeline_stage: "new_enquiry",
      lead_category: "organic",
      created_by: input.userId,
      student_user_id: input.userId,
      notes: "Self-registered via Student Portal.",
    })
    .select("id")
    .single();

  if (error || !created) {
    console.error("Create student lead failed.", error?.message);
    return {
      ok: false as const,
      message: "Account created but student lead could not be created for staff view.",
    };
  }

  return { ok: true as const, leadId: String(created.id) };
}

export async function studentSignupAction(
  _previousState: StudentSignupActionState,
  formData: FormData,
): Promise<StudentSignupActionState> {
  const parsed = studentSignupSchema.safeParse({
    first_name: formData.get("first_name"),
    last_name: formData.get("last_name"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
    course_interest: formData.get("course_interest") || undefined,
    destination: formData.get("destination") || undefined,
    password: formData.get("password"),
    confirm_password: formData.get("confirm_password"),
  });

  if (!parsed.success) {
    const fieldErrors: StudentSignupActionState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !(key in fieldErrors)) {
        fieldErrors[key as keyof NonNullable<StudentSignupActionState["fieldErrors"]>] =
          issue.message;
      }
    }
    return { status: "error", message: "Review the highlighted fields.", fieldErrors };
  }

  if (await hasDelegationContext()) {
    return { status: "error", message: "Exit impersonation before creating another account." };
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();
  const fullName = `${data.first_name} ${data.last_name}`.trim();
  const supabase = await createActorClient();

  const { data: signedUp, error: signUpError } = await supabase.auth.signUp({
    email,
    password: data.password,
    options: {
      data: {
        first_name: data.first_name,
        last_name: data.last_name,
        portal_role: "student",
      },
    },
  });

  if (signUpError || !signedUp.user) {
    console.error("Student signup failed.", signUpError?.code ?? "unknown", signUpError?.message);
    if (
      signUpError?.message?.toLowerCase().includes("already") ||
      signUpError?.code === "user_already_exists"
    ) {
      return {
        status: "error",
        message: "An account with this email already exists. Sign in as Student instead.",
        fieldErrors: { email: "Email already registered." },
      };
    }
    return {
      status: "error",
      message: signUpError?.message || "Could not create your student account. Try again.",
    };
  }

  const userId = signedUp.user.id;
  const admin = createAdminClient();
  if (admin) {
    await admin
      .from("profiles")
      .update({
        role: "student",
        first_name: data.first_name,
        last_name: data.last_name,
        work_email: email,
        phone: data.phone || null,
        employment_status: "active",
      })
      .eq("id", userId);
  }

  const leadResult = await ensureStudentLead({
    userId,
    fullName,
    email,
    phone: data.phone,
    courseInterest: data.course_interest,
    destination: data.destination,
  });

  if (!leadResult.ok) {
    return {
      status: "error",
      message: leadResult.message,
    };
  }

  // Notify admins/HR that a new self-registered student lead arrived
  if (admin) {
    const { data: managers } = await admin
      .from("profiles")
      .select("id")
      .in("role", ["admin", "hr_manager"])
      .eq("employment_status", "active")
      .limit(20);
    if (managers?.length) {
      await admin.from("notifications").insert(
        managers.map((m) => ({
          user_id: m.id,
          created_by: userId,
          notification_type: "student_portal",
          title: "New student self-registration",
          body: `${fullName} (${email}) signed up. Open New Leads (student_portal) to review and assign.`,
        })),
      );
    }
  }

  if (!signedUp.session) {
    return {
      status: "success",
      message:
        "Account created. Confirm your email if required, then sign in as Student.",
    };
  }

  redirect("/student/dashboard");
}
