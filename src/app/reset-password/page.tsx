import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/server";

export const metadata: Metadata = {
  title: "Reset password | Global Guidance Staff Portal",
};

export const instant = false;

type ResetPasswordPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const [params, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  const linkStatus =
    params.error === "invalid-link"
      ? "invalid"
      : error
        ? "verification-error"
        : user
          ? "ready"
          : "invalid";

  const profile = await getCurrentProfile();
  if (profile.status === "authenticated" && (profile.profile.role === "staff" || profile.profile.role === "hr_manager")) {
    return (
      <main className="grid min-h-screen place-items-center p-6 text-center">
        <p className="max-w-md text-sm text-slate-700">
          Employee passwords are managed by Admin. Sign in and use Request Password Change on your profile.
        </p>
      </main>
    );
  }

  return <ResetPasswordForm linkStatus={linkStatus} />;
}
