import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

/** Staff settings duplicate My Profile - keep profile as the single place. */
export default async function StaffSettingsPage() {
  await requireRole("staff");
  redirect("/staff/profile");
}
