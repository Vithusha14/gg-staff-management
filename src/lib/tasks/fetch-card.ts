import type { TaskCardPayload } from "@/lib/tasks/card-data";

export async function fetchTaskCard(taskId: string): Promise<TaskCardPayload> {
  const response = await fetch(`/api/staff/tasks/${taskId}/card`, {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new Error("Task card could not be loaded.");
  }
  return (await response.json()) as TaskCardPayload;
}
