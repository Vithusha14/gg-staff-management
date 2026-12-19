import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { FirstLoginPasswordForm } from "@/components/auth/first-login-password-form";
import { getCurrentProfile } from "@/lib/auth/server";
import { getHomePath } from "@/lib/positions/paths";

export const metadata: Metadata = {
  title: "Create your password | Global Guidance",
};

export const instant = false;

export default async function AuthChangePasswordPage() {
  const result = await getCurrentProfile();
  if (result.status === "unauthenticated") redirect("/login");
  if (result.status === "error") redirect("/login?reason=verification");
  if (result.status === "unavailable") redirect("/login?reason=account");
  if (!result.profile.mustChangePassword || result.profile.role === "staff" || result.profile.role === "hr_manager") {
    redirect(getHomePath(result.profile));
  }

  return (
    <AuthPageShell
      title="Welcome! Please create your new password to continue."
      description="Your administrator assigned a temporary password. Set a new password before opening your portal."
      footer="Your password is securely managed by Supabase Authentication."
    >
      <FirstLoginPasswordForm />
    </AuthPageShell>
  );
}
