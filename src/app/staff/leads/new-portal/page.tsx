import { redirect } from "next/navigation";

/** New Leads is HR/Admin only — staff use My Leads / Lead Centre after assignment. */
export default function StaffNewPortalLeadsRedirect() {
  redirect("/staff/leads");
}
