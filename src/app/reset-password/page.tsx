import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { createClient } from "@/lib/supabase/server";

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

  return <ResetPasswordForm linkStatus={linkStatus} />;
}
