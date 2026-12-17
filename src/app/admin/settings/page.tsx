import { AccountSettings } from "@/components/settings/account-settings";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function AdminSettingsPage() {
  const profile = await requireRole("admin");
  return <AccountSettings role={profile.role} userId={profile.id} />;
}
