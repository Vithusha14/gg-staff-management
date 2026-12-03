import { StaffActivityCenter } from "@/components/activity/staff-activity-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffActivityPage() {
  await requireRole("admin");
  return <StaffActivityCenter />;
}
