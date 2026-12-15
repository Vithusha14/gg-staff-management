import type { Metadata } from "next";
import { StaffDirectory } from "@/components/staff/staff-directory";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = {
  title: "Staff Management | Global Guidance",
};

export const instant = false;

export default async function AdminStaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  return (
    <StaffDirectory
      basePath="/admin/staff"
      searchParams={await searchParams}
    />
  );
}
