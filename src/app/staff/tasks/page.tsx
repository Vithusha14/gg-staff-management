import { TaskCenter } from "@/components/tasks/task-center";
import { requireRole } from "@/lib/auth/server";

export default async function StaffTasksPage() {
  const profile = await requireRole("staff");
  return <TaskCenter role={profile.role} userId={profile.id} />;
}
