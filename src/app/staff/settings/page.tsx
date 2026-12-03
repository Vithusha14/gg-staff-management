import { AccountSettings } from "@/components/settings/account-settings";
import { requireRole } from "@/lib/auth/server";

export default async function StaffSettingsPage() {
  const profile = await requireRole("staff");
  return <AccountSettings role={profile.role} userId={profile.id} />;
}
