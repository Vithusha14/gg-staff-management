import { ProfileSummary } from "@/components/profile/profile-summary";
import { requireRole } from "@/lib/auth/server";

export default async function StaffProfilePage() {
  const profile = await requireRole("staff");
  return <ProfileSummary role="staff" userId={profile.id} />;
}
