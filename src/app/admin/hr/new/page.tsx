import type { Metadata } from "next";
import { EmployeeAccountForm } from "@/components/staff/employee-account-form";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Invite HR Manager | Global Guidance",
};

export default async function AdminInviteHrManagerPage() {
  await requireRole("admin");
  return <EmployeeAccountForm backHref="/admin/hr" accountRole="hr_manager" />;
}
