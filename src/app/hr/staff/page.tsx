import type { Metadata } from "next";
import { StaffDirectory } from "@/components/staff/staff-directory";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Staff Management | Global Guidance",
};

export default async function HrStaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("hr_manager");
  return (
    <StaffDirectory
      basePath="/hr/staff"
      searchParams={await searchParams}
    />
  );
}
