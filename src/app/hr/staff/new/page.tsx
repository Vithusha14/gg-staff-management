import type { Metadata } from "next";
import { StaffInviteForm } from "@/components/staff/staff-invite-form";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = {
  title: "Invite Staff | Global Guidance",
};

export default async function HrInviteStaffPage() {
  await requireRole("hr_manager");
  return <StaffInviteForm backHref="/hr/staff" />;
}
