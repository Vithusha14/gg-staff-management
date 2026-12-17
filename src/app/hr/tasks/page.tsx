import type { Metadata } from "next";
import { TaskCenter } from "@/components/tasks/task-center";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Task Monitoring | Global Guidance" };

export default async function HrTasksPage() {
  const profile = await requireRole("hr_manager");
  return <TaskCenter role={profile.role} userId={profile.id} />;
}
