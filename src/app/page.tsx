import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/server";
import { getHomePath } from "@/lib/positions/paths";

export const instant = false;

export default async function HomePage() {
  const result = await getCurrentProfile();

  if (result.status === "authenticated") {
    if (result.profile.mustChangePassword) {
      redirect("/auth/change-password");
    }
    redirect(getHomePath(result.profile));
  }

  if (result.status === "unavailable") {
    redirect("/login?reason=account");
  }

  if (result.status === "error") {
    redirect("/login?reason=verification");
  }

  redirect("/login");
}
