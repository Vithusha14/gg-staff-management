"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/server";
import {
  APP_ROLES,
  getDashboardPath,
  type LoginActionState,
  type LogoutActionState,
} from "@/lib/auth/types";
import { getRoleLabel } from "@/lib/auth/roles.config";
import { createClient } from "@/lib/supabase/server";

const credentialsSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  role: z.enum(APP_ROLES),
  rememberMe: z.boolean(),
});

export async function loginAction(
  _previousState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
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

  const { rememberMe, role, ...loginCredentials } = credentials.data;
  const supabase = await createClient({ rememberMe });
  const { error } = await supabase.auth.signInWithPassword(loginCredentials);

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
      return { message: "Email or password is incorrect. Please try again." };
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
      redirect("/change-password");
    }
    redirect(getDashboardPath(profileResult.profile.role));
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
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });

  if (error) {
    console.error("Supabase sign-out failed.", error.code ?? "unknown");
    return { message: "Sign-out failed. Please try again." };
  }

  redirect("/login?reason=signed-out");
}
