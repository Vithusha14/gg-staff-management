import { ScheduledFollowups } from "@/components/leads/scheduled-followups";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function StaffRemindersPage() {
  const profile = await requireRole("staff");
  return <ScheduledFollowups userId={profile.id} />;
}
