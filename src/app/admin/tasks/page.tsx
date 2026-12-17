import { TaskCenter } from "@/components/tasks/task-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export default async function AdminTasksPage() {
  const profile = await requireRole("admin");
  return <TaskCenter role={profile.role} userId={profile.id} />;
}
