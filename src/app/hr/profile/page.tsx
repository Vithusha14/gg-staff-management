import { ProfileSummary } from "@/components/profile/profile-summary";
import { requireRole } from "@/lib/auth/server";

export default async function HrProfilePage() {
  const profile = await requireRole("hr_manager");
  return <ProfileSummary role="hr_manager" userId={profile.id} />;
}
