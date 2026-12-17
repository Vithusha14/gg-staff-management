import { redirect } from "next/navigation";
import { requirePosition } from "@/lib/positions/access";

export const instant = false;

/** Student Counsellor home is the existing Staff Portal. */
export default async function CounsellorDashboard() {
  await requirePosition(["student_counsellor"]);
  redirect("/staff/dashboard");
}
