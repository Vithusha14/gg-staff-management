import { redirect } from "next/navigation";

export const instant = false;

/** Renamed to Staff Follow-up — kept so old bookmarks and links still work. */
export default function StaffPerformanceRedirect() {
  redirect("/admin/staff/follow-up");
}
