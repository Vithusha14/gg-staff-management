import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ImpersonationExitForm } from "@/components/auth/impersonation-banner";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentProfile } from "@/lib/auth/server";
import { getHomePath } from "@/lib/positions/paths";
import { hasDelegationCookie } from "@/lib/supabase/impersonation";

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
      redirect("/auth/change-password");
    }
    redirect(getHomePath(result.profile));
  }

  if (await hasDelegationCookie()) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-center text-slate-100">
        <div className="max-w-lg space-y-4">
          <h1 className="text-xl font-semibold">Employee portal could not be opened</h1>
          <p className="text-sm text-slate-300">
            Impersonation is active, so this page will not ask for the employee password. Supabase rejected the delegated access token. Exit impersonation to return to the Admin session.
          </p>
          <ImpersonationExitForm className="impersonation-exit" />
        </div>
      </main>
    );
  }

  const initialMessage =
    result.status === "error"
      ? "We couldn't verify your portal access. Please try again shortly."
      : result.status === "unavailable"
        ? "This account cannot access the portal. Contact your administrator."
        : getReasonMessage(params.reason);

  return <LoginForm initialMessage={initialMessage} />;
}
