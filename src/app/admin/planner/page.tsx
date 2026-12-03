import { TaskCenter } from "@/components/tasks/task-center";
import { requireRole } from "@/lib/auth/server";

export default async function AdminPlannerPage() {
  const profile = await requireRole("admin");
  return <TaskCenter role={profile.role} userId={profile.id} planner />;
}
