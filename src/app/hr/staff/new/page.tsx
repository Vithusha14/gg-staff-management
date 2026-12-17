import type { Metadata } from "next";
import { EmployeeAccountForm } from "@/components/staff/employee-account-form";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Create Staff Account | Global Guidance",
};

export default async function HrInviteStaffPage() {
  await requireRole("hr_manager");
  return <EmployeeAccountForm backHref="/hr/staff" />;
}
