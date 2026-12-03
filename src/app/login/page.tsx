import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentProfile } from "@/lib/auth/server";
import { getDashboardPath } from "@/lib/auth/types";

export const metadata: Metadata = {
  title: "Sign in | Global Guidance Staff Portal",
  description: "Sign in to the Global Guidance Staff Management Portal.",
};

export const instant = false;

type LoginPageProps = {
  searchParams: Promise<{ reason?: string }>;
};

function getReasonMessage(reason?: string): string | undefined {
  switch (reason) {
    case "signed-out":
      return "You have been signed out.";
    case "password-updated":
      return "Your password was updated. Sign in with your new password.";
    case "first-password-updated":
      return "Your temporary password was changed. Sign in with your new password.";
    case "verification":
      return "We couldn't verify your portal access. Please try again shortly.";
    case "account":
      return "This account cannot access the portal. Contact your administrator.";
    default:
      return undefined;
  }
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [result, params] = await Promise.all([
    getCurrentProfile(),
    searchParams,
  ]);

  if (result.status === "authenticated") {
    if (result.profile.mustChangePassword) {
      redirect("/change-password");
    }
    redirect(getDashboardPath(result.profile.role));
  }

  const initialMessage =
    result.status === "error"
      ? "We couldn't verify your portal access. Please try again shortly."
      : result.status === "unavailable"
        ? "This account cannot access the portal. Contact your administrator."
        : getReasonMessage(params.reason);

  return <LoginForm initialMessage={initialMessage} />;
}
