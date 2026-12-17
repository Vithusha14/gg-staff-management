import type { Metadata } from "next";
import { StaffDirectory } from "@/components/staff/staff-directory";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata: Metadata = { title: "HR Staff Monitoring | Global Guidance" };

export default async function AdminHrStaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  return <StaffDirectory basePath="/admin/staff" searchParams={await searchParams} />;
}
