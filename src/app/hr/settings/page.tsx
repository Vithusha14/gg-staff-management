import { AccountSettings } from "@/components/settings/account-settings";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function HrSettingsPage() {
  const profile = await requireRole("hr_manager");
  return <AccountSettings role={profile.role} userId={profile.id} />;
}
