import { redirect } from "next/navigation";

export const instant = false;

/** Legacy route - board is the staff task workspace. */
export default function StaffTasksPage() {
  redirect("/staff/task-board");
}
