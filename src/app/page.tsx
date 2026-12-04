import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/server";
import { getDashboardPath } from "@/lib/auth/types";

export const instant = false;

export default async function HomePage() {
  const result = await getCurrentProfile();

  if (result.status === "authenticated") {
    if (result.profile.mustChangePassword) {
      redirect("/change-password");
    }
    redirect(getDashboardPath(result.profile.role));
  }

  if (result.status === "unavailable") {
    redirect("/login?reason=account");
  }

  if (result.status === "error") {
    redirect("/login?reason=verification");
  }

  redirect("/login");
}
