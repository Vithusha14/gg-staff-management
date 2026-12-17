import { redirect } from "next/navigation";

export const instant = false;

/** New Leads is HR/Admin only — staff use My Leads / Lead Centre after assignment. */
export default function StaffNewPortalLeadsRedirect() {
  redirect("/staff/leads");
}
