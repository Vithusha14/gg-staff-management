import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { FirstLoginPasswordForm } from "@/components/auth/first-login-password-form";
import { getCurrentProfile } from "@/lib/auth/server";
import { getDashboardPath } from "@/lib/auth/types";

export const metadata: Metadata = {
  title: "Change temporary password | Global Guidance",
};

export const instant = false;

export default async function ChangePasswordPage() {
  const result = await getCurrentProfile();
  if (result.status === "unauthenticated") redirect("/login");
  if (result.status === "error") redirect("/login?reason=verification");
  if (result.status === "unavailable") redirect("/login?reason=account");
  if (!result.profile.mustChangePassword) {
    redirect(getDashboardPath(result.profile.role));
  }

  return (
    <AuthPageShell
      title="Change your temporary password"
      description="Set a new password before accessing the staff portal."
      footer="Your password is securely managed by Supabase Authentication."
    >
      <FirstLoginPasswordForm />
    </AuthPageShell>
  );
}
