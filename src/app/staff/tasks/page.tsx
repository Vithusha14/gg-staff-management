import { redirect } from "next/navigation";

/** Legacy route - board is the staff task workspace. */
export default function StaffTasksPage() {
  redirect("/staff/task-board");
}
