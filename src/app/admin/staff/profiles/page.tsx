import { redirect } from "next/navigation";

export const instant = false;

/** Duplicate of All Staff — individual profiles open from /admin/staff/[id]. */
export default function AdminStaffProfilesRedirect() {
  redirect("/admin/staff");
}
